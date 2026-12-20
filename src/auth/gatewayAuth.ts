import {runtimeOAuthConfig} from '../runtimeConfig'
import {ApiError, AuthRequestContext, createPublicOAuthClient, PublicOAuthError, relayPublicOAuthPopupCode,
  type PublicOAuthClientOptions, type PublicOAuthRegistration, type ResourceRequestAuthority} from '@stellar-enclosure/stellar-enclosure-web-shared'

export const LOGIN_CALLBACK = '/auth/oidc/callback/:registrationId'
export const POPUP_CALLBACK = '/auth/oidc/popup/:registrationId'
const PLATFORM_KEY = 'tianshu'

interface TianshuRegistration extends PublicOAuthRegistration {
  readonly embeddedPopupRedirectUri?: string
}

interface TianshuOAuthConfig {
  readonly webOrigin: string
  readonly embeddedOrigin?: string
  readonly resource: string
  readonly apiBaseUrl: string
  readonly activeResource: string
  readonly registrations: readonly TianshuRegistration[]
}

type PortalProps = {readonly embedded?: boolean; readonly resourceContext?: {readonly resource: string; readonly issuer: string; readonly tenantId: string; readonly subject?: string}}
type Runtime = Window & {$wujie?: {props?: PortalProps}; __POWERED_BY_WUJIE__?: boolean}

const invalid = () => new PublicOAuthError('INVALID_CONFIGURATION')
const required = <T,>(value: T | undefined): T => {
  if (value === undefined) throw invalid()
  return value
}

function readConfig(text: string | undefined, base: string): TianshuOAuthConfig | undefined {
  if (!text) return undefined
  try {
    const config = JSON.parse(text) as TianshuOAuthConfig
    const {webOrigin, embeddedOrigin, resource, apiBaseUrl, registrations, activeResource} = config
    const origin = new URL(webOrigin)
    if (origin.origin !== webOrigin || origin.protocol !== 'https:' || !Array.isArray(registrations)
      || !registrations.some(registration => registration.id === activeResource)
      || new Set(registrations.map(registration => registration.tenantId)).size !== registrations.length) throw invalid()
    if (embeddedOrigin !== undefined) {
      const portalOrigin = new URL(embeddedOrigin)
      if (portalOrigin.origin !== embeddedOrigin || portalOrigin.protocol !== 'https:') throw invalid()
    }
    const path = (route: string, id: string) => webOrigin + base + route.slice(1).replace(':registrationId', encodeURIComponent(id))
    const embeddedPopupPath = (id: string) => `${embeddedOrigin}/auth/oidc/child-popup/${PLATFORM_KEY}/${encodeURIComponent(id)}`
    for (const registration of registrations) {
      if (registration.resource !== resource || registration.apiBaseUrl !== apiBaseUrl
        || registration.redirectUri !== path(LOGIN_CALLBACK, registration.id)
        || (registration.popupRedirectUri !== undefined && registration.popupRedirectUri !== path(POPUP_CALLBACK, registration.id))
        || (registration.embeddedPopupRedirectUri !== undefined
          && (!embeddedOrigin || registration.embeddedPopupRedirectUri !== embeddedPopupPath(registration.id)))) throw invalid()
    }
    return config
  } catch { throw invalid() }
}

