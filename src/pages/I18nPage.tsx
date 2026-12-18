import {
  EyeOutlined,
  GlobalOutlined,
  PlusOutlined,
  ReloadOutlined,
  TranslationOutlined,
} from '@ant-design/icons'
import {
  WorkspaceEllipsisText,
  WorkspaceList,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import { useMemo, useState } from 'react'
import { ddcApi } from '../api/client'
import {
  i18nV2Api,
  type I18nEntryItem,
  type I18nLocaleItem,
  type I18nRuntimePagesResult,
} from '../api/i18nV2'
import type { DdcApp } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import AdminPageHeader from '../components/page/AdminPageHeader'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatTime } from '../lib/query'

type EntryScope = 'PLATFORM' | 'TENANT'

interface BatchEntryFormValues {
  appCode: string
  pageCode: string
  elementKey: string
  description?: string
  translations: Record<string, string>
}

interface SingleEntryFormValues {
  appCode: string
  pageCode: string
  elementKey: string
  localeCode: string
  textValue: string
  description?: string
  enabled: boolean
}

interface LocaleFormValues {
  localeCode: string
  localeName: string
  nativeName?: string
  isDefault: boolean
  enabled: boolean
  sortOrder: number
  description?: string
}

export default function I18nPage() {
  const { t, locale } = usePageMessages('tianshu.i18n')
  const { embedded } = useEmbeddedWorkbench()
  const { superAdmin } = useAuth()
  const { message } = App.useApp()
  const queryClient = useQueryClient()

  const [activeTab, setActiveTab] = useState<'entries' | 'locales'>('entries')
  const [scope, setScope] = useState<EntryScope>(superAdmin ? 'PLATFORM' : 'TENANT')

  // Entry filters (all optional combined search)
  const [draftAppCode, setDraftAppCode] = useState<string>('')
  const [draftPageCode, setDraftPageCode] = useState<string>('')
  const [draftElementKey, setDraftElementKey] = useState<string>('')
  const [draftLocaleCode, setDraftLocaleCode] = useState<string>('')
  const [draftKeyword, setDraftKeyword] = useState<string>('')
  const [filters, setFilters] = useState({
    appCode: '',
    pageCode: '',
    elementKey: '',
    localeCode: '',
    keyword: '',
  })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  // Locale filter
  const [localeKeyword, setLocaleKeyword] = useState('')

  // Modals
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<I18nEntryItem | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewPageCodes, setPreviewPageCodes] = useState('common')
  const [previewLocale, setPreviewLocale] = useState('zh-CN')
  const [previewAppCode, setPreviewAppCode] = useState<string>('')
  const [previewResult, setPreviewResult] = useState<I18nRuntimePagesResult | null>(null)

  const [localeModalOpen, setLocaleModalOpen] = useState(false)
  const [editingLocale, setEditingLocale] = useState<I18nLocaleItem | null>(null)

  const [batchForm] = Form.useForm<BatchEntryFormValues>()
  const [editEntryForm] = Form.useForm<SingleEntryFormValues>()
  const [localeForm] = Form.useForm<LocaleFormValues>()

  const localesQuery = useQuery({
    queryKey: ['tianshu', 'i18n-v2', 'locales'],
    queryFn: ({ signal }) => i18nV2Api.listLocales(undefined, signal),
    staleTime: 0,
  })

  const appsQuery = useQuery({
    queryKey: ['tianshu', 'i18n-v2', 'apps'],
    queryFn: ({ signal }) => ddcApi<DdcApp[]>('/api/v1/tianshu/apps', { signal }),
    staleTime: 30_000,
  })

  const pageCodesQuery = useQuery({
    queryKey: ['tianshu', 'i18n-v2', 'page-codes', scope, filters.appCode],
    queryFn: ({ signal }) => i18nV2Api.listPageCodes({ scope, appCode: filters.appCode || undefined }, signal),
    staleTime: 10_000,
  })

  const entriesQuery = useQuery({
    queryKey: ['tianshu', 'i18n-v2', 'entries', scope, filters, pageNo, pageSize],
    queryFn: ({ signal }) => i18nV2Api.pageEntries(
      {
        scope,
        appCode: filters.appCode || undefined,
        pageCode: filters.pageCode || undefined,
        elementKey: filters.elementKey || undefined,
        localeCode: filters.localeCode || undefined,
        keyword: filters.keyword || undefined,
        pageNo,
        pageSize,
      },
      signal,
    ),
    staleTime: 0,
  })

  const locales = useMemo(() => localesQuery.data ?? [], [localesQuery.data])
  const enabledLocales = useMemo(() => locales.filter((item) => item.enabled), [locales])
  const localeNameMap = useMemo(
    () => new Map(locales.map((item) => [item.localeCode, item.localeName])),
    [locales],
  )

  const appOptions = useMemo(() => {
    const items = [
      { value: 'common', label: t('v2.appCommon') },
      { value: 'portal', label: t('v2.appPortal') },
    ]
    const seen = new Set(items.map((x) => x.value))
    for (const app of appsQuery.data ?? []) {
      if (app.enabled === false || seen.has(app.appCode)) continue
      seen.add(app.appCode)
      items.push({ value: app.appCode, label: `${app.appCode} (${app.appName})` })
    }
    return items
  }, [appsQuery.data, t])

  const filteredLocales = useMemo(() => {
    const kw = localeKeyword.trim().toLowerCase()
    if (!kw) return locales
    return locales.filter(
      (item) =>
        item.localeCode.toLowerCase().includes(kw)
        || item.localeName.toLowerCase().includes(kw)
        || item.nativeName.toLowerCase().includes(kw),
    )
  }, [locales, localeKeyword])

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['tianshu', 'i18n-v2'] })
  }

  const batchUpsertMutation = useMutation({
    mutationFn: (values: BatchEntryFormValues) =>
      i18nV2Api.batchUpsertElement(
        {
          appCode: values.appCode || 'common',
          pageCode: values.pageCode.trim(),
          elementKey: values.elementKey.trim(),
          description: values.description?.trim() ?? '',
          translations: values.translations ?? {},
        },
        scope,
      ),
    onSuccess: async (res) => {
      message.success(t('v2.feedback.batchSaved', { created: res.created, updated: res.updated }))
      setBatchModalOpen(false)
      batchForm.resetFields()
      await invalidateAll()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const updateEntryMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: SingleEntryFormValues }) =>
      i18nV2Api.updateEntry(id, values, scope),
    onSuccess: async () => {
      message.success(t('v2.feedback.entryUpdated'))
      setEditingEntry(null)
      await invalidateAll()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const deleteEntryMutation = useMutation({
    mutationFn: (id: string) => i18nV2Api.deleteEntry(id, scope),
    onSuccess: async () => {
      message.success(t('v2.feedback.entryDeleted'))
      await invalidateAll()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const previewMutation = useMutation({
    mutationFn: () =>
      i18nV2Api.queryRuntimePages({
        pageCodes: previewPageCodes.trim(),
        locale: previewLocale,
        appCode: previewAppCode || undefined,
      }),
    onSuccess: (res) => setPreviewResult(res),
    onError: (err: Error) => message.error(err.message),
  })

  const saveLocaleMutation = useMutation({
    mutationFn: ({ item, values }: { item: I18nLocaleItem | null; values: LocaleFormValues }) =>
      item
        ? i18nV2Api.updateLocale(item.id, values)
        : i18nV2Api.createLocale(values),
    onSuccess: async () => {
      message.success(t('v2.feedback.localeSaved'))
      setLocaleModalOpen(false)
      setEditingLocale(null)
      await invalidateAll()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const deleteLocaleMutation = useMutation({
    mutationFn: (id: string) => i18nV2Api.deleteLocale(id),
    onSuccess: async () => {
      message.success(t('v2.feedback.localeDeleted'))
      await invalidateAll()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const openBatchCreate = () => {
    const initialTranslations: Record<string, string> = {}
    for (const loc of enabledLocales) {
      initialTranslations[loc.localeCode] = ''
    }
    batchForm.setFieldsValue({
      appCode: filters.appCode || 'common',
      pageCode: filters.pageCode || '',
      elementKey: '',
      description: '',
      translations: initialTranslations,
    })
    setBatchModalOpen(true)
  }

  const openEditEntry = (row: I18nEntryItem) => {
    setEditingEntry(row)
    editEntryForm.setFieldsValue({
      appCode: row.appCode,
      pageCode: row.pageCode,
      elementKey: row.elementKey,
      localeCode: row.localeCode,
      textValue: row.textValue,
      description: row.description,
      enabled: row.enabled,
    })
  }

  const openCreateLocale = () => {
    setEditingLocale(null)
    localeForm.setFieldsValue({
      localeCode: '',
      localeName: '',
      nativeName: '',
      isDefault: false,
      enabled: true,
      sortOrder: (locales.length + 1) * 10,
      description: '',
    })
    setLocaleModalOpen(true)
  }

  const openEditLocale = (item: I18nLocaleItem) => {
    setEditingLocale(item)
    localeForm.setFieldsValue({
      localeCode: item.localeCode,
      localeName: item.localeName,
      nativeName: item.nativeName,
      isDefault: item.isDefault,
      enabled: item.enabled,
      sortOrder: item.sortOrder,
      description: item.description,
    })
    setLocaleModalOpen(true)
  }

  const openPreview = (initialCode?: string) => {
    const nextCode = initialCode || filters.pageCode || pageCodesQuery.data?.[0]?.pageCode || 'common'
    setPreviewPageCodes(nextCode)
    setPreviewLocale(filters.localeCode || enabledLocales[0]?.localeCode || 'zh-CN')
    setPreviewAppCode(filters.appCode || '')
    setPreviewResult(null)
    setPreviewOpen(true)
  }

  const entryColumns: readonly WorkspaceTableColumn<I18nEntryItem>[] = [
    {
      title: t('v2.col.pageCode'),
      dataIndex: 'pageCode',
      key: 'pageCode',
      width: 190,
      fieldType: 'text',
      render: (val: string) => (
        <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openPreview(val)}>
          <Typography.Text code>{val}</Typography.Text>
        </Button>
      ),
    },
    {
      title: t('v2.col.elementKey'),
      dataIndex: 'elementKey',
      key: 'elementKey',
      width: 220,
      fieldType: 'text',
      render: (val: string) => <WorkspaceEllipsisText value={val} mono />,
    },
    {
      title: t('v2.col.localeCode'),
      dataIndex: 'localeCode',
      key: 'localeCode',
      width: 140,
      fieldType: 'enum',
      render: (val: string) => (
        <Tag color={val === 'zh-CN' ? 'blue' : val === 'en-US' ? 'purple' : 'cyan'}>
          {localeNameMap.get(val) ? `${localeNameMap.get(val)} (${val})` : val}
        </Tag>
      ),
    },
    {
      title: t('v2.col.textValue'),
      dataIndex: 'textValue',
      key: 'textValue',
      width: 280,
      fieldType: 'text',
      render: (val: string) => <WorkspaceEllipsisText value={val} />,
    },
    {
      title: t('v2.col.appCode'),
      dataIndex: 'appCode',
      key: 'appCode',
      width: 120,
      fieldType: 'enum',
      render: (val: string) => <Tag>{val}</Tag>,
    },
    {
      title: t('common.status'),
      dataIndex: 'enabled',
      key: 'enabled',
      width: 90,
      fieldType: 'enum',
      render: (val: boolean) => (
        <Tag color={val ? 'success' : 'default'}>
          {val ? t('common.enabled') : t('common.disabled')}
        </Tag>
      ),
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 165,
      fieldType: 'datetime',
      render: (val?: string | null) => formatTime(val ?? undefined, locale),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 130,
      isAction: true,
      render: (_, row) => (
        <Space size={4}>
          <Button type="link" size="small" onClick={() => openEditEntry(row)}>
            {t('common.edit')}
          </Button>
          <Popconfirm
            title={t('v2.confirmDeleteEntry')}
            okText={t('common.confirm')}
            cancelText={t('common.cancel')}
            onConfirm={() => deleteEntryMutation.mutate(row.id)}
          >
            <Button type="link" size="small" danger>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const localeColumns: readonly WorkspaceTableColumn<I18nLocaleItem>[] = [
    {
      title: t('v2.locale.code'),
      dataIndex: 'localeCode',
      key: 'localeCode',
      width: 140,
      fieldType: 'text',
      render: (val: string) => <Typography.Text code strong>{val}</Typography.Text>,
    },
    {
      title: t('v2.locale.name'),
      dataIndex: 'localeName',
      key: 'localeName',
      width: 160,
      fieldType: 'text',
    },
    {
      title: t('v2.locale.nativeName'),
      dataIndex: 'nativeName',
      key: 'nativeName',
      width: 180,
      fieldType: 'text',
    },
    {
      title: t('v2.locale.isDefault'),
      dataIndex: 'isDefault',
      key: 'isDefault',
      width: 110,
      fieldType: 'enum',
      render: (val: boolean) => (val ? <Tag color="gold">{t('v2.locale.defaultTag')}</Tag> : <Typography.Text type="secondary">-</Typography.Text>),
    },
    {
      title: t('common.status'),
      dataIndex: 'enabled',
      key: 'enabled',
      width: 100,
      fieldType: 'enum',
      render: (val: boolean) => (
        <Tag color={val ? 'success' : 'default'}>
          {val ? t('common.enabled') : t('common.disabled')}
        </Tag>
      ),
    },
    {
      title: t('v2.locale.sortOrder'),
      dataIndex: 'sortOrder',
      key: 'sortOrder',
      width: 90,
      fieldType: 'number',
    },
    {
      title: t('common.description'),
      dataIndex: 'description',
      key: 'description',
      width: 220,
      fieldType: 'text',
      render: (val: string) => <WorkspaceEllipsisText value={val || undefined} />,
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 140,
      isAction: true,
      render: (_, row) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!superAdmin} onClick={() => openEditLocale(row)}>
            {t('common.edit')}
          </Button>
          <Popconfirm
            title={t('v2.confirmDeleteLocale', { code: row.localeCode })}
            okText={t('common.confirm')}
            cancelText={t('common.cancel')}
            disabled={!superAdmin || row.isDefault}
            onConfirm={() => deleteLocaleMutation.mutate(row.id)}
          >
            <Button type="link" size="small" danger disabled={!superAdmin || row.isDefault}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="tianshu-list-page" data-testid="tianshu-i18n-v2-page">
      {!embedded && <AdminPageHeader title={t('title')} />}
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as 'entries' | 'locales')}
        style={{ height: '100%' }}
        items={[
          {
            key: 'entries',
            label: (
              <Space size={6}>
                <TranslationOutlined />
                <span>{t('v2.tab.entries')}</span>
                <Tag style={{ margin: 0 }}>{entriesQuery.data?.page.total ?? 0}</Tag>
              </Space>
            ),
            children: (
              <WorkspaceList
                ariaLabel={t('v2.tab.entries')}
                preserveTableOnEmpty
                pageState={{ loading: false, empty: false, error: null }}
                filters={
                  <Space wrap>
                    {superAdmin && (
                      <Segmented<EntryScope>
                        value={scope}
                        onChange={(next) => {
                          setScope(next)
                          setPageNo(1)
                        }}
                        options={[
                          { value: 'PLATFORM', label: t('v2.scope.platform') },
                          { value: 'TENANT', label: t('v2.scope.tenant') },
                        ]}
                      />
                    )}
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      style={{ width: 170 }}
                      placeholder={t('v2.filter.appCode')}
                      value={draftAppCode || undefined}
                      onChange={(val) => setDraftAppCode(val ?? '')}
                      options={appOptions}
                    />
                    <Input
                      allowClear
                      style={{ width: 170 }}
                      placeholder={t('v2.filter.pageCode')}
                      value={draftPageCode}
                      onChange={(e) => setDraftPageCode(e.target.value)}
                      onPressEnter={() => {
                        setFilters({
                          appCode: draftAppCode,
                          pageCode: draftPageCode.trim(),
                          elementKey: draftElementKey.trim(),
                          localeCode: draftLocaleCode,
                          keyword: draftKeyword.trim(),
                        })
                        setPageNo(1)
                      }}
                    />
                    <Input
                      allowClear
                      style={{ width: 170 }}
                      placeholder={t('v2.filter.elementKey')}
                      value={draftElementKey}
                      onChange={(e) => setDraftElementKey(e.target.value)}
                    />
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      style={{ width: 150 }}
                      placeholder={t('v2.filter.localeCode')}
                      value={draftLocaleCode || undefined}
                      onChange={(val) => setDraftLocaleCode(val ?? '')}
                      options={locales.map((item) => ({
                        value: item.localeCode,
                        label: `${item.localeName} (${item.localeCode})`,
                      }))}
                    />
                    <Input
                      allowClear
                      style={{ width: 180 }}
                      placeholder={t('v2.filter.keyword')}
                      value={draftKeyword}
                      onChange={(e) => setDraftKeyword(e.target.value)}
                    />
                    <Button
                      type="primary"
                      onClick={() => {
                        setFilters({
                          appCode: draftAppCode,
                          pageCode: draftPageCode.trim(),
                          elementKey: draftElementKey.trim(),
                          localeCode: draftLocaleCode,
                          keyword: draftKeyword.trim(),
                        })
                        setPageNo(1)
                      }}
                    >
                      {t('common.search')}
                    </Button>
                    <Button
                      onClick={() => {
                        setDraftAppCode('')
                        setDraftPageCode('')
                        setDraftElementKey('')
                        setDraftLocaleCode('')
                        setDraftKeyword('')
                        setFilters({ appCode: '', pageCode: '', elementKey: '', localeCode: '', keyword: '' })
                        setPageNo(1)
                      }}
                    >
                      {t('common.reset')}
                    </Button>
                  </Space>
                }
                actions={
                  <Space wrap>
                    <Button icon={<EyeOutlined />} onClick={() => openPreview()}>
                      {t('v2.actions.previewRuntime')}
                    </Button>
                    <Button icon={<ReloadOutlined />} loading={entriesQuery.isFetching} onClick={() => void entriesQuery.refetch()}>
                      {t('common.refresh')}
                    </Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={openBatchCreate}>
                      {t('v2.actions.createElement')}
                    </Button>
                  </Space>
                }
                pagination={{
                  mode: 'page',
                  current: pageNo,
                  pageSize,
                  total: entriesQuery.data?.page.total ?? 0,
                  onChange: (nextPage, nextSize) => {
                    setPageNo(nextPage)
                    setPageSize(nextSize)
                  },
                }}
                table={
                  <WorkspaceTable<I18nEntryItem>
                    rowKey="id"
                    columns={entryColumns}
                    dataSource={entriesQuery.data?.records ?? []}
                    loading={entriesQuery.isFetching}
                    locale={{ emptyText: t('v2.emptyEntries') }}
                  />
                }
              />
            ),
          },
          {
            key: 'locales',
            label: (
              <Space size={6}>
                <GlobalOutlined />
                <span>{t('v2.tab.locales')}</span>
                <Tag style={{ margin: 0 }}>{locales.length}</Tag>
              </Space>
            ),
            children: (
              <WorkspaceList
                ariaLabel={t('v2.tab.locales')}
                preserveTableOnEmpty
                pageState={{ loading: false, empty: false, error: null }}
                filters={
                  <Space wrap>
                    <Input
                      allowClear
                      style={{ width: 240 }}
                      placeholder={t('v2.locale.searchPlaceholder')}
                      value={localeKeyword}
                      onChange={(e) => setLocaleKeyword(e.target.value)}
                    />
                  </Space>
                }
                actions={
                  <Space wrap>
                    <Button icon={<ReloadOutlined />} loading={localesQuery.isFetching} onClick={() => void localesQuery.refetch()}>
                      {t('common.refresh')}
                    </Button>
                    <Button type="primary" icon={<PlusOutlined />} disabled={!superAdmin} onClick={openCreateLocale}>
                      {t('v2.actions.createLocale')}
                    </Button>
                  </Space>
                }
                table={
                  <WorkspaceTable<I18nLocaleItem>
                    rowKey="id"
                    columns={localeColumns}
                    dataSource={filteredLocales}
                    loading={localesQuery.isFetching}
                    locale={{ emptyText: t('common.empty') }}
                  />
                }
              />
            ),
          },
        ]}
      />

      {/* Batch Create Element across all enabled locales */}
      <Modal
        open={batchModalOpen}
        title={t('v2.modal.createElementTitle')}
        width={640}
        destroyOnHidden
        confirmLoading={batchUpsertMutation.isPending}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        onCancel={() => setBatchModalOpen(false)}
        onOk={() => {
          void batchForm.validateFields().then((values) => batchUpsertMutation.mutate(values))
        }}
      >
        <Form form={batchForm} layout="vertical">
          <Form.Item name="appCode" label={t('v2.col.appCode')} rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={appOptions} />
          </Form.Item>
          <Form.Item
            name="pageCode"
            label={t('v2.col.pageCode')}
            rules={[{ required: true, message: t('v2.validation.pageCodeRequired') }]}
          >
            <Input placeholder={t('v2.placeholder.pageCode')} />
          </Form.Item>
          <Form.Item
            name="elementKey"
            label={t('v2.col.elementKey')}
            rules={[{ required: true, message: t('v2.validation.elementKeyRequired') }]}
          >
            <Input placeholder={t('v2.placeholder.elementKey')} />
          </Form.Item>
          <Form.Item name="description" label={t('common.description')}>
            <Input placeholder={t('v2.placeholder.description')} />
          </Form.Item>
          {enabledLocales.map((loc) => (
            <Form.Item
              key={loc.localeCode}
              name={['translations', loc.localeCode]}
              label={`${loc.localeName} (${loc.localeCode})`}
              rules={loc.isDefault ? [{ required: true, message: t('v2.validation.defaultTextRequired') }] : undefined}
            >
              <Input.TextArea rows={2} placeholder={t('v2.placeholder.textValue', { locale: loc.localeCode })} />
            </Form.Item>
          ))}
        </Form>
      </Modal>

      {/* Edit Single Entry Modal */}
      <Modal
        open={Boolean(editingEntry)}
        title={t('v2.modal.editEntryTitle')}
        width={560}
        destroyOnHidden
        confirmLoading={updateEntryMutation.isPending}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        onCancel={() => setEditingEntry(null)}
        onOk={() => {
          if (!editingEntry) return
          void editEntryForm.validateFields().then((values) =>
            updateEntryMutation.mutate({ id: editingEntry.id, values }),
          )
        }}
      >
        <Form form={editEntryForm} layout="vertical">
          <Form.Item name="appCode" label={t('v2.col.appCode')} rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={appOptions} />
          </Form.Item>
          <Form.Item name="pageCode" label={t('v2.col.pageCode')} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="elementKey" label={t('v2.col.elementKey')} rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="localeCode" label={t('v2.col.localeCode')} rules={[{ required: true }]}>
            <Select
              options={locales.map((item) => ({
                value: item.localeCode,
                label: `${item.localeName} (${item.localeCode})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="textValue" label={t('v2.col.textValue')} rules={[{ required: true }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="description" label={t('common.description')}>
            <Input />
          </Form.Item>
          <Form.Item name="enabled" label={t('common.status')} valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      {/* One-Shot Runtime Query Preview Modal */}
      <Modal
        open={previewOpen}
        title={t('v2.modal.previewTitle')}
        width={680}
        footer={null}
        onCancel={() => setPreviewOpen(false)}
      >
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Space wrap>
            <Input
              style={{ width: 260 }}
              placeholder={t('v2.preview.pageCodesPlaceholder')}
              value={previewPageCodes}
              onChange={(e) => setPreviewPageCodes(e.target.value)}
            />
            <Select
              style={{ width: 160 }}
              value={previewLocale}
              onChange={setPreviewLocale}
              options={locales.map((item) => ({
                value: item.localeCode,
                label: `${item.localeName} (${item.localeCode})`,
              }))}
            />
            <Select
              allowClear
              style={{ width: 150 }}
              placeholder={t('v2.filter.appCode')}
              value={previewAppCode || undefined}
              onChange={(val) => setPreviewAppCode(val ?? '')}
              options={appOptions}
            />
            <Button type="primary" loading={previewMutation.isPending} onClick={() => previewMutation.mutate()}>
              {t('v2.preview.runQuery')}
            </Button>
          </Space>
          {previewResult && (
            <pre
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                padding: 12,
                maxHeight: 380,
                overflow: 'auto',
                fontSize: 12,
                margin: 0,
              }}
            >
              {JSON.stringify(previewResult, null, 2)}
            </pre>
          )}
        </Space>
      </Modal>

      {/* Create / Edit Locale Modal */}
      <Modal
        open={localeModalOpen}
        title={editingLocale ? t('v2.modal.editLocaleTitle') : t('v2.modal.createLocaleTitle')}
        width={520}
        destroyOnHidden
        confirmLoading={saveLocaleMutation.isPending}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        onCancel={() => {
          setLocaleModalOpen(false)
          setEditingLocale(null)
        }}
        onOk={() => {
          void localeForm.validateFields().then((values) =>
            saveLocaleMutation.mutate({ item: editingLocale, values }),
          )
        }}
      >
        <Form form={localeForm} layout="vertical">
          <Form.Item
            name="localeCode"
            label={t('v2.locale.code')}
            rules={[{ required: true, message: t('v2.validation.localeCodeRequired') }]}
          >
            <Input disabled={Boolean(editingLocale)} placeholder={t('v2.placeholder.localeCode')} />
          </Form.Item>
          <Form.Item
            name="localeName"
            label={t('v2.locale.name')}
            rules={[{ required: true, message: t('v2.validation.localeNameRequired') }]}
          >
            <Input placeholder={t('v2.placeholder.localeName')} />
          </Form.Item>
          <Form.Item name="nativeName" label={t('v2.locale.nativeName')}>
            <Input placeholder={t('v2.placeholder.nativeName')} />
          </Form.Item>
          <Form.Item name="sortOrder" label={t('v2.locale.sortOrder')}>
            <InputNumber min={0} max={9999} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="isDefault" label={t('v2.locale.isDefault')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="enabled" label={t('common.status')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="description" label={t('common.description')}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
