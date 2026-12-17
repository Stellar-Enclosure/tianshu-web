import { PermissionButton } from '../permissions/access'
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

  const promptOptionsQuery = useQuery({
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
      const parsed = JSON.parse(res.specJson ?? '{}') as Record<string, unknown>
      setModelKey(typeof parsed.modelKey === 'string' && parsed.modelKey ? parsed.modelKey : 'gpt-6-luna')
      setSystemInstruction(typeof parsed.systemInstruction === 'string' ? parsed.systemInstruction : '')
      const runtime = (parsed.runtime && typeof parsed.runtime === 'object' ? parsed.runtime : {}) as Record<string, unknown>
      setMaxSteps(typeof runtime.maxSteps === 'number' ? runtime.maxSteps : 8)
      setTimeoutSeconds(typeof runtime.timeoutSeconds === 'number' ? runtime.timeoutSeconds : 60)
      setTemperature(typeof runtime.temperature === 'number' ? runtime.temperature : 0.2)
      setMaxTokens(typeof runtime.maxTokens === 'number' ? runtime.maxTokens : null)
      setCapabilities(parseStringArray(parsed.capabilities))
      setPromptKeys(parseStringArray(parsed.promptKeys))
      setSkillKeys(parseStringArray(parsed.skillKeys))
      setMcpServerKeys(parseStringArray(parsed.mcpServerKeys))
      setSubAgentKeys(parseStringArray(parsed.subAgentKeys))
      setInputSchemaJson(parsed.inputSchema ? JSON.stringify(parsed.inputSchema, null, 2) : '')
      setOutputSchemaJson(parsed.outputSchema ? JSON.stringify(parsed.outputSchema, null, 2) : '')
    } catch {
      // Keep defaults on malformed legacy spec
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

  const currentDraftSignature = JSON.stringify([
    bizCode, envCode, appCode, resourceKey, displayName, description,
    modelKey, systemInstruction, maxSteps, timeoutSeconds, temperature, maxTokens,
    capabilities, promptKeys, skillKeys, mcpServerKeys, subAgentKeys,
    inputSchemaJson, outputSchemaJson,
  ])
  const emptyNewSignature = JSON.stringify([
    '', '', '', '', '', '',
    'gpt-6-luna', '', 8, 60, 0.2, null,
    [], [], [], [], [],
    '', '',
  ])
  const isDirty = savedMarker !== null
    ? currentDraftSignature !== savedMarker
    : isNew
      ? currentDraftSignature !== emptyNewSignature
      : Boolean(activeResource && (displayName !== activeResource.displayName || description !== (activeResource.description ?? '')))

  const buildAgentSpecJson = (): string => {
    const runtime: Record<string, unknown> = {
      maxSteps,
      timeoutSeconds,
      temperature,
      ...(maxTokens !== null && maxTokens > 0 ? { maxTokens } : {}),
    }
    const inputSchema = parseOptionalJsonObject(inputSchemaJson)
    const outputSchema = parseOptionalJsonObject(outputSchemaJson)
    const spec: Record<string, unknown> = {
      modelKey: modelKey.trim(),
      runtime,
      ...(systemInstruction.trim() ? { systemInstruction: systemInstruction.trim() } : {}),
      capabilities,
      promptKeys,
      skillKeys,
      mcpServerKeys,
      subAgentKeys,
      ...(inputSchema ? { inputSchema } : {}),
      ...(outputSchema ? { outputSchema } : {}),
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

  const promptOptions = (promptOptionsQuery.data?.records ?? []).map((item) => ({
    value: item.resourceKey,
    label: `${item.resourceKey}（${item.displayName}）`,
  }))
  const skillOptions = (skillOptionsQuery.data?.records ?? []).map((item) => ({
    value: item.resourceKey,
    label: `${item.resourceKey}（${item.displayName}）`,
  }))
  const mcpOptions = (mcpOptionsQuery.data?.records ?? []).map((item) => ({
    value: item.resourceKey,
    label: `${item.resourceKey}（${item.displayName}）`,
  }))
  const subAgentOptions = (agentOptionsQuery.data?.records ?? [])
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
