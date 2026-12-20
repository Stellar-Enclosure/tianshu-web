import { PermissionButton } from '../permissions/access'
import { DEFAULT_WORKSPACE_PAGE_SIZE, DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceSearchField, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { defineMessages } from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, App, Button, Card, Drawer, Input, Select, Space, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ddcSiQueryKeys, getSiEnvMatrix, reindexSiResource, searchSiResources, semanticSearchSiResources } from '../api/si'
import type { SiEnvMatrixItem, SiLifecycleStatus, SiResourceItem, SiResourceKind, SiSemanticSearchResult } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import AppSelect from '../components/scope/AppSelect'
import BizSelect from '../components/scope/BizSelect'
import EnvSelect from '../components/scope/EnvSelect'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { formatTime } from '../lib/query'
import SiLifecycleDialog, { type SiLifecycleMode } from './SiLifecycleDialog'

export const siCatalogMessages = defineMessages([
  { pageCode: 'tianshu.si', key: 'si.catalog.title', defaultLocale: 'zh-CN', defaults: { 'zh-CN': '超级智能资产目录', 'en-US': 'SI Resource Catalog' } },
])

const KIND_OPTIONS = ['AGENT', 'MCP', 'PROMPT', 'SKILL'].map((k) => ({ value: k, label: k }))
const STATUS_OPTIONS = ['DRAFT', 'PUBLISHED', 'DEPRECATED', 'ARCHIVED'].map((s) => ({ value: s, label: s }))

const editorPathFor = (kind: SiResourceKind, id: string | number): string => {
  if (kind === 'AGENT') return `/si/agents/${id}`
  if (kind === 'MCP') return `/si/mcps/${id}`
  return `/si/resources/${id}`
}

type Props = {
  fixedKind?: SiResourceKind
}

