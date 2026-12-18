import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDdcQueryClient } from '../query/queryClient'
import { permissionSnapshot } from '../test/permissionFixture'
import DashboardPage from './DashboardPage'

const mockAuthState = vi.hoisted(() => ({
  identity: 'admin',
  tenantId: '1001',
  sessionGeneration: 1,
  authorized: true,
  authorization: null as null | {
    snapshot: ReturnType<typeof permissionSnapshot>
    binding: ReturnType<typeof permissionSnapshot> & { requestEpoch: number }
  },
}))

mockAuthState.authorization = (() => {
  const snapshot = permissionSnapshot('1001')
  return { snapshot, binding: { ...snapshot, requestEpoch: 1 } }
})()

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockAuthState,
}))

vi.mock('../i18n/AdminI18nProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../i18n/AdminI18nProvider')>()
  return {
    ...actual,
    usePageMessages: () => ({
      t: (key: string, values?: Record<string, string | number>) => {
        if (!values) return key
        return `${key}:${JSON.stringify(values)}`
      },
      locale: 'zh-CN',
      messages: {},
      source: 'test',
    }),
  }
})

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    ddcApi: vi.fn((path: string) => {
      if (path.startsWith('/api/v1/tianshu/bizs')) {
        return Promise.resolve([
          { id: '1', bizCode: 'ziwei', bizName: '紫微核心域', enabled: true },
          { id: '2', bizCode: 'tianshi', bizName: '天市经营域', enabled: true },
        ])
      }
      if (path.startsWith('/api/v1/tianshu/envs')) {
        return Promise.resolve([
          { id: '1', envCode: 'dev', sortOrder: 1, enabled: true },
          { id: '2', envCode: 'test', sortOrder: 2, enabled: true },
        ])
      }
      if (path.startsWith('/api/v1/tianshu/apps')) {
        return Promise.resolve([
          { id: '1', bizCode: 'ziwei', appCode: 'tianji', appName: '天机', enabled: true },
          { id: '2', bizCode: 'ziwei', appCode: 'tianshu', appName: '天枢', enabled: true },
          { id: '3', bizCode: 'tianshi', appCode: 'bodu', appName: '帛度', enabled: true },
        ])
      }
      return Promise.resolve([])
    }),
  }
})

vi.mock('../api/si', () => ({
  searchSiResources: vi.fn((params: { kind?: string }) => {
    if (params.kind === 'AGENT') {
      return Promise.resolve({
        records: [
          {
            id: 901,
            bizCode: 'ziwei',
            namespaceCode: 'default',
            envCode: 'test',
            appCode: 'tianji',
            kind: 'AGENT',
            resourceKey: 'agent.ops',
            displayName: 'Ops Agent',
            lifecycleStatus: 'PUBLISHED',
            currentVersionNo: 2,
            updateTime: '2026-12-18T03:00:00Z',
          },
        ],
        page: { total: 1, pageNo: 1, pageSize: 100, pages: 1, hasNext: false, hasPrevious: false },
      })
    }
    return Promise.resolve({
      records: [
        {
          id: 902,
          bizCode: 'ziwei',
          namespaceCode: 'default',
          envCode: 'dev',
          appCode: 'yuheng',
          kind: 'MCP',
          resourceKey: 'mcp.gateway',
          displayName: 'Gateway MCP',
          lifecycleStatus: 'DRAFT',
          currentVersionNo: null,
          updateTime: '2026-12-18T02:00:00Z',
        },
      ],
      page: { total: 1, pageNo: 1, pageSize: 100, pages: 1, hasNext: false, hasPrevious: false },
    })
  }),
}))

vi.mock('../api/ai', () => ({
  pageAiResources: vi.fn((params: { kind?: string }) => {
    if (params.kind === 'PROMPT') {
      return Promise.resolve({
        records: [
          {
            id: '8101',
            scope: { bizCode: 'ziwei', namespaceCode: 'default', env: 'test', appCode: 'tianji' },
            kind: 'PROMPT',
            resourceKey: 'prompt.summary',
            displayName: 'Summary Prompt',
            description: '',
            revision: '1',
            lastVersionNo: '1',
            currentVersionId: '1',
            currentVersionNo: '1',
            updatedAt: '2026-12-18T04:00:00Z',
          },
        ],
        page: { total: 1, pageNo: 1, pageSize: 100, pages: 1, hasNext: false, hasPrevious: false },
      })
    }
    return Promise.resolve({
      records: [
        {
          id: '8201',
          scope: { bizCode: 'tianshi', namespaceCode: 'default', env: 'test', appCode: 'bodu' },
          kind: 'SKILL',
          resourceKey: 'skill.billing',
          displayName: 'Billing Skill',
          description: '',
          revision: '1',
          lastVersionNo: '0',
          currentVersionId: null,
          currentVersionNo: null,
          updatedAt: '2026-12-18T01:00:00Z',
        },
      ],
      page: { total: 1, pageNo: 1, pageSize: 100, pages: 1, hasNext: false, hasPrevious: false },
    })
  }),
}))

vi.mock('../api/i18n', () => ({
  pageI18nPages: vi.fn(() => Promise.resolve({
    records: [
      { id: '1', bizCode: 'ziwei', namespaceCode: 'default', env: 'test', appCode: 'tianshu', pageCode: 'common', name: 'Common', defaultLocale: 'zh-CN', revision: '1', publishedVersion: '1' },
    ],
    page: { total: 1, pageNo: 1, pageSize: 100, pages: 1, hasNext: false, hasPrevious: false },
  })),
}))

vi.mock('../api/modeling', () => ({
  modelingRequest: vi.fn(() => Promise.resolve({
    records: [],
    page: { pageNo: 1, pageSize: 1, total: 12, totalPages: 12, hasPrevious: false, hasNext: true },
  })),
}))

afterEach(() => {
  cleanup()
})

describe('Tianshu DashboardPage', () => {
  it('renders KPI cards, SVG charts, domain matrix, master data stats, and recent assets table with dedicated edit routes', async () => {
    const queryClient = createDdcQueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/ai/prompts/:id" element={<div data-testid="prompt-editor-target">Prompt Editor</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByTestId('tianshu-dashboard-page')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('Summary Prompt')).toBeInTheDocument()
      expect(screen.getByText('Ops Agent')).toBeInTheDocument()
      expect(screen.getByText('Gateway MCP')).toBeInTheDocument()
      expect(screen.getByText('Billing Skill')).toBeInTheDocument()
    })

    // Donut & Stacked bar SVG charts rendered
    const charts = screen.getAllByRole('img')
    expect(charts.length).toBeGreaterThanOrEqual(2)

    // Toggle stacked bar dimension from env to biz
    fireEvent.click(screen.getByText('dashboard.charts.byBiz'))
    expect(screen.getAllByText('紫微核心域').length).toBeGreaterThanOrEqual(1)

    // Clicking Edit on top recent row (Summary Prompt, newest timestamp) opens dedicated /ai/prompts/:id route
    const editButtons = screen.getAllByRole('button', { name: 'common.edit' })
    fireEvent.click(editButtons[0])
    expect(await screen.findByTestId('prompt-editor-target')).toBeInTheDocument()
  })
})
