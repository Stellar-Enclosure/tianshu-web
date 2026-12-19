import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { beginDdcSession, setDdcExpectedTenantId } from '../api/client'
import { authorizationFixture } from '../test/permissionFixture'
import { fixtureT } from '../test/i18nFixture'
import { renderWithQueryClient } from '../test/renderWithQueryClient'
import SiShareApprovalsPage from './SiShareApprovalsPage'

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    tenantId: '1001',
    sessionGeneration: 1,
    authorization: authorizationFixture('1001'),
  }),
}))

vi.mock('../i18n/AdminI18nProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/AdminI18nProvider')>()),
  usePageMessages: (pageCode: string) => ({
    locale: 'zh-CN',
    t: fixtureT(pageCode, 'zh-CN'),
  }),
}))

const pageResponse = (records: unknown[]) =>
  new Response(
    JSON.stringify({
      success: true,
      code: 0,
      status: 'SUCCESS',
      records,
      page: {
        total: records.length,
        pageNo: 1,
        pageSize: 20,
        pages: 1,
        hasNext: false,
        hasPrevious: false,
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )

const mutationResponse = (data: unknown) =>
  new Response(
    JSON.stringify({
      success: true,
      code: 0,
      status: 'SUCCESS',
      data,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )

describe('SiShareApprovalsPage', () => {
  beforeEach(() => {
    beginDdcSession()
    setDdcExpectedTenantId('1001')
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    cleanup()
    setDdcExpectedTenantId(undefined)
    vi.unstubAllGlobals()
  })

  it('lists pending share requests and submits approval with reviewer comment', async () => {
    const pendingItem = {
      id: '9001',
      tenantId: '1001',
      resourceId: '5001',
      resourceKey: 'u101-github-pdf-skill',
      displayName: 'PDF 报告技能',
      kind: 'SKILL',
      currentScope: 'SELF',
      targetScope: 'TENANT',
      targetIds: [],
      applicantUserId: '101',
      applicantUsername: 'alice',
      reason: '全公司报告模板复用',
      requestStatus: 'PENDING',
      version: 2,
      createTime: '2026-12-20T00:00:00Z',
    }

    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/api/v1/tianshu/si/share-requests/9001/approve') && init?.method === 'POST') {
        return mutationResponse({ ...pendingItem, requestStatus: 'APPROVED', version: 3 })
      }
      return pageResponse([pendingItem])
    })

    renderWithQueryClient(<SiShareApprovalsPage />)

    expect(await screen.findByText('PDF 报告技能')).toBeInTheDocument()
    expect(screen.getByText('全公司报告模板复用')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('si-share-approve-9001'))
    const commentBox = await screen.findByLabelText('审批意见')
    fireEvent.change(commentBox, { target: { value: '审核通过，准予租户共享' } })

    const okButtons = screen.getAllByRole('button', { name: /确\s*定|OK/i })
    fireEvent.click(okButtons[okButtons.length - 1])

    await waitFor(() => {
      const approveCall = vi.mocked(fetch).mock.calls.find(
        ([input, init]) =>
          String(input).includes('/api/v1/tianshu/si/share-requests/9001/approve') &&
          init?.method === 'POST',
      )
      expect(approveCall).toBeDefined()
      expect(JSON.parse(String(approveCall?.[1]?.body))).toEqual({
        expectedVersion: 2,
        comment: '审核通过，准予租户共享',
      })
    })
  })

  it('switches to scope governance view and keeps PLATFORM built-ins immutable', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/v1/tianshu/si/resources')) {
        return pageResponse([
          {
            id: '701',
            bizCode: 'ziwei',
            namespaceId: '1',
            envCode: 'test',
            appCode: 'yuheng',
            kind: 'SKILL',
            resourceKey: 'knowledge-citation',
            displayName: '知识库引用规范',
            lifecycleStatus: 'PUBLISHED',
            sourceType: 'GITOPS',
            visibilityScope: 'PLATFORM',
            origin: 'PLATFORM_GITOPS',
            version: 1,
          },
          {
            id: '702',
            bizCode: 'ziwei',
            namespaceId: '1',
            envCode: 'test',
            appCode: 'agent-market',
            kind: 'MCP',
            resourceKey: 'u101-weather-mcp',
            displayName: '天气查询 MCP',
            lifecycleStatus: 'PUBLISHED',
            sourceType: 'AUTO_REPORTED',
            ownerUserId: '101',
            visibilityScope: 'TENANT',
            origin: 'AGENT_SELF_INSTALL',
            version: 4,
          },
        ])
      }
      return pageResponse([])
    })

    renderWithQueryClient(<SiShareApprovalsPage />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())

    fireEvent.click(screen.getByText('范围管理'))
    expect(await screen.findByText('知识库引用规范')).toBeInTheDocument()
    expect(screen.getByText('天气查询 MCP')).toBeInTheDocument()

    expect(screen.getByTestId('si-scope-adjust-701')).toBeDisabled()
    expect(screen.getByTestId('si-scope-adjust-702')).not.toBeDisabled()
    expect(screen.getByTestId('si-scope-revoke-702')).not.toBeDisabled()
  })
})
