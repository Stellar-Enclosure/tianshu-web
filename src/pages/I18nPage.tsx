import {
  EyeOutlined,
  GlobalOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import {
  DEFAULT_WORKSPACE_PAGE_SIZE,
  DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
  WorkspaceEllipsisText,
  WorkspaceList,
  WorkspaceSearchField,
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
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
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

const PLATFORM_SCOPE = 'PLATFORM' as const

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
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)

  // Locale manager modal state
  const [localeManagerOpen, setLocaleManagerOpen] = useState(false)
  const [localeKeyword, setLocaleKeyword] = useState('')

  // Modals
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<I18nEntryItem | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewPageCodes, setPreviewPageCodes] = useState('common')
  const [previewLocale, setPreviewLocale] = useState('zh-CN')
  const [previewAppCode, setPreviewAppCode] = useState<string>('')
  const [previewResult, setPreviewResult] = useState<I18nRuntimePagesResult | null>(null)

  const [localeFormOpen, setLocaleFormOpen] = useState(false)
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
    queryKey: ['tianshu', 'i18n-v2', 'page-codes'],
    queryFn: ({ signal }) => i18nV2Api.listPageCodes({ scope: PLATFORM_SCOPE }, signal),
    staleTime: 10_000,
  })

  const entriesQuery = useQuery({
    queryKey: ['tianshu', 'i18n-v2', 'entries', filters, pageNo, pageSize],
    queryFn: ({ signal }) => i18nV2Api.pageEntries(
      {
        scope: PLATFORM_SCOPE,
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
    for (const summary of pageCodesQuery.data ?? []) {
      if (!summary.appCode || seen.has(summary.appCode)) continue
      seen.add(summary.appCode)
      items.push({ value: summary.appCode, label: summary.appCode })
    }
    return items
  }, [appsQuery.data, pageCodesQuery.data, t])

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
        PLATFORM_SCOPE,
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
      i18nV2Api.updateEntry(id, values, PLATFORM_SCOPE),
    onSuccess: async () => {
      message.success(t('v2.feedback.entryUpdated'))
      setEditingEntry(null)
      await invalidateAll()
    },
    onError: (err: Error) => message.error(err.message),
  })

  const deleteEntryMutation = useMutation({
    mutationFn: (id: string) => i18nV2Api.deleteEntry(id, PLATFORM_SCOPE),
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
      setLocaleFormOpen(false)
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

  const applySearch = () => {
    setFilters({
      appCode: draftAppCode,
      pageCode: draftPageCode.trim(),
      elementKey: draftElementKey.trim(),
      localeCode: draftLocaleCode,
      keyword: draftKeyword.trim(),
    })
    setPageNo(1)
  }

  const resetSearch = () => {
    setDraftAppCode('')
    setDraftPageCode('')
    setDraftElementKey('')
    setDraftLocaleCode('')
    setDraftKeyword('')
    setFilters({ appCode: '', pageCode: '', elementKey: '', localeCode: '', keyword: '' })
    setPageNo(1)
  }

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
    setLocaleFormOpen(true)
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
    setLocaleFormOpen(true)
  }

  const openPreview = (initialCode?: string, initialApp?: string) => {
    const nextCode = initialCode || filters.pageCode || pageCodesQuery.data?.[0]?.pageCode || 'common'
    setPreviewPageCodes(nextCode)
    setPreviewLocale(filters.localeCode || enabledLocales[0]?.localeCode || 'zh-CN')
    setPreviewAppCode(initialApp ?? filters.appCode ?? '')
    setPreviewResult(null)
    setPreviewOpen(true)
  }

  const entryColumns: readonly WorkspaceTableColumn<I18nEntryItem>[] = [
    {
      title: t('v2.col.appCode'),
      dataIndex: 'appCode',
      key: 'appCode',
      width: 120,
      fieldType: 'enum',
      render: (val: string) => <Tag>{val}</Tag>,
    },
    {
      title: t('v2.col.pageCode'),
      dataIndex: 'pageCode',
      key: 'pageCode',
      width: 200,
      fieldType: 'text',
      render: (val: string, row: I18nEntryItem) => (
        <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openPreview(val, row.appCode)}>
          <Typography.Text code>{val}</Typography.Text>
        </Button>
      ),
    },
    {
      title: t('v2.col.elementKey'),
      dataIndex: 'elementKey',
      key: 'elementKey',
      width: 240,
      fieldType: 'text',
      render: (val: string) => <WorkspaceEllipsisText value={val} mono />,
    },
    {
      title: t('v2.col.localeCode'),
      dataIndex: 'localeCode',
      key: 'localeCode',
      width: 145,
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
      width: 300,
      fieldType: 'text',
      render: (val: string) => <WorkspaceEllipsisText value={val} />,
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

  const localeModalColumns: ColumnsType<I18nLocaleItem> = [
    {
      title: t('v2.locale.code'),
      dataIndex: 'localeCode',
      key: 'localeCode',
      width: 120,
      render: (val: string) => <Typography.Text code strong>{val}</Typography.Text>,
    },
    {
      title: t('v2.locale.name'),
      dataIndex: 'localeName',
      key: 'localeName',
      width: 130,
    },
    {
      title: t('v2.locale.nativeName'),
      dataIndex: 'nativeName',
      key: 'nativeName',
      width: 140,
    },
    {
      title: t('v2.locale.isDefault'),
      dataIndex: 'isDefault',
      key: 'isDefault',
      width: 90,
      render: (val: boolean) => (val ? <Tag color="gold">{t('v2.locale.defaultTag')}</Tag> : <Typography.Text type="secondary">{t('common.no')}</Typography.Text>),
    },
    {
      title: t('common.status'),
      dataIndex: 'enabled',
      key: 'enabled',
      width: 85,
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
      width: 75,
    },
    {
      title: t('common.description'),
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (val: string) => val || '-',
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 120,
      fixed: 'right',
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
      <WorkspaceList
        ariaLabel={t('title')}
        preserveTableOnEmpty
        pageState={{ loading: false, empty: false, error: null }}
        search={{
          defaultVisibleCount: 5,
          loading: entriesQuery.isFetching,
          searchLabel: t('common.search'),
          resetLabel: t('common.reset'),
          onSearch: applySearch,
          onReset: resetSearch,
          fields: [
            {
              key: 'appCode',
              label: t('v2.col.appCode'),
              control: (
                <Select
                  aria-label={t('v2.col.appCode')}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  style={{ width: '100%' }}
                  placeholder={t('common.selectPlaceholder')}
                  value={draftAppCode || undefined}
                  onChange={(val) => setDraftAppCode(val ?? '')}
                  options={appOptions}
                />
              ),
            },
            {
              key: 'pageCode',
              label: t('v2.col.pageCode'),
              control: (
                <Input
                  aria-label={t('v2.col.pageCode')}
                  allowClear
                  placeholder={t('common.inputPlaceholder')}
                  value={draftPageCode}
                  onChange={(e) => setDraftPageCode(e.target.value)}
                />
              ),
            },
            {
              key: 'elementKey',
              label: t('v2.col.elementKey'),
              control: (
                <Input
                  aria-label={t('v2.col.elementKey')}
                  allowClear
                  placeholder={t('common.inputPlaceholder')}
                  value={draftElementKey}
                  onChange={(e) => setDraftElementKey(e.target.value)}
                />
              ),
            },
            {
              key: 'localeCode',
              label: t('v2.col.localeCode'),
              control: (
                <Select
                  aria-label={t('v2.col.localeCode')}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  style={{ width: '100%' }}
                  placeholder={t('common.selectPlaceholder')}
                  value={draftLocaleCode || undefined}
                  onChange={(val) => setDraftLocaleCode(val ?? '')}
                  options={locales.map((item) => ({
                    value: item.localeCode,
                    label: `${item.localeName} (${item.localeCode})`,
                  }))}
                />
              ),
            },
            {
              key: 'keyword',
              label: t('common.keyword'),
              control: (
                <Input
                  aria-label={t('common.keyword')}
                  allowClear
                  placeholder={t('common.inputPlaceholder')}
                  value={draftKeyword}
                  onChange={(e) => setDraftKeyword(e.target.value)}
                />
              ),
            },
          ],
        }}
        actions={
          <Space wrap>
            <Button
              icon={<GlobalOutlined />}
              data-testid="btn-manage-locales"
              onClick={() => setLocaleManagerOpen(true)}
            >
              {t('v2.actions.manageLocales')}
            </Button>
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
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: (nextPage, nextSize) => {
            setPageNo(nextSize === pageSize ? nextPage : 1)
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

      {/* Locale Management Modal */}
      <Modal
        open={localeManagerOpen}
        title={t('v2.modal.manageLocalesTitle')}
        width={940}
        footer={null}
        onCancel={() => setLocaleManagerOpen(false)}
      >
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <WorkspaceSearchField label={t('common.keyword')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('common.keyword')}
                allowClear
                style={{ width: 260 }}
                placeholder={t('v2.locale.searchPlaceholder')}
                value={localeKeyword}
                onChange={(e) => setLocaleKeyword(e.target.value)}
              />
            </WorkspaceSearchField>
            <Space>
              <Button icon={<ReloadOutlined />} loading={localesQuery.isFetching} onClick={() => void localesQuery.refetch()}>
                {t('common.refresh')}
              </Button>
              <Button type="primary" icon={<PlusOutlined />} disabled={!superAdmin} onClick={openCreateLocale}>
                {t('v2.actions.createLocale')}
              </Button>
            </Space>
          </div>
          <Table<I18nLocaleItem>
            rowKey="id"
            size="small"
            columns={localeModalColumns}
            dataSource={filteredLocales}
            loading={localesQuery.isFetching}
            pagination={false}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: t('common.empty') }}
          />
        </Space>
      </Modal>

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
        open={localeFormOpen}
        title={editingLocale ? t('v2.modal.editLocaleTitle') : t('v2.modal.createLocaleTitle')}
        width={520}
        destroyOnHidden
        confirmLoading={saveLocaleMutation.isPending}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        onCancel={() => {
          setLocaleFormOpen(false)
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
