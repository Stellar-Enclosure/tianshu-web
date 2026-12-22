import { PermissionButton, useDdcPermission } from '../permissions/access'
import { useEmbeddedWorkbench, useWorkbenchLeaveGuard } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, App, Button, Card, Col, Collapse, Form, Input, InputNumber, Row, Select, Space, Tabs, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { pageAiResources } from '../api/ai'
import { DdcApiError } from '../api/client'
import { createSiResource, ddcSiQueryKeys, getSiResource, publishSiDraft, replaceSiDraft, searchSiResources } from '../api/si'
import type { SiResourceItem } from '../api/types'
import AdminPageHeader from '../components/page/AdminPageHeader'
import ScopeSelects from '../components/scope/ScopeSelects'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatAdminError } from '../i18n/errors'
import SiReferencesPanel from './SiReferencesPanel'
import SiServiceBindingPanel from './SiServiceBindingPanel'
import AgentRagPolicyFields, {validRagPolicyBudgets, type AgentRagPolicy} from './AgentRagPolicyFields'

const SECRET_LEAK_PATTERN = /(sk-[A-Za-z0-9_-]{8,}|Bearer\s+(?!vault:\/\/)[A-Za-z0-9._-]+|"(?:apiKey|secret|password|token)"\s*:\s*"(?!vault:\/\/)[^"]+")/i

const parseStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []

const parseOptionalJsonObject = (text: string): Record<string, unknown> | undefined => {
  const trimmed = text.trim()
  if (!trimmed) return undefined
  const parsed: unknown = JSON.parse(trimmed)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_JSON_OBJECT')
  }
  return parsed as Record<string, unknown>
}

type SandboxMode = '' | 'DISABLED' | 'SCRIPT' | 'WORKSPACE'

const objectFields = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const readAgentEditorFields = (document: Record<string, unknown>) => {
  const runtime = objectFields(document.runtime)
  const sandbox = objectFields(document.sandbox)
  const mode: SandboxMode = sandbox.mode === 'DISABLED' || sandbox.mode === 'SCRIPT' || sandbox.mode === 'WORKSPACE'
    ? sandbox.mode
    : ''
  return {
    modelKey: typeof document.modelKey === 'string' && document.modelKey ? document.modelKey : 'gpt-6-luna',
    systemInstruction: typeof document.systemInstruction === 'string' ? document.systemInstruction : '',
    maxSteps: typeof runtime.maxSteps === 'number' ? runtime.maxSteps : 8,
    timeoutSeconds: typeof runtime.timeoutSeconds === 'number' ? runtime.timeoutSeconds : 60,
    temperature: typeof runtime.temperature === 'number' ? runtime.temperature : 0.2,
    maxTokens: typeof runtime.maxTokens === 'number' ? runtime.maxTokens : null,
    capabilities: parseStringArray(document.capabilities),
    promptKeys: parseStringArray(document.promptKeys),
    skillKeys: parseStringArray(document.skillKeys),
    mcpServerKeys: parseStringArray(document.mcpServerKeys),
    subAgentKeys: parseStringArray(document.subAgentKeys),
    inputSchemaJson: document.inputSchema ? JSON.stringify(document.inputSchema, null, 2) : '',
    outputSchemaJson: document.outputSchema ? JSON.stringify(document.outputSchema, null, 2) : '',
    ragPolicy: document.ragPolicy && typeof document.ragPolicy === 'object' && !Array.isArray(document.ragPolicy)
      ? document.ragPolicy as AgentRagPolicy : undefined,
    sandboxMode: mode,
    sandboxMaxToolCalls: typeof sandbox.maxToolCalls === 'number' ? sandbox.maxToolCalls : null,
    sandboxTimeoutSeconds: typeof sandbox.timeoutSeconds === 'number' ? sandbox.timeoutSeconds : null,
  }
}

const sameValue = (first: unknown, second: unknown) => JSON.stringify(first) === JSON.stringify(second)
const validOptionalLimit = (value: number | null, maximum: number) =>
  value === null || Number.isInteger(value) && value >= 1 && value <= maximum

type Props = {
  resourceId?: string
  initialResource?: SiResourceItem
}

