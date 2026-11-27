declare global {
  interface Window {
    __STELLAR_CONFIG__?: {readonly oauthConfig?: unknown}
  }
}

export function runtimeOAuthConfig(fallback: string | undefined): string | undefined {
  const configured = window.__STELLAR_CONFIG__?.oauthConfig
  if (configured == null || typeof configured === 'string' && !configured.trim()) return fallback
  if (typeof configured === 'string') return configured
  if (typeof configured === 'object' && !Array.isArray(configured)) return JSON.stringify(configured)
  throw new Error('STELLAR_OAUTH_CONFIG_INVALID')
}
