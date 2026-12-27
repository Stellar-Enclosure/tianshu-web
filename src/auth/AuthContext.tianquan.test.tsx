// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest'
import {render, screen, waitFor} from '@testing-library/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {isPermissionSnapshot} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {AuthProvider, useAuth} from './AuthContext'
import {
  BFF_AUTH_ME_PATH,
  resetTianquanSessionForTest,
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
  TIANQUAN_SESSION_ISSUER,
} from './tianquanSession'
import {useDdcPermission, useModelingActions} from '../permissions/access'

vi.unmock('../permissions/access')

function AuthProbe() {
  const {loading, authorized, superAdmin, tenantId, identity, authorization, error} = useAuth()
  const canCurrency = useDdcPermission('tianshu.page.modeling.currencies')
  const canAgents = useDdcPermission('tianshu.page.siAgents')
  const {canCreate, canDelete} = useModelingActions('currencies')
  if (loading) return <div>loading</div>
  return (
    <div>
      <div data-testid="canCurrency">{String(canCurrency)}</div>
      <div data-testid="canCreate">{String(canCreate)}</div>
      <div data-testid="canDelete">{String(canDelete)}</div>
      <div data-testid="canAgents">{String(canAgents)}</div>
      <div data-testid="authorized">{String(authorized)}</div>
      <div data-testid="superAdmin">{String(Boolean(superAdmin))}</div>
      <div data-testid="tenantId">{tenantId}</div>
      <div data-testid="identity">{identity}</div>
      <div data-testid="issuer">{authorization?.snapshot.issuer ?? ''}</div>
      <div data-testid="validSnapshot">{String(Boolean(authorization && isPermissionSnapshot(authorization.snapshot)))}</div>
      <div data-testid="error">{error?.message ?? ''}</div>
    </div>
  )
}

describe('AuthProvider Zero-Token BFF session bootstrap', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  afterEach(() => {
    resetTianquanSessionForTest()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('scopes tenant menus via GET /bff/auth/me and /me/data-scope with X-CSRF: 1 and zero tokens', async () => {
    const calls: Array<{url: string; init?: RequestInit}> = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({url, init})
      if (url === BFF_AUTH_ME_PATH) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {tenantId: '2', tenantCode: 'test1', username: 'operator', subscribedApps: ['tianshu']},
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        )
      }
      if (url === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              tenantId: 2,
              username: 'operator',
              pageCodes: ['tianshu.page.modeling.currencies'],
              actionCodes: ['tianshu:currency:create'],
            },
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        )
      }
      return new Response('not found', {status: 404})
    }))

    const queryClient = new QueryClient({defaultOptions: {queries: {retry: false}}})
    render(<QueryClientProvider client={queryClient}><AuthProvider><AuthProbe /></AuthProvider></QueryClientProvider>)
    await waitFor(() => expect(screen.queryByText('loading')).toBeNull())
    expect(screen.getByTestId('authorized').textContent).toBe('true')
    expect(screen.getByTestId('canCurrency').textContent).toBe('true')
    expect(screen.getByTestId('canAgents').textContent).toBe('false')
    expect(screen.getByTestId('canCreate').textContent).toBe('true')
    expect(screen.getByTestId('canDelete').textContent).toBe('false')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)

    expect(calls.map(c => c.url)).toEqual([
      '/bff/auth/me',
      '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu',
    ])
    for (const call of calls) {
      expect(call.init?.credentials).toBe('same-origin')
      const headers = new Headers(call.init?.headers)
      expect(headers.get(STELLAR_CSRF_HEADER)).toBe(STELLAR_CSRF_HEADER_VALUE)
      expect(headers.has('Authorization')).toBe(false)
    }
  })

  it('authorizes system superAdmin via /bff/auth/me cookie session with a valid HTTPS snapshot issuer', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      expect(init?.credentials).toBe('same-origin')
      expect(headers.get(STELLAR_CSRF_HEADER)).toBe(STELLAR_CSRF_HEADER_VALUE)
      expect(headers.has('Authorization')).toBe(false)

      return String(input) === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu'
        ? new Response(
            JSON.stringify({
              success: true,
              data: {tenantId: 1, username: 'stellar-tester', pageCodes: ['tianshu.page.dashboard'], actionCodes: []},
            }),
            {status: 200, headers: {'Content-Type': 'application/json'}},
          )
        : new Response(
            JSON.stringify({
              success: true,
              code: 200,
              message: 'OK',
              data: {
                tenantId: '1',
                tenantCode: 'control',
                superAdmin: true,
                username: 'stellar-tester',
                displayName: '星垣超管',
                subscribedApps: ['tianquan', 'tianshu'],
              },
            }),
            {status: 200, headers: {'Content-Type': 'application/json'}},
          )
    }))

    const queryClient = new QueryClient({defaultOptions: {queries: {retry: false}}})
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>
      </QueryClientProvider>,
    )

    await waitFor(() => expect(screen.queryByText('loading')).toBeNull())
    expect(screen.getByTestId('authorized').textContent).toBe('true')
    expect(screen.getByTestId('superAdmin').textContent).toBe('true')
    expect(screen.getByTestId('tenantId').textContent).toBe('1')
    expect(screen.getByTestId('identity').textContent).toBe('星垣超管')
    expect(screen.getByTestId('issuer').textContent).toBe(TIANQUAN_SESSION_ISSUER)
    expect(screen.getByTestId('validSnapshot').textContent).toBe('true')
    expect(screen.getByTestId('error').textContent).toBe('')
  })
})
