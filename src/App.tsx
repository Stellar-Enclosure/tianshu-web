import {Result} from 'antd'
import {cloudDeliveryMessages} from './permissions/messages'
import {gatewayAuth, LOGIN_CALLBACK, POPUP_CALLBACK} from './auth/gatewayAuth'
import {FieldCatalogProvider} from './permissions/FieldCatalog'
import {RequirePermission, useDdcPermission, useDdcResourceChecker, type DdcResourceKey} from './permissions/access'
import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {createBrowserRouter, createMemoryRouter, Link, Navigate, RouterProvider, useMatches, useNavigate} from 'react-router-dom'
import {
  EmbeddedWorkbench,
  useEmbeddedWorkbench,
  type AppCatalogStatus,
  type BridgeResult,
  type Presentation,
  type RouteTarget,
  type WorkbenchHost,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {AuthProvider, useAuth} from './auth/AuthContext'
import {RequireAuth} from './auth/RouteGuards'
import AdminLayout from './layouts/AdminLayout'
import DashboardPage from './pages/DashboardPage'
import BizsPage from './pages/BizsPage'
import EnvPage from './pages/EnvPage'
import AppsPage from './pages/AppsPage'
import AiResourcesPage from './pages/AiResourcesPage'
import AiResourceEditorPage from './pages/AiResourceEditorPage'
import SiCatalogPage from './pages/SiCatalogPage'
import AgentEditorPage from './pages/AgentEditorPage'
import McpEditorPage from './pages/McpEditorPage'
import SiResourceEditorPage from './pages/SiResourceEditorPage'
import SiShareApprovalsPage from './pages/SiShareApprovalsPage'
import I18nPage from './pages/I18nPage'
import {
  AdminRegionsPage,
  CurrenciesPage,
  ExchangeRatesPage,
  FunctionTypesPage,
  IndustriesPage,
  TaxIdTypesPage,
} from './pages/modeling/EnterpriseModelingPages'
import {AdminI18nProvider, PageLanguageBoundary, usePageMessages} from './i18n/AdminI18nProvider'
import {buildTianshuCatalogPages, canAccessTianshuRoute, matchTianshuRoute} from './workbench/routes'

interface WujieRuntimeWindow extends Window {
  $wujie?: {props?: {embedded?: boolean; workbenchHost?: WorkbenchHost}}
}

const configuredBase: string = import.meta.env.VITE_BASE_PATH ?? '/'
if (!configuredBase.startsWith('/') || configuredBase.startsWith('//')
  || /[\\?#%]/.test(configuredBase) || Array.from(configuredBase).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) || /\/{2,}/.test(configuredBase)
  || configuredBase.split('/').some((segment) => segment === '.' || segment === '..')) {
  throw new Error('Invalid VITE_BASE_PATH')
}
const basePath = configuredBase === '/' ? '/' : configuredBase.replace(/\/?$/, '/')

function OAuthCallback({popup}: {popup: boolean}) {
  const [url] = useState(() => window.location.href)
  const [state, setState] = useState<'pending' | 'done' | 'failed'>('pending')
  const navigate = useNavigate()
  useEffect(() => {
    let active = true
    void gatewayAuth.completeCallback(url, popup).then(returnTo => {
      if (!active) return
      if (returnTo) void navigate(returnTo, {replace: true})
      else setState('done')
    }, () => { if (active) setState('failed') })
    return () => { active = false }
  }, [url, navigate, popup])
  const locale = navigator.language.toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
  const message = (key: string) => cloudDeliveryMessages.find(entry => entry.pageCode === 'tianshu.auth' && entry.key === key)?.defaults[locale]
  const key = state === 'failed' ? 'auth.callbackFailed' : state === 'done' ? 'auth.callbackDone' : 'auth.callbackPending'
  return <Result status={state === 'failed' ? 'error' : 'info'} title={message(key)}
    extra={state === 'failed' && !popup ? <Link to="/">{message('auth.callbackBack')}</Link> : undefined} />
}

const businessPage = (path: string, resourceKey: DdcResourceKey, pageCode: string, element: ReactNode) => ({
  path,
  handle: {resourceKey, pageCode},
  element: <RequirePermission resourceKey={resourceKey}>
    <PageLanguageBoundary pageCode={pageCode}>{element}</PageLanguageBoundary>
  </RequirePermission>,
})

const businessChildren = [
  businessPage('workbench', 'tianshu.page.dashboard', 'tianshu.dashboard', <DashboardPage />),
  {path: 'dashboard', element: <Navigate to="/workbench" replace />},
  businessPage('si/agents', 'tianshu.page.siAgents', 'tianshu.si', <SiCatalogPage key="AGENT" fixedKind="AGENT" />),
  businessPage('si/agents/new', 'tianshu.page.siAgents', 'tianshu.si', <AgentEditorPage key="AGENT_NEW" />),
  businessPage('si/agents/:id', 'tianshu.page.siAgents', 'tianshu.si', <AgentEditorPage />),
  businessPage('si/mcps', 'tianshu.page.siMcps', 'tianshu.si', <SiCatalogPage key="MCP" fixedKind="MCP" />),
  businessPage('si/mcps/new', 'tianshu.page.siMcps', 'tianshu.si', <McpEditorPage key="MCP_NEW" />),
  businessPage('si/mcps/:id', 'tianshu.page.siMcps', 'tianshu.si', <McpEditorPage />),
  businessPage('si/share-approvals', 'tianshu.page.siShareApprovals', 'tianshu.si', <SiShareApprovalsPage />),
  {path: 'si/catalog', element: <Navigate to="/si/agents" replace />},
  businessPage('si/resources/new', 'tianshu.page.siEditor', 'tianshu.si', <SiResourceEditorPage />),
  businessPage('si/resources/:id', 'tianshu.page.siEditor', 'tianshu.si', <SiResourceEditorPage />),
  businessPage('ai/prompts', 'tianshu.page.prompts', 'tianshu.ai.resources', <AiResourcesPage key="PROMPT" kind="PROMPT" />),
  businessPage('ai/prompts/:id', 'tianshu.page.prompts', 'tianshu.ai.editor', <AiResourceEditorPage />),
  businessPage('ai/skills', 'tianshu.page.skills', 'tianshu.ai.resources', <AiResourcesPage key="SKILL" kind="SKILL" />),
  businessPage('ai/skills/:id', 'tianshu.page.skills', 'tianshu.ai.editor', <AiResourceEditorPage />),
  businessPage('ai/resources/:id', 'tianshu.page.aiEditor', 'tianshu.ai.editor', <AiResourceEditorPage />),
  businessPage('bizs', 'tianshu.page.bizs', 'tianshu.bizs', <BizsPage />),
  businessPage('envs', 'tianshu.page.envs', 'tianshu.envs', <EnvPage />),
  businessPage('apps', 'tianshu.page.apps', 'tianshu.apps', <AppsPage />),
  businessPage('metadata/i18n', 'tianshu.page.i18n', 'tianshu.i18n', <I18nPage />),
  businessPage('modeling/currencies', 'tianshu.page.modeling.currencies', 'tianshu.modeling', <CurrenciesPage />),
  businessPage('modeling/exchange-rates', 'tianshu.page.modeling.exchangeRates', 'tianshu.modeling', <ExchangeRatesPage />),
  businessPage('modeling/function-types', 'tianshu.page.modeling.functionTypes', 'tianshu.modeling', <FunctionTypesPage />),
  businessPage('modeling/admin-regions', 'tianshu.page.modeling.adminRegions', 'tianshu.modeling', <AdminRegionsPage />),
  businessPage('modeling/tax-id-types', 'tianshu.page.modeling.taxIdTypes', 'tianshu.modeling', <TaxIdTypesPage />),
  businessPage('modeling/industries', 'tianshu.page.modeling.industries', 'tianshu.modeling', <IndustriesPage />),
]

function RouteI18nProvider({children}: {children: ReactNode}) {
  const matches = useMatches()
  // Handles come from businessPage, so route preloading and its boundary share
  // one page code. Check the current route permission before warming its bundle.
  const handle = matches.map(match => match.handle as ReturnType<typeof businessPage>['handle'] | undefined)
    .reverse().find(value => value?.pageCode)
  const permitted = useDdcPermission(handle?.resourceKey ?? 'tianshu.page.bizs')
  return <AdminI18nProvider pageCode={permitted ? handle?.pageCode : undefined}>{children}</AdminI18nProvider>
}

function TianshuLanding() {
  const {t} = usePageMessages('common')
  const permission = useDdcResourceChecker()
  const page = buildTianshuCatalogPages(permission).find(candidate => !candidate.pattern.includes(':'))
  return page ? <Navigate to={page.pattern} replace /> : <Result status="403" title={t('error.forbidden')} />
}

const routes = [
  {path: LOGIN_CALLBACK, caseSensitive: true, element: <OAuthCallback popup={false} />},
  {path: POPUP_CALLBACK, caseSensitive: true, element: <OAuthCallback popup />},
  {
    path: '/',
    element: (
      <AuthProvider>
        <FieldCatalogProvider><RouteI18nProvider><RequireAuth>
          <AdminLayout />
        </RequireAuth></RouteI18nProvider></FieldCatalogProvider>
      </AuthProvider>
    ),
    children: [
      {index: true, element: <TianshuLanding />},
      ...businessChildren,
    ],
  },
]

type NavigationRequestFn = (mode: 'push' | 'replace', target: {readonly path: string; readonly search?: string}) => BridgeResult

function WorkbenchNavigationSync({
  requestNavRef,
}: {
  requestNavRef: {current: NavigationRequestFn | null}
}) {
  const {requestNavigation} = useEmbeddedWorkbench()
  useEffect(() => {
    requestNavRef.current = requestNavigation
    return () => {
      if (requestNavRef.current === requestNavigation) {
        requestNavRef.current = null
      }
    }
  }, [requestNavigation, requestNavRef])
  return null
}

type TranslateFn = (key: string, fallback?: string) => string

function TianshuTranslatorSync({
  onTranslate,
}: {
  onTranslate: (fn: TranslateFn) => void
}) {
  const {t} = usePageMessages('common')
  useEffect(() => {
    onTranslate((key, fallback) => {
      const value = t(key)
      return value && value !== key ? value : fallback ?? key
    })
  }, [onTranslate, t])
  return null
}

function TianshuWorkbenchBridge({
  workbenchHost,
  onPresent,
  requestNavRef,
  translate,
  children,
}: {
  workbenchHost: WorkbenchHost
  onPresent: (presentation: Presentation, permission: ReturnType<typeof useDdcResourceChecker>, authorized: boolean) => Promise<BridgeResult> | BridgeResult
  requestNavRef: {current: NavigationRequestFn | null}
  translate?: TranslateFn
  children: ReactNode
}) {
  const {authorized, loading, error, permissionExpired} = useAuth()
  const permission = useDdcResourceChecker()

  const status: AppCatalogStatus = loading || permissionExpired
    ? 'authorizing'
    : error
      ? 'failed'
      : authorized
        ? 'ready'
        : 'denied'

  const pages = useMemo(() => {
    if (status !== 'ready') return []
    return buildTianshuCatalogPages(permission, translate)
  }, [permission, status, translate])

  const handlePresent = useCallback(
    (presentation: Presentation) => onPresent(presentation, permission, authorized),
    [authorized, onPresent, permission],
  )

  return (
    <EmbeddedWorkbench host={workbenchHost} status={status} pages={pages} onPresent={handlePresent}>
      <WorkbenchNavigationSync requestNavRef={requestNavRef} />
      {children}
    </EmbeddedWorkbench>
  )
}

function TianshuWorkbenchShell({
  workbenchHost,
  onPresent,
  requestNavRef,
}: {
  workbenchHost: WorkbenchHost
  onPresent: (presentation: Presentation, permission: ReturnType<typeof useDdcResourceChecker>, authorized: boolean) => Promise<BridgeResult> | BridgeResult
  requestNavRef: {current: NavigationRequestFn | null}
}) {
  const [translate, setTranslate] = useState<TranslateFn | undefined>(undefined)
  const handleTranslate = useCallback((fn: TranslateFn) => {
    setTranslate(() => fn)
  }, [])

  return (
    <AuthProvider>
      <TianshuWorkbenchBridge
        workbenchHost={workbenchHost}
        onPresent={onPresent}
        requestNavRef={requestNavRef}
        translate={translate}
      >
        <FieldCatalogProvider><RouteI18nProvider>
          <TianshuTranslatorSync onTranslate={handleTranslate} />
          <RequireAuth>
            <AdminLayout />
          </RequireAuth>
        </RouteI18nProvider></FieldCatalogProvider>
      </TianshuWorkbenchBridge>
    </AuthProvider>
  )
}

const createWorkbenchRoutes = (
  workbenchHost: WorkbenchHost,
  onPresent: (presentation: Presentation, permission: ReturnType<typeof useDdcResourceChecker>, authorized: boolean) => Promise<BridgeResult> | BridgeResult,
  requestNavRef: {current: NavigationRequestFn | null},
) => [
  {path: LOGIN_CALLBACK, caseSensitive: true, element: <OAuthCallback popup={false} />},
  {path: POPUP_CALLBACK, caseSensitive: true, element: <OAuthCallback popup />},
  {
    path: '/',
    element: (
      <TianshuWorkbenchShell
        workbenchHost={workbenchHost}
        onPresent={onPresent}
        requestNavRef={requestNavRef}
      />
    ),
    children: [
      {path: '__workbench/idle', element: null},
      ...businessChildren,
    ],
  },
]

export default function App() {
  const [router, setRouter] = useState<ReturnType<typeof createBrowserRouter> | ReturnType<typeof createMemoryRouter> | null>(null)
  const hostNavigationDepthRef = useRef(0)
  const hostNavigationSeqRef = useRef(0)
  const lastHostUrlRef = useRef('/__workbench/idle')
  const activePresentedTabKeyRef = useRef<string | undefined>(undefined)
  const requestNavRef = useRef<NavigationRequestFn | null>(null)

  useEffect(() => {
    let currentRouter: ReturnType<typeof createBrowserRouter> | ReturnType<typeof createMemoryRouter> | undefined
    let unsubscribe: (() => void) | undefined
    let active = true

    queueMicrotask(() => {
      if (!active) return
      const workbenchHost = (window as WujieRuntimeWindow).$wujie?.props?.workbenchHost
      if (!workbenchHost) {
        currentRouter = createBrowserRouter(routes, {basename: basePath})
        setRouter(currentRouter)
        return
      }

      const navigateFromHost = async (nextUrl: string) => {
        if (!currentRouter) return
        const seq = ++hostNavigationSeqRef.current
        lastHostUrlRef.current = nextUrl
        hostNavigationDepthRef.current += 1
        try {
          await currentRouter.navigate(nextUrl, {replace: true})
          if (hostNavigationSeqRef.current === seq) {
            lastHostUrlRef.current = nextUrl
          }
        } finally {
          hostNavigationDepthRef.current = Math.max(0, hostNavigationDepthRef.current - 1)
        }
      }

      const memRouter = createMemoryRouter(
        createWorkbenchRoutes(
          workbenchHost,
          async (presentation, permission, authorized): Promise<BridgeResult> => {
            if (presentation.signal.aborted) {
              return {ok: false, code: 'SUPERSEDED'}
            }
            if (presentation.mode === 'suspend') {
              return {ok: true}
            }
            if (presentation.mode === 'close') {
              if (activePresentedTabKeyRef.current === presentation.tabKey) {
                activePresentedTabKeyRef.current = undefined
                const currentPath = currentRouter?.state.location.pathname ?? '/__workbench/idle'
                if (currentPath !== '/__workbench/idle') {
                  await navigateFromHost('/__workbench/idle')
                }
              }
              return {ok: true}
            }
            const targetPath = (
              !presentation.target.path ||
              presentation.target.path === '/' ||
              presentation.target.path === '/dashboard' ||
              presentation.target.path === '/workbench'
            )
              ? '/workbench'
              : presentation.target.path === '/si/catalog'
                ? '/si/agents'
                : presentation.target.path
            const matched = matchTianshuRoute(targetPath)
            if (!matched) {
              return {ok: false, code: 'NOT_FOUND'}
            }
            if (!authorized || !canAccessTianshuRoute(permission, matched.route)) {
              return {ok: false, code: 'DENIED'}
            }
            activePresentedTabKeyRef.current = presentation.tabKey
            await navigateFromHost(`${targetPath}${presentation.target.search}`)
            return {ok: true}
          },
          requestNavRef,
        ),
        {initialEntries: ['/__workbench/idle']},
      )

      unsubscribe = memRouter.subscribe((state) => {
        if (hostNavigationDepthRef.current > 0) return
        if (state.location.pathname === '/__workbench/idle') return
        if (!matchTianshuRoute(state.location.pathname)) return
        const mode = state.historyAction === 'REPLACE' ? 'replace' : 'push'
        const target: RouteTarget = {
          path: state.location.pathname,
          search: state.location.search,
        }
        hostNavigationDepthRef.current += 1
        void memRouter.navigate(lastHostUrlRef.current, {replace: true}).finally(() => {
          hostNavigationDepthRef.current = Math.max(0, hostNavigationDepthRef.current - 1)
          requestNavRef.current?.(mode, target)
        })
      })

      currentRouter = memRouter
      setRouter(memRouter)
    })

    return () => {
      active = false
      unsubscribe?.()
      currentRouter?.dispose()
    }
  }, [])

  if (!router) return null
  return <RouterProvider router={router} />
}
