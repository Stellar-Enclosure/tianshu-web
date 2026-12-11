import {runtimePermissionScope} from '../runtimeConfig'
import {createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react'
import {useQueryClient} from '@tanstack/react-query'
import type {PublicOAuthIdentity} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {isPermissionSnapshot, snapshotContext, type PermissionSnapshot, type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {usePermission} from '@stellar-enclosure/stellar-enclosure-web-shared/react-permissions'
import {resources} from '../permissions/resources'
import {gatewayAuth} from './gatewayAuth'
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

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({children}: {children: ReactNode}) {
  const queryClient = useQueryClient()
  const [authorization, setAuthorization] = useState<TianshuAuthorization>()
  const [sessionGeneration, setSessionGeneration] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const unsavedChangesGuards = useRef(new Set<UnsavedChangesGuard>())
  const sessionTransitionPending = useRef(false)
  const pendingLogin = useRef<AbortController | null>(null)
  const identity = authorization?.identity.subject ?? ''
  const tenantId = authorization?.identity.tenantId ?? ''
  const permission = usePermission(authorization?.snapshot ?? null, authorization?.binding ?? null)
  const authorized = permission.allows(resources[0].requirement)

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
    setAuthorization(undefined)
    void cancelAndClearDdcQueryClient(queryClient)
    return generation
  }, [queryClient])

  const loadBootstrap = useCallback(async (generation: number, verified?: PublicOAuthIdentity, signal?: AbortSignal): Promise<void> => {
    const identity = verified ?? await gatewayAuth.identity(signal)
    if (!identity || !isCurrentDdcSession(generation)) return
    const captured = gatewayAuth.context.capture(signal)
    const snapshot = await gatewayAuth.bootstrap<unknown>('/api/v1/authorization/effective-permissions', captured.signal)
    captured.assertCurrent()
    const scope = runtimePermissionScope(import.meta.env.VITE_PERMISSION_NAMESPACE, import.meta.env.VITE_PERMISSION_ENVIRONMENT)
    if (!isPermissionSnapshot(snapshot) || snapshot.issuer !== identity.issuer || snapshot.subject !== identity.subject
      || snapshot.catalogScope.tenantId !== identity.tenantId || snapshot.catalogScope.businessCode !== 'xingyuan'
      || snapshot.catalogScope.applicationCode !== 'tianshu'
      || snapshot.catalogScope.namespaceCode !== scope.namespace
      || snapshot.catalogScope.environment !== scope.environment
      || Date.parse(snapshot.snapshotExpiresAt) <= Date.now()) throw new Error('AUTH_CATALOG_SCOPE_MISMATCH')
    if (!isCurrentDdcSession(generation)) return
    const binding = snapshotContext(snapshot, captured.epoch)
    latestExpiresAt.current = Date.parse(snapshot.snapshotExpiresAt)
    setDdcExpectedTenantId(identity.tenantId)
    setDdcPermissionContext(snapshot, binding)
    setAuthorization({identity, snapshot, binding})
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
        const identity = await gatewayAuth.login(returnTo, controller.signal)
        if (identity && !controller.signal.aborted) await loadBootstrap(generation, identity)
      } catch {
        if (!controller.signal.aborted && isCurrentDdcSession(generation)) {
          setError(new AdminMessageError('auth.loginFailed'))
        }
      } finally {
        if (pendingLogin.current === controller) pendingLogin.current = null
        if (!controller.signal.aborted && isCurrentDdcSession(generation)) setLoading(false)
      }
    })
  }, [beginSession, loadBootstrap, runSessionTransition])

  const logout = useCallback(async (sso = false) => {
    await runSessionTransition(async () => {
      const generation = beginSession()
      setError(undefined)
      setLoading(true)
      try {
        await gatewayAuth.logout(sso)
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
      void loadBootstrap(generation, undefined, controller.signal)
        .catch(failure => {
          if (active && isCurrentDdcSession(generation)) setError(failure instanceof Error ? failure : new AdminMessageError('auth.loginFailed'))
        })
        .finally(() => {
          if (active && isCurrentDdcSession(generation)) setLoading(false)
        })
    })
    return () => {
      active = false
      controller.abort()
      pendingLogin.current?.abort()
      beginDdcSession()
      void cancelAndClearDdcQueryClient(queryClient)
    }
  }, [beginSession, loadBootstrap, queryClient])

  const latestExpiresAt = useRef(0)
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
    () => ({authorization, identity, tenantId, sessionGeneration, authorized,
      permissionExpired: error instanceof PermissionSnapshotExpiredError, loading, error,
      registerUnsavedChangesGuard, login, logout, refreshAuthorization, standaloneUrl: gatewayAuth.standaloneUrl()}),
    [authorization, authorized, error, identity, loading, login, logout, registerUnsavedChangesGuard,
      refreshAuthorization, sessionGeneration, tenantId],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthContextValue => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}