export default function AgentEditorPage({ resourceId, initialResource }: Props = {}) {
  const { t } = usePageMessages('tianshu.si')
  const { embedded, activeTabKey } = useEmbeddedWorkbench()
  const { message } = App.useApp()
  const params = useParams()
  const navigate = useNavigate()
  const effectiveId = resourceId ?? params.id
  const isNew = !effectiveId || effectiveId === 'new'
  const tabKey = activeTabKey ?? (isNew ? '["tianshu","tianshu.page.siAgents.new"]' : JSON.stringify(['tianshu', 'tianshu.page.siAgents.detail', effectiveId]))

  const [bizCode, setBizCode] = useState('')
  const [namespaceCode, setNamespaceCode] = useState('default')
  const [envCode, setEnvCode] = useState('')
  const [appCode, setAppCode] = useState('')
  const [resourceKey, setResourceKey] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [description, setDescription] = useState('')
  const [modelKey, setModelKey] = useState('gpt-6-luna')
  const [systemInstruction, setSystemInstruction] = useState('')
  const [maxSteps, setMaxSteps] = useState<number>(8)
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(60)
  const [temperature, setTemperature] = useState<number>(0.2)
  const [maxTokens, setMaxTokens] = useState<number | null>(null)
  const [capabilities, setCapabilities] = useState<string[]>([])
  const [promptKeys, setPromptKeys] = useState<string[]>([])
  const [skillKeys, setSkillKeys] = useState<string[]>([])
  const [mcpServerKeys, setMcpServerKeys] = useState<string[]>([])
  const [subAgentKeys, setSubAgentKeys] = useState<string[]>([])
  const [inputSchemaJson, setInputSchemaJson] = useState('')
  const [outputSchemaJson, setOutputSchemaJson] = useState('')
  const [ragPolicy, setRagPolicy] = useState<AgentRagPolicy>()
  const [sandboxMode, setSandboxMode] = useState<SandboxMode>('')
  const [sandboxMaxToolCalls, setSandboxMaxToolCalls] = useState<number | null>(null)
  const [sandboxTimeoutSeconds, setSandboxTimeoutSeconds] = useState<number | null>(null)
  const [sourceDocument, setSourceDocument] = useState<Record<string, unknown>>()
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

  const canReadPrompts = useDdcPermission('tianshu.page.prompts')
  const canReadSkills = useDdcPermission('tianshu.page.skills')
  const canReadMcps = useDdcPermission('tianshu.page.siMcps')
  const canReadAgents = useDdcPermission('tianshu.page.siAgents')

  const promptOptionsQuery = useQuery({
    enabled: canReadPrompts,
    queryKey: ['tianshu', 'agent-editor', 'prompts', bizCode, envCode, appCode],
    queryFn: ({ signal }) => pageAiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { env: envCode } : {}),
      ...(appCode ? { appCode } : {}),
      kind: 'PROMPT',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 0,
  })

  const skillOptionsQuery = useQuery({
    enabled: canReadSkills,
    queryKey: ['tianshu', 'agent-editor', 'skills', bizCode, envCode, appCode],
    queryFn: ({ signal }) => pageAiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { env: envCode } : {}),
      ...(appCode ? { appCode } : {}),
      kind: 'SKILL',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 0,
  })

  const mcpOptionsQuery = useQuery({
    enabled: canReadMcps,
    queryKey: ['tianshu', 'agent-editor', 'mcps', bizCode, envCode],
    queryFn: ({ signal }) => searchSiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { envCode } : {}),
      kind: 'MCP',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 0,
  })

  const agentOptionsQuery = useQuery({
    enabled: canReadAgents,
    queryKey: ['tianshu', 'agent-editor', 'agents', bizCode, envCode],
    queryFn: ({ signal }) => searchSiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { envCode } : {}),
      kind: 'AGENT',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 0,
  })

  const activeResource = detailQuery.data ?? initialResource

  const hydrateFromResource = (res: SiResourceItem) => {
    setBizCode(res.bizCode)
    setNamespaceCode(res.namespaceCode || 'default')
    setEnvCode(res.envCode)
    setAppCode(res.appCode)
    setResourceKey(res.resourceKey)
    setDisplayName(res.displayName)
    setDescription(res.description ?? '')
    try {
      const parsed = parseOptionalJsonObject(res.specJson ?? '{}') ?? {}
      setSourceDocument(parsed)
      const values = readAgentEditorFields(parsed)
      setModelKey(values.modelKey)
      setSystemInstruction(values.systemInstruction)
      setMaxSteps(values.maxSteps)
      setTimeoutSeconds(values.timeoutSeconds)
      setTemperature(values.temperature)
      setMaxTokens(values.maxTokens)
      setCapabilities(values.capabilities)
      setPromptKeys(values.promptKeys)
      setSkillKeys(values.skillKeys)
      setMcpServerKeys(values.mcpServerKeys)
      setSubAgentKeys(values.subAgentKeys)
      setInputSchemaJson(values.inputSchemaJson)
      setOutputSchemaJson(values.outputSchemaJson)
      setRagPolicy(values.ragPolicy)
      setSandboxMode(values.sandboxMode)
      setSandboxMaxToolCalls(values.sandboxMaxToolCalls)
      setSandboxTimeoutSeconds(values.sandboxTimeoutSeconds)
      setSavedMarker(JSON.stringify([
        res.bizCode, res.namespaceCode || 'default', res.envCode, res.appCode,
        res.resourceKey, res.displayName, res.description ?? '', values,
      ]))
    } catch {
      setSourceDocument(undefined)
    }
  }

  useEffect(() => {
    if (!activeResource) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      hydrateFromResource(activeResource)
    })
    return () => { active = false }
  }, [activeResource])

  const currentFields = {
    modelKey, systemInstruction, maxSteps, timeoutSeconds, temperature, maxTokens,
    capabilities, promptKeys, skillKeys, mcpServerKeys, subAgentKeys,
    inputSchemaJson, outputSchemaJson, ragPolicy, sandboxMode, sandboxMaxToolCalls, sandboxTimeoutSeconds,
  }
  const currentDraftSignature = JSON.stringify([
    bizCode, namespaceCode, envCode, appCode, resourceKey, displayName, description, currentFields,
  ])
  const emptyNewSignature = JSON.stringify([
    '', 'default', '', '', '', '', '', readAgentEditorFields({}),
  ])
  const isDirty = savedMarker !== null
    ? currentDraftSignature !== savedMarker
    : isNew
      ? currentDraftSignature !== emptyNewSignature
      : Boolean(activeResource && (displayName !== activeResource.displayName || description !== (activeResource.description ?? '')))

  const buildAgentSpecJson = (): string => {
    const base = isNew ? {} : sourceDocument
    if (!base) throw new Error('INVALID_AGENT_SPEC')
    const original = readAgentEditorFields(base)
    const spec: Record<string, unknown> = { ...base }

    // Patch only fields the form edits, preserving the published definition and
    // optional defaults even when the operator changes only asset metadata.
    const patch = (target: Record<string, unknown>, key: string, before: unknown, after: unknown, ...serialized: [] | [unknown]) => {
      if (isNew || !sameValue(before, after)) {
        const value = serialized.length === 0 ? after : serialized[0]
        if (value === undefined) delete target[key]
        else target[key] = value
      }
    }

    patch(spec, 'modelKey', original.modelKey, modelKey, modelKey.trim())
    patch(spec, 'systemInstruction', original.systemInstruction, systemInstruction, systemInstruction.trim() || undefined)
    patch(spec, 'capabilities', original.capabilities, capabilities)
    patch(spec, 'promptKeys', original.promptKeys, promptKeys)
    patch(spec, 'skillKeys', original.skillKeys, skillKeys)
    patch(spec, 'mcpServerKeys', original.mcpServerKeys, mcpServerKeys)
    patch(spec, 'subAgentKeys', original.subAgentKeys, subAgentKeys)
    patch(spec, 'ragPolicy', original.ragPolicy, ragPolicy)
    patch(spec, 'inputSchema', original.inputSchemaJson, inputSchemaJson, parseOptionalJsonObject(inputSchemaJson))
    patch(spec, 'outputSchema', original.outputSchemaJson, outputSchemaJson, parseOptionalJsonObject(outputSchemaJson))

    const originalRuntime = objectFields(base.runtime)
    const runtime = { ...originalRuntime }
    patch(runtime, 'maxSteps', original.maxSteps, maxSteps)
    patch(runtime, 'timeoutSeconds', original.timeoutSeconds, timeoutSeconds)
    patch(runtime, 'temperature', original.temperature, temperature)
    patch(runtime, 'maxTokens', original.maxTokens, maxTokens, maxTokens !== null && maxTokens > 0 ? maxTokens : undefined)
    if (isNew || !sameValue(runtime, originalRuntime)) spec.runtime = runtime

    const originalSandbox = objectFields(base.sandbox)
    const sandbox = { ...originalSandbox }
    patch(sandbox, 'mode', original.sandboxMode, sandboxMode, sandboxMode || undefined)
    patch(sandbox, 'maxToolCalls', original.sandboxMaxToolCalls, sandboxMaxToolCalls, sandboxMaxToolCalls ?? undefined)
    patch(sandbox, 'timeoutSeconds', original.sandboxTimeoutSeconds, sandboxTimeoutSeconds, sandboxTimeoutSeconds ?? undefined)
    if (Object.keys(sandbox).length > 0) {
      spec.sandbox = sandbox
    } else if (isNew || Object.keys(originalSandbox).length > 0) {
      delete spec.sandbox
    }

    return JSON.stringify(spec, null, 2)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      setValidationError(null)
      setSecretLeakDetected(false)
      setConflictDetected(false)

      if (isNew && (!bizCode.trim() || !envCode.trim() || !appCode.trim())) {
        setValidationError(t('si.agent.scopeRequired'))
        throw new Error('AGENT_FORM_INVALID')
      }
      if (!resourceKey.trim() || !displayName.trim()) {
        setValidationError(t('si.agent.keyAndNameRequired'))
        throw new Error('AGENT_FORM_INVALID')
      }
      if (!modelKey.trim()) {
        setValidationError(t('si.agent.modelRequired'))
        throw new Error('AGENT_FORM_INVALID')
      }

      if (!isNew && !sourceDocument) {
        setValidationError(t('si.agent.invalidSpecJson'))
        throw new Error('AGENT_FORM_INVALID')
      }
      if (!validOptionalLimit(sandboxMaxToolCalls, 50) || !validOptionalLimit(sandboxTimeoutSeconds, 60)) {
        setValidationError(t('si.agent.invalidSandboxLimits'))
        throw new Error('AGENT_FORM_INVALID')
      }

      if (!validRagPolicyBudgets(ragPolicy)) {
        setValidationError(t('si.agent.invalidRagLimits'))
        throw new Error('AGENT_FORM_INVALID')
      }

      let composed: string
      try {
        composed = buildAgentSpecJson()
      } catch {
        setValidationError(t('si.agent.invalidSchemaJson'))
        throw new Error('AGENT_FORM_INVALID')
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
          kind: 'AGENT',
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
        navigate(`/si/agents/${saved.id}`, { replace: true })
      } else {
        void detailQuery.refetch()
      }
    },
    onError: (error) => {
      if (error instanceof Error && (error.message === 'AGENT_FORM_INVALID' || error.message === 'SECRET_LEAK_PRECHECK')) {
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
      <Button onClick={() => navigate('/si/agents')}>{t('common.back')}</Button>
      {!isNew && (
        <PermissionButton
          resourceKey="tianshu.button.SiResourceEditorPage.publish"
          loading={publishMutation.isPending}
          disabled={isDirty || saveMutation.isPending}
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

  const promptOptions = (canReadPrompts ? promptOptionsQuery.data?.records ?? [] : []).map((item) => ({
    value: item.resourceKey,
    label: `${item.resourceKey}（${item.displayName}）`,
  }))
  const skillOptions = (canReadSkills ? skillOptionsQuery.data?.records ?? [] : []).map((item) => ({
    value: item.resourceKey,
    label: `${item.resourceKey}（${item.displayName}）`,
  }))
  const mcpOptions = (canReadMcps ? mcpOptionsQuery.data?.records ?? [] : []).map((item) => ({
    value: item.resourceKey,
    label: `${item.resourceKey}（${item.displayName}）`,
  }))
  const subAgentOptions = (canReadAgents ? agentOptionsQuery.data?.records ?? [] : [])
    .filter((item) => item.resourceKey !== resourceKey)
    .map((item) => ({
      value: item.resourceKey,
      label: `${item.resourceKey}（${item.displayName}）`,
    }))

  return (
    <div style={{ width: '100%', flex: '1 1 0%', minHeight: 0, overflowY: 'auto', paddingBottom: 24 }}>
      {!embedded ? (
        <AdminPageHeader
          title={isNew ? t('si.agent.createTitle') : t('si.agent.editTitle')}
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
        <Card title={t('si.agent.basicSection')} size="small" style={{ marginBottom: 16 }}>
          <Form.Item label={t('si.agent.scopeLabel')} required={isNew}>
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
              <Form.Item label={t('si.agent.keyLabel')} required>
                <Input
                  data-testid="si-resource-key-input"
                  placeholder={t('si.agent.keyPlaceholder')}
                  value={resourceKey}
                  onChange={(e) => setResourceKey(e.target.value)}
                  disabled={!isNew}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.nameLabel')} required>
                <Input
                  data-testid="agent-display-name-input"
                  placeholder={t('si.agent.namePlaceholder')}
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

        <Card title={t('si.agent.runtimeSection')} size="small" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.modelKeyLabel')} required>
                <Input
                  data-testid="agent-model-key-input"
                  placeholder={t('si.agent.modelKeyPlaceholder')}
                  value={modelKey}
                  onChange={(e) => setModelKey(e.target.value)}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.capabilitiesLabel')}>
                <Select
                  mode="tags"
                  value={capabilities}
                  onChange={setCapabilities}
                  placeholder={t('si.agent.capabilitiesPlaceholder')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={12} md={6}>
              <Form.Item label={t('si.agent.maxStepsLabel')}>
                <InputNumber min={1} max={100} value={maxSteps} onChange={(v) => setMaxSteps(v ?? 8)} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label={t('si.agent.timeoutSecondsLabel')}>
                <InputNumber min={1} max={3600} value={timeoutSeconds} onChange={(v) => setTimeoutSeconds(v ?? 60)} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label={t('si.agent.temperatureLabel')}>
                <InputNumber min={0} max={2} step={0.1} value={temperature} onChange={(v) => setTemperature(v ?? 0.2)} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label={t('si.agent.maxTokensLabel')}>
                <InputNumber min={1} max={1000000} value={maxTokens} onChange={(v) => setMaxTokens(v)} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label={t('si.agent.systemInstructionLabel')}>
            <Input.TextArea
              rows={4}
              placeholder={t('si.agent.systemInstructionPlaceholder')}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
            />
          </Form.Item>
        </Card>

        <Card title={t('si.agent.ragSection')} size="small" style={{marginBottom: 16}}>
          <AgentRagPolicyFields value={ragPolicy} onChange={setRagPolicy} />
        </Card>

        <Card title={t('si.agent.sandboxSection')} size="small" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item label={t('si.agent.sandboxModeLabel')}>
                <Select<SandboxMode>
                  aria-label={t('si.agent.sandboxModeLabel')}
                  value={sandboxMode}
                  onChange={setSandboxMode}
                  options={[
                    { value: '', label: t('si.agent.sandboxDefault') },
                    { value: 'DISABLED', label: t('si.agent.sandboxDisabled') },
                    { value: 'SCRIPT', label: t('si.agent.sandboxScript') },
                    { value: 'WORKSPACE', label: t('si.agent.sandboxWorkspace') },
                  ]}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label={t('si.agent.sandboxMaxToolCallsLabel')}>
                <InputNumber
                  aria-label={t('si.agent.sandboxMaxToolCallsLabel')}
                  min={1}
                  max={50}
                  precision={0}
                  value={sandboxMaxToolCalls}
                  onChange={(value) => setSandboxMaxToolCalls(value)}
                  placeholder={t('si.agent.sandboxDefault')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label={t('si.agent.sandboxTimeoutSecondsLabel')}>
                <InputNumber
                  aria-label={t('si.agent.sandboxTimeoutSecondsLabel')}
                  min={1}
                  max={60}
                  precision={0}
                  value={sandboxTimeoutSeconds}
                  onChange={(value) => setSandboxTimeoutSeconds(value)}
                  placeholder={t('si.agent.sandboxDefault')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <Card title={t('si.agent.assetsSection')} size="small" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.promptKeysLabel')}>
                <Select
                  mode="tags"
                  allowClear
                  value={promptKeys}
                  onChange={setPromptKeys}
                  options={promptOptions}
                  loading={promptOptionsQuery.isFetching}
                  placeholder={t('si.agent.promptKeysPlaceholder')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.skillKeysLabel')}>
                <Select
                  mode="tags"
                  allowClear
                  value={skillKeys}
                  onChange={setSkillKeys}
                  options={skillOptions}
                  loading={skillOptionsQuery.isFetching}
                  placeholder={t('si.agent.skillKeysPlaceholder')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.mcpKeysLabel')}>
                <Select
                  mode="tags"
                  allowClear
                  value={mcpServerKeys}
                  onChange={setMcpServerKeys}
                  options={mcpOptions}
                  loading={mcpOptionsQuery.isFetching}
                  placeholder={t('si.agent.mcpKeysPlaceholder')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label={t('si.agent.subAgentKeysLabel')}>
                <Select
                  mode="tags"
                  allowClear
                  value={subAgentKeys}
                  onChange={setSubAgentKeys}
                  options={subAgentOptions}
                  loading={agentOptionsQuery.isFetching}
                  placeholder={t('si.agent.subAgentKeysPlaceholder')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <Collapse
          style={{ marginBottom: 16 }}
          items={[
            {
              key: 'schemas',
              label: t('si.agent.schemaSection'),
              children: (
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item label={t('si.agent.inputSchemaLabel')}>
                      <Input.TextArea rows={5} spellCheck={false} value={inputSchemaJson} onChange={(e) => setInputSchemaJson(e.target.value)} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item label={t('si.agent.outputSchemaLabel')}>
                      <Input.TextArea rows={5} spellCheck={false} value={outputSchemaJson} onChange={(e) => setOutputSchemaJson(e.target.value)} />
                    </Form.Item>
                  </Col>
                </Row>
              ),
            },
          ]}
        />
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
