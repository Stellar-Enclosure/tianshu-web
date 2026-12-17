import { currentCatalogTarget } from '../components/scope/CatalogTargetInputs'
import { WorkspaceList, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useDdcPermission } from '../permissions/access'
import { useAdminI18n, usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Card, Space, Tag, Typography } from 'antd'
import { useCallback, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ddcI18nQueryKeys, pageI18nPages, type DdcI18nPageSummary, type DdcCatalogTarget, type DdcI18nPageParams } from '../api/i18n'
import { useAuth } from '../auth/AuthContext'
import AdminPageHeader from '../components/page/AdminPageHeader'
import ScopeSelects, { type ScopeValue } from '../components/scope/ScopeSelects'
import { configuredInitialScope } from '../lib/scopeDefaults'
import I18nPageEditor from './I18nPageEditor'
import { initializeAdminI18n } from '../api/adminI18n'

const emptyFilterScope: ScopeValue = { bizCode: '', namespaceCode: '', env: '', appCode: '' }

function I18nPageContent() {
  const { t } = usePageMessages('tianshu.i18n')
  const { embedded } = useEmbeddedWorkbench()
  const { authorization } = useAuth()
  const mayWrite = useDdcPermission('tianshu.button.I18nPageEditor.write')
  const { bootstrap, refresh } = useAdminI18n()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const baseTarget = currentCatalogTarget(authorization!.binding)
  const [scope, setScope] = useState<DdcCatalogTarget>(() => ({
    ...baseTarget,
    catalogScopeId: searchParams.get('catalogScopeId') ?? authorization!.binding.catalogScope.catalogScopeId,
    catalogActivationVersion: searchParams.get('catalogActivationVersion') ?? authorization!.binding.catalogVersion,
    bizCode: searchParams.get('bizCode') ?? '',
    namespaceCode: searchParams.get('namespaceCode') ?? '',
    env: searchParams.get('env') ?? '',
    appCode: searchParams.get('appCode') ?? '',
  }))
  const [submittedScope, setSubmittedScope] = useState(scope)
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [selectedPage, setSelectedPage] = useState<string | null>(() => searchParams.has('sourcePage') ? 'new' : null)
  const [createScope, setCreateScope] = useState<ScopeValue>(() => ({
    bizCode: searchParams.get('bizCode') || configuredInitialScope.bizCode || 'ziwei',
    namespaceCode: searchParams.get('namespaceCode') || 'default',
    env: searchParams.get('env') || configuredInitialScope.env || 'test',
    appCode: searchParams.get('appCode') || configuredInitialScope.appCode || 'tianshu',
  }))
  const leaveGuard = useRef<() => Promise<boolean>>(async () => true)
  const onGuardChange = useCallback((guard: () => Promise<boolean>) => { leaveGuard.current = guard }, [])

  const initialize = useMutation({
    mutationFn: initializeAdminI18n,
    onSuccess: async (result) => {
      message.success(t('admin.initialized', result))
      await queryClient.invalidateQueries({ queryKey: ddcI18nQueryKeys.all() })
      await refresh()
    },
    onError: (error) => message.error(formatAdminError(error, t)),
  })

  const params: DdcI18nPageParams = {
    ...(submittedScope.bizCode.trim() ? { bizCode: submittedScope.bizCode.trim() } : {}),
    ...(submittedScope.namespaceCode.trim() ? { namespaceCode: submittedScope.namespaceCode.trim() } : {}),
    ...(submittedScope.env.trim() ? { env: submittedScope.env.trim() } : {}),
    ...(submittedScope.appCode.trim() ? { appCode: submittedScope.appCode.trim() } : {}),
    pageNo,
    pageSize,
  }
  const pagesQuery = useQuery({
    queryKey: ddcI18nQueryKeys.pages(params),
    queryFn: ({ signal }) => pageI18nPages(params, { signal }),
  })

  const selectPage = async (id: string) => {
    if (id === selectedPage || !(await leaveGuard.current())) return
    if (id === 'new') {
      setCreateScope({
        bizCode: submittedScope.bizCode || scope.bizCode || 'ziwei',
        namespaceCode: submittedScope.namespaceCode || scope.namespaceCode || 'default',
        env: submittedScope.env || scope.env || 'test',
        appCode: submittedScope.appCode || scope.appCode || 'tianshu',
      })
    }
    setSelectedPage(id)
  }

  const editorScope: DdcCatalogTarget = selectedPage === 'new'
    ? {
        ...submittedScope,
        bizCode: createScope.bizCode || 'ziwei',
        namespaceCode: createScope.namespaceCode || 'default',
        env: createScope.env || 'test',
        appCode: createScope.appCode || 'tianshu',
      }
    : {
        ...submittedScope,
        bizCode: submittedScope.bizCode || scope.bizCode || 'ziwei',
        namespaceCode: submittedScope.namespaceCode || scope.namespaceCode || 'default',
        env: submittedScope.env || scope.env || 'test',
        appCode: submittedScope.appCode || scope.appCode || 'tianshu',
      }

  const columns: readonly WorkspaceTableColumn<DdcI18nPageSummary>[] = [
    { title: t('fields.pageCode'), dataIndex: 'pageCode', key: 'pageCode', fieldType: 'text', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: t('fields.name'), dataIndex: 'name', key: 'name', fieldType: 'text' },
    { title: t('fields.bizCode'), dataIndex: 'bizCode', key: 'bizCode', fieldType: 'text', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: t('fields.appCode'), dataIndex: 'appCode', key: 'appCode', fieldType: 'text', render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: t('fields.envCode'), dataIndex: 'env', key: 'env', fieldType: 'enum', render: (value: string) => <Tag>{value}</Tag> },
    { title: t('fields.defaultLocale'), dataIndex: 'defaultLocale', key: 'defaultLocale', fieldType: 'enum' },
    {
      title: t('fields.publishedVersion'),
      dataIndex: 'publishedVersion',
      key: 'publishedVersion',
      fieldType: 'text',
      render: (_, row) => row.publishedVersion === null
        ? <Tag>{t('status.unpublished')}</Tag> : <Tag color="green">{t('status.version', { version: row.publishedVersion })}</Tag>,
    },
    {
      title: t('common.actions'),
      key: 'actions',
      isAction: true,
      render: (_, row) => <Button size="small" onClick={() => void selectPage(row.id)}
        aria-label={t('actions.editPage', { pageCode: row.pageCode })}>{t('common.edit')}</Button>,
    },
  ]

  return (
    <div className="tianshu-list-page">
      {!embedded && <AdminPageHeader title={t('title')} />}
      <WorkspaceList
        ariaLabel={t('title')}
        preserveTableOnEmpty
        filters={(
          <Space wrap>
            <ScopeSelects
              includeNamespace={false}
              value={scope}
              onChange={(next) => setScope({ ...scope, ...next })}
            />
            <Button type="primary" onClick={() => {
              void (async () => {
                if (!(await leaveGuard.current())) return
                setSelectedPage(null)
                setSubmittedScope(scope)
                setPageNo(1)
              })()
            }}>{t('actions.searchPages')}</Button>
            <Button onClick={() => {
              void (async () => {
                if (!(await leaveGuard.current())) return
                setSelectedPage(null)
                const cleared = { ...scope, ...emptyFilterScope }
                setScope(cleared)
                setSubmittedScope(cleared)
                setPageNo(1)
              })()
            }}>{t('common.reset')}</Button>
          </Space>
        )}
        actions={(
          <Space wrap>
            <Button type="primary" disabled={!mayWrite}
              onClick={() => void selectPage('new')}>{t('actions.createPage')}</Button>
            {bootstrap && (
              <Button onClick={() => void (async () => {
                if (!bootstrap || !(await leaveGuard.current())) return
                setSelectedPage(null)
                setScope({ ...scope, ...bootstrap.scope })
                setSubmittedScope({ ...scope, ...bootstrap.scope })
                setPageNo(1)
              })()}>{t('admin.open')}</Button>
            )}
            {bootstrap && (
              <Button disabled={!mayWrite || !bootstrap.canInitialize} loading={initialize.isPending}
                onClick={() => void (async () => {
                  if (await leaveGuard.current()) initialize.mutate()
                })()}>{t('admin.initialize')}</Button>
            )}
          </Space>
        )}
        pageState={{
          loading: false,
          error: undefined,
          empty: false,
        }}
        table={pagesQuery.isError ? (
          <div style={{ padding: 24 }}>
            <Alert
              type="error"
              showIcon
              title={t('feedback.listFailed')}
              description={formatAdminError(pagesQuery.error, t)}
              action={<Button size="small" onClick={() => { void pagesQuery.refetch() }}>{t('common.retry')}</Button>}
            />
          </div>
        ) : (
          <WorkspaceTable<DdcI18nPageSummary>
            rowKey="id"
            columns={columns}
            dataSource={pagesQuery.data?.records ?? []}
            loading={pagesQuery.isPending || pagesQuery.isFetching}
            locale={{ emptyText: t('empty.pages') }}
          />
        )}
        pagination={!pagesQuery.isError ? {
          mode: 'page',
          current: pageNo,
          pageSize,
          total: pagesQuery.data?.page.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          onChange: (nextPage, nextSize) => {
            setPageNo(nextSize === pageSize ? nextPage : 1)
            setPageSize(nextSize)
          },
        } : undefined}
        footer={!pagesQuery.isError && pagesQuery.data ? t('list.total', { total: pagesQuery.data.page.total }) : undefined}
      />
      {selectedPage && (
        <>
          {selectedPage === 'new' && (
            <Card size="small" style={{ marginTop: 12 }}>
              <ScopeSelects
                includeNamespace={false}
                value={createScope}
                onChange={setCreateScope}
              />
            </Card>
          )}
          <I18nPageEditor
            scope={editorScope}
            pageId={selectedPage === 'new' ? null : selectedPage}
            initialPageCode={selectedPage === 'new' ? (searchParams.get('sourcePage') ?? '') : ''}
            onCreated={(created) => { if (created.id) setSelectedPage(created.id) }}
            onGuardChange={onGuardChange}
          />
        </>
      )}
    </div>
  )
}

export default function I18nPage() {
  const { authorization } = useAuth()
  return <I18nPageContent key={JSON.stringify(authorization?.binding)} />
}
