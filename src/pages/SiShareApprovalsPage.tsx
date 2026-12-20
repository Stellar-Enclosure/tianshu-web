import { ArrowRightOutlined } from '@ant-design/icons'
import { PermissionButton } from '../permissions/access'
import {
  DEFAULT_WORKSPACE_PAGE_SIZE,
  DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
  WorkspaceList,
  WorkspaceSearchField,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Form, Input, Modal, Segmented, Select, Space, Tag } from 'antd'
import { useState } from 'react'
import {
  adjustSiResourceVisibility,
  approveSiShareRequest,
  ddcSiQueryKeys,
  pageSiShareRequests,
  rejectSiShareRequest,
  revokeSiResourceShare,
  searchSiResources,
} from '../api/si'
import type {
  SiResourceItem,
  SiResourceKind,
  SiShareRequestItem,
  SiShareRequestStatus,
  SiVisibilityScope,
} from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { formatTime } from '../lib/query'

type ActiveView = 'PENDING' | 'HISTORY' | 'RESOURCES'

type ReviewModalState = {
  open: boolean
  mode: 'APPROVE' | 'REJECT'
  item: SiShareRequestItem | null
}

type AdjustModalState = {
  open: boolean
  item: SiResourceItem | null
}

const KIND_OPTIONS: Array<{ value: SiResourceKind; label: string }> = [
  { value: 'SKILL', label: 'SKILL' },
  { value: 'MCP', label: 'MCP' },
  { value: 'AGENT', label: 'AGENT' },
  { value: 'PROMPT', label: 'PROMPT' },
]

const HISTORY_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'PROCESSED', label: 'APPROVED / REJECTED / WITHDRAWN' },
  { value: 'APPROVED', label: 'APPROVED' },
  { value: 'REJECTED', label: 'REJECTED' },
  { value: 'WITHDRAWN', label: 'WITHDRAWN' },
]

const TENANT_ADJUSTABLE_SCOPES: Array<Exclude<SiVisibilityScope, 'PLATFORM'>> = [
  'SELF',
  'DEPT',
  'DEPT_AND_SUB',
  'ORG',
  'ORG_AND_SUB',
  'REGION',
  'TENANT',
]

const TARGETED_SCOPES = new Set<SiVisibilityScope>([
  'DEPT',
  'DEPT_AND_SUB',
  'ORG',
  'ORG_AND_SUB',
  'REGION',
])

const scopeTagColor = (scope?: SiVisibilityScope): string => {
  switch (scope) {
    case 'PLATFORM':
      return 'purple'
    case 'TENANT':
      return 'blue'
    case 'ORG':
    case 'ORG_AND_SUB':
      return 'cyan'
    case 'DEPT':
    case 'DEPT_AND_SUB':
      return 'geekblue'
    case 'REGION':
      return 'gold'
    case 'SELF':
    default:
      return 'default'
  }
}

const statusTagColor = (status: SiShareRequestStatus): string => {
  switch (status) {
    case 'APPROVED':
      return 'success'
    case 'REJECTED':
      return 'error'
    case 'PENDING':
      return 'processing'
    default:
      return 'default'
  }
}

