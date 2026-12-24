// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest'
import {render, screen, waitFor} from '@testing-library/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {isPermissionSnapshot} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {AuthProvider, useAuth} from './AuthContext'
import {resetTianquanSessionForTest, TIANQUAN_SESSION_ISSUER} from './tianquanSession'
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

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

describe('AuthProvider Tianquan session bootstrap', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
  })

  afterEach(() => {
    resetTianquanSessionForTest()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('scopes tenant menus to current online grants without reviving other pages', async () => {
    localStorage.setItem('stellar.tianquan.access_token', 'tq_test_token')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const data = url.endsWith('/me/permissions') ? {tenantId: 2, username: 'operator', subscribedApps: ['tianshu']}
        : {tenantId: 2, username: 'operator', pageCodes: ['tianshu.page.modeling.currencies'], actionCodes: ['tianshu:currency:create']}
      return new Response(JSON.stringify({success: true, data}), {status: 200})
    }))
    const queryClient = new QueryClient({defaultOptions: {queries: {retry: false}}})
    render(<QueryClientProvider client={queryClient}><AuthProvider><AuthProbe /></AuthProvider></QueryClientProvider>)
    await waitFor(() => expect(screen.queryByText('loading')).toBeNull())
    expect(screen.getByTestId('authorized').textContent).toBe('true')
    expect(screen.getByTestId('canCurrency').textContent).toBe('true')
    expect(screen.getByTestId('canAgents').textContent).toBe('false')
    expect(screen.getByTestId('canCreate').textContent).toBe('true')
    expect(screen.getByTestId('canDelete').textContent).toBe('false')
  })

  it('authorizes system superAdmin via Tianquan session token with a valid HTTPS snapshot issuer', async () => {
    localStorage.setItem('stellar.tianquan.access_token', 'tq_test_superadmin_token')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => String(input).endsWith('/me/data-scope?appCode=tianshu')
      ? new Response(JSON.stringify({success: true, data: {tenantId: 1, username: 'stellar-tester', pageCodes: ['tianshu.page.dashboard'], actionCodes: []}}), {status: 200})
      : new Response(JSON.stringify({
        success: true,
        code: 200,
        message: 'OK',
        data: {
          tenantId: 1,
          tenantCode: 'control',
          superAdmin: true,
          username: 'stellar-tester',
          realName: '星垣超管',
          subscribedApps: ['tianquan', 'tianshu'],
        },
      }), {status: 200, headers: {'Content-Type': 'application/json'}}),
    ))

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
