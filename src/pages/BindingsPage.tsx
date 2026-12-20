import {useDdcWritable} from '../permissions/FieldCatalog'
import {PermissionButton, useDdcPermission} from '../permissions/access'
import { DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  App,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Typography,
} from 'antd'
import { useState } from 'react'
import { ddcApi, ddcPageApi } from '../api/client'
import { formatAdminError } from '../i18n/errors'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { AdminPageState as PageState } from '../components/page/AdminPageState'
import type {
  DdcNamespaceEnvAppBinding,
  DdcNamespaceEnvAppBindingRequest,
} from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import { usePageState } from '../hooks/usePageState'
import { buildQuery } from '../lib/query'

type BindingFilter = {
  bizCode: string
  namespaceCode: string
  env: string
  appCode: string
}

const emptyFilter: BindingFilter = {
  bizCode: '',
  namespaceCode: '',
  env: '',
  appCode: '',
}

export default function BindingsPage() {
  const { t } = usePageMessages('tianshu.bindings')
  const { embedded } = useEmbeddedWorkbench()
  const fieldsWritable = useDdcWritable('DdcNamespaceEnvAppBindingRequest')
  const mayMutate = useDdcPermission('tianshu.button.BindingsPage.write') && fieldsWritable
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const pageState = usePageState()
  const [draft, setDraft] = useState<BindingFilter>({ ...emptyFilter })
  const [submitted, setSubmitted] = useState<BindingFilter>({ ...emptyFilter })
  const [editing, setEditing] = useState<DdcNamespaceEnvAppBinding | null>(null)
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm<DdcNamespaceEnvAppBindingRequest>()

  const queryString = buildQuery({
    ...submitted,
    pageNo: pageState.page.pageNo,
    pageSize: pageState.page.pageSize,
  })
  const query = useQuery({
    queryKey: ['tianshu', 'bindings', submitted, pageState.page],
    queryFn: ({ signal }) => ddcPageApi<DdcNamespaceEnvAppBinding>(
      `/api/v1/tianshu/namespace-env-app-bindings/page?${queryString}`,
      { signal },
    ),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

  const queryKey = ['tianshu', 'bindings']
  const invalidate = async () => queryClient.invalidateQueries({ queryKey })

  const saveMutation = useMutation({
    mutationFn: ({ id, values }: {
      id?: string
      values: DdcNamespaceEnvAppBindingRequest
    }) => id
      ? ddcApi<DdcNamespaceEnvAppBinding>(
        `/api/v1/tianshu/namespace-env-app-bindings/${encodeURIComponent(id)}`,
        { method: 'PUT', body: values },
      )
      : ddcApi<DdcNamespaceEnvAppBinding>(
        '/api/v1/tianshu/namespace-env-app-bindings',
        { method: 'POST', body: values },
      ),
    onSuccess: async () => {
      setOpen(false)
      setEditing(null)
      await invalidate()
      message.success(t('feedback.saved'))
    },
    onError: (error) => message.error(
      formatAdminError(error, t),
    ),
  })

  const removeMutation = useMutation({
    mutationFn: (item: DdcNamespaceEnvAppBinding) => ddcApi<void>(
      `/api/v1/tianshu/namespace-env-app-bindings/${encodeURIComponent(item.id)}`,
      { method: 'DELETE' },
    ),
    onSuccess: async () => {
      if ((query.data?.records.length ?? 0) === 1 && pageState.page.pageNo > 1) {
        pageState.onTableChange(pageState.page.pageNo - 1, pageState.page.pageSize)
      }
      await invalidate()
      message.success(t('feedback.deleted'))
    },
    onError: (error) => message.error(
      formatAdminError(error, t),
    ),
  })

  const applyFilter = () => {
    setSubmitted({
      bizCode: draft.bizCode.trim(),
      namespaceCode: draft.namespaceCode.trim(),
      env: draft.env.trim(),
      appCode: draft.appCode.trim(),
    })
    pageState.resetPage()
  }

  const resetFilter = () => {
    setDraft({ ...emptyFilter })
    setSubmitted({ ...emptyFilter })
    pageState.resetPage()
  }

  const openCreate = () => {
    setEditing(null)
    form.resetFields()
    form.setFieldValue('enabled', true)
    setOpen(true)
  }

  const openEdit = (item: DdcNamespaceEnvAppBinding) => {
    setEditing(item)
    form.setFieldsValue({
      bizCode: item.bizCode,
      namespaceCode: item.namespaceCode,
      env: item.env,
      appCode: item.appCode,
      enabled: item.enabled,
    })
    setOpen(true)
  }

  const save = async () => {
    try {
      const values = await form.validateFields()
      saveMutation.mutate({ id: editing?.id, values })
    } catch {
      return
    }
  }

  const columns: readonly WorkspaceTableColumn<DdcNamespaceEnvAppBinding>[] = [
    { title: t('fields.bizCode'), dataIndex: 'bizCode', key: 'bizCode', fieldType: 'text', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: t('fields.namespace'), dataIndex: 'namespaceCode', key: 'namespaceCode', fieldType: 'text', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: t('fields.env'), dataIndex: 'env', key: 'env', fieldType: 'text' },
    { title: t('fields.app'), dataIndex: 'appCode', key: 'appCode', fieldType: 'text', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: t('fields.appName'), dataIndex: 'appName', key: 'appName', fieldType: 'text' },
    {
      title: t('common.enabled'),
      dataIndex: 'enabled',
      key: 'enabled',
      fieldType: 'enum',
      filterOptions: [
        { label: t('common.enabled'), value: true },
        { label: t('common.disabled'), value: false },
      ],
      render: (enabled: boolean) => <Switch checked={enabled} disabled />,
    },
    {
      title: t('common.actions'),
      key: 'actions',
      isAction: true,
      render: (_value: unknown, item: DdcNamespaceEnvAppBinding) => (
        <Space>
          <PermissionButton resourceKey="tianshu.button.BindingsPage.write" size="small" onClick={() => openEdit(item)}>{t('common.edit')}</PermissionButton>
          <Popconfirm disabled={!mayMutate}
            title={t('confirm.delete', { namespaceCode: item.namespaceCode, env: item.env, appCode: item.appCode })}
            onConfirm={() => removeMutation.mutate(item)}
          >
            <PermissionButton resourceKey="tianshu.button.BindingsPage.write" size="small" danger loading={removeMutation.isPending && removeMutation.variables?.id === item.id}>
              {t('common.delete')}
            </PermissionButton>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="tianshu-list-page">
      {!embedded && (
        <AdminPageHeader
          title={t('title')}
          description={t('description')}
        />
      )}
      <WorkspaceList
        ariaLabel={t('title')}
        preserveTableOnEmpty
        search={{
          fields: [
            {
              key: 'bizCode',
              label: t('fields.bizCode'),
              control: (
                <Input
                  aria-label={t('fields.bizCode')}
                  placeholder={t('common.inputPlaceholder')}
                  value={draft.bizCode}
                  onChange={(event) => setDraft({ ...draft, bizCode: event.target.value })}
                />
              ),
            },
            {
              key: 'namespaceCode',
              label: t('fields.namespaceCode'),
              control: (
                <Input
                  aria-label={t('fields.namespaceCode')}
                  placeholder={t('common.inputPlaceholder')}
                  value={draft.namespaceCode}
                  onChange={(event) => setDraft({ ...draft, namespaceCode: event.target.value })}
                />
              ),
            },
            {
              key: 'env',
              label: t('fields.env'),
              control: (
                <Input
                  aria-label={t('fields.env')}
                  placeholder={t('common.inputPlaceholder')}
                  value={draft.env}
                  onChange={(event) => setDraft({ ...draft, env: event.target.value })}
                />
              ),
            },
            {
              key: 'appCode',
              label: t('fields.appCode'),
              control: (
                <Input
                  aria-label={t('fields.appCode')}
                  placeholder={t('common.inputPlaceholder')}
                  value={draft.appCode}
                  onChange={(event) => setDraft({ ...draft, appCode: event.target.value })}
                />
              ),
            },
          ],
          onSearch: applyFilter,
          onReset: resetFilter,
          loading: query.isFetching,
          searchLabel: t('common.search'),
          resetLabel: t('common.reset'),
        }}
        actions={(
          <PermissionButton resourceKey="tianshu.button.BindingsPage.write" type="primary" onClick={openCreate}>
            {t('actions.create')}
          </PermissionButton>
        )}
        pageState={{ loading: false, error: undefined, empty: false }}
        table={(
          <PageState
            loading={query.isPending}
            error={query.error}
            empty={false}
            onRetry={() => { void query.refetch() }}
          >
            <WorkspaceTable<DdcNamespaceEnvAppBinding>
              rowKey={(row) => row.id}
              loading={query.isFetching}
              dataSource={query.data?.records ?? []}
              columns={columns}
              locale={{ emptyText: t('common.empty') }}
            />
          </PageState>
        )}
        pagination={{
          mode: 'page',
          current: query.data?.page.pageNo ?? pageState.page.pageNo,
          pageSize: query.data?.page.pageSize ?? pageState.page.pageSize,
          total: query.data?.page.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: pageState.onTableChange,
        }}
        footer={query.data ? t('common.total', { total: query.data.page.total }) : undefined}
      />
      <Modal
        open={open}
        title={editing ? t('dialog.edit') : t('dialog.create')}
        onCancel={() => { setOpen(false); setEditing(null) }}
        onOk={() => { if (mayMutate) void save() }}
        okButtonProps={{disabled: !mayMutate}}
        okText={t('common.save')}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
      >
        <Form<DdcNamespaceEnvAppBindingRequest> disabled={!mayMutate}
          form={form}
          layout="vertical"
          initialValues={{ enabled: true }}
        >
          <Form.Item name="bizCode" label={t('fields.bizCode')} rules={[{ required: true }]}>
            <Input disabled={Boolean(editing)} />
          </Form.Item>
          <Form.Item name="namespaceCode" label={t('fields.namespaceCode')} rules={[{ required: true }]}>
            <Input disabled={Boolean(editing)} />
          </Form.Item>
          <Form.Item name="env" label={t('fields.env')} rules={[{ required: true }]}>
            <Input disabled={Boolean(editing)} />
          </Form.Item>
          <Form.Item name="appCode" label={t('fields.appCode')} rules={[{ required: true }]}>
            <Input disabled={Boolean(editing)} />
          </Form.Item>
          <Form.Item name="enabled" label={t('common.enabled')} valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
