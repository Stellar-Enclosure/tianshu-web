import { PermissionButton } from '../permissions/access'
import { useEmbeddedWorkbench, useWorkbenchLeaveGuard } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, App, Button, Card, Col, Form, Input, InputNumber, Row, Select, Space, Tabs, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { DdcApiError } from '../api/client'
import { createSiResource, ddcSiQueryKeys, getSiResource, getSiResourceVersion, publishSiDraft, replaceSiDraft } from '../api/si'
import type { SiResourceItem } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import ScopeSelects from '../components/scope/ScopeSelects'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import SiReferencesPanel from './SiReferencesPanel'
import SiServiceBindingPanel from './SiServiceBindingPanel'

const SECRET_LEAK_PATTERN = /(sk-[A-Za-z0-9_-]{8,}|Bearer\s+(?!vault:\/\/)[A-Za-z0-9._-]+|"(?:apiKey|secret|password|token)"\s*:\s*"(?!vault:\/\/)[^"]+")/i

type McpTransport = 'STREAMABLE_HTTP' | 'SSE' | 'STDIO'

const readDocument = (text: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(text)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_MCP_DOCUMENT')
  return value as Record<string, unknown>
}

const capabilityFingerprint = (text?: string): string | undefined => {
  if (!text) return undefined
  try {
    const value = readDocument(text).capabilityFingerprint
    return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : undefined
  } catch {
    return undefined
  }
}

const parseStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

type Props = {
  resourceId?: string
  initialResource?: SiResourceItem
}

