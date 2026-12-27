import {runtimePermissionScope} from '../runtimeConfig'
import {createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import {ApiError, type PublicOAuthIdentity} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {snapshotContext, type PermissionSnapshot, type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {usePermission} from '@stellar-enclosure/stellar-enclosure-web-shared/react-permissions'
import {resources} from '../permissions/resources'
import {allowsTianquanResource, isTianquanSnapshot} from '../permissions/tianquan'
import {gatewayAuth} from './gatewayAuth'
import {
  inspectTianquanSessionProfile,
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
  subscribeTianquanSessionEvents,
  TIANQUAN_SESSION_ISSUER,
} from './tianquanSession'
import {
  beginDdcSession,
  isCurrentDdcSession,
  setDdcExpectedTenantId,
  setDdcPermissionContext,
  getDdcRequestContext,
  setDdcTenantMismatchHandler,
  setDdcUnauthorizedHandler,
} from '../api/client'
import {cancelAndClearDdcQueryClient} from '../query/queryClient'
import {AdminMessageError} from '../i18n/errors'

type UnsavedChangesGuard = () => Promise<boolean>

export {gatewayAuth}

class PermissionSnapshotExpiredError extends Error {
  constructor() {
    super('Permission snapshot expired')
    this.name = 'PermissionSnapshotExpiredError'
  }
}

export type TianshuAuthorization = {
  readonly identity: PublicOAuthIdentity
  readonly snapshot: PermissionSnapshot
  readonly binding: PermissionSnapshotContext
}

type AuthContextValue = {
  readonly authorization?: TianshuAuthorization
  readonly identity: string
  readonly tenantId: string
  readonly superAdmin?: boolean
  readonly sessionGeneration: number
  readonly authorized: boolean
  readonly permissionExpired: boolean
  loading: boolean
  error?: Error
  registerUnsavedChangesGuard: (guard: UnsavedChangesGuard) => () => void
  standaloneUrl?: string
  login: (returnTo?: string) => Promise<void>
  logout: (sso?: boolean) => Promise<void>
  refreshAuthorization: () => void
}

export async function loadTianquanSessionAuthorization(
  signal?: AbortSignal,
): Promise<{ auth: TianshuAuthorization; superAdmin: boolean } | null> {
  const inspection = await inspectTianquanSessionProfile({ appCode: 'tianshu', signal })
  if (inspection.status === 'forbidden') {
    throw new ApiError('TIANSHU_FORBIDDEN', 403, 'FORBIDDEN', { retryable: false })
  }
  if (inspection.status !== 'ok' || !inspection.profile) {
    return null
  }
  const me = inspection.profile
  const tenantId = String(me.tenantId).trim()
  if (!tenantId) return null

  const subject = (me.displayName || me.username || 'user').trim().slice(0, 256) || 'user'
  let permissionCodes: string[] = Array.from(
    new Set([
      ...me.pageCodes.filter((code) => code.startsWith('tianshu.page.')),
      ...me.actionCodes.filter((code) => code.startsWith('tianshu:')),
    ]),
  )

  try {
    const response = await globalThis.fetch('/tianquan/api/v1/tianquan/me/data-scope?appCode=tianshu', {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        [STELLAR_CSRF_HEADER]: STELLAR_CSRF_HEADER_VALUE,
      },
      signal,
    })
    if (response.status === 401) {
      return null
    }
    if (response.ok && !signal?.aborted) {
      const result = (await response.json()) as {
        success?: boolean
        data?: {
          tenantId?: number | string
          username?: string
          pageCodes?: string[]
          actionCodes?: string[]
        }
      }
      const scope = result.data
      if (
        result.success &&
        scope &&
        String(scope.tenantId) === tenantId &&
        scope.username === me.username &&
        Array.isArray(scope.pageCodes) &&
        Array.isArray(scope.actionCodes)
      ) {
        permissionCodes = Array.from(
          new Set([
            ...scope.pageCodes.filter((code) => code.startsWith('tianshu.page.')),
            ...scope.actionCodes.filter((code) => code.startsWith('tianshu:')),
          ]),
        )
      } else if (result.success && scope && (String(scope.tenantId) !== tenantId || scope.username !== me.username)) {
        permissionCodes = []
      }
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err
    }
    // Keep the verified actor and fall back to BFF profile permissions if data-scope is unreachable.
  }

  const parsedSessionExpiry = me.sessionExpiresAt ? Date.parse(me.sessionExpiresAt) : Number.NaN
  const expiresAt =
    Number.isFinite(parsedSessionExpiry) && parsedSessionExpiry > Date.now()
      ? parsedSessionExpiry
      : Date.now() + 8 * 3600 * 1000

  const scopeConfig = runtimePermissionScope(
    import.meta.env.VITE_PERMISSION_NAMESPACE,
    import.meta.env.VITE_PERMISSION_ENVIRONMENT,
  )

  const identity: PublicOAuthIdentity = {
    issuer: TIANQUAN_SESSION_ISSUER,
    subject,
    tenantId,
    tenantCode: me.tenantCode,
    clientId: 'tianshu-web',
    resource: typeof window !== 'undefined' ? window.location.origin : undefined,
    accessExpiresAt: expiresAt,
    username: me.username,
    displayName: me.displayName,
  }
  const snapshot: PermissionSnapshot = {
    issuer: TIANQUAN_SESSION_ISSUER,
    subject,
    catalogScope: {
      catalogScopeId: tenantId,
      tenantId,
      businessCode: 'xingyuan',
      applicationCode: 'tianshu',
      namespaceCode: scopeConfig.namespace || 'default',
      environment: scopeConfig.environment || 'test',
    },
    catalogVersion: '1',
    authVersion: '1',
    policyVersion: '1',
    activeRoleContext: { applicationCode: 'tianshu', rootRoleIds: ['1'], effectiveRoleIds: ['1'] },
    permissionCodes,
    snapshotExpiresAt: new Date(expiresAt).toISOString(),
  }
  const binding = snapshotContext(snapshot, gatewayAuth.context.epoch)
  return { auth: { identity, snapshot, binding }, superAdmin: Boolean(me.superAdmin) }
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({children}: {children: ReactNode}) {
  const queryClient = useQueryClient()
  const [authorization, setAuthorization] = useState<TianshuAuthorization>()
  const [superAdmin, setSuperAdmin] = useState(false)
  const [sessionGeneration, setSessionGeneration] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const unsavedChangesGuards = useRef(new Set<UnsavedChangesGuard>())
  const sessionTransitionPending = useRef(false)
  const pendingLogin = useRef<AbortController | null>(null)
  const latestExpiresAt = useRef(0)
  const identity = authorization?.identity.subject ?? ''
  const tenantId = authorization?.identity.tenantId ?? ''
  const permission = usePermission(authorization?.snapshot ?? null, authorization?.binding ?? null)
  const authorized = authorization && isTianquanSnapshot(authorization.snapshot)
    ? allowsTianquanResource('tianshu.app.console', authorization.snapshot, authorization.binding)
    : permission.allows(resources[0].requirement)

  const registerUnsavedChangesGuard = useCallback((guard: UnsavedChangesGuard) => {
    unsavedChangesGuards.current.add(guard)
    return () => {
      unsavedChangesGuards.current.delete(guard)
    }
  }, [])

  const runSessionTransition = useCallback(async (transition: () => Promise<void>): Promise<void> => {
    if (sessionTransitionPending.current) return
    sessionTransitionPending.current = true
    try {
      for (const guard of unsavedChangesGuards.current) {
        let allowed: boolean
        try {
          allowed = await guard()
        } catch {
          setError(new AdminMessageError('auth.guardFailed'))
          return
        }
        if (!allowed) return
      }
      await transition()
    } finally {
      sessionTransitionPending.current = false
    }
  }, [])

  const beginSession = useCallback((): number => {
    const generation = beginDdcSession()
    setSessionGeneration(generation)
    setDdcExpectedTenantId(undefined)
    setSuperAdmin(false)
    setAuthorization(undefined)
    void cancelAndClearDdcQueryClient(queryClient)
    return generation
  }, [queryClient])

  const loadBootstrap = useCallback(async (generation: number, signal?: AbortSignal): Promise<void> => {
    const captured = gatewayAuth.context.capture(signal)
    const tianquan = await loadTianquanSessionAuthorization(captured.signal)
    captured.assertCurrent()
    if (!tianquan || !isCurrentDdcSession(generation)) return
    const binding = snapshotContext(tianquan.auth.snapshot, captured.epoch)
    const nextAuth: TianshuAuthorization = { ...tianquan.auth, binding }
    latestExpiresAt.current = Date.parse(nextAuth.snapshot.snapshotExpiresAt)
    setDdcExpectedTenantId(nextAuth.identity.tenantId)
    setDdcPermissionContext(nextAuth.snapshot, nextAuth.binding)
    setSuperAdmin(tianquan.superAdmin)
    setAuthorization(nextAuth)
  }, [])

  const clearAuthorization = useCallback(() => {
    beginSession()
    setError(undefined)
    setLoading(false)
  }, [beginSession])

  const refreshAuthorization = useCallback(() => {
    const generation = beginSession()
    setError(current => current instanceof PermissionSnapshotExpiredError ? current : undefined)
    setLoading(true)
    void loadBootstrap(generation).then(() => {
      if (isCurrentDdcSession(generation)) setError(undefined)
    }).catch(failure => {
      if (isCurrentDdcSession(generation)) setError(failure instanceof Error ? failure : new AdminMessageError('auth.tenantFailed'))
    }).finally(() => { if (isCurrentDdcSession(generation)) setLoading(false) })
  }, [beginSession, loadBootstrap])

  const login = useCallback(async (returnTo = '/') => {
    await runSessionTransition(async () => {
      const generation = beginSession()
      const controller = new AbortController()
      pendingLogin.current = controller
      setError(undefined)
      setLoading(true)
      try {
        await gatewayAuth.login(returnTo)
      } catch {
        if (!controller.signal.aborted && isCurrentDdcSession(generation)) {
          setError(new AdminMessageError('auth.loginFailed'))
        }
      } finally {
        if (pendingLogin.current === controller) pendingLogin.current = null
        if (!controller.signal.aborted && isCurrentDdcSession(generation)) setLoading(false)
      }
    })
  }, [beginSession, runSessionTransition])

  const logout = useCallback(async () => {
    await runSessionTransition(async () => {
      const generation = beginSession()
      setError(undefined)
      setLoading(true)
      try {
        await gatewayAuth.logout()
      } catch {
        if (isCurrentDdcSession(generation)) setError(new AdminMessageError('auth.logoutFailed'))
      } finally {
        if (isCurrentDdcSession(generation)) setLoading(false)
      }
    })
  }, [beginSession, runSessionTransition])

  useEffect(() => {
    setDdcUnauthorizedHandler(clearAuthorization)
    setDdcTenantMismatchHandler(refreshAuthorization)
    return () => {
      setDdcUnauthorizedHandler(() => {})
      setDdcTenantMismatchHandler(() => {})
    }
  }, [clearAuthorization, refreshAuthorization])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    queueMicrotask(() => {
      if (!active) return
      const generation = beginSession()
      setLoading(true)
      void loadBootstrap(generation, controller.signal)
        .catch(failure => {
          if (active && isCurrentDdcSession(generation)) setError(failure instanceof Error ? failure : new AdminMessageError('auth.loginFailed'))
        })
        .finally(() => {
          if (active && isCurrentDdcSession(generation)) setLoading(false)
        })
    })
    const unsubscribeEvents = subscribeTianquanSessionEvents((event) => {
      if (!active) return
      if (event.type === 'LOGGED_OUT') {
        clearAuthorization()
      } else if (event.type === 'SESSION_UPDATED') {
        refreshAuthorization()
      }
    })
    return () => {
      active = false
      unsubscribeEvents()
      controller.abort()
      pendingLogin.current?.abort()
      beginDdcSession()
      void cancelAndClearDdcQueryClient(queryClient)
    }
  }, [beginSession, clearAuthorization, loadBootstrap, queryClient, refreshAuthorization])

  useEffect(() => {
    if (!authorization) return
    const expiresAt = Date.parse(authorization.snapshot.snapshotExpiresAt)
    latestExpiresAt.current = expiresAt
    const remaining = expiresAt - Date.now()
    const leadMs = 15_000
    let renewing = false
    const triggerSilentRefresh = () => {
      if (renewing || !isCurrentDdcSession(sessionGeneration) || authorization.binding.requestEpoch !== gatewayAuth.context.epoch) return
      renewing = true
      void loadBootstrap(sessionGeneration).catch(() => {
        // If silent renewal fails, the hard expiry timer below will surface the error cleanly.
      }).finally(() => { renewing = false })
    }
    const refreshDelay = Math.max(1_000, Math.min(remaining - leadMs, 2_147_483_647))
    const silentRenew = setTimeout(triggerSilentRefresh, refreshDelay)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() >= expiresAt - leadMs) {
        triggerSilentRefresh()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    const deadline = setTimeout(() => {
      if (!isCurrentDdcSession(sessionGeneration) || authorization.binding.requestEpoch !== gatewayAuth.context.epoch || Date.now() < latestExpiresAt.current) return
      clearAuthorization()
      setError(new PermissionSnapshotExpiredError())
    }, Math.max(1, Math.min(remaining, 2_147_483_647)))
    const unsubscribe = gatewayAuth.context.subscribe(() => {
      if (getDdcRequestContext().tenantId && authorization.binding.requestEpoch !== gatewayAuth.context.epoch) clearAuthorization()
    })
    return () => {
      clearTimeout(silentRenew)
      clearTimeout(deadline)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      unsubscribe()
    }
  }, [authorization, clearAuthorization, loadBootstrap, sessionGeneration])

  const value = useMemo(
    () => ({authorization, identity, tenantId, superAdmin, sessionGeneration, authorized,
      permissionExpired: error instanceof PermissionSnapshotExpiredError, loading, error,
      registerUnsavedChangesGuard, login, logout, refreshAuthorization, standaloneUrl: gatewayAuth.standaloneUrl()}),
    [authorization, authorized, error, identity, loading, login, logout, registerUnsavedChangesGuard,
      refreshAuthorization, sessionGeneration, superAdmin, tenantId],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthContextValue => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}
