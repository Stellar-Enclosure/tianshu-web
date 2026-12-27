import { createTianshuAuth } from './gatewayAuth'
import { createElement } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as apiClient from '../api/client'
import { ddcApi } from '../api/client'
import {
  BFF_AUTH_LOGOUT_PATH,
  BFF_AUTH_ME_PATH,
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
} from './tianquanSession'
import { AuthProvider, gatewayAuth, useAuth } from './AuthContext'
import { renderWithQueryClient } from '../test/renderWithQueryClient'
import { AdminI18nProvider } from '../i18n/AdminI18nProvider'

vi.unmock('../i18n/AdminI18nProvider')

type RequestContext = { tenantId?: string; sessionGeneration: number }

const requestContext = () => {
  const getter = (apiClient as unknown as Record<string, unknown>).getDdcRequestContext
  expect(getter).toBeTypeOf('function')
  if (typeof getter !== 'function') throw new Error('request context getter is unavailable')
  return (getter as () => RequestContext)()
}

function bffSessionResponse(
  tenantId: string,
  options: {
    username?: string
    displayName?: string
    subscribedApps?: string[]
    superAdmin?: boolean
    sessionExpiresAt?: string
  } = {},
) {
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        tenantId,
        tenantCode: tenantId === '1001' ? 'control' : `tenant-${tenantId}`,
        superAdmin: options.superAdmin ?? false,
        username: options.username ?? `user-${tenantId}`,
        displayName: options.displayName ?? `User ${tenantId}`,
        subscribedApps: options.subscribedApps ?? ['tianshu'],
        ...(options.sessionExpiresAt ? { sessionExpiresAt: options.sessionExpiresAt } : {}),
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}

function dataScopeResponse(
  tenantId: string,
  options: { username?: string; pageCodes?: string[]; actionCodes?: string[] } = {},
) {
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        tenantId,
        username: options.username ?? `user-${tenantId}`,
        pageCodes: options.pageCodes ?? ['tianshu.page.dashboard', 'tianshu.page.bizs'],
        actionCodes: options.actionCodes ?? [],
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}

function mockBffSession(tenants: string[]) {
  let activeTenant = tenants[0] ?? '1001'
  let meCallCount = 0
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === BFF_AUTH_ME_PATH) {
      activeTenant = tenants[Math.min(meCallCount, tenants.length - 1)] ?? activeTenant
      meCallCount += 1
      return bffSessionResponse(activeTenant)
    }
    if (url === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu') {
      return dataScopeResponse(activeTenant)
    }
    if (url.includes('/i18n/runtime/pages')) {
      return new Response(
        JSON.stringify({
          success: true,
          code: 200,
          data: { locale: 'zh-CN', defaultLocale: 'zh-CN', pages: {}, elements: {} },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ success: false, code: 404 }), { status: 404 })
  })
}

function SessionProbe() {
  const auth = useAuth()
  return createElement(
    'div',
    null,
    createElement('span', { 'data-testid': 'tenant' }, requestContext().tenantId ?? ''),
    createElement('span', { 'data-testid': 'authorized' }, String(auth.authorized)),
    createElement('span', { 'data-testid': 'generation' }, String(requestContext().sessionGeneration)),
    createElement('button', { onClick: () => void auth.login('/bizs') }, 'start-login'),
    createElement('button', { onClick: () => void auth.logout() }, 'logout'),
  )
}

function GuardedSessionProbe({ guard }: { guard: () => Promise<boolean> }) {
  const auth = useAuth()
  return createElement(
    'div',
    null,
    createElement('span', { 'data-testid': 'tenant' }, auth.tenantId),
    createElement('span', { 'data-testid': 'generation' }, String(auth.sessionGeneration)),
    createElement(
      'button',
      {
        onClick: () => auth.registerUnsavedChangesGuard(guard),
      },
      'register-guard',
    ),
    createElement(
      'button',
      {
        onClick: () => void auth.login('/bizs'),
      },
      'guarded-login',
    ),
    createElement('button', { onClick: () => void auth.logout() }, 'guarded-logout'),
  )
}

