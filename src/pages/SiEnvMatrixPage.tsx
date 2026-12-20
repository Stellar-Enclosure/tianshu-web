import { PermissionButton } from '../permissions/access'
import { DEFAULT_WORKSPACE_PAGE_SIZE, DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { defineMessages } from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Input, Select, Space, Tag } from 'antd'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ddcSiQueryKeys, getSiEnvMatrix } from '../api/si'
import type { SiEnvMatrixItem, SiResourceKind } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { formatTime } from '../lib/query'
import SiLifecycleDialog, { type SiLifecycleMode } from './SiLifecycleDialog'

export const siEnvMatrixMessages = defineMessages([
  { pageCode: 'tianshu.si', key: 'si.matrix.title', defaultLocale: 'zh-CN', defaults: { 'zh-CN': '多环境版本基线矩阵', 'en-US': 'Multi-Env Baseline Matrix' } },
])

const KIND_OPTIONS: readonly { value: SiResourceKind; label: SiResourceKind }[] = [
  { value: 'AGENT', label: 'AGENT' },
  { value: 'MCP', label: 'MCP' },
  { value: 'PROMPT', label: 'PROMPT' },
  { value: 'SKILL', label: 'SKILL' },
]

export default function SiEnvMatrixPage() {
  const { t } = usePageMessages('tianshu.si')
  const { embedded } = useEmbeddedWorkbench()
  const [params, setParams] = useSearchParams()
  const bizCode = params.get('bizCode') ?? 'ai'
  const namespaceCode = params.get('namespaceCode') ?? 'core'
  const kind = (params.get('kind') ?? 'AGENT') as SiResourceKind
  const resourceKey = params.get('resourceKey') ?? ''

  const [draftKind, setDraftKind] = useState<SiResourceKind>(kind)
  const [draftResourceKey, setDraftResourceKey] = useState(resourceKey)
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)

  const [dialogState, setDialogState] = useState<{
    open: boolean
    mode: SiLifecycleMode
    item?: SiEnvMatrixItem
  }>({ open: false, mode: 'PROMOTE' })

  const matrixQuery = useQuery({
    queryKey: ddcSiQueryKeys.matrix({ bizCode, namespaceCode, kind, resourceKey }),
    enabled: resourceKey.trim() !== '',
    queryFn: ({ signal }) => getSiEnvMatrix({ bizCode, namespaceCode, kind, resourceKey }, { signal }),
  })

  const allRows = useMemo(() => matrixQuery.data ?? [], [matrixQuery.data])
  const pagedRows = useMemo(() => {
    const start = (pageNo - 1) * pageSize
    return allRows.slice(start, start + pageSize)
  }, [allRows, pageNo, pageSize])

  const applyFilter = () => {
    const next = new URLSearchParams(params)
    next.set('bizCode', bizCode)
    next.set('namespaceCode', namespaceCode)
    next.set('kind', draftKind)
    const trimmedKey = draftResourceKey.trim()
    if (trimmedKey) next.set('resourceKey', trimmedKey)
    else next.delete('resourceKey')
    setPageNo(1)
    setParams(next)
  }

  const resetFilter = () => {
    setDraftKind('AGENT')
    setDraftResourceKey('')
    setPageNo(1)
    const next = new URLSearchParams()
    next.set('bizCode', bizCode)
    next.set('namespaceCode', namespaceCode)
    next.set('kind', 'AGENT')
    setParams(next)
  }

  const columns: readonly WorkspaceTableColumn<SiEnvMatrixItem>[] = [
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
      sortValue: (row) => (row.sourceEnvCode ? `${row.sourceEnvCode}@v${row.sourceVersionNo ?? ''}` : ''),
      filterValue: (row) => (row.sourceEnvCode ? `${row.sourceEnvCode}@v${row.sourceVersionNo ?? ''}` : ''),
      render: (_: unknown, row: SiEnvMatrixItem) =>
        row.sourceEnvCode ? `${row.sourceEnvCode}@v${row.sourceVersionNo ?? ''}` : '-',
    },
    { title: t('si.matrix.indexStatusCol'), dataIndex: 'indexStatus', key: 'indexStatus', fieldType: 'enum' },
    {
      title: t('si.matrix.publishedAtCol'),
      dataIndex: 'publishedTime',
      key: 'publishedTime',
      fieldType: 'datetime',
      render: (val: string | null | undefined, row: SiEnvMatrixItem) => (
        <span data-testid={`si-matrix-time-${row.versionId}`} title={val ?? ''}>
          {formatTime(val ?? null)}
        </span>
      ),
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
            data-testid={`si-promote-btn-${row.versionId}`}
            onClick={() => setDialogState({ open: true, mode: 'PROMOTE', item: row })}
          >
            {t('si.matrix.promoteBtn')}
          </PermissionButton>
          <Button
            size="small"
            data-testid={`si-rollback-btn-${row.versionId}`}
            onClick={() => setDialogState({ open: true, mode: 'ROLLBACK', item: row })}
          >
            {t('si.matrix.rollbackBtn')}
          </Button>
          <PermissionButton
            size="small"
            danger
            resourceKey="tianshu.button.SiEnvMatrixPage.archive"
            data-testid={`si-archive-btn-${row.versionId}`}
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
      {!embedded && <AdminPageHeader title={t('si.matrix.title')} description={t('si.matrix.subtitle')} />}
      <WorkspaceList
        ariaLabel={t('si.matrix.title')}
        preserveTableOnEmpty
        search={{
          fields: [
            {
              key: 'kind',
              label: t('si.editor.kindLabel'),
              control: (
                <Select
                  aria-label={t('si.editor.kindLabel')}
                  placeholder={t('common.selectPlaceholder')}
                  style={{ width: '100%' }}
                  value={draftKind}
                  onChange={(v) => setDraftKind(v)}
                  options={[...KIND_OPTIONS]}
                />
              ),
            },
            {
              key: 'resourceKey',
              label: t('si.editor.resourceKeyLabel'),
              control: (
                <Input
                  aria-label={t('si.editor.resourceKeyLabel')}
                  placeholder={t('common.inputPlaceholder')}
                  value={draftResourceKey}
                  onChange={(e) => setDraftResourceKey(e.target.value)}
                />
              ),
            },
          ],
          onSearch: applyFilter,
          onReset: resetFilter,
          searchLabel: t('common.search'),
          resetLabel: t('common.reset'),
        }}
        actions={(
          <Button
            disabled={resourceKey.trim() === ''}
            loading={matrixQuery.isFetching}
            onClick={() => { void matrixQuery.refetch() }}
          >
            {t('common.refresh')}
          </Button>
        )}
        pageState={{ loading: false, error: undefined, empty: false }}
        table={(
          <div style={{ flex: '1 1 0%', minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%' }}>
            {matrixQuery.isError && (
              <Alert type="error" title={formatAdminError(matrixQuery.error, t)} style={{ flex: '0 0 auto', margin: '8px 12px' }} />
            )}
            <WorkspaceTable<SiEnvMatrixItem>
              rowKey="versionId"
              loading={matrixQuery.isLoading}
              dataSource={pagedRows}
              columns={columns}
              locale={{ emptyText: t('common.empty') }}
            />
          </div>
        )}
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          total: allRows.length,
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: (next, size) => {
            setPageNo(size === pageSize ? next : 1)
            setPageSize(size)
          },
        }}
      />
      {dialogState.item && (
        <SiLifecycleDialog
          open={dialogState.open}
          mode={dialogState.mode}
          resourceId={dialogState.item.resourceId}
          expectedVersion={dialogState.item.activeVersionNo}
          currentVersionNo={dialogState.item.activeVersionNo}
          onClose={() => setDialogState({ open: false, mode: 'PROMOTE' })}
          onCompleted={() => void matrixQuery.refetch()}
        />
      )}
    </div>
  )
}
