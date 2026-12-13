import { PermissionButton } from '../permissions/access'
import { WorkspaceList, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { defineMessages } from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, App, Button, Card, Input, Select, Space, Tag } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ddcSiQueryKeys, reindexSiResource, searchSiResources, semanticSearchSiResources } from '../api/si'
import type { SiLifecycleStatus, SiResourceItem, SiResourceKind, SiSemanticSearchResult } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { formatTime } from '../lib/query'

export const siCatalogMessages = defineMessages([
  { pageCode: 'tianshu.si', key: 'si.catalog.title', defaultLocale: 'zh-CN', defaults: { 'zh-CN': '超级智能资产目录', 'en-US': 'SI Resource Catalog' } },
])

const ENV_OPTIONS = ['dev', 'test', 'staging', 'prod'].map((env) => ({ value: env, label: env }))
const KIND_OPTIONS = ['AGENT', 'MCP', 'PROMPT', 'SKILL'].map((k) => ({ value: k, label: k }))
const STATUS_OPTIONS = ['DRAFT', 'PUBLISHED', 'DEPRECATED', 'ARCHIVED'].map((s) => ({ value: s, label: s }))

export default function SiCatalogPage() {
  const { t } = usePageMessages('tianshu.si')
  const { embedded } = useEmbeddedWorkbench()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [envCode, setEnvCode] = useState<string | undefined>(undefined)
  const [kind, setKind] = useState<SiResourceKind | undefined>(undefined)
  const [lifecycleStatus, setLifecycleStatus] = useState<SiLifecycleStatus | undefined>(undefined)
  const [keyword, setKeyword] = useState('')
  const [semanticQuery, setSemanticQuery] = useState('')
  const [semanticResult, setSemanticResult] = useState<SiSemanticSearchResult | null>(null)
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const catalogQuery = useQuery({
    queryKey: ddcSiQueryKeys.catalog({ envCode, kind, lifecycleStatus, keyword, pageNo, pageSize }),
    queryFn: ({ signal }) =>
      searchSiResources({ envCode, kind, lifecycleStatus, keyword, pageNo, pageSize }, { signal }),
  })

  const semanticMutation = useMutation({
    mutationFn: (queryText: string) =>
      semanticSearchSiResources({ envCode, kind, queryText, topK: 20 }),
    onSuccess: (result) => {
      setSemanticResult(result)
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const reindexMutation = useMutation({
    mutationFn: (resourceId: number) => reindexSiResource(resourceId),
    onSuccess: () => {
      message.success(t('si.catalog.reindexedNotice'))
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const resetFilters = () => {
    setEnvCode(undefined)
    setKind(undefined)
    setLifecycleStatus(undefined)
    setKeyword('')
    setSemanticQuery('')
    setSemanticResult(null)
    setPageNo(1)
  }

  const columns: readonly WorkspaceTableColumn<SiResourceItem>[] = [
    {
      title: t('si.editor.resourceKeyLabel'),
      dataIndex: 'resourceKey',
      key: 'resourceKey',
      fieldType: 'text',
      render: (val: string, record: SiResourceItem) => (
        <Button type="link" size="small" onClick={() => navigate(`/si/resources/${record.id}`)}>
          {val}
        </Button>
      ),
    },
    { title: t('common.name'), dataIndex: 'displayName', key: 'displayName', fieldType: 'text' },
    {
      title: t('si.editor.kindLabel'),
      dataIndex: 'kind',
      key: 'kind',
      fieldType: 'enum',
      filterOptions: KIND_OPTIONS,
      render: (val: SiResourceKind) => <Tag color="blue">{val}</Tag>,
    },
    { title: t('si.matrix.envCol'), dataIndex: 'envCode', key: 'envCode', fieldType: 'enum', filterOptions: ENV_OPTIONS },
    {
      title: t('common.status'),
      dataIndex: 'lifecycleStatus',
      key: 'lifecycleStatus',
      fieldType: 'enum',
      filterOptions: STATUS_OPTIONS,
      render: (val: SiLifecycleStatus) => <Tag>{val}</Tag>,
    },
    {
      title: t('common.updatedAt'),
      dataIndex: 'publishedTime',
      key: 'publishedTime',
      fieldType: 'datetime',
      render: (val?: string | null) => <span title={val ?? ''}>{formatTime(val ?? null)}</span>,
    },
    {
      title: t('common.actions'),
      key: 'actions',
      isAction: true,
      render: (_: unknown, record: SiResourceItem) => (
        <Space>
          <Button size="small" onClick={() => navigate(`/si/resources/${record.id}`)}>
            {t('common.edit')}
          </Button>
          <PermissionButton
            size="small"
            resourceKey="tianshu.button.SiCatalogPage.reindex"
            data-testid={`si-reindex-btn-${record.id}`}
            onClick={() => reindexMutation.mutate(record.id)}
          >
            {t('si.catalog.reindexBtn')}
          </PermissionButton>
        </Space>
      ),
    },
  ]

  return (
    <div className="tianshu-list-page">
      {!embedded && (
        <AdminPageHeader
          title={t('si.catalog.title')}
          description={t('si.catalog.subtitle')}
        />
      )}
      <WorkspaceList
        ariaLabel={t('si.catalog.title')}
        preserveTableOnEmpty
        filters={(
          <Space orientation="vertical" size={8} style={{ width: '100%' }}>
            <Space wrap>
              <Select
                allowClear
                placeholder={t('si.catalog.envPlaceholder')}
                style={{ width: 130 }}
                value={envCode}
                onChange={(v) => { setEnvCode(v); setPageNo(1) }}
                options={ENV_OPTIONS}
              />
              <Select
                allowClear
                placeholder={t('si.catalog.kindPlaceholder')}
                style={{ width: 130 }}
                value={kind}
                onChange={(v) => { setKind(v); setPageNo(1) }}
                options={KIND_OPTIONS}
              />
              <Select
                allowClear
                placeholder={t('common.status')}
                style={{ width: 140 }}
                value={lifecycleStatus}
                onChange={(v) => { setLifecycleStatus(v); setPageNo(1) }}
                options={STATUS_OPTIONS}
              />
              <Input
                placeholder={t('si.catalog.keywordFilterPlaceholder')}
                style={{ width: 220 }}
                value={keyword}
                onChange={(e) => { setKeyword(e.target.value); setPageNo(1) }}
              />
              <Button onClick={resetFilters}>{t('common.reset')}</Button>
            </Space>
            <Space.Compact style={{ width: '100%' }}>
              <Input
                data-testid="si-semantic-query-input"
                placeholder={t('si.catalog.searchPlaceholder')}
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                onPressEnter={() => semanticQuery.trim() && semanticMutation.mutate(semanticQuery.trim())}
              />
              <Button
                type="primary"
                data-testid="si-semantic-search-btn"
                loading={semanticMutation.isPending}
                onClick={() => semanticQuery.trim() && semanticMutation.mutate(semanticQuery.trim())}
              >
                {t('si.catalog.semanticSearchBtn')}
              </Button>
            </Space.Compact>
          </Space>
        )}
        actions={(
          <PermissionButton
            resourceKey="tianshu.button.SiCatalogPage.write"
            type="primary"
            data-testid="si-create-btn"
            onClick={() => navigate('/si/resources/new')}
          >
            {t('si.catalog.createButton')}
          </PermissionButton>
        )}
        pageState={{ loading: false, error: undefined, empty: false }}
        table={(
          <div style={{ flex: '1 1 0%', minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%' }}>
            {semanticResult && (
              <Card size="small" style={{ flex: '0 0 auto', margin: '8px 12px' }}>
                {semanticResult.degradedToFtsOnly && (
                  <Alert
                    data-testid="si-fts-degraded-alert"
                    type="warning"
                    title={t('si.catalog.ftsDegradedAlert')}
                    style={{ marginBottom: 8 }}
                  />
                )}
                <Space orientation="vertical" style={{ width: '100%' }}>
                  {semanticResult.hits.map((hit) => (
                    <Card key={hit.resource.resourceKey} size="small">
                      <Space>
                        <Tag color="geekblue">{t('si.catalog.rankBadge', { rank: hit.rank })}</Tag>
                        <Button type="link" onClick={() => navigate(`/si/resources/${hit.resource.resourceId}`)}>
                          {hit.resource.resourceKey}
                        </Button>
                        <span>{hit.resource.displayName}</span>
                        <Tag color="green">
                          {t('si.catalog.scoreValue', { score: hit.hybridScore.toFixed(2) })}
                        </Tag>
                      </Space>
                    </Card>
                  ))}
                </Space>
              </Card>
            )}

            {catalogQuery.isError && (
              <Alert
                type="error"
                title={formatAdminError(catalogQuery.error, t)}
                action={
                  <Button size="small" onClick={() => void catalogQuery.refetch()}>
                    {t('common.retry')}
                  </Button>
                }
                style={{ flex: '0 0 auto', margin: '8px 12px' }}
              />
            )}

            <WorkspaceTable<SiResourceItem>
              rowKey="id"
              loading={catalogQuery.isLoading}
              dataSource={catalogQuery.data?.records ?? []}
              columns={columns}
              locale={{ emptyText: t('common.empty') }}
            />
          </div>
        )}
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          total: catalogQuery.data?.page.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          onChange: (next, size) => {
            setPageNo(size === pageSize ? next : 1)
            setPageSize(size)
          },
        }}
      />
    </div>
  )
}