describe('AuthContext Zero-Token BFF tenant session isolation', () => {
  beforeEach(() => {
    vi.mocked(gatewayAuth.apiBaseUrl).mockRestore()
    vi.mocked(gatewayAuth.authority).mockRestore()
    vi.stubEnv('VITE_PERMISSION_NAMESPACE', 'default')
    vi.stubEnv('VITE_PERMISSION_ENVIRONMENT', 'local')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('withholds permissions when /me/data-scope returns a different verified username', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === BFF_AUTH_ME_PATH) return bffSessionResponse('1001')
        if (url === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu') {
          return dataScopeResponse('1001', { username: 'other-subject' })
        }
        return new Response('not found', { status: 404 })
      }),
    )

    const { unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(SessionProbe)),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    expect(screen.getByTestId('authorized')).toHaveTextContent('false')
    unmount()
  })

  it('leaves request tenant unset when GET /bff/auth/me returns 401 unauthenticated', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 401 })),
    )
    const { unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(SessionProbe)),
    )
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    expect(requestContext().tenantId).toBeUndefined()
    expect(screen.getByTestId('authorized')).toHaveTextContent('false')
    unmount()
  })

  it('derives the expected request tenant from the verified /bff/auth/me profile', async () => {
    vi.stubGlobal('fetch', mockBffSession(['1001']))

    const { unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(SessionProbe)),
    )

    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    expect(screen.getByTestId('authorized')).toHaveTextContent('true')
    unmount()
  })

  it.each(['embedded', 'standalone'] as const)(
    'silently renews BFF permissions before expiry and falls back to expired prompt in %s mode when renewal fails',
    async (mode) => {
      vi.useFakeTimers()
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN')
      vi.spyOn(gatewayAuth, 'isEmbedded').mockReturnValue(mode === 'embedded')

      let meAttempts = 0
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input)
          if (url === BFF_AUTH_ME_PATH) {
            meAttempts += 1
            if (meAttempts === 3) {
              throw new Error('network error')
            }
            return bffSessionResponse('1001', {
              sessionExpiresAt: new Date(Date.now() + 30_000).toISOString(),
            })
          }
          if (url === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu') {
            return dataScopeResponse('1001')
          }
          return new Response(
            JSON.stringify({
              success: true,
              data: { locale: 'zh-CN', defaultLocale: 'zh-CN', pages: {}, elements: {} },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }),
      )

      const view = renderWithQueryClient(
        createElement(
          AuthProvider,
          null,
          createElement(AdminI18nProvider, { children: createElement(SessionProbe) }),
        ),
      )
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      expect(screen.getByTestId('tenant')).toHaveTextContent('1001')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000)
      })
      expect(screen.getByTestId('tenant')).toHaveTextContent('1001')
      expect(screen.queryByText('页面权限已过期')).not.toBeInTheDocument()
      expect(meAttempts).toBe(2)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(screen.getByText('页面权限已过期')).toBeInTheDocument()
      expect(screen.queryByTestId('tenant')).not.toBeInTheDocument()
      expect(requestContext().tenantId).toBeUndefined()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: '刷新权限' }))
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      expect(screen.getByTestId('tenant')).toHaveTextContent('1001')
      view.unmount()
    },
  )

  it('clears local tenant state and cancels in-flight queries before BFF login navigation', async () => {
    vi.stubGlobal('fetch', mockBffSession(['1001']))

    const { queryClient, unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(SessionProbe)),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    const firstGeneration = requestContext().sessionGeneration
    const oldTenantQueryKey = ['tianshu', 'tenant', '1001', 'ai', 'resources'] as const
    queryClient.setQueryData(oldTenantQueryKey, { privateResource: 'tenant-1001' })
    let pendingSignal: AbortSignal | undefined
    const pendingQuery = queryClient
      .fetchQuery({
        queryKey: ['tianshu', 'tenant', '1001', 'ai', 'in-flight'],
        queryFn: ({ signal }) =>
          new Promise<never>((_resolve, reject) => {
            pendingSignal = signal
            signal.addEventListener(
              'abort',
              () => reject(new DOMException('cancelled', 'AbortError')),
              { once: true },
            )
          }),
      })
      .catch(() => undefined)
    await waitFor(() => expect(pendingSignal).toBeDefined())

    fireEvent.click(screen.getByText('start-login'))

    await waitFor(() => expect(requestContext().tenantId).toBeUndefined())
    expect(requestContext().sessionGeneration).toBeGreaterThan(firstGeneration)
    expect(pendingSignal?.aborted).toBe(true)
    expect(queryClient.getQueryData(oldTenantQueryKey)).toBeUndefined()
    expect(gatewayAuth.redirectToLogin).toHaveBeenCalledWith('/bizs')
    await pendingQuery
    unmount()
  })

  it('rebootstraps on tenant mismatch without replaying the request', async () => {
    const baseFetch = mockBffSession(['1001', '2002'])
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/tianshu/api/v1/tianshu/ai/resources/810001/draft') {
          return new Response(
            JSON.stringify({
              code: 'TIANSHU_ADMIN_TENANT_MISMATCH',
              message: 'TIANSHU_ADMIN_TENANT_MISMATCH',
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return baseFetch(input)
      }),
    )

    const { queryClient, unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(SessionProbe)),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    const firstGeneration = requestContext().sessionGeneration
    const oldTenantKey = ['tianshu', 'tenant', '1001', 'ai', 'resource', '810001'] as const
    queryClient.setQueryData(oldTenantKey, { privateValue: 'tenant-1001' })

    await expect(
      ddcApi('/api/v1/tianshu/ai/resources/810001/draft', {
        method: 'PUT',
        body: { expectedRevision: '1' },
      }),
    ).rejects.toMatchObject({ status: 403, code: 'TIANSHU_ADMIN_TENANT_MISMATCH' })
    await waitFor(() => expect(requestContext().tenantId).toBe('2002'))

    expect(requestContext().sessionGeneration).toBeGreaterThan(firstGeneration)
    expect(queryClient.getQueryData(oldTenantKey)).toBeUndefined()
    unmount()
  })

  it('clears an expired session and redirects to BFF login even when a dirty editor declines voluntary transitions', async () => {
    const baseFetch = mockBffSession(['1001'])
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === '/tianshu/api/v1/tianshu/registry') {
          return new Response('{}', { status: 401 })
        }
        return baseFetch(input)
      }),
    )
    const guard = vi.fn().mockResolvedValue(false)
    const { queryClient, unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(GuardedSessionProbe, { guard })),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    fireEvent.click(screen.getByText('register-guard'))
    const generation = requestContext().sessionGeneration
    const key = ['tianshu', 'tenant', '1001', 'private']
    queryClient.setQueryData(key, { privateValue: 'A' })

    await expect(ddcApi('/api/v1/tianshu/registry')).rejects.toMatchObject({ status: 401 })
    await waitFor(() => expect(requestContext().tenantId).toBeUndefined())
    expect(requestContext().sessionGeneration).toBeGreaterThan(generation)
    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(gatewayAuth.redirectToLogin).toHaveBeenCalledTimes(1)
    expect(guard).not.toHaveBeenCalled()
    unmount()
  })

  it('clears tenant query state, advances generation, and calls POST /bff/auth/logout with X-CSRF: 1 on logout', async () => {
    const baseFetch = mockBffSession(['1001'])
    let logoutInit: RequestInit | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === BFF_AUTH_LOGOUT_PATH) {
          logoutInit = init
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        }
        return baseFetch(input)
      }),
    )

    const { queryClient, unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(SessionProbe)),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    const generation = requestContext().sessionGeneration
    const tenantKey = ['tianshu', 'tenant', '1001', 'ai', 'resources'] as const
    queryClient.setQueryData(tenantKey, [{ id: '810001' }])

    fireEvent.click(screen.getByText('logout'))

    await waitFor(() => expect(logoutInit).toBeDefined())
    expect(requestContext().tenantId).toBeUndefined()
    expect(requestContext().sessionGeneration).toBeGreaterThan(generation)
    expect(queryClient.getQueryData(tenantKey)).toBeUndefined()
    expect(logoutInit?.method).toBe('POST')
    expect(logoutInit?.credentials).toBe('same-origin')
    const headers = new Headers(logoutInit?.headers)
    expect(headers.get(STELLAR_CSRF_HEADER)).toBe(STELLAR_CSRF_HEADER_VALUE)
    expect(headers.has('Authorization')).toBe(false)
    unmount()
  })

  it('keeps tenant session and query data when an unsaved-change guard declines login and logout', async () => {
    vi.stubGlobal('fetch', mockBffSession(['1001']))
    const loginSpy = vi.spyOn(gatewayAuth, 'login')
    const logoutSpy = vi.spyOn(gatewayAuth, 'logout')
    const guard = vi.fn().mockResolvedValue(false)
    const { queryClient, unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(GuardedSessionProbe, { guard })),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    fireEvent.click(screen.getByText('register-guard'))
    const generation = requestContext().sessionGeneration
    const tenantKey = ['tianshu', 'tenant', '1001', 'ai', 'resources'] as const
    queryClient.setQueryData(tenantKey, [{ id: '810001' }])

    fireEvent.click(screen.getByText('guarded-login'))
    await waitFor(() => expect(guard).toHaveBeenCalledTimes(1))
    expect(requestContext().tenantId).toBe('1001')
    expect(requestContext().sessionGeneration).toBe(generation)
    expect(queryClient.getQueryData(tenantKey)).toEqual([{ id: '810001' }])
    expect(loginSpy).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('guarded-logout'))
    await waitFor(() => expect(guard).toHaveBeenCalledTimes(2))
    expect(requestContext().tenantId).toBe('1001')
    expect(requestContext().sessionGeneration).toBe(generation)
    expect(queryClient.getQueryData(tenantKey)).toEqual([{ id: '810001' }])
    expect(logoutSpy).not.toHaveBeenCalled()
    unmount()
  })

  it('clears session once after a dirty guard approves logout', async () => {
    vi.stubGlobal('fetch', mockBffSession(['1001']))
    const logoutSpy = vi.spyOn(gatewayAuth, 'logout').mockResolvedValue(undefined)
    const guard = vi.fn().mockResolvedValue(true)
    const { queryClient, unmount } = renderWithQueryClient(
      createElement(AuthProvider, null, createElement(GuardedSessionProbe, { guard })),
    )
    await waitFor(() => expect(requestContext().tenantId).toBe('1001'))
    fireEvent.click(screen.getByText('register-guard'))
    const generation = requestContext().sessionGeneration
    const tenantKey = ['tianshu', 'tenant', '1001', 'ai', 'resources'] as const
    queryClient.setQueryData(tenantKey, [{ id: '810001' }])

    fireEvent.click(screen.getByText('guarded-logout'))

    await waitFor(() => expect(logoutSpy).toHaveBeenCalledTimes(1))
    expect(guard).toHaveBeenCalledTimes(1)
    expect(requestContext().tenantId).toBeUndefined()
    expect(requestContext().sessionGeneration).toBeGreaterThan(generation)
    expect(queryClient.getQueryData(tenantKey)).toBeUndefined()
    unmount()
  })
})

