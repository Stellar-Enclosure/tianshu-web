import {authorizationFixture} from '../test/permissionFixture'
import type {TianshuAuthorization} from '../auth/AuthContext'
import {TIANQUAN_SESSION_ISSUER} from '../auth/tianquanSession'
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {StrictMode, useEffect, useState} from 'react'
import {App as AntdApp} from 'antd'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {beginDdcSession, getDdcRequestContext, setDdcExpectedTenantId} from '../api/client'
import type {AdminI18nBootstrap} from '../api/adminI18n'
import type {DdcI18nBundle} from '../api/i18n'
import type {TianshuLocaleHost} from './portalLocale'
import {
  AdminI18nProvider, PageLanguageBoundary, useAdminI18n, usePageMessages, type AdminTranslate,
} from './AdminI18nProvider'

const auth = vi.hoisted(() => ({tenantId: undefined as string | undefined, sessionGeneration: 0, authorized: false, authorization: undefined as TianshuAuthorization | undefined}))
const api = vi.hoisted(() => ({
  getAdminI18nBootstrap: vi.fn(), getAdminI18nBundle: vi.fn(), getPublicI18nBundle: vi.fn(),
  queryRuntimePages: vi.fn(),
}))

vi.unmock('../i18n/AdminI18nProvider')
vi.mock('../auth/AuthContext', () => ({useAuth: () => auth}))
vi.mock('../api/adminI18n', () => api)
vi.mock('../api/i18nV2', () => ({i18nV2Api: {queryRuntimePages: api.queryRuntimePages}}))

const adminScope = {bizCode: 'xingyuan', namespaceCode: 'default', env: 'local', appCode: 'tianshu'}
const bootstrap = (): AdminI18nBootstrap => ({
  scope: {...adminScope}, defaultLocale: 'zh-CN', locales: ['zh-CN', 'en-US'],
  pages: [{pageCode: 'tianshu.bizs', name: 'Business domains'}], canInitialize: false,
})

const bundle = (pageCode: string, locale: string, tenant = '1001', version = '1'): DdcI18nBundle => ({
  catalogScope: authorizationFixture(tenant).binding.catalogScope, catalogActivationVersion: '7', sourceVersions: {backend: 'a'.repeat(64)}, publishedOverrideRevisions: {page: version}, diagnostics: [],
  pageCode, locale, defaultLocale: 'zh-CN', version,
  messages: {
    title: pageCode === 'tianshu.auth'
      ? (locale === 'zh-CN' ? '登录' : 'Sign in')
      : `${tenant} ${locale === 'zh-CN' ? '企业文案' : 'Enterprise text'} ${version}`,
    welcome: locale === 'zh-CN' ? '你好 {{name}}' : 'Hello {{name}}',
    'common.save': locale === 'zh-CN' ? '保存' : 'Save',
    'common.retry': locale === 'zh-CN' ? '重试' : 'Retry',
    'common.loading': locale === 'zh-CN' ? '加载中' : 'Loading',
    'i18n.refreshFailed': locale === 'zh-CN' ? '语言包刷新失败' : 'Language bundle refresh failed',
    'i18n.loadFailed': locale === 'zh-CN' ? '语言包加载失败' : 'Language bundle loading failed',
    ...(version === '1' ? {obsolete: 'Removed in the next publication'} : {}),
  },
})

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return {promise, resolve, reject}
}

function establishSession(tenantId?: string) {
  auth.sessionGeneration = beginDdcSession()
  setDdcExpectedTenantId(tenantId)
  auth.tenantId = tenantId
  auth.authorized = tenantId !== undefined
  auth.authorization = tenantId ? authorizationFixture(tenantId) : undefined
}