export default function SiShareApprovalsPage() {
  const { t } = usePageMessages('tianshu.si')
  const { embedded } = useEmbeddedWorkbench()
  const { message } = App.useApp()
  const queryClient = useQueryClient()

  const [view, setView] = useState<ActiveView>('PENDING')
  const [selectedKind, setSelectedKind] = useState<SiResourceKind | undefined>(undefined)
  const [historyStatus, setHistoryStatus] = useState<string>('PROCESSED')
  const [keyword, setKeyword] = useState('')
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)

  const [reviewModal, setReviewModal] = useState<ReviewModalState>({
    open: false,
    mode: 'APPROVE',
    item: null,
  })
  const [reviewComment, setReviewComment] = useState('')

  const [adjustModal, setAdjustModal] = useState<AdjustModalState>({
    open: false,
    item: null,
  })
  const [adjustForm] = Form.useForm<{
    visibilityScope: Exclude<SiVisibilityScope, 'PLATFORM'>
    targetsText: string
  }>()
  const watchedScope = Form.useWatch('visibilityScope', adjustForm)

  const requestParams = {
    status: view === 'PENDING' ? 'PENDING' : historyStatus,
    kind: selectedKind,
    keyword: keyword.trim() || undefined,
    pageNo,
    pageSize,
  }

  const shareRequestsQuery = useQuery({
    queryKey: ddcSiQueryKeys.shareRequests(requestParams),
    enabled: view !== 'RESOURCES',
    queryFn: ({ signal }) => pageSiShareRequests(requestParams, { signal }),
  })

  const resourceParams = {
    kind: selectedKind,
    keyword: keyword.trim() || undefined,
    pageNo,
    pageSize,
  }

  const resourcesQuery = useQuery({
    queryKey: ddcSiQueryKeys.catalog(resourceParams),
    enabled: view === 'RESOURCES',
    queryFn: ({ signal }) => searchSiResources(resourceParams, { signal }),
  })

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ddcSiQueryKeys.all() })
  }

  const reviewMutation = useMutation({
    mutationFn: async (payload: {
      mode: 'APPROVE' | 'REJECT'
      requestId: string | number
      expectedVersion: number
      comment: string
    }) => {
      const cmd = {
        expectedVersion: payload.expectedVersion,
        ...(payload.comment.trim() ? { comment: payload.comment.trim() } : {}),
      }
      return payload.mode === 'APPROVE'
        ? approveSiShareRequest(payload.requestId, cmd)
        : rejectSiShareRequest(payload.requestId, cmd)
    },
    onSuccess: (_res, variables) => {
      message.success(
        variables.mode === 'APPROVE' ? t('si.share.approvedNotice') : t('si.share.rejectedNotice'),
      )
      setReviewModal({ open: false, mode: 'APPROVE', item: null })
      setReviewComment('')
      invalidateAll()
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const adjustMutation = useMutation({
    mutationFn: async (payload: {
      resourceId: string | number
      expectedVersion: number
      visibilityScope: Exclude<SiVisibilityScope, 'PLATFORM'>
      scopeTargets: string[]
    }) =>
      adjustSiResourceVisibility(payload.resourceId, {
        expectedVersion: payload.expectedVersion,
        visibilityScope: payload.visibilityScope,
        scopeTargets: payload.scopeTargets,
      }),
    onSuccess: () => {
      message.success(t('si.share.adjustedNotice'))
      setAdjustModal({ open: false, item: null })
      adjustForm.resetFields()
      invalidateAll()
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const revokeMutation = useMutation({
    mutationFn: async (item: SiResourceItem) => revokeSiResourceShare(item.id, item.version),
    onSuccess: () => {
      message.success(t('si.share.revokedNotice'))
      invalidateAll()
    },
    onError: (err) => {
      message.error(formatAdminError(err, t))
    },
  })

  const formatScopeLabel = (scope?: SiVisibilityScope, targets?: string[]) => {
    const resolved = scope ?? 'TENANT'
    const base = t(`si.share.scope.${resolved}`)
    if (targets && targets.length > 0) {
      return `${base}: ${targets.join(', ')}`
    }
    return base
  }

  const requestColumns: WorkspaceTableColumn<SiShareRequestItem>[] = [
    {
      key: 'resource',
      title: t('si.share.colResource'),
      width: 240,
      render: (_, row) => (
        <Space orientation="vertical" size={0}>
          <span>{row.displayName || row.resourceKey}</span>
          <span style={{ fontSize: 12, opacity: 0.7 }}>{row.resourceKey}</span>
        </Space>
      ),
    },
    {
      key: 'kind',
      title: t('si.share.colKind'),
      width: 100,
      render: (_, row) => <Tag>{row.kind}</Tag>,
    },
    {
      key: 'applicant',
      title: t('si.share.colApplicant'),
      width: 150,
      render: (_, row) => row.applicantUsername || String(row.applicantUserId),
    },
    {
      key: 'scopeChange',
      title: t('si.share.colScopeChange'),
      width: 280,
      render: (_, row) => (
        <Space size={4} wrap>
          <Tag color={scopeTagColor(row.currentScope)}>
            {formatScopeLabel(row.currentScope)}
          </Tag>
          <ArrowRightOutlined aria-hidden />
          <Tag color={scopeTagColor(row.targetScope)}>
            {formatScopeLabel(row.targetScope, row.targetIds)}
          </Tag>
        </Space>
      ),
    },
    {
      key: 'reason',
      title: t('si.share.colReason'),
      width: 220,
      render: (_, row) => row.reason || '-',
    },
    {
      key: 'status',
      title: t('si.share.colStatus'),
      width: 110,
      render: (_, row) => (
        <Tag color={statusTagColor(row.requestStatus)}>
          {t(`si.share.status.${row.requestStatus}`)}
        </Tag>
      ),
    },
    ...(view === 'HISTORY'
      ? ([
          {
            key: 'reviewer',
            title: t('si.share.colReviewer'),
            width: 140,
            render: (_, row) => row.reviewerUsername || (row.reviewerUserId ? String(row.reviewerUserId) : '-'),
          },
          {
            key: 'reviewComment',
            title: t('si.share.colComment'),
            width: 200,
            render: (_, row) => row.reviewComment || '-',
          },
          {
            key: 'reviewedTime',
            title: t('si.share.colReviewedAt'),
            width: 170,
            render: (_, row) => formatTime(row.reviewedTime ?? undefined),
          },
        ] as WorkspaceTableColumn<SiShareRequestItem>[])
      : ([
          {
            key: 'createTime',
            title: t('si.share.colCreatedAt'),
            width: 170,
            render: (_, row) => formatTime(row.createTime),
          },
          {
            key: 'actions',
            title: t('si.share.colActions'),
            width: 170,
            render: (_, row) => (
              <Space size={8}>
                <PermissionButton
                  resourceKey="tianshu.button.SiShareApprovalsPage.review"
                  type="primary"
                  size="small"
                  data-testid={`si-share-approve-${row.id}`}
                  onClick={() => {
                    setReviewComment('')
                    setReviewModal({ open: true, mode: 'APPROVE', item: row })
                  }}
                >
                  {t('si.share.approve')}
                </PermissionButton>
                <PermissionButton
                  resourceKey="tianshu.button.SiShareApprovalsPage.review"
                  danger
                  size="small"
                  data-testid={`si-share-reject-${row.id}`}
                  onClick={() => {
                    setReviewComment('')
                    setReviewModal({ open: true, mode: 'REJECT', item: row })
                  }}
                >
                  {t('si.share.reject')}
                </PermissionButton>
              </Space>
            ),
          },
        ] as WorkspaceTableColumn<SiShareRequestItem>[])),
  ]

  const resourceColumns: WorkspaceTableColumn<SiResourceItem>[] = [
    {
      key: 'resource',
      title: t('si.share.colResource'),
      width: 250,
      render: (_, row) => (
        <Space orientation="vertical" size={0}>
          <span>{row.displayName || row.resourceKey}</span>
          <span style={{ fontSize: 12, opacity: 0.7 }}>{row.resourceKey}</span>
        </Space>
      ),
    },
    {
      key: 'kind',
      title: t('si.share.colKind'),
      width: 100,
      render: (_, row) => <Tag>{row.kind}</Tag>,
    },
    {
      key: 'visibilityScope',
      title: t('si.share.colCurrentScope'),
      width: 240,
      render: (_, row) => (
        <Tag color={scopeTagColor(row.visibilityScope)}>
          {formatScopeLabel(row.visibilityScope, row.scopeTargets)}
        </Tag>
      ),
    },
    {
      key: 'origin',
      title: t('si.share.colOrigin'),
      width: 160,
      render: (_, row) => <Tag>{row.origin ?? row.sourceType}</Tag>,
    },
    {
      key: 'owner',
      title: t('si.share.colOwner'),
      width: 150,
      render: (_, row) => (row.ownerUserId ? String(row.ownerUserId) : '-'),
    },
    {
      key: 'actions',
      title: t('si.share.colActions'),
      width: 220,
      render: (_, row) => {
        const isPlatform = row.visibilityScope === 'PLATFORM' || row.origin === 'PLATFORM_GITOPS'
        const canRevoke = !isPlatform && row.visibilityScope && row.visibilityScope !== 'SELF' && Boolean(row.ownerUserId)
        return (
          <Space size={8}>
            <PermissionButton
              resourceKey="tianshu.button.SiShareApprovalsPage.adjustScope"
              size="small"
              disabled={isPlatform}
              data-testid={`si-scope-adjust-${row.id}`}
              onClick={() => {
                const initialScope: Exclude<SiVisibilityScope, 'PLATFORM'> =
                  row.visibilityScope && row.visibilityScope !== 'PLATFORM'
                    ? row.visibilityScope
                    : 'TENANT'
                adjustForm.setFieldsValue({
                  visibilityScope: initialScope,
                  targetsText: (row.scopeTargets ?? []).join(', '),
                })
                setAdjustModal({ open: true, item: row })
              }}
            >
              {t('si.share.adjustScope')}
            </PermissionButton>
            {canRevoke && (
              <PermissionButton
                resourceKey="tianshu.button.SiShareApprovalsPage.adjustScope"
                danger
                size="small"
                loading={revokeMutation.isPending}
                data-testid={`si-scope-revoke-${row.id}`}
                onClick={() => revokeMutation.mutate(row)}
              >
                {t('si.share.revokeToSelf')}
              </PermissionButton>
            )}
          </Space>
        )
      },
    },
  ]

  const activeTotal =
    view === 'RESOURCES'
      ? resourcesQuery.data?.page.total ?? 0
      : shareRequestsQuery.data?.page.total ?? 0

  const activeError = view === 'RESOURCES' ? resourcesQuery.error : shareRequestsQuery.error
  const activeIsError = view === 'RESOURCES' ? resourcesQuery.isError : shareRequestsQuery.isError

  const resetFilters = () => {
    setSelectedKind(undefined)
    setHistoryStatus('PROCESSED')
    setKeyword('')
    setPageNo(1)
  }

  const handleAdjustOk = async () => {
    if (!adjustModal.item) return
    const values = await adjustForm.validateFields()
    const targets = (values.targetsText ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
    if (TARGETED_SCOPES.has(values.visibilityScope) && targets.length === 0) {
      message.warning(t('si.share.targetsRequired'))
      return
    }
    adjustMutation.mutate({
      resourceId: adjustModal.item.id,
      expectedVersion: adjustModal.item.version,
      visibilityScope: values.visibilityScope,
      scopeTargets: TARGETED_SCOPES.has(values.visibilityScope) ? targets : [],
    })
  }

  return (
    <div className="tianshu-list-page">
      {!embedded && <AdminPageHeader title={t('si.share.title')} />}

      <WorkspaceList
        ariaLabel={t('si.share.title')}
        preserveTableOnEmpty
        filters={(
          <Space wrap align="center">
            <WorkspaceSearchField label={t('si.share.viewLabel')} className="tianshu-inline-search-field">
              <Segmented<ActiveView>
                aria-label={t('si.share.viewLabel')}
                data-testid="si-share-view-switch"
                value={view}
                onChange={(next) => {
                  setView(next)
                  setPageNo(1)
                }}
                options={[
                  { value: 'PENDING', label: t('si.share.tabPending') },
                  { value: 'HISTORY', label: t('si.share.tabHistory') },
                  { value: 'RESOURCES', label: t('si.share.tabResources') },
                ]}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('si.share.kindFilter')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('si.share.kindFilter')}
                allowClear
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 130 }}
                value={selectedKind}
                onChange={(v) => {
                  setSelectedKind(v)
                  setPageNo(1)
                }}
                options={KIND_OPTIONS}
              />
            </WorkspaceSearchField>
            {view === 'HISTORY' && (
              <WorkspaceSearchField label={t('si.share.historyStatusLabel')} className="tianshu-inline-search-field">
                <Select
                  aria-label={t('si.share.historyStatusLabel')}
                  style={{ width: 220 }}
                  value={historyStatus}
                  onChange={(v) => {
                    setHistoryStatus(v)
                    setPageNo(1)
                  }}
                  options={HISTORY_STATUS_OPTIONS}
                />
              </WorkspaceSearchField>
            )}
            <WorkspaceSearchField label={t('common.keyword')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('common.keyword')}
                data-testid="si-share-keyword-input"
                placeholder={t('si.share.keywordPlaceholder')}
                style={{ width: 220 }}
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value)
                  setPageNo(1)
                }}
              />
            </WorkspaceSearchField>
            <Button onClick={resetFilters}>{t('si.share.reset')}</Button>
          </Space>
        )}
        pageState={{ loading: false, error: undefined, empty: false }}
        table={(
          <div style={{ flex: '1 1 0%', minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%' }}>
            {activeIsError && (
              <Alert
                type="error"
                title={formatAdminError(activeError, t)}
                action={(
                  <Button
                    size="small"
                    onClick={() =>
                      void (view === 'RESOURCES' ? resourcesQuery.refetch() : shareRequestsQuery.refetch())
                    }
                  >
                    {t('common.retry')}
                  </Button>
                )}
                style={{ flex: '0 0 auto', margin: '8px 12px' }}
              />
            )}

            {view === 'RESOURCES' ? (
              <WorkspaceTable<SiResourceItem>
                rowKey="id"
                loading={resourcesQuery.isLoading}
                dataSource={resourcesQuery.data?.records ?? []}
                columns={resourceColumns}
                locale={{ emptyText: t('common.empty') }}
              />
            ) : (
              <WorkspaceTable<SiShareRequestItem>
                rowKey="id"
                loading={shareRequestsQuery.isLoading}
                dataSource={shareRequestsQuery.data?.records ?? []}
                columns={requestColumns}
                locale={{ emptyText: t('common.empty') }}
              />
            )}
          </div>
        )}
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          total: activeTotal,
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: (nextPage, nextSize) => {
            setPageNo(nextSize === pageSize ? nextPage : 1)
            setPageSize(nextSize)
          },
        }}
      />

      <Modal
        title={
          reviewModal.mode === 'APPROVE'
            ? t('si.share.reviewApproveTitle')
            : t('si.share.reviewRejectTitle')
        }
        open={reviewModal.open}
        confirmLoading={reviewMutation.isPending}
        onCancel={() => setReviewModal({ open: false, mode: 'APPROVE', item: null })}
        onOk={() => {
          if (!reviewModal.item) return
          reviewMutation.mutate({
            mode: reviewModal.mode,
            requestId: reviewModal.item.id,
            expectedVersion: reviewModal.item.version,
            comment: reviewComment,
          })
        }}
        destroyOnHidden
      >
        <Space orientation="vertical" style={{ width: '100%' }} size={12}>
          {reviewModal.item && (
            <Space size={6} wrap>
              <Tag>{reviewModal.item.kind}</Tag>
              <span>{reviewModal.item.displayName || reviewModal.item.resourceKey}</span>
              <Tag color={scopeTagColor(reviewModal.item.targetScope)}>
                {formatScopeLabel(reviewModal.item.targetScope, reviewModal.item.targetIds)}
              </Tag>
            </Space>
          )}
          <Input.TextArea
            aria-label={t('si.share.reviewCommentLabel')}
            rows={3}
            maxLength={1024}
            placeholder={t('si.share.reviewCommentPlaceholder')}
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
          />
        </Space>
      </Modal>

      <Modal
        title={t('si.share.adjustModalTitle')}
        open={adjustModal.open}
        confirmLoading={adjustMutation.isPending}
        onCancel={() => setAdjustModal({ open: false, item: null })}
        onOk={() => void handleAdjustOk()}
        destroyOnHidden
      >
        <Form form={adjustForm} layout="vertical">
          <Form.Item
            name="visibilityScope"
            label={t('si.share.scopeFieldLabel')}
            rules={[{ required: true }]}
          >
            <Select
              data-testid="si-adjust-scope-select"
              options={TENANT_ADJUSTABLE_SCOPES.map((scope) => ({
                value: scope,
                label: t(`si.share.scope.${scope}`),
              }))}
            />
          </Form.Item>
          {watchedScope && TARGETED_SCOPES.has(watchedScope) && (
            <Form.Item name="targetsText" label={t('si.share.targetsFieldLabel')}>
              <Input data-testid="si-adjust-targets-input" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  )
}
