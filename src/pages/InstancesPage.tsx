import { useQuery } from '@tanstack/react-query'
import { DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceSearchBar, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { Alert, Button, Space, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { ddcPageApi } from '../api/client'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { AdminPageState as PageState } from '../components/page/AdminPageState'
import type { DdcWorkloadObservation, DdcWorkloadObservationStatus } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import AppSelect from '../components/scope/AppSelect'
import BizSelect from '../components/scope/BizSelect'
import EnvSelect from '../components/scope/EnvSelect'
import NamespaceSelect from '../components/scope/NamespaceSelect'
import { type ScopeValue } from '../components/scope/ScopeSelects'
import { usePageState } from '../hooks/usePageState'
import { buildQuery, formatTime } from '../lib/query'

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

const observationStatus = (row: DdcWorkloadObservation, now: number): DdcWorkloadObservationStatus => {
  if (row.status !== 'FRESH') return row.status ?? 'UNKNOWN'
  const expiry = Date.parse(row.validUntil ?? '')
  if (!Number.isFinite(expiry)) return 'UNKNOWN'
  return expiry > now ? 'FRESH' : 'STALE'
}

export default function InstancesPage() {
  const { t, locale } = usePageMessages('tianshu.instances')
  const { embedded } = useEmbeddedWorkbench()
  const pageState = usePageState()
  const [draft, setDraft] = useState<ScopeValue>({ ...emptyScope })
  const [submitted, setSubmitted] = useState<ScopeValue | null>(null)
  const [scopeError, setScopeError] = useState(false)
  const [lastExpiry, setLastExpiry] = useState(() => Date.now())

  const instancesQuery = useQuery({
    enabled: submitted !== null,
    queryKey: ['tianshu', 'instances', submitted, pageState.page],
    queryFn: ({ signal }) => ddcPageApi<DdcWorkloadObservation>(
      `/api/v1/tianshu/instances/page?${buildQuery({
        bizCode: submitted!.bizCode,
        env: submitted!.env,
        appCode: submitted!.appCode,
        pageNo: pageState.page.pageNo,
        pageSize: pageState.page.pageSize,
      })}`,
      { signal },
    ),
    staleTime: 0,
  })

  const observations = instancesQuery.data?.records
  const observedClock = Math.max(lastExpiry, instancesQuery.dataUpdatedAt)
  useEffect(() => {
    const nextExpiry = Math.min(...(observations ?? [])
      .filter((row) => row.status === 'FRESH')
      .map((row) => Date.parse(row.validUntil ?? ''))
      .filter((expiry) => Number.isFinite(expiry) && expiry > observedClock))
    if (!Number.isFinite(nextExpiry)) return
    const delay = Math.min(2_147_483_647, Math.max(0, nextExpiry - Date.now()))
    const timer = window.setTimeout(() => setLastExpiry(Date.now()), delay)
    return () => window.clearTimeout(timer)
  }, [observations, observedClock])

  const applyFilter = () => {
    const next = { ...draft }
    if (!scopeReady(next)) {
      setScopeError(true)
      return
    }
    setScopeError(false)
    setSubmitted(next)
    pageState.resetPage()
  }

  const resetFilter = () => {
    setDraft({ ...emptyScope })
    setSubmitted(null)
    setScopeError(false)
    pageState.resetPage()
  }

  const rows = observations ?? []
  const columns: readonly WorkspaceTableColumn<DdcWorkloadObservation>[] = [
    {
      title: t('fields.target'),
      dataIndex: 'targetBindingId',
      key: 'targetBindingId',
      fieldType: 'text',
      render: (value: string) => <Typography.Text code copyable={{ text: value }}>{value}</Typography.Text>,
    },
    {
      title: t('fields.location'),
      key: 'location',
      fieldType: 'text',
      sortValue: (row) => `${row.clusterId} / ${row.k8sNamespace}`,
      filterValue: (row) => `${row.clusterId} / ${row.k8sNamespace}`,
      render: (_: unknown, row) => `${row.clusterId} / ${row.k8sNamespace}`,
    },
    {
      title: t('common.status'),
      key: 'status',
      fieldType: 'enum',
      sortValue: (row) => observationStatus(row, observedClock),
      filterValue: (row) => observationStatus(row, observedClock),
      filterOptions: (['FRESH', 'STALE', 'UNKNOWN'] as const).map((status) => ({
        label: t(`status.${status}`),
        value: status,
      })),
      render: (_: unknown, row) => {
        const status = observationStatus(row, observedClock)
        return (
          <Space orientation="vertical" size={0}>
            <Tag color={status === 'FRESH' ? 'blue' : 'default'}>{t(`status.${status}`)}</Tag>
            {row.reasonCode && <Typography.Text type="secondary" code>{row.reasonCode}</Typography.Text>}
          </Space>
        )
      },
    },
    {
      title: t('fields.desiredReplicas'),
      key: 'desiredReplicas',
      fieldType: 'number',
      sortValue: (row) => (observationStatus(row, observedClock) === 'FRESH' ? row.desiredReplicas : null),
      filterValue: (row) => (observationStatus(row, observedClock) === 'FRESH' ? row.desiredReplicas : null),
      render: (_: unknown, row) => observationStatus(row, observedClock) === 'FRESH'
        ? row.desiredReplicas ?? '—'
        : '—',
    },
    {
      title: t('fields.pods'),
      key: 'pods',
      fieldType: 'text',
      filterValue: (row) => (row.pods ?? []).map((pod) => pod.podName),
      render: (_: unknown, row) => {
        if (observationStatus(row, observedClock) !== 'FRESH' || !row.pods?.length) return '—'
        return (
          <Space orientation="vertical" size={2}>
            {row.pods.map((pod) => (
              <Space key={pod.podUid}>
                <Typography.Text code>{pod.podName}</Typography.Text>
                <Tag color={pod.ready ? 'green' : 'orange'}>{t(pod.ready ? 'pod.ready' : 'pod.notReady')}</Tag>
              </Space>
            ))}
          </Space>
        )
      },
    },
    {
      title: t('fields.observedAt'),
      dataIndex: 'observedAt',
      key: 'observedAt',
      fieldType: 'datetime',
      render: (value?: string | null) => formatTime(value, locale),
    },
    {
      title: t('fields.validUntil'),
      dataIndex: 'validUntil',
      key: 'validUntil',
      fieldType: 'datetime',
      render: (value?: string | null) => formatTime(value, locale),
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
        filters={(
          <>
            <WorkspaceSearchBar
              fields={[
                {
                  key: 'bizCode',
                  label: t('scope.bizLabel'),
                  control: (
                    <BizSelect
                      value={draft.bizCode}
                      placeholder={t('common.selectPlaceholder')}
                      ariaLabel={t('scope.bizLabel')}
                      onChange={(bizCode) => {
                        setScopeError(false)
                        setDraft({ ...draft, bizCode, namespaceCode: '', env: '', appCode: '' })
                      }}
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
                      onChange={(namespaceCode) => {
                        setScopeError(false)
                        setDraft({ ...draft, namespaceCode, env: '', appCode: '' })
                      }}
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
                      onChange={(env) => {
                        setScopeError(false)
                        setDraft({ ...draft, env, appCode: '' })
                      }}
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
                      onChange={(appCode) => {
                        setScopeError(false)
                        setDraft({ ...draft, appCode })
                      }}
                    />
                  ),
                },
              ]}
              onSearch={applyFilter}
              onReset={resetFilter}
              searchLabel={t('common.search')}
              resetLabel={t('common.reset')}
            />
            {scopeError && (
              <Alert
                className="section-row"
                type="warning"
                showIcon
                message={t('validation.scopeRequired')}
              />
            )}
          </>
        )}
        actions={(
          <Button disabled={submitted === null} loading={instancesQuery.isFetching} onClick={() => { void instancesQuery.refetch() }}>
            {t('actions.refreshPage')}
          </Button>
        )}
        pageState={{ loading: false, error: undefined, empty: false }}
        table={submitted === null ? (
          <WorkspaceTable<DdcWorkloadObservation>
            rowKey="targetBindingId"
            columns={columns}
            dataSource={[]}
            locale={{ emptyText: t('empty.selectScope') }}
          />
        ) : (
          <PageState
            loading={instancesQuery.isPending && !instancesQuery.error}
            error={instancesQuery.error}
            empty={false}
            emptyDescription={t('empty.instances')}
            showPartial={instancesQuery.data !== undefined}
            onRetry={() => { void instancesQuery.refetch() }}
          >
            <WorkspaceTable<DdcWorkloadObservation>
              rowKey="targetBindingId"
              columns={columns}
              dataSource={rows}
              loading={instancesQuery.isFetching}
              locale={{ emptyText: t('empty.instances') }}
            />
          </PageState>
        )}
        pagination={{
          mode: 'page',
          current: instancesQuery.data?.page.pageNo ?? pageState.page.pageNo,
          pageSize: instancesQuery.data?.page.pageSize ?? pageState.page.pageSize,
          total: submitted !== null ? (instancesQuery.data?.page.total ?? 0) : 0,
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: pageState.onTableChange,
        }}
        footer={submitted !== null && instancesQuery.data ? t('common.total', { total: instancesQuery.data.page.total }) : undefined}
      />
    </div>
  )
}