describe('createTianshuAuth zero-token BFF authority', () => {
  it('exposes zero-token same-origin /tianshu authority and routes login/logout through /bff/auth/*', async () => {
    let navigatedUrl = ''
    let logoutInit: RequestInit | undefined
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      logoutInit = init
      return new Response(JSON.stringify({ success: true }), { status: 200 })
    })
    const auth = createTianshuAuth({
      navigate: (url) => {
        navigatedUrl = url
      },
      fetch: fetcher,
    })

    const authority = auth.authority()
    expect(authority.apiBaseUrl).toBe('/tianshu')
    expect('authorizationHeader' in authority).toBe(false)

    await auth.login('/bizs')
    expect(navigatedUrl).toBe('/bff/auth/login?return_to=%2Ftianshu%2Fbizs')

    const snapshot = authority.context.capture()
    await auth.logout()
    expect(snapshot.signal.aborted).toBe(true)
    expect(fetcher).toHaveBeenCalledOnce()
    expect(fetcher.mock.calls[0]?.[0]).toBe(BFF_AUTH_LOGOUT_PATH)
    expect(logoutInit?.method).toBe('POST')
    expect(logoutInit?.credentials).toBe('same-origin')
    expect(new Headers(logoutInit?.headers).get(STELLAR_CSRF_HEADER)).toBe(
      STELLAR_CSRF_HEADER_VALUE,
    )
    expect(navigatedUrl).toBe('/bff/auth/login?return_to=%2Ftianshu%2F')
  })
})
