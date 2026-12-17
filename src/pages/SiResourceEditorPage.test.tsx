import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { App as AntdApp } from 'antd'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DdcApiError, setDdcExpectedTenantId } from '../api/client'
import type { SiResourceItem } from '../api/types'
import { createDdcQueryClient } from '../query/queryClient'
import AgentEditorPage from './AgentEditorPage'
import McpEditorPage from './McpEditorPage'
import SiResourceEditorPage from './SiResourceEditorPage'

const aiApi = vi.hoisted(() => ({
  pageAiResources: vi.fn(),
}))

const siApi = vi.hoisted(() => ({
  getSiResource: vi.fn(),
  getSiResourceVersion: vi.fn(),
  createSiResource: vi.fn(),
  replaceSiDraft: vi.fn(),
  publishSiDraft: vi.fn(),
  searchSiResources: vi.fn(),
  pageSiResourceVersions: vi.fn(),
  listSiVersionReferences: vi.fn(),
  upsertSiServiceBinding: vi.fn(),
  unbindSiServiceBinding: vi.fn(),
  ddcSiQueryKeys: {
    all: () => ['tianshu', '1001', 'si'],
    detail: (id: string | number) => ['tianshu', '1001', 'si', 'detail', String(id)],
    version: (id: string | number, version: string | number) => ['tianshu', '1001', 'si', 'version', String(id), String(version)],
    versions: (id: string | number) => ['tianshu', '1001', 'si', 'versions', String(id)],
    references: (id: string | number, dir: string) => ['tianshu', '1001', 'si', 'references', String(id), dir],
  },
}))

vi.mock('../api/ai', () => aiApi)
vi.mock('../api/si', () => siApi)

const existingMcp: SiResourceItem = {
  id: 910002,
  bizCode: 'ai',
  namespaceId: 2001,
  namespaceCode: 'core',
  envCode: 'dev',
  appCode: 'tianji',
  kind: 'MCP',
  resourceKey: 'erp-mcp',
  displayName: 'ERP 工具集',
  description: 'ERP MCP endpoint',
  tags: ['erp'],
  lifecycleStatus: 'DRAFT',
  sourceType: 'CONSOLE',
  specJson: JSON.stringify({ transport: 'STDIO', command: 'npx', args: ['-y', 'erp-mcp'] }),
  contentSha256: 'b'.repeat(64),
  lastVersionNo: 0,
  currentVersionId: null,
  currentVersionNo: null,
  version: 2,
  createTime: '2026-11-16T09:00:00Z',
  updateTime: '2026-11-16T10:00:00Z',
}

const renderEditor = (path: string) => {
  const queryClient = createDdcQueryClient()
  const router = createMemoryRouter([
    { path: '/si/agents/new', element: <AgentEditorPage /> },
    { path: '/si/agents/:id', element: <AgentEditorPage /> },
    { path: '/si/mcps/new', element: <McpEditorPage /> },
    { path: '/si/mcps/:id', element: <McpEditorPage /> },
    { path: '/si/resources/new', element: <SiResourceEditorPage /> },
    { path: '/si/resources/:id', element: <SiResourceEditorPage /> },
    { path: '/si/agents', element: <div>Agents</div> },
    { path: '/si/mcps', element: <div>MCPs</div> },
    { path: '/si/catalog', element: <div>Catalog</div> },
  ], { initialEntries: [path] })
  return render(
    <AntdApp>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AntdApp>,
  )
}

