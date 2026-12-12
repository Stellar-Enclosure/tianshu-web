// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest'
import {render, screen, waitFor} from '@testing-library/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {isPermissionSnapshot} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {AuthProvider, useAuth} from './AuthContext'
import {TIANQUAN_SESSION_ISSUER} from './tianquanSession'

function AuthProbe() {
  const {loading, authorized, superAdmin, tenantId, identity, authorization, error} = useAuth()
  if (loading) return <div>loading</div>
  return (
    <div>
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
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('authorizes system superAdmin via Tianquan session token with a valid HTTPS snapshot issuer', async () => {
    localStorage.setItem('stellar.tianquan.access_token', 'tq_test_superadmin_token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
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
