import {
  AuthRequestContext,
  buildBffLoginUrl,
  isEmbeddedInPortal,
  logoutTianquanSession,
  readRuntimeApiPrefix,
  redirectToBffLogin,
  type ResourceRequestAuthority,
} from '@stellar-enclosure/stellar-enclosure-web-shared'

export function normalizeTianshuReturnTo(returnTo?: string): string {
  const trimmed = returnTo?.trim()
  if (trimmed && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (trimmed === '/') return '/tianshu/'
    return trimmed.startsWith('/tianshu/') || trimmed === '/tianshu'
      ? trimmed
      : `/tianshu${trimmed}`
  }
  if (typeof window !== 'undefined' && window.location) {
    const current = `${window.location.pathname || ''}${window.location.search || ''}${window.location.hash || ''}`
    if (current && current.startsWith('/') && !current.startsWith('//') && current !== '/') {
      return current.startsWith('/tianshu') ? current : `/tianshu${current}`
    }
  }
  return '/tianshu/'
}

export interface CreateTianshuAuthOptions {
  readonly basePath?: string
  readonly navigate?: (url: string) => void
  readonly fetch?: typeof globalThis.fetch
}

export function createTianshuAuth(options: CreateTianshuAuthOptions = {}) {
  const context = new AuthRequestContext()
  const defaultPrefix = options.basePath ?? '/tianshu'

  const apiBaseUrl = (): string => readRuntimeApiPrefix(defaultPrefix) || '/tianshu'

  const invalidate = (): void => {
    context.invalidate()
  }

  const authority = (): ResourceRequestAuthority => ({
    apiBaseUrl: apiBaseUrl(),
    context,
    invalidate,
  })

  const redirectToLogin = (returnTo?: string): void => {
    redirectToBffLogin(normalizeTianshuReturnTo(returnTo), options.navigate)
  }

  const auth = {
    context,
    isEmbedded: () => isEmbeddedInPortal(),
    apiBaseUrl,
    authority,
    standaloneUrl: (): string | undefined =>
      isEmbeddedInPortal() && typeof window !== 'undefined'
        ? `${window.location.origin}/tianshu/`
        : undefined,
    redirectToLogin,
    login: async (returnTo = '/'): Promise<void> => {
      invalidate()
      auth.redirectToLogin(returnTo)
    },
    invalidate,
    logout: async (): Promise<void> => {
      invalidate()
      await logoutTianquanSession({
        redirectToLogin: true,
        portalLoginUrl: buildBffLoginUrl('/tianshu/'),
        navigate: options.navigate,
        fetch: options.fetch,
      })
    },
  }
  return auth
}

export const gatewayAuth = createTianshuAuth()