export default function McpEditorPage({ resourceId, initialResource }: Props = {}) {
  const { t } = usePageMessages('tianshu.si')
  const { embedded, activeTabKey } = useEmbeddedWorkbench()
  const { message } = App.useApp()
  const params = useParams()
  const navigate = useNavigate()
  const effectiveId = resourceId ?? params.id
  const isNew = !effectiveId || effectiveId === 'new'
  const tabKey = activeTabKey ?? (isNew ? '["tianshu","tianshu.page.siMcps.new"]' : JSON.stringify(['tianshu', 'tianshu.page.siMcps.detail', effectiveId]))

  const [bizCode, setBizCode] = useState('')
  const [namespaceCode, setNamespaceCode] = useState('default')
  const [envCode, setEnvCode] = useState('')
  const [appCode, setAppCode] = useState('')
  const [resourceKey, setResourceKey] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [description, setDescription] = useState('')
  const [mcpDocumentMode, setMcpDocumentMode] = useState(false)
  const [transport, setTransport] = useState<McpTransport>('STREAMABLE_HTTP')
  const [protocolVersion, setProtocolVersion] = useState('2025-11-25')
  const [endpoint, setEndpoint] = useState('')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState<string[]>([])
  const [headersJson, setHeadersJson] = useState('{}')
  const [envJson, setEnvJson] = useState('{}')
  const [credentialRef, setCredentialRef] = useState('')
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(30)
  const [rawSpecJson, setRawSpecJson] = useState('{}')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [secretLeakDetected, setSecretLeakDetected] = useState(false)
  const [conflictDetected, setConflictDetected] = useState(false)
  const [savedMarker, setSavedMarker] = useState<string | null>(null)

  const detailQuery = useQuery({
    queryKey: ddcSiQueryKeys.detail(effectiveId ?? 'new'),
    enabled: !isNew && !initialResource,
    initialData: initialResource,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => getSiResource(effectiveId!, { signal }),
  })

  const activeResource = detailQuery.data ?? initialResource
  const publishedVersion = activeResource?.currentVersionNo
  const publishedMcp = useQuery({
    queryKey: ddcSiQueryKeys.version(effectiveId ?? 'new', publishedVersion ?? ''),
    enabled: !isNew && publishedVersion != null && mcpDocumentMode,
    queryFn: ({ signal }) => getSiResourceVersion(effectiveId!, publishedVersion!, { signal }),
  })

  useEffect(() => {
    if (!activeResource) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setBizCode(activeResource.bizCode)
      setNamespaceCode(activeResource.namespaceCode || 'default')
      setEnvCode(activeResource.envCode)
      setAppCode(activeResource.appCode)
      setResourceKey(activeResource.resourceKey)
      setDisplayName(activeResource.displayName)
      setDescription(activeResource.description ?? '')
      setRawSpecJson(activeResource.specJson ?? '{}')
      try {
        const parsed = readDocument(activeResource.specJson ?? '{}')
        const versioned = 'schemaVersion' in parsed
        setMcpDocumentMode(versioned)
        const parsedTransport = typeof parsed.transport === 'string' ? parsed.transport.toUpperCase() : 'STREAMABLE_HTTP'
        const normalizedTransport: McpTransport =
          parsedTransport === 'STDIO' || parsedTransport === 'SSE' || parsedTransport === 'STREAMABLE_HTTP'
            ? parsedTransport
            : 'STREAMABLE_HTTP'
        setTransport(normalizedTransport)
        setProtocolVersion(
          typeof parsed.protocolVersion === 'string' && parsed.protocolVersion
            ? parsed.protocolVersion
            : normalizedTransport === 'SSE' ? 'legacy-2024-sse' : '2025-11-25',
        )
        setEndpoint(typeof parsed.endpoint === 'string' ? parsed.endpoint : '')
        setCommand(typeof parsed.command === 'string' ? parsed.command : '')
        setArgs(parseStringArray(parsed.args))
        setHeadersJson(parsed.headers ? JSON.stringify(parsed.headers, null, 2) : '{}')
        setEnvJson(parsed.env ? JSON.stringify(parsed.env, null, 2) : '{}')
        setCredentialRef(typeof parsed.credentialRef === 'string' ? parsed.credentialRef : '')
        setTimeoutSeconds(typeof parsed.timeoutSeconds === 'number' ? parsed.timeoutSeconds : 30)
      } catch {
        setMcpDocumentMode(true)
      }
    })
    return () => { active = false }
  }, [activeResource])

  const draftFingerprint = capabilityFingerprint(rawSpecJson)
  const publishedFingerprint = capabilityFingerprint(publishedMcp.data?.specJson)

  const currentDraftSignature = JSON.stringify([
    bizCode, envCode, appCode, resourceKey, displayName, description,
    mcpDocumentMode, transport, protocolVersion, endpoint, command, args,
    headersJson, envJson, credentialRef, timeoutSeconds, rawSpecJson,
  ])
  const emptyNewSignature = JSON.stringify([
    '', '', '', '', '', '',
    false, 'STREAMABLE_HTTP', '2025-11-25', '', '', [],
    '{}', '{}', '', 30, '{}',
  ])
  const isDirty = savedMarker !== null
    ? currentDraftSignature !== savedMarker
    : isNew
      ? currentDraftSignature !== emptyNewSignature
      : Boolean(activeResource && (
          displayName !== activeResource.displayName
          || description !== (activeResource.description ?? '')
          || rawSpecJson !== (activeResource.specJson ?? '{}')
        ))

  const handleTransportChange = (nextTransport: McpTransport) => {
    setTransport(nextTransport)
    if (nextTransport === 'SSE') {
      setProtocolVersion('legacy-2024-sse')
    } else if (protocolVersion === 'legacy-2024-sse') {
      setProtocolVersion('2025-11-25')
    }
  }

  const buildMcpSpecJson = (): string => {
    if (mcpDocumentMode) {
      readDocument(rawSpecJson)
      return rawSpecJson
    }
    const base = !isNew ? (() => {
      try { return readDocument(rawSpecJson) } catch { return {} }
    })() : {}
    const parsedHeaders = readDocument(headersJson.trim() || '{}')
    const parsedEnv = readDocument(envJson.trim() || '{}')

    if (!isNew
      && base.transport === transport
      && (base.protocolVersion ?? protocolVersion) === protocolVersion
      && (transport === 'STDIO' ? base.command === command : base.endpoint === endpoint)
      && JSON.stringify(base.headers ?? {}) === JSON.stringify(parsedHeaders)
      && JSON.stringify(base.env ?? {}) === JSON.stringify(parsedEnv)
      && JSON.stringify(base.args ?? []) === JSON.stringify(args)
      && (base.credentialRef ?? '') === credentialRef.trim()
      && (base.timeoutSeconds ?? 30) === timeoutSeconds) {
      return rawSpecJson
    }

    const next: Record<string, unknown> = {
      ...base,
      protocolVersion: protocolVersion.trim() || (transport === 'SSE' ? 'legacy-2024-sse' : '2025-11-25'),
      transport,
      timeoutSeconds,
      ...(credentialRef.trim() ? { credentialRef: credentialRef.trim() } : {}),
    }
    if (!credentialRef.trim()) delete next.credentialRef

    if (transport === 'STDIO') {
      delete next.endpoint
      next.command = command.trim()
      next.args = args
      next.env = parsedEnv
      next.headers = {}
    } else {
      delete next.command
      delete next.args
      delete next.env
      next.endpoint = endpoint.trim()
      next.headers = parsedHeaders
    }
    return JSON.stringify(next, null, 2)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      setValidationError(null)
      setSecretLeakDetected(false)
      setConflictDetected(false)

      if (isNew && (!bizCode.trim() || !envCode.trim() || !appCode.trim())) {
        setValidationError(t('si.mcp.scopeRequired'))
        throw new Error('MCP_FORM_INVALID')
      }
      if (!resourceKey.trim() || !displayName.trim()) {
        setValidationError(t('si.mcp.keyAndNameRequired'))
        throw new Error('MCP_FORM_INVALID')
      }
      if (!mcpDocumentMode) {
        if (transport === 'STDIO' && !command.trim()) {
          setValidationError(t('si.mcp.commandRequired'))
          throw new Error('MCP_FORM_INVALID')
        }
        if (transport !== 'STDIO' && !endpoint.trim()) {
          setValidationError(t('si.mcp.endpointRequired'))
          throw new Error('MCP_FORM_INVALID')
        }
      }

      let composed: string
      try {
        composed = buildMcpSpecJson()
      } catch {
        setValidationError(t('si.mcp.invalidJson'))
        throw new Error('MCP_FORM_INVALID')
      }

      if (SECRET_LEAK_PATTERN.test(composed)) {
        setSecretLeakDetected(true)
        throw new Error('SECRET_LEAK_PRECHECK')
      }

      if (isNew) {
        return createSiResource({
          bizCode: bizCode.trim(),
          namespaceCode: namespaceCode.trim() || 'default',
          envCode: envCode.trim(),
          appCode: appCode.trim(),
          kind: 'MCP',
          resourceKey: resourceKey.trim(),
          displayName: displayName.trim(),
          description: description.trim(),
          specJson: composed,
        })
      }
      return replaceSiDraft(effectiveId!, {
        expectedVersion: activeResource?.version ?? 0,
        displayName: displayName.trim(),
        description: description.trim(),
        specJson: composed,
      })
    },
    onSuccess: (saved) => {
      setSavedMarker(currentDraftSignature)
      message.success(t('si.editor.saveSuccess'))
      if (isNew) {
        navigate(`/si/mcps/${saved.id}`, { replace: true })
      } else {
        void detailQuery.refetch()
      }
    },
    onError: (error) => {
      if (error instanceof Error && (error.message === 'MCP_FORM_INVALID' || error.message === 'SECRET_LEAK_PRECHECK')) {
        return
      }
      if (error instanceof DdcApiError && error.status === 409) {
        setConflictDetected(true)
        return
      }
      message.error(formatAdminError(error, t))
    },
  })

  const publishMutation = useMutation({
    mutationFn: () =>
      publishSiDraft(effectiveId!, { expectedVersion: activeResource?.version ?? 0, changeNote: displayName }),
    onSuccess: () => {
      message.success(t('si.editor.publishSuccess'))
      void detailQuery.refetch()
    },
    onError: (err) => message.error(formatAdminError(err, t)),
  })

  useWorkbenchLeaveGuard(tabKey, {
    dirty: isDirty,
    pendingMutation: saveMutation.isPending || publishMutation.isPending,
  })

  const actionButtons = (
    <Space>
      <Button onClick={() => navigate('/si/mcps')}>{t('common.back')}</Button>
      {!isNew && (
        <PermissionButton
          resourceKey="tianshu.button.SiResourceEditorPage.publish"
          loading={publishMutation.isPending}
          onClick={() => publishMutation.mutate()}
        >
          {t('si.editor.publishBtn')}
        </PermissionButton>
      )}
      <PermissionButton
        resourceKey="tianshu.button.SiResourceEditorPage.write"
        type="primary"
        data-testid="si-save-draft-btn"
        loading={saveMutation.isPending}
        onClick={() => saveMutation.mutate()}
      >
        {t('si.editor.saveDraftBtn')}
      </PermissionButton>
    </Space>
  )

  const protocolOptions = transport === 'SSE'
    ? [{ value: 'legacy-2024-sse', label: 'legacy-2024-sse' }]
    : [
        { value: '2025-11-25', label: '2025-11-25' },
        { value: '2026-07-28', label: '2026-07-28' },
      ]

  return (
    <div style={{ width: '100%', flex: '1 1 0%', minHeight: 0, overflowY: 'auto', paddingBottom: 24 }}>
      {!embedded ? (
        <AdminPageHeader
          title={isNew ? t('si.mcp.createTitle') : t('si.mcp.editTitle')}
          extra={actionButtons}
        />
      ) : (
        <div style={{ marginBottom: 12 }}>{actionButtons}</div>
      )}

      {validationError && (
        <Alert type="error" showIcon title={validationError} style={{ marginBottom: 12 }} />
      )}
      {secretLeakDetected && (
        <Alert data-testid="si-secret-leak-alert" type="error" showIcon title={t('si.editor.secretLeakError')} style={{ marginBottom: 12 }} />
      )}
      {conflictDetected && (
        <Alert
          data-testid="si-conflict-alert"
          type="warning"
          showIcon
          title={t('si.editor.conflictAlert')}
          action={
            <Button size="small" onClick={() => void detailQuery.refetch()}>
              {t('si.editor.reloadBtn')}
            </Button>
          }
          style={{ marginBottom: 12 }}
        />
      )}

      <Form layout="vertical">
        <Card title={t('si.mcp.basicSection')} size="small" style={{ marginBottom: 16 }}>
          <Form.Item label={t('si.mcp.scopeLabel')} required={isNew}>
            {isNew ? (
              <ScopeSelects
                includeNamespace={false}
                value={{ bizCode, namespaceCode, env: envCode, appCode }}
                onChange={(next) => {
                  setBizCode(next.bizCode)
                  setEnvCode(next.env)
                  setAppCode(next.appCode)
                }}
              />
            ) : (
              <Space wrap>
                <Tag color="blue">{bizCode}</Tag>
                <Tag>{envCode}</Tag>
                <Tag color="geekblue">{appCode}</Tag>
              </Space>
            )}
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.mcp.keyLabel')} required>
                <Input
                  data-testid="si-resource-key-input"
                  placeholder={t('si.mcp.keyPlaceholder')}
                  value={resourceKey}
                  onChange={(e) => setResourceKey(e.target.value)}
                  disabled={!isNew}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.mcp.nameLabel')} required>
                <Input
                  data-testid="mcp-display-name-input"
                  placeholder={t('si.mcp.namePlaceholder')}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label={t('si.editor.descriptionLabel')}>
            <Input.TextArea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Form.Item>
        </Card>

        {!mcpDocumentMode ? (
          <Card title={t('si.mcp.connectionSection')} size="small" style={{ marginBottom: 16 }}>
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item label={t('si.mcp.transportLabel')} required>
                  <Select<McpTransport>
                    data-testid="si-mcp-transport-select"
                    value={transport}
                    onChange={handleTransportChange}
                    options={[
                      { value: 'STREAMABLE_HTTP', label: t('si.transport.STREAMABLE_HTTP') },
                      { value: 'SSE', label: t('si.transport.SSE') },
                      { value: 'STDIO', label: t('si.transport.STDIO') },
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label={t('si.mcp.protocolVersionLabel')} required>
                  <Select
                    value={protocolVersion}
                    onChange={setProtocolVersion}
                    options={protocolOptions}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item label={t('si.mcp.timeoutSecondsLabel')}>
                  <InputNumber min={1} max={300} value={timeoutSeconds} onChange={(v) => setTimeoutSeconds(v ?? 30)} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>

            {transport === 'STDIO' ? (
              <>
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item label={t('si.mcp.commandLabel')} required>
                      <Input
                        data-testid="si-mcp-command-input"
                        placeholder={t('si.mcp.commandPlaceholder')}
                        value={command}
                        onChange={(e) => setCommand(e.target.value)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item label={t('si.mcp.argsLabel')}>
                      <Select
                        mode="tags"
                        value={args}
                        onChange={setArgs}
                        placeholder={t('si.mcp.argsPlaceholder')}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item label={t('si.mcp.envLabel')}>
                  <Input.TextArea
                    rows={3}
                    spellCheck={false}
                    value={envJson}
                    onChange={(e) => setEnvJson(e.target.value)}
                  />
                </Form.Item>
              </>
            ) : (
              <>
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item label={t('si.mcp.endpointLabel')} required>
                      <Input
                        data-testid="si-mcp-endpoint-input"
                        placeholder={t('si.mcp.endpointPlaceholder')}
                        value={endpoint}
                        onChange={(e) => setEndpoint(e.target.value)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item label={t('si.mcp.credentialRefLabel')}>
                      <Input
                        placeholder={t('si.mcp.credentialRefPlaceholder')}
                        value={credentialRef}
                        onChange={(e) => setCredentialRef(e.target.value)}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item label={t('si.editor.headersLabel')}>
                  <Input.TextArea
                    data-testid="si-mcp-headers-secret-check"
                    rows={3}
                    spellCheck={false}
                    value={headersJson}
                    onChange={(e) => setHeadersJson(e.target.value)}
                  />
                </Form.Item>
              </>
            )}
          </Card>
        ) : (
          <Card title={t('si.mcp.versionedSection')} size="small" style={{ marginBottom: 16 }}>
            <Form.Item label={t('si.editor.specJsonLabel')}>
              <Input.TextArea
                data-testid="si-spec-json"
                rows={15}
                spellCheck={false}
                value={rawSpecJson}
                onChange={(e) => setRawSpecJson(e.target.value)}
              />
            </Form.Item>
            <dl>
              <dt>{t('si.editor.draftFingerprint')}</dt>
              <dd><code>{draftFingerprint ?? '—'}</code></dd>
              {publishedVersion != null && (
                <>
                  <dt>{t('si.editor.publishedFingerprint')} / {publishedVersion}</dt>
                  <dd><code>{publishedFingerprint ?? '—'}</code></dd>
                  {draftFingerprint && publishedFingerprint && draftFingerprint !== publishedFingerprint && (
                    <dd>{t('si.editor.fingerprintChanged')}</dd>
                  )}
                </>
              )}
            </dl>
          </Card>
        )}
      </Form>

      {!isNew && activeResource && (
        <Tabs
          items={[
            {
              key: 'references',
              label: t('si.editor.referencesTab'),
              children: <SiReferencesPanel resourceId={activeResource.id} versionNo={activeResource.currentVersionNo ?? 1} />,
            },
            {
              key: 'binding',
              label: t('si.editor.bindingTab'),
              children: <SiServiceBindingPanel resource={activeResource} onUpdated={() => void detailQuery.refetch()} />,
            },
          ]}
        />
      )}
    </div>
  )
}