describe('SiResourceEditorPage', () => {
  beforeEach(() => {
    setDdcExpectedTenantId('1001')
    aiApi.pageAiResources.mockReset().mockResolvedValue({
      success: true, code: 10000, status: 'SUCCESS', message: 'ok',
      records: [], page: { total: 0, pageNo: 1, pageSize: 100, pages: 0, hasNext: false, hasPrevious: false }, timestamp: 1,
    })
    siApi.searchSiResources.mockReset().mockResolvedValue({
      success: true, code: 10000, status: 'SUCCESS', message: 'ok',
      records: [], page: { total: 0, pageNo: 1, pageSize: 100, pages: 0, hasNext: false, hasPrevious: false }, timestamp: 1,
    })
    siApi.getSiResource.mockReset().mockResolvedValue(existingMcp)
    siApi.replaceSiDraft.mockReset().mockResolvedValue(existingMcp)
    siApi.createSiResource.mockReset().mockResolvedValue(existingMcp)
    siApi.pageSiResourceVersions.mockReset().mockResolvedValue({
      success: true, code: 10000, status: 'SUCCESS', message: 'ok',
      records: [], page: { total: 0, pageNo: 1, pageSize: 20, pages: 0, hasNext: false, hasPrevious: false }, timestamp: 1,
    })
    siApi.listSiVersionReferences.mockReset().mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    setDdcExpectedTenantId(undefined)
  })

  it('round-trips a versioned MCP definition when only its description changes', async () => {
    const spec = {
      schemaVersion: 'mcp-server-v2',
      sourceType: 'STDIO_ARTIFACT',
      protocolVersion: '2025-11-25',
      transport: 'STDIO',
      command: '/app/weather',
      args: ['--format', 'json'],
      credentialRef: 'vault://si/weather',
      capabilityFingerprint: 'a'.repeat(64),
      artifact: { reference: 'oci://registry.example.test/mcp/weather', digestSha256: 'b'.repeat(64) },
      tools: [{
        toolId: 'weather.lookup', name: 'lookup', description: 'Look up weather',
        inputSchema: { type: 'object' }, outputSchema: { type: 'object', properties: { temperature: { type: 'number' } } },
        requiredPermissions: ['weather:forecast:read'], riskLevel: 'LOW', idempotent: true, enabled: false,
      }],
    }
    const archived = { ...existingMcp, specJson: JSON.stringify(spec) }
    let persisted = archived
    siApi.getSiResource.mockImplementation(async () => persisted)
    siApi.replaceSiDraft.mockImplementation(async (_, change) => {
      persisted = { ...archived, ...change, version: 3 }
      return persisted
    })
    const editor = renderEditor('/si/resources/910002')
    fireEvent.change(await screen.findByDisplayValue(archived.description!), { target: { value: 'Updated description' } })
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledWith('910002',
      expect.objectContaining({ expectedVersion: 2, description: 'Updated description' })))
    expect(JSON.parse(persisted.specJson!)).toEqual(spec)
    editor.unmount()
    renderEditor('/si/resources/910002')
    expect(await screen.findByDisplayValue('Updated description')).toBeInTheDocument()
  })

  it('renders dedicated Agent and MCP creation UIs without sharing a generic kind switcher', async () => {
    renderEditor('/si/agents/new')
    expect(await screen.findByText('新建 Agent')).toBeInTheDocument()
    expect(screen.getByText('模型与运行策略')).toBeInTheDocument()
    expect(screen.getByText('关联天枢 AI 资产')).toBeInTheDocument()
    expect(screen.queryByText('资源类型')).not.toBeInTheDocument()
    expect(screen.queryByText('连接与传输配置')).not.toBeInTheDocument()
    cleanup()

    renderEditor('/si/mcps/new')
    expect(await screen.findByText('新建 MCP 服务')).toBeInTheDocument()
    expect(screen.getByText('连接与传输配置')).toBeInTheDocument()
    expect(screen.queryByText('资源类型')).not.toBeInTheDocument()
    expect(screen.queryByText('模型与运行策略')).not.toBeInTheDocument()
  })

  it('guards plaintext secret leaks in MCP editor, sends expectedVersion and preserves edits on 409 conflict', async () => {
    const httpMcp: SiResourceItem = {
      ...existingMcp,
      specJson: JSON.stringify({
        protocolVersion: '2025-11-25',
        transport: 'STREAMABLE_HTTP',
        endpoint: 'https://mcp.initial.example/mcp',
        headers: {},
      }),
    }
    siApi.getSiResource.mockResolvedValue(httpMcp)
    renderEditor('/si/mcps/910002')

    expect(await screen.findByDisplayValue('ERP 工具集')).toBeInTheDocument()
    const endpointInput = await screen.findByTestId('si-mcp-endpoint-input')
    fireEvent.change(endpointInput, { target: { value: 'https://mcp.example.com/sse' } })

    const headersInput = screen.getByTestId('si-mcp-headers-secret-check')
    fireEvent.change(headersInput, { target: { value: '{"Authorization":"Bearer sk-plaintext-leak"}' } })
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))
    expect(await screen.findByTestId('si-secret-leak-alert')).toBeInTheDocument()
    expect(siApi.replaceSiDraft).not.toHaveBeenCalled()

    // Remove secret and hit 409 conflict: user input must be preserved
    fireEvent.change(headersInput, { target: { value: '{"X-Env":"dev"}' } })
    siApi.replaceSiDraft.mockRejectedValueOnce(
      new DdcApiError(409, 'TIANSHU_SI_CONFLICT', 'Concurrent version mismatch'),
    )
    fireEvent.click(screen.getByTestId('si-save-draft-btn'))

    await waitFor(() => expect(siApi.replaceSiDraft).toHaveBeenCalledWith(
      '910002',
      expect.objectContaining({ expectedVersion: 2 }),
    ))
    expect(await screen.findByTestId('si-conflict-alert')).toBeInTheDocument()
    expect((screen.getByTestId('si-mcp-endpoint-input') as HTMLInputElement).value).toBe('https://mcp.example.com/sse')
  })
})