function Probe({capture}: {capture?: (translate: AdminTranslate) => void}) {
  const {modal} = AntdApp.useApp()
  const {locale, changing, changeLocale, refresh, bootstrap: configuration} = useAdminI18n()
  const {t} = usePageMessages('tianshu.bizs')
  const common = usePageMessages('common')
  const [draft, setDraft] = useState('')
  const [businessScope, setBusinessScope] = useState('business-app-a')
  useEffect(() => { capture?.(t) }, [capture, t])
  return <>
    <output data-testid="page-title">{t('title')}</output>
    <output data-testid="welcome">{t('welcome', {name: 'Alice'})}</output>
    <output data-testid="common-save">{common.t('common.save')}</output>
    <output data-testid="removed-key">{t('obsolete')}</output>
    <output data-testid="locale">{locale}</output>
    <output data-testid="changing">{String(changing)}</output>
    <output data-testid="admin-scope">{JSON.stringify(configuration?.scope ?? null)}</output>
    <input aria-label="Draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
    <input aria-label="Business scope" value={businessScope} onChange={(event) => setBusinessScope(event.target.value)} />
    <button disabled={changing} onClick={() => void changeLocale('en-US')}>English</button>
    <button disabled={changing} onClick={() => void changeLocale('zh-CN')}>Chinese</button>
    <button onClick={() => void refresh()}>Refresh bundles</button>
    <button onClick={() => modal.confirm({title: 'Confirm operation'})}>Open confirmation</button>
  </>
}

function LateEditor() {
  const [draft, setDraft] = useState('')
  return <input aria-label="Late editor draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
}

const clients: QueryClient[] = []
function installLocaleHost(preferredLocale?: string) {
  const connections: Parameters<TianshuLocaleHost['connect']>[0][] = []
  const disconnect = vi.fn()
  const host: TianshuLocaleHost = {
    getPreferredLocale: () => preferredLocale,
    connect: vi.fn((connection) => { connections.push(connection); return disconnect }),
  }
  ;(window as Window & {$wujie?: {props: {tianshuLocaleHost: TianshuLocaleHost}}}).$wujie = {
    props: {tianshuLocaleHost: host},
  }
  return {host, connections, disconnect}
}

function renderProvider({strict = false, capture, pageCode}: {strict?: boolean; capture?: (translate: AdminTranslate) => void; pageCode?: string} = {}) {
  const client = new QueryClient({defaultOptions: {queries: {retry: false}, mutations: {retry: false}}})
  clients.push(client)
  let showLateEditor = false
  const tree = () => {
    const content = <QueryClientProvider client={client}>
      <AdminI18nProvider pageCode={pageCode}>
        <PageLanguageBoundary pageCode="tianshu.bizs"><Probe capture={capture} /></PageLanguageBoundary>
        {showLateEditor && <PageLanguageBoundary pageCode="tianshu.apps"><LateEditor /></PageLanguageBoundary>}
      </AdminI18nProvider>
    </QueryClientProvider>
    return strict ? <StrictMode>{content}</StrictMode> : content
  }
  const view = render(tree())
  return {...view, client, rerenderSession: () => view.rerender(tree()),
    openLateEditor: () => { showLateEditor = true; view.rerender(tree()) }}
}