export function createTianshuAuth(text: string | undefined, base: string,
  browser: Runtime, options: Omit<PublicOAuthClientOptions, 'registrations' | 'activeResource'> = {}) {
  const config = readConfig(text, base)
  const embedded = () => browser.__POWERED_BY_WUJIE__ === true || browser.$wujie?.props?.embedded === true
  const usePortalSession = Boolean(config?.embeddedOrigin && embedded() && browser.origin === config.embeddedOrigin)
  const effectiveRegistrations = config?.registrations.map(registration => {
    const {embeddedPopupRedirectUri, ...baseRegistration} = registration
    if (usePortalSession && embeddedPopupRedirectUri && config.embeddedOrigin) {
      return {
        ...baseRegistration,
        redirectUri: `${config.embeddedOrigin}/auth/oidc/child-callback/${PLATFORM_KEY}/${encodeURIComponent(registration.id)}`,
        popupRedirectUri: embeddedPopupRedirectUri,
      }
    }
    return baseRegistration
  })
  const context = new AuthRequestContext()
  const client = config && effectiveRegistrations && createPublicOAuthClient({...options, registrations: effectiveRegistrations, activeResource: config.activeResource,
    browserWindow: options.browserWindow ?? browser})
  let selected = config?.activeResource
  let lastSubject: string | undefined
  let callback: {readonly url: string; readonly result: Promise<string | undefined>} | undefined
  for (const registration of config?.registrations ?? []) {
    client?.authority(registration.id).context.subscribe(() => context.invalidate())
  }
  const selection = () => {
    if (!config) return undefined
    if (!embedded()) return browser.location.origin === config.webOrigin ? selected : undefined
    const hint = browser.$wujie?.props?.resourceContext
    return hint?.resource === config.resource
      ? config.registrations.find(registration => registration.issuer === hint.issuer && registration.tenantId === hint.tenantId)?.id
      : undefined
  }
  const identity = () => {
    const id = selection()
    return id ? client?.identity(id) : undefined
  }
  const invalidate = () => {
    if (client && selected) client.authority(selected).invalidate()
    else context.invalidate()
  }

  const authorizeEmbedded = async (id: string, signal?: AbortSignal) => {
    const registration = config?.registrations.find(entry => entry.id === id)
    const subject = browser.$wujie?.props?.resourceContext?.subject
    if (!usePortalSession || !registration?.embeddedPopupRedirectUri || !subject) throw invalid()
    const oauth = required(client)
    selected = id
    oauth.selectResource(id)
    const renewed = await oauth.authorizeSilently(id, signal, subject)
    lastSubject = renewed.subject
    return renewed
  }
  return {
    context,
    isEmbedded: embedded,
    apiBaseUrl: () => required(config?.apiBaseUrl),
    identity: async (signal?: AbortSignal) => {
      const id = selection()
      const current = embedded() && id ? await authorizeEmbedded(id, signal) : identity()
      if (current) lastSubject = current.subject
      return current
    },
    recoverUnauthorized: async (signal?: AbortSignal): Promise<boolean> => {
      const id = selection()
      if (!client || !id) return false
      const expectedSubject = embedded()
        ? browser.$wujie?.props?.resourceContext?.subject
        : lastSubject ?? client.identity(id)?.subject
      if (!expectedSubject) return false
      try {
        const renewed = await client.authorizeSilently(id, signal, expectedSubject)
        lastSubject = renewed.subject
        return true
      } catch (error) {
        if (error instanceof PublicOAuthError && error.code === 'AUTHORITY_UNAVAILABLE') {
          throw new ApiError('AUTHORITY_UNAVAILABLE', 503, 'AUTHORITY_UNAVAILABLE', {retryable: true})
        }
        return false
      }
    },
    authority: (expectedTenant: string): ResourceRequestAuthority => {
      const id = selection()
      const registration = config?.registrations.find(entry => entry.id === id)
      if (!client || !id || !registration || (!embedded() && !identity())) throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
      if (registration.tenantId !== expectedTenant) {
        throw new ApiError('TIANSHU_ADMIN_TENANT_MISMATCH', 403, 'TIANSHU_ADMIN_TENANT_MISMATCH', {retryable: false})
      }
      const grant = client.authority(id)
      return {...grant, context}
    },
    bootstrap: async <T,>(path: string, signal?: AbortSignal): Promise<T> => {
      if (!selection() || (!embedded() && !identity())) throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
      return required(client).bootstrap<T>(path, selection(), signal)
    },
    standaloneUrl: () => embedded() && config ? config.webOrigin + base : undefined,
    login: async (returnTo: string, signal?: AbortSignal) => {
      const id = required(selection())
      const oauth = required(client)
      selected = id
      oauth.selectResource(id)
      if (embedded()) return authorizeEmbedded(id, signal)
      await oauth.login(returnTo)
      return undefined
    },
    completeCallback: (url: string, popup: boolean): Promise<string | undefined> => {
      if (callback?.url === url) return callback.result
      const result = (async () => {
        if (embedded() || !config || browser.location.origin !== config.webOrigin) throw invalid()
        if (popup) {
          const address = new URL(url)
          const reply = config.registrations.find(reg => reg.popupRedirectUri === address.origin + address.pathname)?.popupRedirectUri
          relayPublicOAuthPopupCode(required(reply), browser)
          return undefined
        }
        const completed = await required(client).completeRedirect(url)
        selected = required(config.registrations.find(registration => registration.tenantId === completed.identity.tenantId
          && registration.issuer === completed.identity.issuer && registration.clientId === completed.identity.clientId)).id
        lastSubject = completed.identity.subject
        required(client).enableSilentRenewal(selected)
        return completed.returnTo
      })()
      callback = {url, result}
      const release = () => { if (callback?.result === result) callback = undefined }
      void result.then(release, release)
      return result
    },
    invalidate,
    logout: async (sso = false) => {
      callback = undefined
      lastSubject = undefined
      if (client) client.logout({sso})
      else context.invalidate()
    },
  }
}

export const gatewayAuth = createTianshuAuth(runtimeOAuthConfig(import.meta.env.VITE_TIANSHU_OAUTH_CONFIG), import.meta.env.BASE_URL, window, {
  fetch: (...args) => globalThis.fetch(...args),
  replaceLocation: url => window.history.replaceState(window.history.state, '', url),
})