export default function SiCatalogPage({ fixedKind }: Props = {}) {
  const { t } = usePageMessages('tianshu.si')
  const { embedded } = useEmbeddedWorkbench()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [bizCode, setBizCode] = useState('')
  const [appCode, setAppCode] = useState('')
  const [envCode, setEnvCode] = useState<string | undefined>(undefined)
  const [selectedKind, setSelectedKind] = useState<SiResourceKind | undefined>(fixedKind)
  const [lifecycleStatus, setLifecycleStatus] = useState<SiLifecycleStatus | undefined>(undefined)
  const [keyword, setKeyword] = useState('')
  const [semanticQuery, setSemanticQuery] = useState('')
  const [semanticResult, setSemanticResult] = useState<SiSemanticSearchResult | null>(null)
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [matrixTarget, setMatrixTarget] = useState<SiResourceItem | null>(null)
  const [dialogState, setDialogState] = useState<{
    open: boolean
    mode: SiLifecycleMode
    item?: SiEnvMatrixItem
  }>({ open: false, mode: 'PROMOTE' })

  const effectiveKind = fixedKind ?? selectedKind
  const pageTitle = fixedKind === 'AGENT'
    ? t('si.agents.title')
    : fixedKind === 'MCP'
      ? t('si.mcps.title')
      : t('si.catalog.title')
  const createLabel = fixedKind === 'AGENT'
    ? t('si.agents.createBtn')
    : fixedKind === 'MCP'
      ? t('si.mcps.createBtn')
      : t('si.catalog.createButton')

  const catalogParams = {
    ...(bizCode.trim() ? { bizCode: bizCode.trim() } : {}),
    ...(appCode.trim() ? { appCode: appCode.trim() } : {}),
    envCode,
    kind: effectiveKind,
    lifecycleStatus,
    keyword,
    pageNo,
    pageSize,
  }

  const catalogQuery = useQuery({
    queryKey: ddcSiQueryKeys.catalog(catalogParams),
    queryFn: ({ signal }) => searchSiResources(catalogParams, { signal }),
  })

  const matrixQuery = useQuery({
    queryKey: typeof ddcSiQueryKeys.matrix === 'function'
      ? ddcSiQueryKeys.matrix({
          bizCode: matrixTarget?.bizCode ?? '',
          namespaceCode: matrixTarget?.namespaceCode || 'default',
          kind: matrixTarget?.kind ?? 'AGENT',
          resourceKey: matrixTarget?.resourceKey ?? '',
        })
      : ['tianshu', 'si', 'matrix', matrixTarget?.id ?? 'none'],
    enabled: Boolean(matrixTarget),
    queryFn: ({ signal }) =>
      getSiEnvMatrix(
        {
          bizCode: matrixTarget!.bizCode,
          namespaceCode: matrixTarget!.namespaceCode || 'default',
          kind: matrixTarget!.kind,
          resourceKey: matrixTarget!.resourceKey,
        },
        { signal },
      ),
  })

  const semanticMutation = useMutation({
    mutationFn: (queryText: string) =>
      semanticSearchSiResources({
        ...(bizCode.trim() ? { bizCode: bizCode.trim() } : {}),
        envCode,
        kind: effectiveKind,
        queryText,
        topK: 20,
      }),
    onSuccess: (result) => {
      setSemanticResult(result)
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const reindexMutation = useMutation({
    mutationFn: (resourceId: string | number) => reindexSiResource(resourceId),
    onSuccess: () => {
      message.success(t('si.catalog.reindexedNotice'))
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const resetFilters = () => {
    setBizCode('')
    setAppCode('')
    setEnvCode(undefined)
    if (!fixedKind) setSelectedKind(undefined)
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
        <Button type="link" size="small" onClick={() => navigate(editorPathFor(record.kind, record.id))}>
          {val}
        </Button>
      ),
    },
    { title: t('common.name'), dataIndex: 'displayName', key: 'displayName', fieldType: 'text' },
    ...(!fixedKind
      ? [{
          title: t('si.editor.kindLabel'),
          dataIndex: 'kind',
          key: 'kind',
          fieldType: 'enum' as const,
          filterOptions: KIND_OPTIONS,
          render: (val: SiResourceKind) => <Tag color="blue">{val}</Tag>,
        }]
      : []),
    {
      title: t('scope.bizLabel'),
      dataIndex: 'bizCode',
      key: 'bizCode',
      fieldType: 'text',
      render: (val: string) => <Typography.Text code>{val}</Typography.Text>,
    },
    {
      title: t('scope.appLabel'),
      dataIndex: 'appCode',
      key: 'appCode',
      fieldType: 'text',
      render: (val: string) => <Typography.Text code>{val}</Typography.Text>,
    },
    { title: t('si.matrix.envCol'), dataIndex: 'envCode', key: 'envCode', fieldType: 'enum' },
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
          <Button size="small" onClick={() => navigate(editorPathFor(record.kind, record.id))}>
            {t('common.edit')}
          </Button>
          <Button size="small" onClick={() => setMatrixTarget(record)}>
            {t('si.matrix.drawerBtn')}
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

  const matrixColumns: readonly WorkspaceTableColumn<SiEnvMatrixItem>[] = [
    {
      title: t('si.matrix.envCol'),
      dataIndex: 'envCode',
      key: 'envCode',
      fieldType: 'enum',
      render: (v: string) => <Tag>{v}</Tag>,
    },
    {
      title: t('si.matrix.versionCol'),
      dataIndex: 'activeVersionNo',
      key: 'activeVersionNo',
      fieldType: 'number',
      render: (v: number) => `v${v}`,
    },
    {
      title: t('si.matrix.digestCol'),
      dataIndex: 'digestSha256',
      key: 'digestSha256',
      fieldType: 'text',
      render: (v: string) => <code>{v?.slice(0, 12)}</code>,
    },
    {
      title: t('si.matrix.sourceCol'),
      key: 'source',
      fieldType: 'text',
      render: (_: unknown, row: SiEnvMatrixItem) =>
        row.sourceEnvCode ? `${row.sourceEnvCode}@v${row.sourceVersionNo ?? ''}` : '-',
    },
    {
      title: t('si.matrix.publishedAtCol'),
      dataIndex: 'publishedTime',
      key: 'publishedTime',
      fieldType: 'datetime',
      render: (val?: string | null) => formatTime(val ?? null),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      isAction: true,
      render: (_: unknown, row: SiEnvMatrixItem) => (
        <Space>
          <PermissionButton
            size="small"
            resourceKey="tianshu.button.SiEnvMatrixPage.promote"
            onClick={() => setDialogState({ open: true, mode: 'PROMOTE', item: row })}
          >
            {t('si.matrix.promoteBtn')}
          </PermissionButton>
          <Button
            size="small"
            onClick={() => setDialogState({ open: true, mode: 'ROLLBACK', item: row })}
          >
            {t('si.matrix.rollbackBtn')}
          </Button>
          <PermissionButton
            size="small"
            danger
            resourceKey="tianshu.button.SiEnvMatrixPage.archive"
            onClick={() => setDialogState({ open: true, mode: 'ARCHIVE', item: row })}
          >
            {t('si.matrix.archiveBtn')}
          </PermissionButton>
        </Space>
      ),
    },
  ]

  return (
    <div className="tianshu-list-page">
      {!embedded && <AdminPageHeader title={pageTitle} />}
      <WorkspaceList
        ariaLabel={pageTitle}
        preserveTableOnEmpty
        filters={(
          <Space orientation="vertical" size={8} style={{ width: '100%' }}>
            <Space wrap>
              <WorkspaceSearchField label={t('scope.bizLabel')} className="tianshu-inline-search-field">
                <span style={{ width: 180, display: 'inline-block' }}>
                  <BizSelect
                    value={bizCode}
                    placeholder={t('common.selectPlaceholder')}
                    ariaLabel={t('scope.bizLabel')}
                    onChange={(next) => { setBizCode(next); setAppCode(''); setPageNo(1) }}
                  />
                </span>
              </WorkspaceSearchField>
              <WorkspaceSearchField label={t('scope.appLabel')} className="tianshu-inline-search-field">
                <span style={{ width: 190, display: 'inline-block' }}>
                  <AppSelect
                    value={appCode}
                    bizCode={bizCode}
                    placeholder={t('common.selectPlaceholder')}
                    ariaLabel={t('scope.appLabel')}
                    onChange={(next) => { setAppCode(next); setPageNo(1) }}
                  />
                </span>
              </WorkspaceSearchField>
              <WorkspaceSearchField label={t('scope.envLabel')} className="tianshu-inline-search-field">
                <span style={{ width: 170, display: 'inline-block' }}>
                  <EnvSelect
                    value={envCode ?? ''}
                    placeholder={t('common.selectPlaceholder')}
                    ariaLabel={t('scope.envLabel')}
                    onChange={(next) => { setEnvCode(next || undefined); setPageNo(1) }}
                  />
                </span>
              </WorkspaceSearchField>
              {!fixedKind && (
                <WorkspaceSearchField label={t('si.editor.kindLabel')} className="tianshu-inline-search-field">
                  <Select
                    aria-label={t('si.editor.kindLabel')}
                    allowClear
                    placeholder={t('common.selectPlaceholder')}
                    style={{ width: 130 }}
                    value={selectedKind}
                    onChange={(v) => { setSelectedKind(v); setPageNo(1) }}
                    options={KIND_OPTIONS}
                  />
                </WorkspaceSearchField>
              )}
              <WorkspaceSearchField label={t('common.status')} className="tianshu-inline-search-field">
                <Select
                  aria-label={t('common.status')}
                  allowClear
                  placeholder={t('common.selectPlaceholder')}
                  style={{ width: 140 }}
                  value={lifecycleStatus}
                  onChange={(v) => { setLifecycleStatus(v); setPageNo(1) }}
                  options={STATUS_OPTIONS}
                />
              </WorkspaceSearchField>
              <WorkspaceSearchField label={t('common.keyword')} className="tianshu-inline-search-field">
                <Input
                  aria-label={t('common.keyword')}
                  placeholder={t('si.catalog.keywordFilterPlaceholder')}
                  style={{ width: 220 }}
                  value={keyword}
                  onChange={(e) => { setKeyword(e.target.value); setPageNo(1) }}
                />
              </WorkspaceSearchField>
              <Button onClick={resetFilters}>{t('common.reset')}</Button>
            </Space>
            <WorkspaceSearchField label={t('si.catalog.semanticQueryLabel')}>
              <Space.Compact style={{ width: '100%' }}>
                <Input
                  aria-label={t('si.catalog.semanticQueryLabel')}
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
            </WorkspaceSearchField>
          </Space>
        )}
        actions={(
          <PermissionButton
            resourceKey="tianshu.button.SiCatalogPage.write"
            type="primary"
            data-testid="si-create-btn"
            onClick={() => navigate(
              fixedKind === 'AGENT'
                ? '/si/agents/new'
                : fixedKind === 'MCP'
                  ? '/si/mcps/new'
                  : '/si/resources/new',
            )}
          >
            {createLabel}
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
                        <Button type="link" onClick={() => navigate(editorPathFor(hit.resource.kind, hit.resource.resourceId))}>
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
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: (nextPage, nextSize) => {
            setPageNo(nextSize === pageSize ? nextPage : 1)
            setPageSize(nextSize)
          },
        }}
        footer={catalogQuery.data ? t('common.total', { total: catalogQuery.data.page.total }) : undefined}
      />

      <Drawer
        title={matrixTarget ? t('si.matrix.drawerTitle', { key: matrixTarget.resourceKey }) : ''}
        open={Boolean(matrixTarget)}
        size="large"
        onClose={() => setMatrixTarget(null)}
        destroyOnHidden
      >
        {matrixQuery.isError ? (
          <Alert
            type="error"
            title={formatAdminError(matrixQuery.error, t)}
            action={<Button size="small" onClick={() => void matrixQuery.refetch()}>{t('common.retry')}</Button>}
          />
        ) : (
          <WorkspaceTable<SiEnvMatrixItem>
            rowKey="versionId"
            loading={matrixQuery.isLoading}
            dataSource={matrixQuery.data ?? []}
            columns={matrixColumns}
            locale={{ emptyText: t('common.empty') }}
          />
        )}
      </Drawer>

      {dialogState.item && (
        <SiLifecycleDialog
          open={dialogState.open}
          mode={dialogState.mode}
          resourceId={dialogState.item.resourceId}
          expectedVersion={matrixTarget?.version ?? 0}
          currentVersionNo={dialogState.item.activeVersionNo}
          onClose={() => setDialogState({ open: false, mode: 'PROMOTE' })}
          onCompleted={() => {
            setDialogState({ open: false, mode: 'PROMOTE' })
            void matrixQuery.refetch()
            void catalogQuery.refetch()
          }}
        />
      )}
    </div>
  )
}
