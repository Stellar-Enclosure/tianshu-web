import {PermissionButton} from '../permissions/access'
import { DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  App,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useState } from 'react'
import { ddcApi, ddcPageApi } from '../api/client'
import { formatAdminError } from '../i18n/errors'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { AdminPageState as PageState } from '../components/page/AdminPageState'
import type { DdcCacheCheckRow } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import AppSelect from '../components/scope/AppSelect'
import BizSelect from '../components/scope/BizSelect'
import EnvSelect from '../components/scope/EnvSelect'
import NamespaceSelect from '../components/scope/NamespaceSelect'
import { type ScopeValue } from '../components/scope/ScopeSelects'
import { usePageState } from '../hooks/usePageState'
import { buildQuery } from '../lib/query'

const emptyScope: ScopeValue = {
  bizCode: '',
  namespaceCode: '',
  env: '',
  appCode: '',
}

const scopeReady = (scope: ScopeValue): boolean =>
  scope.bizCode.trim() !== ''
  && scope.env.trim() !== ''
  && scope.appCode.trim() !== ''

export default function CachePage() {
  const { t } = usePageMessages('tianshu.cache')
  const { embedded } = useEmbeddedWorkbench()
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const pageState = usePageState()
  const [draft, setDraft] = useState<ScopeValue>({ ...emptyScope })
  const [submitted, setSubmitted] = useState<ScopeValue | null>(null)

  const checkQuery = useQuery({
    enabled: submitted !== null,
    queryKey: ['tianshu', 'cache-check', submitted, pageState.page],
    queryFn: ({ signal }) => ddcPageApi<DdcCacheCheckRow>(
      `/api/v1/tianshu/cache/check/page?${buildQuery({
        bizCode: submitted!.bizCode,
        env: submitted!.env,
        appCode: submitted!.appCode,
        pageNo: pageState.page.pageNo,
        pageSize: pageState.page.pageSize,
      })}`,
      { signal },
    ),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

  const rebuildMutation = useMutation({
    mutationFn: (scope: ScopeValue) => ddcApi<number>(
      `/api/v1/tianshu/cache/rebuild?${buildQuery({
        bizCode: scope.bizCode,
        env: scope.env,
        appCode: scope.appCode,
      })}`,
      { method: 'POST' },
    ),
    onSuccess: async (count) => {
      message.success(t('feedback.rebuilt', { count: count ?? 0 }))
      await queryClient.invalidateQueries({ queryKey: ['tianshu', 'cache-check'] })
    },
    onError: (error) => message.error(
      formatAdminError(error, t),
    ),
  })

  const check = () => {
    const next = { ...draft }
    if (!scopeReady(next)) {
      message.warning(t('validation.scopeRequired'))
      return
    }
    setSubmitted(next)
    pageState.resetPage()
  }

  const confirmRebuild = () => {
    const scope = submitted ?? draft
    if (!scopeReady(scope)) {
      message.warning(t('validation.checkScope'))
      return
    }
    modal.confirm({
      title: t('confirm.rebuild'),
      okText: t('actions.rebuild'),
      okButtonProps: { danger: true },
      onOk: () => rebuildMutation.mutateAsync(scope),
    })
  }

  const rows = checkQuery.data?.records ?? []
  const matched = rows.filter((row) => row.matched).length
  const mismatched = rows.length - matched

  const columns: readonly WorkspaceTableColumn<DdcCacheCheckRow>[] = [
    {
      title: t('fields.resourceName'),
      dataIndex: 'resourceName',
      key: 'resourceName',
      fieldType: 'text',
      render: (value: string) => (
        <Typography.Text code>{value}</Typography.Text>
      ),
    },
    {
      title: t('fields.matched'),
      dataIndex: 'matched',
      key: 'matched',
      fieldType: 'enum',
      filterOptions: [
        { label: t('status.matched'), value: true },
        { label: t('status.mismatched'), value: false },
      ],
      render: (value: boolean) => (
        <Tag color={value ? 'green' : 'red'}>{value ? t('status.matched') : t('status.mismatched')}</Tag>
      ),
    },
    { title: t('fields.databaseVersion'), dataIndex: 'databaseVersion', key: 'databaseVersion', fieldType: 'number' },
    { title: t('fields.redisVersion'), dataIndex: 'redisVersion', key: 'redisVersion', fieldType: 'number' },
    {
      title: t('fields.databaseValue'),
      dataIndex: 'databaseValue',
      key: 'databaseValue',
      fieldType: 'text',
      render: (value?: string) => (
        <Typography.Text code ellipsis style={{ maxWidth: 240 }}>
          {value ?? '—'}
        </Typography.Text>
      ),
    },
    {
      title: t('fields.redisValue'),
      dataIndex: 'redisValue',
      key: 'redisValue',
      fieldType: 'text',
      render: (value?: string) => (
        <Typography.Text code ellipsis style={{ maxWidth: 240 }}>
          {value ?? '—'}
        </Typography.Text>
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
              label: t('scope.bizLabel'),
              control: (
                <BizSelect
                  value={draft.bizCode}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.bizLabel')}
                  onChange={(bizCode) => setDraft({ ...draft, bizCode, namespaceCode: '', env: '', appCode: '' })}
                />
              ),
            },
            {
              key: 'namespaceCode',
              label: t('scope.namespaceLabel'),
              control: (
                <NamespaceSelect
                  value={draft.namespaceCode}
                  bizCode={draft.bizCode}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.namespaceLabel')}
                  onChange={(namespaceCode) => setDraft({ ...draft, namespaceCode, env: '', appCode: '' })}
                />
              ),
            },
            {
              key: 'env',
              label: t('scope.envLabel'),
              control: (
                <EnvSelect
                  value={draft.env}
                  bizCode={draft.bizCode}
                  namespaceCode={draft.namespaceCode}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.envLabel')}
                  onChange={(env) => setDraft({ ...draft, env, appCode: '' })}
                />
              ),
            },
            {
              key: 'appCode',
              label: t('scope.appLabel'),
              control: (
                <AppSelect
                  value={draft.appCode}
                  bizCode={draft.bizCode}
                  namespaceCode={draft.namespaceCode}
                  env={draft.env}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.appLabel')}
                  onChange={(appCode) => setDraft({ ...draft, appCode })}
                />
              ),
            },
          ],
          onSearch: check,
          loading: checkQuery.isFetching,
          searchLabel: t('actions.check'),
        }}
        actions={(
          <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
            <PermissionButton resourceKey="tianshu.button.CachePage.cache"
              danger
              loading={rebuildMutation.isPending}
              onClick={confirmRebuild}
            >
              {t('actions.rebuild')}
            </PermissionButton>
            {submitted !== null && (
              <Space size="small">
                <Tag color="green">
                  <Space size={4}>
                    <span>{t('stats.matched')}</span>
                    <strong>{matched}</strong>
                  </Space>
                </Tag>
                <Tag color={mismatched > 0 ? 'red' : 'default'}>
                  <Space size={4}>
                    <span>{t('stats.mismatched')}</span>
                    <strong>{mismatched}</strong>
                  </Space>
                </Tag>
              </Space>
            )}
          </Space>
        )}
        pageState={{ loading: false, error: undefined, empty: false }}
        table={submitted === null ? (
          <WorkspaceTable<DdcCacheCheckRow>
            rowKey={(row) => row.resourceName}
            columns={columns}
            dataSource={[]}
            locale={{ emptyText: t('empty.selectScope') }}
          />
        ) : (
          <PageState
            loading={checkQuery.isPending}
            error={checkQuery.error}
            empty={false}
            onRetry={() => { void checkQuery.refetch() }}
          >
            <WorkspaceTable<DdcCacheCheckRow>
              rowKey={(row) => row.resourceName}
              columns={columns}
              dataSource={rows}
              loading={checkQuery.isFetching}
              locale={{ emptyText: t('common.empty') }}
            />
          </PageState>
        )}
        pagination={{
          mode: 'page',
          current: checkQuery.data?.page.pageNo ?? pageState.page.pageNo,
          pageSize: checkQuery.data?.page.pageSize ?? pageState.page.pageSize,
          total: submitted !== null ? (checkQuery.data?.page.total ?? 0) : 0,
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: pageState.onTableChange,
        }}
        footer={submitted !== null && checkQuery.data ? t('common.total', { total: checkQuery.data.page.total }) : undefined}
      />
    </div>
  )
}
