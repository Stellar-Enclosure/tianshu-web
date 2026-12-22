import { defineMessages } from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Spin } from 'antd'
import { useParams, useSearchParams } from 'react-router-dom'
import { ddcSiQueryKeys, getSiResource } from '../api/si'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import { useDdcPermission } from '../permissions/access'
import AgentEditorPage from './AgentEditorPage'
import McpEditorPage from './McpEditorPage'

export const siEditorMessages = defineMessages([
  { pageCode: 'tianshu.si', key: 'si.editor.editTitle', defaultLocale: 'zh-CN', defaults: { 'zh-CN': '编辑智能体与 MCP 资源', 'en-US': 'Edit Agent or MCP Resource' } },
])

export default function SiResourceEditorPage() {
  const { t } = usePageMessages('tianshu.si')
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const isNew = !id || id === 'new'
  const canReadAgents = useDdcPermission('tianshu.page.siAgents')
  const canReadMcps = useDdcPermission('tianshu.page.siMcps')
  const selectedKind = isNew ? searchParams.get('kind') : undefined

  const detailQuery = useQuery({
    queryKey: ddcSiQueryKeys.detail(id ?? 'new'),
    enabled: !isNew,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => getSiResource(id!, { signal }),
  })

  if (isNew) {
    if (selectedKind === 'MCP' ? !canReadMcps : !canReadAgents) return <Alert type="warning" title={t('error.forbidden')} />
    return searchParams.get('kind') === 'MCP' ? <McpEditorPage /> : <AgentEditorPage />
  }

  if (detailQuery.isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
        <Spin />
      </div>
    )
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          title={formatAdminError(detailQuery.error, t)}
          action={<Button size="small" onClick={() => void detailQuery.refetch()}>{t('common.retry')}</Button>}
        />
      </div>
    )
  }

  if (detailQuery.data.kind === 'MCP' ? !canReadMcps : !canReadAgents) return <Alert type="warning" title={t('error.forbidden')} />
  return detailQuery.data.kind === 'MCP'
    ? <McpEditorPage resourceId={id} initialResource={detailQuery.data} />
    : <AgentEditorPage resourceId={id} initialResource={detailQuery.data} />
}
