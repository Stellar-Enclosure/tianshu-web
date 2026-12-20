import {createInstance} from 'i18next'
import {gatewayAuth} from '../auth/gatewayAuth'
import {createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {skipToken, useQuery, useQueryClient} from '@tanstack/react-query'
import {Alert, App as AntdApp, Button, ConfigProvider, Result, Skeleton, Space, Spin} from 'antd'
import {ReloadOutlined} from '@ant-design/icons'
import {createPageI18nLoader, type PageI18nResult, type PageI18nLoader} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {useAuth} from '../auth/AuthContext'
import {getDdcRequestContext} from '../api/client'
import {TIANQUAN_SESSION_ISSUER} from '../auth/tianquanSession'
import {getAdminI18nBootstrap, getAdminI18nBundle, getPublicI18nBundle, type AdminI18nBootstrap} from '../api/adminI18n'
import {i18nV2Api} from '../api/i18nV2'
import bundledCatalogs from '../test/i18nCatalogs.json'
import {adminAntdLocale} from './antdLocale'
import {getPortalLocaleHost} from './portalLocale'

export type AdminTranslate = (key: string, values?: Readonly<Record<string, string | number>>) => string

const preferenceKey = 'tianshu.admin.locale'
const initialLocale = (): string => {
  let stored: string | null = null
  try { stored = getPortalLocaleHost()?.getPreferredLocale() ?? localStorage.getItem(preferenceKey) } catch { /* Language preference is optional. */ }
  // Preserve server locale IDs: JDK 25 and browser ICU canonicalize aliases and
  // variants differently. The bundle loader validates the JDK contract itself.
  if (stored && stored.length <= 64 && /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(stored)) return stored
  return navigator.language.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
}

type AdminMessages = Pick<PageI18nResult, 't' | 'messages' | 'source'>

type MessagesContext = {
  identity: string
  authorized: boolean
  locale: string
  bootstrap?: AdminI18nBootstrap
  changing: boolean
  changeLocale: (locale: string) => Promise<boolean>
  refresh: () => Promise<void>
  load: (pageCode: string, locale: string, refresh?: boolean, signal?: AbortSignal) => Promise<AdminMessages>
  register: (pageCode: string) => () => void
}

const Context = createContext<MessagesContext | null>(null)
const bundleKey = (identity: string, pageCode: string | undefined, locale: string) => ['tianshu-ui', identity, pageCode, locale] as const

export function AdminI18nProvider({children, pageCode}: {children: ReactNode; pageCode?: string}) {
  const {tenantId, sessionGeneration, authorized, authorization, permissionExpired, loading, refreshAuthorization} = useAuth()
  if (permissionExpired) {
    const language = initialLocale().toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
    const recovery = bundledCatalogs.common[language]
    return <Result status="warning" title={recovery['auth.permissionsExpired']}
      extra={<Button type="primary" loading={loading} onClick={refreshAuthorization}>
        {recovery['auth.refreshPermissions']}
      </Button>} />
  }
  const identity = JSON.stringify([tenantId, sessionGeneration, authorized, authorization?.binding])
  return <SessionMessages key={identity} identity={identity} authorized={authorized} pageCode={pageCode}>
    {children}
  </SessionMessages>
}

function SessionMessages({identity, authorized, children, pageCode}: {identity: string; authorized: boolean; children: ReactNode; pageCode?: string}) {
  const queryClient = useQueryClient()
  const {authorization} = useAuth()
  const [locale, setLocale] = useState(initialLocale)
  const [changing, setChanging] = useState(false)
  const [failure, setFailure] = useState(false)
  const [registrations] = useState(() => new Map<string, number>())
  const [session] = useState(getDdcRequestContext)
  const loader = useRef<PageI18nLoader | null>(null)
  const localeChangePending = useRef(false)
  const current = useCallback(() => {
    const context = getDdcRequestContext()
    return context.sessionGeneration === session.sessionGeneration && context.tenantId === session.tenantId
  }, [session])
  useEffect(() => () => { loader.current?.dispose(); loader.current = null }, [])
  useLayoutEffect(() => {
    const activeLoader = loader.current
    if (!activeLoader || !authorization) return
    try {
      activeLoader.setIdentity({...authorization.binding, snapshotExpiresAt: authorization.snapshot.snapshotExpiresAt})
    } catch {
      // Authorization can expire or be invalidated before React commits the renewal.
      activeLoader.setIdentity(null)
    }
  }, [authorization])

  const load = useCallback(async (pageCode: string, language: string, refresh = false, signal?: AbortSignal): Promise<AdminMessages> => {
    const isTianquanSession = authorization?.snapshot.issuer === TIANQUAN_SESSION_ISSUER
    const catalogMap = bundledCatalogs as Record<string, Record<string, Record<string, string>>>
    if (authorized && (isTianquanSession || pageCode === 'tianshu.modeling' || pageCode === 'tianshu.dashboard')) {
      const lang = language.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
      const pageDict = catalogMap[pageCode]?.[lang] ?? {}
      const commonDict = catalogMap.common?.[lang] ?? {}
      let remoteDict: Record<string, string> = {}
      try {
        const codes = pageCode === 'common' ? 'common' : `common,${pageCode}`
        const runtime = await i18nV2Api.queryRuntimePages({ pageCodes: codes, locale: lang, appCode: 'tianshu' }, signal)
        remoteDict = runtime?.elements ?? {}
      } catch {
        // Gracefully keep bundled fallback when runtime endpoint is unavailable
      }
      const merged = pageCode === 'common'
        ? {...commonDict, ...remoteDict}
        : {...commonDict, ...pageDict, ...remoteDict}
      const localI18n = createInstance()
      await localI18n.init({lng: lang, fallbackLng: false, keySeparator: false, nsSeparator: false,
        resources: {[lang]: {translation: merged}}, interpolation: {escapeValue: false, skipOnVariables: true}})
      return {messages: merged, source: 'remote',
        t: (key, values) => localI18n.t(key, {replace: values, nest: false})}
    }
    if (authorized) {
      if (!authorization) throw new Error('AUTH_PERMISSION_VIEW_REQUIRED')
      if (!loader.current) {
        loader.current = createPageI18nLoader({requestContext: gatewayAuth.context,
          fetchBundle: (query, {signal}) => getAdminI18nBundle(query.pageCode, query.locale, signal)})
        loader.current.setIdentity({...authorization.binding, snapshotExpiresAt: authorization.snapshot.snapshotExpiresAt})
      }
      const {catalogScope, catalogVersion} = authorization.binding
      return loader.current.load({bizCode: catalogScope.businessCode, namespaceCode: catalogScope.namespaceCode,
        env: catalogScope.environment, appCode: catalogScope.applicationCode, catalogScopeId: catalogScope.catalogScopeId,
        catalogActivationVersion: catalogVersion, pageCode, locale: language}, {refresh, signal})
    }
    try {
      const bundle = await getPublicI18nBundle(language, signal)
      if (!current() || bundle.pageCode !== 'tianshu.auth' || bundle.locale !== language
        || !bundle.messages || Object.values(bundle.messages).some(value => typeof value !== 'string')) throw new Error('TIANSHU_UI_I18N_UNAVAILABLE')
      const publicI18n = createInstance()
      await publicI18n.init({lng: language, fallbackLng: false, keySeparator: false, nsSeparator: false,
        resources: {[language]: {translation: bundle.messages}}, interpolation: {escapeValue: false, skipOnVariables: true}})
      return {messages: bundle.messages, source: 'remote',
        t: (key, values) => current() ? publicI18n.t(key, {replace: values, nest: false}) : key}
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      const lang = language.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
      const fallbackMessages = catalogMap['tianshu.auth']?.[lang] ?? catalogMap.common?.[lang] ?? {}
      if (Object.keys(fallbackMessages).length === 0) throw err
      const fallbackI18n = createInstance()
      await fallbackI18n.init({lng: lang, fallbackLng: false, keySeparator: false, nsSeparator: false,
        resources: {[lang]: {translation: fallbackMessages}}, interpolation: {escapeValue: false, skipOnVariables: true}})
      return {messages: fallbackMessages, source: 'remote',
        t: (key, values) => current() ? fallbackI18n.t(key, {replace: values, nest: false}) : key}
    }
  }, [authorized, authorization, loader, current])
  const common = useBundleMessages(identity, authorized ? 'common' : 'tianshu.auth', locale, load)
  const routePage = authorized ? pageCode : undefined
  const route = useBundleMessages(identity, routePage, locale, load)
  const directoryEnabled = authorized && authorization?.snapshot.issuer !== TIANQUAN_SESSION_ISSUER && !common.loading && (routePage === undefined || !route.loading)
  // Let the critical bundles load together. Start the optional directory after
  // they are ready so it doesn't compete with the first protected render.
  const {data: bootstrap, refetch: refetchBootstrap, error: bootstrapError} = useQuery({
    queryKey: ['tianshu-ui', identity, 'bootstrap'],
    queryFn: ({signal}) => getAdminI18nBootstrap(signal),
    enabled: directoryEnabled,
    staleTime: 60_000,
  })
  const register = useCallback((pageCode: string) => {
    registrations.set(pageCode, (registrations.get(pageCode) ?? 0) + 1)
    return () => {
      const count = (registrations.get(pageCode) ?? 1) - 1
      if (count <= 0) registrations.delete(pageCode)
      else registrations.set(pageCode, count)
    }
  }, [registrations])
  useEffect(() => routePage === undefined ? undefined : register(routePage), [register, routePage])
  const reload = useCallback(async (language: string, force: boolean, commit?: () => void) => {
    const results = new Map<string, AdminMessages>()
    // Navigation can register another editor while a slow language switch is in
    // flight. Warm its bundle before changing locale so its boundary stays mounted.
    while (true) {
      const pageCodes = authorized ? [...new Set(['common', ...registrations.keys()])] : ['tianshu.auth']
      const missing = pageCodes.filter((pageCode) => !results.has(pageCode))
      if (!missing.length) break
      const loaded = await Promise.all(missing.map(async (pageCode) => ({pageCode, result: await load(pageCode, language, force)})))
      if (!current()) return false
      // The SDK may retain a prior successful bundle after a failed refresh.
      if (loaded.some(({result}) => result.source === 'stale' || result.source === 'fallback')) throw new Error('TIANSHU_UI_I18N_REFRESH_FAILED')
      loaded.forEach(({pageCode, result}) => results.set(pageCode, result))
    }
    if (!current()) return false
    for (const [pageCode, result] of results) queryClient.setQueryData(bundleKey(identity, pageCode, language), result)
    commit?.()
    return true
  }, [authorized, registrations, load, current, queryClient, identity])
  const changeLocale = useCallback(async (next: string) => {
    if (localeChangePending.current || !current()) return false
    if (next === locale) return true
    localeChangePending.current = true
    setChanging(true)
    setFailure(false)
    try {
      if (await reload(next, false, () => {
        setLocale(next)
        try { localStorage.setItem(preferenceKey, next) } catch { /* Language preference is optional. */ }
      })) {
        return true
      }
    } catch {
      if (current()) setFailure(true)
    } finally {
      localeChangePending.current = false
      if (current()) setChanging(false)
    }
    return false
  }, [locale, reload, current])
  const refresh = useCallback(async () => {
    setFailure(false)
    try {
      await Promise.all([directoryEnabled ? refetchBootstrap() : Promise.resolve(), reload(locale, true)])
    } catch { if (current()) setFailure(true) }
  }, [directoryEnabled, refetchBootstrap, reload, locale, current])
  const value = useMemo(() => ({identity, authorized, locale, bootstrap, changing, changeLocale, refresh, load, register}),
    [identity, authorized, locale, bootstrap, changing, changeLocale, refresh, load, register])
  return <Context.Provider value={value}>
    <LanguageGate common={common} bootstrapError={bootstrapError} retryBootstrap={() => void refetchBootstrap()} failure={failure}>
      {children}
    </LanguageGate>
  </Context.Provider>
}

export function useAdminI18n(): MessagesContext {
  const context = useContext(Context)
  if (!context) throw new Error('AdminI18nProvider is required')
  return context
}

export function usePageMessages(pageCode: string) {
  const context = useAdminI18n()
  const {register} = context
  const code = context.authorized ? pageCode : 'tianshu.auth'
  useEffect(() => register(code), [register, code])
  return useBundleMessages(context.identity, code, context.locale, context.load)
}

function useBundleMessages(identity: string, code: string | undefined, locale: string, load: MessagesContext['load']) {
  const query = useQuery({
    queryKey: bundleKey(identity, code, locale),
    queryFn: code === undefined ? skipToken : ({signal}) => {
      signal.throwIfAborted()
      return load(code, locale, false, signal)
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const t = useCallback<AdminTranslate>((key, values) => query.data?.t(key, values) ?? key, [query.data])
  return {t, locale, loading: !query.data, error: query.error,
    refresh: () => query.refetch(), messages: query.data?.messages}
}

function LanguageGate({children, common, bootstrapError, retryBootstrap, failure}: {
  children: ReactNode; common: ReturnType<typeof useBundleMessages>; bootstrapError: unknown; retryBootstrap: () => void; failure: boolean
}) {
  const {authorized, refresh: refreshInterface} = useAdminI18n()
  const {t, loading, error, refresh, locale, messages} = common
  // Recovery copy is public and remains reachable when the authenticated catalog
  // cannot load. It never substitutes public messages for enterprise page bundles.
  const recovery = useQuery({
    queryKey: ['tianshu-ui', 'public-recovery', locale],
    queryFn: ({signal}) => getPublicI18nBundle(locale, signal),
    enabled: authorized && loading && !!error,
    staleTime: 60_000,
    retry: false,
  })
  if (loading) return <Space orientation="vertical" style={{padding: 32}}>
    {error ? <Alert type="error" showIcon title={recovery.data?.messages['i18n.loadFailed']}
      action={<Button icon={<ReloadOutlined />} aria-label="Retry" onClick={() => void refresh()}>
        {recovery.data?.messages['common.retry']}
      </Button>} /> : <Skeleton active title={{width: '35%'}} paragraph={{rows: 5}} />}
  </Space>
  return <ConfigProvider locale={adminAntdLocale(locale, t, messages ?? {})}>
    {!!(failure || bootstrapError) && <Alert type="warning" showIcon title={t('i18n.refreshFailed')}
      action={<Button onClick={bootstrapError ? retryBootstrap : () => void refreshInterface()}>{t('common.retry')}</Button>} />}
    <AntdApp><PortalLocaleSync />{children}</AntdApp>
  </ConfigProvider>
}

function PortalLocaleSync() {
  const {authorized, locale, bootstrap, changeLocale} = useAdminI18n()
  const {authorization} = useAuth()
  const catalogDirectoryOptional = authorization?.snapshot.issuer === TIANQUAN_SESSION_ISSUER
  const host = getPortalLocaleHost()
  useEffect(() => {
    const onLocaleEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<unknown>).detail
      if (typeof detail === 'string' && detail.trim()) {
        void changeLocale(detail.trim())
      }
    }
    window.addEventListener('stellar:locale-change', onLocaleEvent)
    let removeParent: (() => void) | undefined
    try {
      if (window.parent && window.parent !== window) {
        const pw = window.parent
        pw.addEventListener('stellar:locale-change', onLocaleEvent)
        removeParent = () => pw.removeEventListener('stellar:locale-change', onLocaleEvent)
      }
    } catch { /* ignore cross-origin parent */ }
    return () => {
      window.removeEventListener('stellar:locale-change', onLocaleEvent)
      removeParent?.()
    }
  }, [changeLocale])
  useEffect(() => {
    if (!host || !authorized || (!bootstrap && !catalogDirectoryOptional)) return
    const locales = bootstrap?.locales ?? ['zh-CN', 'en-US']
    return host.connect({locale, locales, changeLocale})
  }, [host, authorized, locale, bootstrap, changeLocale, catalogDirectoryOptional])
  return null
}

export function PageLanguageBoundary({pageCode, children}: {pageCode: string; children: ReactNode}) {
  const {t, loading, error, refresh} = usePageMessages(pageCode)
  const common = usePageMessages('common')
  if (loading) return error ? <Alert type="error" title={common.t('i18n.loadFailed')}
    action={<Button onClick={() => void refresh()}>{common.t('common.retry')}</Button>} /> : <Spin description={common.t('common.loading')} />
  return <>{error && <Alert type="warning" title={t('i18n.refreshFailed')} />}{children}</>
}
