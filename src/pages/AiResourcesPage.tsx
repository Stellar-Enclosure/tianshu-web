import {useDdcWritable} from '../permissions/FieldCatalog'
import {PermissionButton, useDdcPermission} from '../permissions/access'
import { DEFAULT_WORKSPACE_PAGE_SIZE, DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { DdcApiError } from '../api/client'
import {
  createAiResource,
  deleteAiResource,
  ddcAiQueryKeys,
  pageAiResources,
} from '../api/ai'
import type {
  DdcAiContent,
  DdcAiCreateCommand,
  DdcAiKind,
  DdcAiResourcePageParams,
  DdcAiResourceSummary,
} from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import AppSelect from '../components/scope/AppSelect'
import BizSelect from '../components/scope/BizSelect'
import EnvSelect from '../components/scope/EnvSelect'
import ScopeSelects, { type ScopeValue } from '../components/scope/ScopeSelects'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { formatTime } from '../lib/query'

type Props = { kind: DdcAiKind }

const emptyScope: ScopeValue = { bizCode: '', namespaceCode: '', env: '', appCode: '' }
const PAGE_SIZE = DEFAULT_WORKSPACE_PAGE_SIZE

const scopeFromSearch = (params: URLSearchParams): ScopeValue => ({
  bizCode: params.get('bizCode') ?? '',
  namespaceCode: params.get('namespaceCode') ?? '',
  env: params.get('env') ?? '',
  appCode: params.get('appCode') ?? '',
})

const pageNumberFromSearch = (params: URLSearchParams): number => {
  const value = Number(params.get('pageNo') ?? 1)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
}

const isForbidden = (error: unknown): boolean =>
  error instanceof DdcApiError && error.status === 403

const initialDraft = (kind: DdcAiKind): DdcAiContent => kind === 'PROMPT'
  ? { promptText: '', nodes: [] }
  : {
    promptText: null,
    nodes: [
      { path: '', nodeType: 'DIRECTORY', content: null },
      { path: 'SKILL.md', nodeType: 'FILE', content: '' },
    ],
  }

export default function AiResourcesPage({ kind }: Props) {
  const [searchParams] = useSearchParams()
  return <AiResourcesPageInner key={`${kind}:${searchParams.toString()}`} kind={kind} />
}

function AiResourcesPageInner({ kind }: Props) {
  const { t, locale } = usePageMessages('tianshu.ai.resources')
  const { embedded } = useEmbeddedWorkbench()
  const fieldsWritable = useDdcWritable('DdcAiCreateCommand')
  const mayMutate = useDdcPermission('tianshu.button.AiResourcesPage.ai_write') && fieldsWritable
  const { message, modal } = App.useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [draftScope, setDraftScope] = useState(() => scopeFromSearch(searchParams))
  const [resourceKeyPrefix, setResourceKeyPrefix] = useState(searchParams.get('resourceKeyPrefix') ?? '')
  const [createOpen, setCreateOpen] = useState(false)
  const [createScope, setCreateScope] = useState<ScopeValue>(() => scopeFromSearch(searchParams))
  const [createFailure, setCreateFailure] = useState<{ error?: unknown; messageText?: string }>()
  const [resourceKey, setResourceKey] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [description, setDescription] = useState('')
  const [promptText, setPromptText] = useState('')
  const [skillFileText, setSkillFileText] = useState('')

  const [pageSize, setPageSize] = useState<number>(PAGE_SIZE)
  const submittedScope = useMemo(() => scopeFromSearch(searchParams), [searchParams])
  const pageNo = pageNumberFromSearch(searchParams)
  const params: DdcAiResourcePageParams = {
    ...(submittedScope.bizCode.trim() ? { bizCode: submittedScope.bizCode.trim() } : {}),
    ...(submittedScope.namespaceCode.trim() ? { namespaceCode: submittedScope.namespaceCode.trim() } : {}),
    ...(submittedScope.env.trim() ? { env: submittedScope.env.trim() } : {}),
    ...(submittedScope.appCode.trim() ? { appCode: submittedScope.appCode.trim() } : {}),
    kind,
    resourceKeyPrefix: searchParams.get('resourceKeyPrefix') || undefined,
    pageNo,
    pageSize,
  }
  const resourcesQuery = useQuery({
    queryKey: ddcAiQueryKeys.resources(params),
    queryFn: ({ signal }) => pageAiResources(params, { signal }),
  })

  const createMutation = useMutation({
    mutationFn: (command: DdcAiCreateCommand) => createAiResource(command),
    onSuccess: async (result) => {
      message.success(t('resources.created'))
      await queryClient.invalidateQueries({ queryKey: ddcAiQueryKeys.all() })
      setCreateOpen(false)
      navigate(`/ai/${kind === 'PROMPT' ? 'prompts' : 'skills'}/${encodeURIComponent(result.resource.id)}`)
    },
    onError: (error: unknown) => setCreateFailure({ error }),
  })

  const deleteMutation = useMutation({
    mutationFn: (resource: DdcAiResourceSummary) =>
      deleteAiResource(resource.id, resource.revision),
    onSuccess: async () => {
      message.success(t('resources.deleted'))
      await queryClient.invalidateQueries({ queryKey: ddcAiQueryKeys.all() })
    },
    onError: (error: unknown) => message.error(
      isForbidden(error) ? t('resources.deleteDenied') : formatAdminError(error, t),
    ),
  })

  const updateUrl = (scope: ScopeValue, prefix: string, nextPage = 1) => {
    const next = new URLSearchParams()
    Object.entries(scope).forEach(([key, value]) => {
      if (value.trim() !== '') next.set(key, value.trim())
    })
    if (prefix.trim() !== '') next.set('resourceKeyPrefix', prefix.trim())
    if (nextPage > 1) next.set('pageNo', String(nextPage))
    setSearchParams(next)
  }

  const openCreate = () => {
    if (!mayMutate) return
    setCreateScope({
      bizCode: draftScope.bizCode || submittedScope.bizCode || 'ziwei',
      namespaceCode: draftScope.namespaceCode || submittedScope.namespaceCode || 'default',
      env: draftScope.env || submittedScope.env || 'test',
      appCode: draftScope.appCode || submittedScope.appCode || 'tianji',
    })
    setResourceKey('')
    setDisplayName('')
    setDescription('')
    setPromptText('')
    setSkillFileText('')
    setCreateFailure(undefined)
    createMutation.reset()
    setCreateOpen(true)
  }

  const confirmDelete = (resource: DdcAiResourceSummary) => {
    if (!mayMutate) return
    modal.confirm({
      title: t('resources.deleteTitle', { name: resource.displayName }),
      content: t('resources.deleteWarning'),
      okText: t('resources.confirmDelete'),
      okButtonProps: { danger: true, loading: deleteMutation.isPending },
      cancelText: t('common.cancel'),
      onOk: () => deleteMutation.mutateAsync(resource),
    })
  }

  const columns: readonly WorkspaceTableColumn<DdcAiResourceSummary>[] = [
    {
      title: t('resources.resourceKey'),
      dataIndex: 'resourceKey',
      key: 'resourceKey',
      fieldType: 'text',
      render: (value: string) => <Typography.Text code>{value}</Typography.Text>,
    },
    { title: t('common.name'), dataIndex: 'displayName', key: 'displayName', fieldType: 'text' },
    {
      title: t('scope.bizLabel'),
      key: 'bizCode',
      fieldType: 'text',
      render: (_: unknown, row) => <Typography.Text code>{row.scope.bizCode}</Typography.Text>,
    },
    {
      title: t('scope.appLabel'),
      key: 'appCode',
      fieldType: 'text',
      render: (_: unknown, row) => <Typography.Text code>{row.scope.appCode}</Typography.Text>,
    },
    {
      title: t('scope.envLabel'),
      key: 'env',
      fieldType: 'enum',
      render: (_: unknown, row) => <Tag>{row.scope.env}</Tag>,
    },
    {
      title: t('common.description'),
      dataIndex: 'description',
      key: 'description',
      fieldType: 'text',
      ellipsis: true,
      render: (value: string) => value || '—',
    },
    {
      title: t('resources.publicationStatus'),
      dataIndex: 'currentVersionNo',
      key: 'currentVersionNo',
      fieldType: 'text',
      render: (_: unknown, row) => row.currentVersionNo === null
        ? <Tag>{t('resources.unpublished')}</Tag>
        : <Tag color="green">{t('resources.currentVersion', { version: row.currentVersionNo })}</Tag>,
    },
    {
      title: t('resources.lastModified'),
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      fieldType: 'datetime',
      render: (value: string) => formatTime(value, locale),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      isAction: true,
      render: (_: unknown, row) => (
        <Space>
          <Button type="link" size="small" onClick={() => navigate(`/ai/${kind === 'PROMPT' ? 'prompts' : 'skills'}/${encodeURIComponent(row.id)}`)}>
            {t('common.edit')}
          </Button>
          <PermissionButton resourceKey="tianshu.button.AiResourcesPage.ai_write" danger type="link" size="small" onClick={() => confirmDelete(row)}>
            {t('common.delete')}
          </PermissionButton>
        </Space>
      ),
    },
  ]

  const submitCreate = () => {
    setCreateFailure(undefined)
    if (!createScope.bizCode.trim() || !createScope.env.trim() || !createScope.appCode.trim()) {
      setCreateFailure({ messageText: t('resources.scopeIncompleteCreate') })
      return
    }
    const draft = initialDraft(kind)
    if (kind === 'PROMPT') {
      draft.promptText = promptText
    } else {
      draft.nodes = draft.nodes.map((node) => node.path === 'SKILL.md'
        ? { ...node, content: skillFileText }
        : node)
    }
    createMutation.mutate({
      scope: {
        bizCode: createScope.bizCode.trim(),
        namespaceCode: createScope.namespaceCode.trim() || 'default',
        env: createScope.env.trim(),
        appCode: createScope.appCode.trim(),
      },
      kind,
      resourceKey,
      displayName,
      description,
      draft,
    })
  }

  const denied = isForbidden(resourcesQuery.error)
  const queryFailure = resourcesQuery.isError && !denied

  return (
    <div className="tianshu-list-page">
      {!embedded && (
        <AdminPageHeader
          title={kind === 'PROMPT' ? t('resources.promptTitle') : t('resources.skillTitle')}
        />
      )}

      <WorkspaceList
        ariaLabel={kind === 'PROMPT' ? t('resources.promptTitle') : t('resources.skillTitle')}
        preserveTableOnEmpty
        search={{
          fields: [
            {
              key: 'bizCode',
              label: t('scope.bizLabel'),
              control: (
                <BizSelect
                  value={draftScope.bizCode}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.bizLabel')}
                  onChange={(bizCode) => setDraftScope({ ...draftScope, bizCode, appCode: '' })}
                />
              ),
            },
            {
              key: 'env',
              label: t('scope.envLabel'),
              control: (
                <EnvSelect
                  value={draftScope.env}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.envLabel')}
                  onChange={(env) => setDraftScope({ ...draftScope, env })}
                />
              ),
            },
            {
              key: 'appCode',
              label: t('scope.appLabel'),
              control: (
                <AppSelect
                  value={draftScope.appCode}
                  bizCode={draftScope.bizCode}
                  placeholder={t('common.selectPlaceholder')}
                  ariaLabel={t('scope.appLabel')}
                  onChange={(appCode) => setDraftScope({ ...draftScope, appCode })}
                />
              ),
            },
            {
              key: 'resourceKeyPrefix',
              label: t('resources.keyPrefix'),
              control: (
                <Input
                  aria-label={t('resources.keyPrefix')}
                  placeholder={t('common.inputPlaceholder')}
                  maxLength={128}
                  value={resourceKeyPrefix}
                  onChange={(event) => setResourceKeyPrefix(event.target.value)}
                />
              ),
            },
          ],
          onSearch: () => updateUrl(draftScope, resourceKeyPrefix),
          onReset: () => {
            setDraftScope({ ...emptyScope })
            setResourceKeyPrefix('')
            updateUrl(emptyScope, '')
          },
          searchLabel: t('common.search'),
          resetLabel: t('common.reset'),
        }}
        actions={!denied ? (
          <PermissionButton resourceKey="tianshu.button.AiResourcesPage.ai_write" type="primary" onClick={openCreate}>
            {t('resources.createKind', { kind: t(`resources.kind.${kind}`) })}
          </PermissionButton>
        ) : undefined}
        pageState={{
          loading: false,
          error: undefined,
          empty: false,
        }}
        table={(denied || queryFailure) ? (
          <div style={{ padding: 24 }}>
            <Alert
              type="error"
              showIcon
              title={denied ? t('resources.readDenied') : t('resources.readFailed')}
              description={formatAdminError(resourcesQuery.error, t)}
              action={!denied ? (
                <Button size="small" onClick={() => { void resourcesQuery.refetch() }}>
                  {t('common.retry')}
                </Button>
              ) : undefined}
            />
          </div>
        ) : (
          <WorkspaceTable<DdcAiResourceSummary>
            rowKey="id"
            columns={columns}
            dataSource={resourcesQuery.data?.records ?? []}
            loading={resourcesQuery.isPending || resourcesQuery.isFetching}
            locale={{ emptyText: t('resources.emptyKind', { kind: t(`resources.kind.${kind}`) }) }}
          />
        )}
        pagination={!denied && !queryFailure ? {
          mode: 'page',
          current: pageNo,
          pageSize,
          total: resourcesQuery.data?.page.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: (nextPage, nextSize) => {
            if (nextSize !== pageSize) {
              setPageSize(nextSize)
              updateUrl(submittedScope, params.resourceKeyPrefix ?? '', 1)
              return
            }
            updateUrl(submittedScope, params.resourceKeyPrefix ?? '', nextPage)
          },
        } : undefined}
        footer={!denied && !queryFailure && resourcesQuery.data ? t('common.total', { total: resourcesQuery.data.page.total }) : undefined}
      />

      <Modal
        title={t('resources.createKindDraft', { kind: t(`resources.kind.${kind}`) })}
        open={createOpen}
        onCancel={() => {
          if (!createMutation.isPending) setCreateOpen(false)
        }}
        onOk={() => { if (mayMutate) submitCreate() }}
        okButtonProps={{disabled: !mayMutate}}
        okText={t('resources.createDraft')}
        cancelText={t('common.cancel')}
        confirmLoading={createMutation.isPending}
        destroyOnHidden
      >
        <Form disabled={!mayMutate} layout="vertical">
          {createFailure && (
            <Alert
              type="error"
              showIcon
              title={
                createFailure.messageText
                  ?? (isForbidden(createFailure.error) ? t('resources.createDenied') : formatAdminError(createFailure.error, t))
              }
              style={{ marginBottom: 12 }}
            />
          )}
          <Form.Item required>
            <ScopeSelects includeNamespace={false} value={createScope} onChange={setCreateScope} />
          </Form.Item>
          <Form.Item label={t('resources.resourceKey')} required>
            <Input
              aria-label={t('resources.resourceKey')}
              maxLength={128}
              value={resourceKey}
              onChange={(event) => setResourceKey(event.target.value)}
            />
          </Form.Item>
          <Form.Item label={t('resources.displayName')} required>
            <Input
              aria-label={t('resources.displayName')}
              maxLength={128}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </Form.Item>
          <Form.Item label={t('common.description')}>
            <Input.TextArea
              aria-label={t('common.description')}
              maxLength={2048}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Form.Item>
          {kind === 'PROMPT' ? (
            <Form.Item label={t('resources.promptContent')} required>
              <Input.TextArea
                aria-label={t('resources.promptContent')}
                rows={10}
                value={promptText}
                onChange={(event) => setPromptText(event.target.value)}
              />
            </Form.Item>
          ) : (
            <Form.Item label={t('resources.skillInitialContent')}>
              <Input.TextArea
                aria-label={t('resources.skillInitialContent')}
                rows={8}
                value={skillFileText}
                onChange={(event) => setSkillFileText(event.target.value)}
              />
              <Typography.Text type="secondary">{t('resources.initialFileHint')}</Typography.Text>
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  )
}
