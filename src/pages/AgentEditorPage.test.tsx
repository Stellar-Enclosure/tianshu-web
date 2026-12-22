import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { App as AntdApp } from 'antd'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setDdcExpectedTenantId } from '../api/client'
import type { SiResourceItem } from '../api/types'
import { createDdcQueryClient } from '../query/queryClient'
import AgentEditorPage from './AgentEditorPage'

const permissionMock = vi.hoisted(() => ({allows: vi.fn<(key: string) => boolean>(() => true)}))
vi.mock('../permissions/access', async (importOriginal) => ({
  ...await importOriginal<typeof import('../permissions/access')>(),
  useDdcPermission: (key: string) => permissionMock.allows(key),
  PermissionButton: (await import('antd')).Button,
}))

const aiApi = vi.hoisted(() => ({ pageAiResources: vi.fn() }))
const siApi = vi.hoisted(() => ({
  getSiResource: vi.fn(),
  createSiResource: vi.fn(),
  replaceSiDraft: vi.fn(),
  publishSiDraft: vi.fn(),
  searchSiResources: vi.fn(),
  pageSiResourceVersions: vi.fn(),
  listSiVersionReferences: vi.fn(),
  upsertSiServiceBinding: vi.fn(),
  unbindSiServiceBinding: vi.fn(),
  ddcSiQueryKeys: {
    detail: (id: string | number) => ['tianshu', '1001', 'si', 'detail', String(id)],
    version: (id: string | number, version: string | number) => ['tianshu', '1001', 'si', 'version', String(id), String(version)],
    versions: (id: string | number) => ['tianshu', '1001', 'si', 'versions', String(id)],
    references: (id: string | number, dir: string) => ['tianshu', '1001', 'si', 'references', String(id), dir],
  },
}))

vi.mock('../api/ai', () => aiApi)
vi.mock('../api/si', () => siApi)

const original = {
  modelKey: 'test-model',
  metadata: { owner: 'team-a', features: { custom: true } },
  custom: { key: 'legacy' },
  runtime: { maxSteps: 12, temperature: 0.4, customBudget: 42 },
  systemInstruction: 'Preserve existing instructions',
  promptKeys: ['prompt-a'],
  skillKeys: ['skill-a'],
  mcpServerKeys: ['mcp-a'],
  subAgentKeys: ['sub-agent-a'],
  capabilities: ['analysis'],
  inputSchema: { type: 'object', properties: { input: { type: 'string' } } },
  outputSchema: { type: 'string' },
}

const resource = (spec: Record<string, unknown>): SiResourceItem => ({
  id: 910001, bizCode: 'ai', namespaceId: 2001, namespaceCode: 'default', envCode: 'dev', appCode: 'tianji',
  kind: 'AGENT', resourceKey: 'planner', displayName: 'Planner', description: 'Original description',
  tags: [], lifecycleStatus: 'DRAFT', sourceType: 'CONSOLE', specJson: JSON.stringify(spec),
  contentSha256: 'a'.repeat(64), lastVersionNo: 0, currentVersionId: null, currentVersionNo: null,
  version: 2, createTime: '2026-11-16T09:00:00Z', updateTime: '2026-11-16T10:00:00Z',
})

const page = {
  success: true, code: 10000, status: 'SUCCESS', message: 'ok', records: [],
  page: { total: 0, pageNo: 1, pageSize: 100, pages: 0, hasNext: false, hasPrevious: false }, timestamp: 1,
}

function renderEditor() {
  const queryClient = createDdcQueryClient()
  const router = createMemoryRouter([
    { path: '/si/agents/:id', element: <AgentEditorPage /> },
    { path: '/si/agents', element: <div>Agents</div> },
  ], { initialEntries: ['/si/agents/910001'] })
  return render(<AntdApp><QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider></AntdApp>)
}

async function selectMode(label: string) {
  fireEvent.mouseDown(screen.getByLabelText('沙箱模式'))
  fireEvent.click(await screen.findByText(label, { selector: '.ant-select-item-option-content' }))
}

function trackDraft(initial: SiResourceItem) {
  let persisted = initial
  siApi.getSiResource.mockImplementation(async () => persisted)
  siApi.replaceSiDraft.mockImplementation(async (_, change) => {
    persisted = { ...persisted, ...change, version: persisted.version + 1 }
    return persisted
  })
  return () => persisted
}