describe('AdminI18nProvider with the real page SDK', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem('tianshu.admin.locale', 'zh-CN')
    establishSession('1001')
    api.getAdminI18nBootstrap.mockReset().mockImplementation(async () => bootstrap())
    api.getAdminI18nBundle.mockReset().mockImplementation(async (pageCode: string, locale: string) =>
      bundle(pageCode, locale, getDdcRequestContext().tenantId))
    api.getPublicI18nBundle.mockReset().mockImplementation(async (locale: string) => bundle('tianshu.auth', locale))
    api.queryRuntimePages.mockReset().mockResolvedValue({elements: {title: 'Platform runtime catalog'}})
  })

  afterEach(() => {
    cleanup()
    clients.splice(0).forEach((client) => client.clear())
    establishSession()
    sessionStorage.clear()
    localStorage.clear()
    delete (window as Window & {$wujie?: unknown}).$wujie
    vi.restoreAllMocks()
  })

  it('uses the supported English default for an English browser region', async () => {
    localStorage.removeItem('tianshu.admin.locale')
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB')
    renderProvider()
    expect(await screen.findByTestId('locale')).toHaveTextContent('en-US')
    expect(screen.getByTestId('common-save')).toHaveTextContent('Save')
  })

  it('loads the Portal preference on mount and exposes the server-supported languages', async () => {
    const {host, connections, disconnect} = installLocaleHost('en-US')
    const view = renderProvider()

    expect(await screen.findByTestId('locale')).toHaveTextContent('en-US')
    expect(screen.getByTestId('common-save')).toHaveTextContent('Save')
    await waitFor(() => expect(host.connect).toHaveBeenCalled())
    expect(connections.at(-1)).toMatchObject({locale: 'en-US', locales: ['zh-CN', 'en-US']})
    expect(api.getAdminI18nBundle).toHaveBeenCalledWith('common', 'en-US', expect.any(AbortSignal))
    view.unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it.each(['sh', 'eng', 'tl', 'en-US-POSIX'])('preserves the server locale ID %s from the Portal preference', async (locale) => {
    const {connections} = installLocaleHost(locale)
    api.getAdminI18nBootstrap.mockImplementation(async () => ({...bootstrap(), locales: ['zh-CN', locale]}))
    renderProvider()
    expect(await screen.findByTestId('locale')).toHaveTextContent(locale)
    await waitFor(() => expect(connections.at(-1)?.locale).toBe(locale))
    expect(api.getAdminI18nBundle).toHaveBeenCalledWith('common', locale, expect.any(AbortSignal))
  })

  it('accepts a Portal language switch after all visible bundles load without losing edits', async () => {
    const {connections} = installLocaleHost()
    renderProvider()
    await screen.findByTestId('page-title')
    await waitFor(() => expect(connections).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Unsaved configuration'}})
    const changeLocale = connections[0].changeLocale
    let applied: boolean | undefined
    await act(async () => { applied = await changeLocale('en-US') })

    expect(applied).toBe(true)
    expect(screen.getByTestId('locale')).toHaveTextContent('en-US')
    expect(screen.getByLabelText('Draft')).toHaveValue('Unsaved configuration')
    expect(connections.at(-1)?.locale).toBe('en-US')
    expect(localStorage.getItem('tianshu.admin.locale')).toBe('en-US')
  })

  it('connects a Tianquan runtime session without requiring the legacy catalog directory', async () => {
    const initial = auth.authorization!
    auth.authorization = {...initial, snapshot: {...initial.snapshot, issuer: TIANQUAN_SESSION_ISSUER}}
    const {host, connections} = installLocaleHost('en-US')
    renderProvider()
    expect(await screen.findByTestId('page-title')).toHaveTextContent('Platform runtime catalog')
    await waitFor(() => expect(host.connect).toHaveBeenCalledOnce())
    expect(connections[0]).toEqual(expect.objectContaining({locale: 'en-US', locales: ['zh-CN', 'en-US']}))
    expect(api.getAdminI18nBootstrap).not.toHaveBeenCalled()
    expect(api.queryRuntimePages).toHaveBeenCalled()
  })

  it('continues translating and switching languages after an early authorization renewal', async () => {
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    const initial = auth.authorization!
    auth.authorization = {...initial, snapshot: {...initial.snapshot, snapshotExpiresAt: new Date(now + 30_000).toISOString()}}
    const {connections} = installLocaleHost('en-US')
    const capture = vi.fn<(translate: AdminTranslate) => void>()
    const view = renderProvider({capture})
    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 Enterprise text 1')
    await waitFor(() => expect(connections).toHaveLength(1))
    const english = capture.mock.lastCall![0]
    const draft = screen.getByLabelText('Draft')
    fireEvent.change(draft, {target: {value: 'Unsaved configuration'}})

    clock.mockReturnValue(now + 20_000)
    auth.authorization = {...initial, snapshot: {...initial.snapshot, snapshotExpiresAt: new Date(now + 120_000).toISOString()}}
    view.rerenderSession()
    clock.mockReturnValue(now + 30_001)
    expect(english('title')).toBe('1001 Enterprise text 1')

    await act(async () => { expect(await connections.at(-1)!.changeLocale('zh-CN')).toBe(true) })
    expect(screen.getByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(screen.getByTestId('common-save')).toHaveTextContent('保存')
    expect(screen.getByLabelText('Draft')).toBe(draft)
    expect(draft).toHaveValue('Unsaved configuration')

    await act(async () => { expect(await connections.at(-1)!.changeLocale('en-US')).toBe(true) })
    expect(screen.getByTestId('page-title')).toHaveTextContent('1001 Enterprise text 1')
    expect(screen.getByTestId('common-save')).toHaveTextContent('Save')
    expect(draft).toHaveValue('Unsaved configuration')
  })

  it('reports a failed Portal switch and keeps the current language and input', async () => {
    const {connections} = installLocaleHost()
    renderProvider()
    await screen.findByTestId('page-title')
    await waitFor(() => expect(connections).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Keep this edit'}})
    api.getAdminI18nBundle.mockImplementation(async () => { throw new Error('offline') })
    let applied: boolean | undefined
    await act(async () => { applied = await connections[0].changeLocale('en-US') })

    expect(applied).toBe(false)
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.getByLabelText('Draft')).toHaveValue('Keep this edit')
    expect(localStorage.getItem('tianshu.admin.locale')).toBe('zh-CN')
  })

  it('warms pages opened during a slow Portal language switch before committing the new locale', async () => {
    const {connections} = installLocaleHost()
    const pendingCommon = deferred<DdcI18nBundle>()
    const pendingApps = deferred<DdcI18nBundle>()
    api.getAdminI18nBundle.mockImplementation((pageCode: string, locale: string) => {
      if (locale === 'en-US' && pageCode === 'common') return pendingCommon.promise
      if (locale === 'en-US' && pageCode === 'tianshu.apps') return pendingApps.promise
      return Promise.resolve(bundle(pageCode, locale))
    })
    const view = renderProvider()
    await screen.findByTestId('page-title')
    await waitFor(() => expect(connections).toHaveLength(1))
    let switching!: Promise<boolean>
    act(() => { switching = connections[0].changeLocale('en-US') })
    view.openLateEditor()
    const editor = await screen.findByRole('textbox', {name: 'Late editor draft'})
    fireEvent.change(editor, {target: {value: 'Edit made while switching'}})

    await act(async () => { pendingCommon.resolve(bundle('common', 'en-US')) })
    await waitFor(() => expect(api.getAdminI18nBundle).toHaveBeenCalledWith('tianshu.apps', 'en-US', expect.any(AbortSignal)))
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.getByLabelText('Late editor draft')).toBe(editor)
    await act(async () => { pendingApps.resolve(bundle('tianshu.apps', 'en-US')); await switching })
    expect(screen.getByTestId('locale')).toHaveTextContent('en-US')
    expect(screen.getByLabelText('Late editor draft')).toBe(editor)
    expect(editor).toHaveValue('Edit made while switching')
  })

  it('does not expose an authenticated language bridge before sign-in', async () => {
    establishSession()
    const {host} = installLocaleHost()
    renderProvider()
    await screen.findByTestId('page-title')
    expect(host.connect).not.toHaveBeenCalled()
    expect(api.getAdminI18nBundle).not.toHaveBeenCalled()
  })

  it('retries only failed common while the loaded page waits for it', async () => {
    const {host} = installLocaleHost()
    let unavailable = true
    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => {
      if (unavailable && pageCode === 'common') throw new Error('TIANSHU_SCOPE_DISABLED')
      return bundle(pageCode, locale)
    })
    renderProvider({pageCode: 'tianshu.bizs'})

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('语言包加载失败'))
    expect(host.connect).not.toHaveBeenCalled()
    expect(api.getAdminI18nBootstrap).not.toHaveBeenCalled()
    await waitFor(() => expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(2))
    expect(api.getAdminI18nBundle.mock.calls.map(([pageCode]) => pageCode)).toEqual(expect.arrayContaining(['common', 'tianshu.bizs']))
    expect(screen.queryByTestId('page-title')).not.toBeInTheDocument()
    unavailable = false
    fireEvent.click(screen.getByRole('button', {name: 'Retry'}))
    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(host.connect).toHaveBeenCalled())
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(3)
    expect(api.getAdminI18nBundle).toHaveBeenLastCalledWith('common', 'zh-CN', expect.any(AbortSignal))
  })

  it('loads only the public package before authentication', async () => {
    establishSession()
    renderProvider()

    expect(await screen.findByTestId('page-title')).toHaveTextContent('登录')
    expect(screen.getByTestId('common-save')).toHaveTextContent('保存')
    expect(api.getPublicI18nBundle).toHaveBeenCalledWith('zh-CN', expect.any(AbortSignal))
    expect(api.getAdminI18nBootstrap).not.toHaveBeenCalled()
    expect(api.getAdminI18nBundle).not.toHaveBeenCalled()
  })

  it('loads common and the permitted route together before requesting the language directory', async () => {
    const configuration = deferred<AdminI18nBootstrap>()
    const common = deferred<DdcI18nBundle>()
    const page = deferred<DdcI18nBundle>()
    api.getAdminI18nBootstrap.mockImplementation(() => configuration.promise)
    api.getAdminI18nBundle.mockImplementation((pageCode: string) => pageCode === 'common' ? common.promise : page.promise)
    renderProvider({pageCode: 'tianshu.bizs'})

    await waitFor(() => {
      expect(api.getAdminI18nBundle).toHaveBeenCalledWith('common', 'zh-CN', expect.any(AbortSignal))
      expect(api.getAdminI18nBundle).toHaveBeenCalledWith('tianshu.bizs', 'zh-CN', expect.any(AbortSignal))
    })
    expect(api.getAdminI18nBootstrap).not.toHaveBeenCalled()
    expect(screen.queryByTestId('page-title')).not.toBeInTheDocument()
    await act(async () => { common.resolve(bundle('common', 'zh-CN')) })

    expect(api.getAdminI18nBootstrap).not.toHaveBeenCalled()
    expect(screen.queryByTestId('page-title')).not.toBeInTheDocument()
    await act(async () => { page.resolve(bundle('tianshu.bizs', 'zh-CN')) })
    await waitFor(() => expect(api.getAdminI18nBootstrap).toHaveBeenCalledOnce())
    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(screen.getByTestId('common-save')).toHaveTextContent('保存')
    expect(screen.getByTestId('admin-scope')).toHaveTextContent('null')
    await act(async () => { configuration.resolve(bootstrap()) })
    await waitFor(() => expect(screen.getByTestId('admin-scope')).toHaveTextContent(JSON.stringify(adminScope)))
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(2)
    expect(api.getPublicI18nBundle).not.toHaveBeenCalled()
  })

  it('starts the language directory from cached common and page bundles without fetching either bundle again', async () => {
    const first = renderProvider({pageCode: 'tianshu.bizs'})
    await screen.findByTestId('page-title')
    await waitFor(() => expect(api.getAdminI18nBootstrap).toHaveBeenCalledOnce())
    first.unmount()
    api.getAdminI18nBundle.mockClear()
    api.getAdminI18nBootstrap.mockClear()
    const directory = deferred<AdminI18nBootstrap>()
    api.getAdminI18nBootstrap.mockImplementation(() => directory.promise)
    renderProvider({pageCode: 'tianshu.bizs'})

    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    await waitFor(() => expect(api.getAdminI18nBootstrap).toHaveBeenCalledOnce())
    expect(api.getAdminI18nBundle).not.toHaveBeenCalled()
    expect(screen.getByTestId('admin-scope')).toHaveTextContent('null')
    await act(async () => { directory.resolve(bootstrap()) })
    await waitFor(() => expect(screen.getByTestId('admin-scope')).toHaveTextContent(JSON.stringify(adminScope)))
  })

  it('retries only the failed page bundle before starting the language directory', async () => {
    const page = deferred<DdcI18nBundle>()
    api.getAdminI18nBundle.mockImplementation((pageCode: string, locale: string) =>
      pageCode === 'common' ? Promise.resolve(bundle(pageCode, locale)) : page.promise)
    renderProvider({pageCode: 'tianshu.bizs'})
    await waitFor(() => expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(2))
    await act(async () => { page.reject(new Error('page unavailable')) })
    expect(await screen.findByRole('alert')).toHaveTextContent('语言包加载失败')
    expect(api.getAdminI18nBootstrap).not.toHaveBeenCalled()

    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => bundle(pageCode, locale))
    fireEvent.click(screen.getByRole('button', {name: /重\s*试/}))
    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    await waitFor(() => expect(api.getAdminI18nBootstrap).toHaveBeenCalledOnce())
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(3)
    expect(api.getAdminI18nBundle).toHaveBeenLastCalledWith('tianshu.bizs', 'zh-CN', expect.any(AbortSignal))
  })

  it('keeps successful bundle refreshes and retries only the failed language directory', async () => {
    const {host} = installLocaleHost()
    api.getAdminI18nBootstrap.mockRejectedValue(new Error('directory unavailable'))
    renderProvider({pageCode: 'tianshu.bizs'})
    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(await screen.findByRole('alert')).toHaveTextContent('语言包刷新失败')
    expect(host.connect).not.toHaveBeenCalled()
    const draft = screen.getByLabelText('Draft')
    fireEvent.change(draft, {target: {value: 'Keep draft during refresh'}})

    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => bundle(pageCode, locale, '1001', '2'))
    fireEvent.click(screen.getByRole('button', {name: 'Refresh bundles'}))
    await waitFor(() => expect(screen.getByTestId('page-title')).toHaveTextContent('1001 企业文案 2'))
    expect(screen.getByRole('alert')).toHaveTextContent('语言包刷新失败')
    expect(api.getAdminI18nBootstrap).toHaveBeenCalledTimes(2)
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(4)
    expect(screen.getByLabelText('Draft')).toBe(draft)
    expect(draft).toHaveValue('Keep draft during refresh')

    api.getAdminI18nBootstrap.mockResolvedValue(bootstrap())
    fireEvent.click(screen.getByRole('button', {name: /重\s*试/}))
    await waitFor(() => expect(host.connect).toHaveBeenCalledOnce())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(api.getAdminI18nBootstrap).toHaveBeenCalledTimes(3)
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(4)
  })

  it('reuses fresh language bundles on a round trip and reserves force refresh for explicit refresh', async () => {
    renderProvider()
    await screen.findByTestId('page-title')
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Cached language draft'}})
    fireEvent.click(screen.getByRole('button', {name: 'English'}))
    await waitFor(() => expect(screen.getByTestId('locale')).toHaveTextContent('en-US'))
    const loaded = api.getAdminI18nBundle.mock.calls.length
    fireEvent.click(screen.getByRole('button', {name: 'Chinese'}))
    await waitFor(() => expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN'))
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(loaded)
    expect(screen.getByLabelText('Draft')).toHaveValue('Cached language draft')
    fireEvent.click(screen.getByRole('button', {name: 'Refresh bundles'}))
    await waitFor(() => expect(api.getAdminI18nBundle.mock.calls.length).toBeGreaterThan(loaded))
  })

  it('finishes its initial page and common loads under StrictMode', async () => {
    renderProvider({strict: true})

    expect(await screen.findByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(screen.getByTestId('common-save')).toHaveTextContent('保存')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('commits a language switch only after every visible bundle loads and preserves local input', async () => {
    const commonEnglish = deferred<DdcI18nBundle>()
    const pageEnglish = deferred<DdcI18nBundle>()
    api.getAdminI18nBundle.mockImplementation((pageCode: string, locale: string) => locale === 'en-US'
      ? (pageCode === 'common' ? commonEnglish.promise : pageEnglish.promise)
      : Promise.resolve(bundle(pageCode, locale)))
    renderProvider()
    await screen.findByTestId('page-title')
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Unsaved tenant configuration'}})
    fireEvent.click(screen.getByRole('button', {name: 'English'}))
    await waitFor(() => expect(api.getAdminI18nBundle).toHaveBeenCalledWith('tianshu.bizs', 'en-US', expect.any(AbortSignal)))

    await act(async () => { commonEnglish.resolve(bundle('common', 'en-US')) })
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.getByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(screen.getByTestId('common-save')).toHaveTextContent('保存')
    expect(screen.getByTestId('changing')).toHaveTextContent('true')
    expect(screen.getByLabelText('Draft')).toHaveValue('Unsaved tenant configuration')

    await act(async () => { pageEnglish.resolve(bundle('tianshu.bizs', 'en-US')) })
    await waitFor(() => expect(screen.getByTestId('locale')).toHaveTextContent('en-US'))
    expect(screen.getByTestId('page-title')).toHaveTextContent('1001 Enterprise text 1')
    expect(screen.getByTestId('common-save')).toHaveTextContent('Save')
    expect(screen.getByLabelText('Draft')).toHaveValue('Unsaved tenant configuration')
    expect(localStorage.getItem('tianshu.admin.locale')).toBe('en-US')
  })

  it('keeps the current language and draft when a requested language fails, and allows another attempt', async () => {
    let failEnglish = true
    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => {
      if (failEnglish && pageCode === 'tianshu.bizs' && locale === 'en-US') throw new Error('offline')
      return bundle(pageCode, locale)
    })
    renderProvider()
    await screen.findByTestId('page-title')
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Keep draft'}})
    fireEvent.click(screen.getByRole('button', {name: 'English'}))

    expect(await screen.findByRole('alert')).toHaveTextContent('语言包刷新失败')
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.getByTestId('page-title')).toHaveTextContent('1001 企业文案 1')
    expect(screen.getByLabelText('Draft')).toHaveValue('Keep draft')
    expect(localStorage.getItem('tianshu.admin.locale')).toBe('zh-CN')

    failEnglish = false
    fireEvent.click(screen.getByRole('button', {name: 'English'}))
    await waitFor(() => expect(screen.getByTestId('locale')).toHaveTextContent('en-US'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('Keep draft')
  })

  it('refreshes the published version and removes deleted messages without resetting the draft', async () => {
    let version = '1'
    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => bundle(pageCode, locale, '1001', version))
    renderProvider()
    await screen.findByTestId('page-title')
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Keep draft'}})
    expect(screen.getByTestId('removed-key')).toHaveTextContent('Removed in the next publication')

    version = '2'
    fireEvent.click(screen.getByRole('button', {name: 'Refresh bundles'}))
    await waitFor(() => expect(screen.getByTestId('page-title')).toHaveTextContent('1001 企业文案 2'))
    expect(screen.getByTestId('removed-key')).toHaveTextContent(/^obsolete$/)
    expect(screen.getByLabelText('Draft')).toHaveValue('Keep draft')
  })

  it('supplies central component text to contextual confirmation dialogs', async () => {
    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => ({
      ...bundle(pageCode, locale),
      messages: {...bundle(pageCode, locale).messages,
        'antd.Modal.okText': 'Company confirm', 'antd.Modal.cancelText': 'Company cancel'},
    }))
    renderProvider()
    await screen.findByTestId('page-title')
    fireEvent.click(screen.getByRole('button', {name: 'Open confirmation'}))
    expect(await screen.findByRole('button', {name: 'Company confirm'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'Company cancel'}))
  })

  it.each(['1002', '1001'])('discards old translators and late language changes after a new session for %s', async (nextTenant) => {
    const oldEnglish = deferred<DdcI18nBundle>()
    const capture = vi.fn<(translate: AdminTranslate) => void>()
    const initialGeneration = auth.sessionGeneration
    api.getAdminI18nBundle.mockImplementation(async (pageCode: string, locale: string) => {
      const session = getDdcRequestContext()
      if (session.sessionGeneration === initialGeneration && locale === 'en-US' && pageCode === 'tianshu.bizs') return oldEnglish.promise
      return bundle(pageCode, locale, session.tenantId, session.sessionGeneration === initialGeneration ? '1' : '2')
    })
    const view = renderProvider({capture})
    await screen.findByTestId('page-title')
    const previousTranslate = capture.mock.lastCall![0]
    fireEvent.change(screen.getByLabelText('Draft'), {target: {value: 'Private old-session input'}})
    fireEvent.click(screen.getByRole('button', {name: 'English'}))
    await waitFor(() => expect(api.getAdminI18nBundle).toHaveBeenCalledWith('tianshu.bizs', 'en-US', expect.any(AbortSignal)))

    establishSession(nextTenant)
    view.rerenderSession()
    expect(await screen.findByTestId('page-title')).toHaveTextContent(`${nextTenant} 企业文案 2`)
    expect(screen.getByLabelText('Draft')).toHaveValue('')
    expect(previousTranslate('title')).toBe('title')

    await act(async () => { oldEnglish.resolve(bundle('tianshu.bizs', 'en-US', '1001')) })
    expect(screen.getByTestId('page-title')).toHaveTextContent(`${nextTenant} 企业文案 2`)
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(localStorage.getItem('tianshu.admin.locale')).toBe('zh-CN')
  })

  it('does not install a late initial page response into the next tenant', async () => {
    const oldPage = deferred<DdcI18nBundle>()
    api.getAdminI18nBundle.mockImplementation((pageCode: string, locale: string) => {
      const tenant = getDdcRequestContext().tenantId
      return tenant === '1001' && pageCode === 'tianshu.bizs'
        ? oldPage.promise : Promise.resolve(bundle(pageCode, locale, tenant))
    })
    const view = renderProvider()
    await waitFor(() => expect(api.getAdminI18nBundle).toHaveBeenCalledWith('tianshu.bizs', 'zh-CN', expect.any(AbortSignal)))
    expect(screen.queryByTestId('page-title')).not.toBeInTheDocument()

    establishSession('1002')
    view.rerenderSession()
    expect(await screen.findByTestId('page-title')).toHaveTextContent('1002 企业文案 1')
    await act(async () => { oldPage.resolve(bundle('tianshu.bizs', 'zh-CN', '1001')) })
    expect(screen.getByTestId('page-title')).toHaveTextContent('1002 企业文案 1')
  })

  it('keeps the language scope on bootstrap configuration when business filters change', async () => {
    renderProvider()
    await screen.findByTestId('page-title')
    expect(screen.getByTestId('admin-scope')).toHaveTextContent(JSON.stringify(adminScope))
    const callsBeforeFilter = api.getAdminI18nBundle.mock.calls.length
    fireEvent.change(screen.getByLabelText('Business scope'), {target: {value: 'another-business-app'}})
    expect(api.getAdminI18nBundle).toHaveBeenCalledTimes(callsBeforeFilter)
    fireEvent.click(screen.getByRole('button', {name: 'Refresh bundles'}))
    await waitFor(() => expect(api.getAdminI18nBundle.mock.calls.length).toBeGreaterThan(callsBeforeFilter))

    expect(screen.getByTestId('admin-scope')).toHaveTextContent(JSON.stringify(adminScope))
    expect(api.getAdminI18nBundle.mock.calls.every(([pageCode, locale, signal, ...extra]) =>
      ['common', 'tianshu.bizs'].includes(pageCode as string) && locale === 'zh-CN'
        && signal instanceof AbortSignal && extra.length === 0)).toBe(true)
    expect(api.getPublicI18nBundle).not.toHaveBeenCalled()
  })
})