describe('Agent sandbox policy editor', () => {
  beforeEach(() => {
    permissionMock.allows.mockReset().mockReturnValue(true)
    setDdcExpectedTenantId('1001')
    aiApi.pageAiResources.mockReset().mockResolvedValue(page)
    siApi.searchSiResources.mockReset().mockResolvedValue(page)
    siApi.getSiResource.mockReset()
    siApi.replaceSiDraft.mockReset()
    siApi.publishSiDraft.mockReset().mockResolvedValue({})
    siApi.pageSiResourceVersions.mockReset().mockResolvedValue(page)
    siApi.listSiVersionReferences.mockReset().mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    setDdcExpectedTenantId(undefined)
  })

  it('does not query optional prompt, skill or MCP catalogs without their page grants', async () => {
    permissionMock.allows.mockImplementation(key => key === 'tianshu.page.siAgents')
    renderEditor()
    await waitFor(() => expect(siApi.searchSiResources).toHaveBeenCalledWith(expect.objectContaining({kind: 'AGENT'}), expect.anything()))
    expect(aiApi.pageAiResources).not.toHaveBeenCalled()
    expect(siApi.searchSiResources.mock.calls.every(([params]) => params.kind === 'AGENT')).toBe(true)
  })

  it('preserves the exact legacy document when saving only its description', async () => {
    const getDraft = trackDraft(resource(original))
    renderEditor()
    fireEvent.change(await screen.findByDisplayValue('Original description'), { target: { value: 'Updated description' } })
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledWith('910001', expect.objectContaining({
      expectedVersion: 2, description: 'Updated description',
    })))
    expect(JSON.parse(getDraft().specJson!)).toEqual(original)
  })

  it('persists a workspace policy, reads it back, and publishes the saved version', async () => {
    const getDraft = trackDraft(resource(original))
    const editor = renderEditor()
    await screen.findByDisplayValue('Original description')
    await selectMode('工作区')
    fireEvent.change(screen.getByLabelText('沙箱最大工具调用次数'), { target: { value: '12' } })
    fireEvent.change(screen.getByLabelText('沙箱单次执行超时（秒）'), { target: { value: '45' } })
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledTimes(1))
    expect(JSON.parse(getDraft().specJson!)).toEqual({
      ...original, sandbox: { mode: 'WORKSPACE', maxToolCalls: 12, timeoutSeconds: 45 },
    })
    editor.unmount()
    renderEditor()
    expect(await screen.findByText('工作区')).toBeInTheDocument()
    expect(screen.getByLabelText('沙箱最大工具调用次数')).toHaveValue('12')
    expect(screen.getByLabelText('沙箱单次执行超时（秒）')).toHaveValue('45')
    fireEvent.click(screen.getByRole('button', { name: '发布新版本' }))
    await waitFor(() => expect(siApi.publishSiDraft).toHaveBeenCalledWith('910001', expect.objectContaining({ expectedVersion: 3 })))
  })

  it('saves a versioned RAG policy and publishes exactly the saved revision', async () => {
    const getDraft = trackDraft(resource(original))
    renderEditor()
    await screen.findByDisplayValue('Original description')
    fireEvent.click(screen.getByRole('switch', {name: '配置 RAG 策略'}))
    fireEvent.mouseDown(screen.getByLabelText('RAG 编排模式'))
    fireEvent.click(await screen.findByText('智能体检索', {selector: '.ant-select-item-option-content'}))
    fireEvent.change(screen.getByLabelText('最大检索轮数'), {target: {value: '4'}})
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledTimes(1))
    expect(JSON.parse(getDraft().specJson!).ragPolicy).toEqual({
      orchestrationMode: 'AGENTIC', searchMode: 'HYBRID', maxRounds: 4, maxToolCalls: 8,
      maxModelCalls: 10, topK: 8, maxEvidenceTokens: 16000, timeoutSeconds: 60,
      rerankEnabled: false, queryRewriteEnabled: true,
    })
    fireEvent.click(screen.getByRole('button', {name: '发布新版本'}))
    await waitFor(() => expect(siApi.publishSiDraft).toHaveBeenCalledWith('910001', expect.objectContaining({expectedVersion: 3})))
  })

  it('preserves partial RAG policies on unrelated edits and removes them only on explicit disable', async () => {
    const getDraft = trackDraft(resource({...original, ragPolicy: {searchMode: 'KEYWORD', maxRounds: 2}}))
    const editor = renderEditor()
    fireEvent.change(await screen.findByDisplayValue('Original description'), {target: {value: 'Changed'}})
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledTimes(1))
    expect(JSON.parse(getDraft().specJson!).ragPolicy).toEqual({searchMode: 'KEYWORD', maxRounds: 2})
    editor.unmount()
    renderEditor()
    await screen.findByDisplayValue('Changed')
    fireEvent.click(screen.getByRole('switch', {name: '配置 RAG 策略'}))
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledTimes(2))
    expect(JSON.parse(getDraft().specJson!)).not.toHaveProperty('ragPolicy')
  })

  it.each([['禁用', 'DISABLED'], ['仅脚本', 'SCRIPT']])('writes only the selected mode (%s)', async (label, mode) => {
    const getDraft = trackDraft(resource(original))
    renderEditor()
    await screen.findByDisplayValue('Original description')
    await selectMode(label)
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledTimes(1))
    expect(JSON.parse(getDraft().specJson!)).toEqual({ ...original, sandbox: { mode } })
  })

  it('removes just the policy fields returned to default', async () => {
    const getDraft = trackDraft(resource({ ...original, sandbox: { mode: 'WORKSPACE', maxToolCalls: 8, timeoutSeconds: 30 } }))
    renderEditor()
    await screen.findByDisplayValue('Original description')
    await selectMode('默认（继承运行策略）')
    fireEvent.change(screen.getByLabelText('沙箱最大工具调用次数'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('沙箱单次执行超时（秒）'), { target: { value: '' } })
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledTimes(1))
    expect(JSON.parse(getDraft().specJson!)).toEqual(original)
  })
})
