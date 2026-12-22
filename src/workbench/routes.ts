import {
  validateRelativeRoutePath,
  type AppPageDescriptor,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import { resources, resourceMessages } from '../permissions/resources'

export interface TianshuPermissionChecker {
  readonly allows: (requirement: unknown) => boolean
  readonly allowsResource?: (resourceKey: string) => boolean
}

export interface TianshuRouteDefinition {
  readonly pageId: string
  readonly pattern: string
  readonly pageResourceKey: string
  readonly menuResourceKey?: string
  readonly navLabelKey?: string
  readonly defaultLabel: string
  readonly groupKey?: 'metadata' | 'modeling' | 'ai-resources'
  readonly groupLabelKey?: string
  readonly defaultGroupLabel?: string
  readonly identityParams?: readonly string[]
  readonly queryKeys?: readonly string[]
}

const GROUP_LABELS: Readonly<
  Record<NonNullable<TianshuRouteDefinition['groupKey']>, { labelKey: string; fallback: string }>
> = {
  'ai-resources': { labelKey: 'nav.aiResources', fallback: 'Agent & AI Assets' },
  metadata: { labelKey: 'nav.metadata', fallback: 'System Metadata' },
  modeling: { labelKey: 'nav.enterpriseModeling', fallback: 'Enterprise Modeling Master Data' },
}

export const tianshuWorkbenchRoutes: readonly TianshuRouteDefinition[] = [
  // Top-level Overview Dashboard
  {
    pageId: 'tianshu.page.dashboard',
    pattern: '/workbench',
    pageResourceKey: 'tianshu.page.dashboard',
    menuResourceKey: 'tianshu.menu.dashboard',
    navLabelKey: 'nav.dashboard',
    defaultLabel: 'Overview & Reports',
  },
  // Agent & AI Assets
  {
    pageId: 'tianshu.page.siAgents',
    pattern: '/si/agents',
    pageResourceKey: 'tianshu.page.siAgents',
    menuResourceKey: 'tianshu.menu.siAgents',
    navLabelKey: 'nav.siAgents',
    defaultLabel: 'Agent Registry',
    groupKey: 'ai-resources',
    groupLabelKey: GROUP_LABELS['ai-resources'].labelKey,
    defaultGroupLabel: GROUP_LABELS['ai-resources'].fallback,
  },
  {
    pageId: 'tianshu.page.siMcps',
    pattern: '/si/mcps',
    pageResourceKey: 'tianshu.page.siMcps',
    menuResourceKey: 'tianshu.menu.siMcps',
    navLabelKey: 'nav.siMcps',
    defaultLabel: 'MCP Registry',
    groupKey: 'ai-resources',
    groupLabelKey: GROUP_LABELS['ai-resources'].labelKey,
    defaultGroupLabel: GROUP_LABELS['ai-resources'].fallback,
  },
  {
    pageId: 'tianshu.page.prompts',
    pattern: '/ai/prompts',
    pageResourceKey: 'tianshu.page.prompts',
    menuResourceKey: 'tianshu.menu.prompts',
    navLabelKey: 'nav.prompts',
    defaultLabel: 'Prompt Management',
    groupKey: 'ai-resources',
    groupLabelKey: GROUP_LABELS['ai-resources'].labelKey,
    defaultGroupLabel: GROUP_LABELS['ai-resources'].fallback,
  },
  {
    pageId: 'tianshu.page.skills',
    pattern: '/ai/skills',
    pageResourceKey: 'tianshu.page.skills',
    menuResourceKey: 'tianshu.menu.skills',
    navLabelKey: 'nav.skills',
    defaultLabel: 'Skill Management',
    groupKey: 'ai-resources',
    groupLabelKey: GROUP_LABELS['ai-resources'].labelKey,
    defaultGroupLabel: GROUP_LABELS['ai-resources'].fallback,
  },
  {
    pageId: 'tianshu.page.siShareApprovals',
    pattern: '/si/share-approvals',
    pageResourceKey: 'tianshu.page.siShareApprovals',
    menuResourceKey: 'tianshu.menu.siShareApprovals',
    navLabelKey: 'nav.siShareApprovals',
    defaultLabel: 'SI Share Approvals',
    groupKey: 'ai-resources',
    groupLabelKey: GROUP_LABELS['ai-resources'].labelKey,
    defaultGroupLabel: GROUP_LABELS['ai-resources'].fallback,
  },
  {
    pageId: 'tianshu.page.prompts.detail',
    pattern: '/ai/prompts/:id',
    pageResourceKey: 'tianshu.page.prompts',
    navLabelKey: 'nav.promptsDetail',
    defaultLabel: 'Edit Prompt',
    identityParams: ['id'],
    queryKeys: ['versionNo'],
  },
  {
    pageId: 'tianshu.page.skills.detail',
    pattern: '/ai/skills/:id',
    pageResourceKey: 'tianshu.page.skills',
    navLabelKey: 'nav.skillsDetail',
    defaultLabel: 'Edit Skill',
    identityParams: ['id'],
    queryKeys: ['versionNo'],
  },
  {
    pageId: 'tianshu.page.aiEditor',
    pattern: '/ai/resources/:id',
    pageResourceKey: 'tianshu.page.aiEditor',
    navLabelKey: 'nav.aiEditor',
    defaultLabel: 'Prompt / Skill Editor',
    identityParams: ['id'],
    queryKeys: ['versionNo'],
  },
  {
    pageId: 'tianshu.page.siAgents.new',
    pattern: '/si/agents/new',
    pageResourceKey: 'tianshu.page.siAgents',
    navLabelKey: 'nav.siAgentsNew',
    defaultLabel: 'Register Agent',
  },
  {
    pageId: 'tianshu.page.siAgents.detail',
    pattern: '/si/agents/:id',
    pageResourceKey: 'tianshu.page.siAgents',
    navLabelKey: 'nav.siAgentsDetail',
    defaultLabel: 'Edit Agent',
    identityParams: ['id'],
  },
  {
    pageId: 'tianshu.page.siMcps.new',
    pattern: '/si/mcps/new',
    pageResourceKey: 'tianshu.page.siMcps',
    navLabelKey: 'nav.siMcpsNew',
    defaultLabel: 'Register MCP Server',
  },
  {
    pageId: 'tianshu.page.siMcps.detail',
    pattern: '/si/mcps/:id',
    pageResourceKey: 'tianshu.page.siMcps',
    navLabelKey: 'nav.siMcpsDetail',
    defaultLabel: 'Edit MCP Server',
    identityParams: ['id'],
  },
  {
    pageId: 'tianshu.page.siEditor.new',
    pattern: '/si/resources/new',
    pageResourceKey: 'tianshu.page.siEditor',
    navLabelKey: 'nav.siEditorNew',
    defaultLabel: 'New Agent / MCP',
    queryKeys: ['kind'],
  },
  {
    pageId: 'tianshu.page.siEditor',
    pattern: '/si/resources/:id',
    pageResourceKey: 'tianshu.page.siEditor',
    navLabelKey: 'nav.siEditor',
    defaultLabel: 'Agent / MCP Editor',
    identityParams: ['id'],
  },
  // System Metadata
  {
    pageId: 'tianshu.page.bizs',
    pattern: '/bizs',
    pageResourceKey: 'tianshu.page.bizs',
    menuResourceKey: 'tianshu.menu.bizs',
    navLabelKey: 'nav.bizs',
    defaultLabel: 'Business domains',
    groupKey: 'metadata',
    groupLabelKey: GROUP_LABELS.metadata.labelKey,
    defaultGroupLabel: GROUP_LABELS.metadata.fallback,
  },
  {
    pageId: 'tianshu.page.envs',
    pattern: '/envs',
    pageResourceKey: 'tianshu.page.envs',
    menuResourceKey: 'tianshu.menu.envs',
    navLabelKey: 'nav.envs',
    defaultLabel: 'Environments',
    groupKey: 'metadata',
    groupLabelKey: GROUP_LABELS.metadata.labelKey,
    defaultGroupLabel: GROUP_LABELS.metadata.fallback,
  },
  {
    pageId: 'tianshu.page.apps',
    pattern: '/apps',
    pageResourceKey: 'tianshu.page.apps',
    menuResourceKey: 'tianshu.menu.apps',
    navLabelKey: 'nav.apps',
    defaultLabel: 'Applications',
    groupKey: 'metadata',
    groupLabelKey: GROUP_LABELS.metadata.labelKey,
    defaultGroupLabel: GROUP_LABELS.metadata.fallback,
  },
  {
    pageId: 'tianshu.page.i18n',
    pattern: '/metadata/i18n',
    pageResourceKey: 'tianshu.page.i18n',
    menuResourceKey: 'tianshu.menu.i18n',
    navLabelKey: 'nav.i18n',
    defaultLabel: 'I18n Messages',
    groupKey: 'metadata',
    groupLabelKey: GROUP_LABELS.metadata.labelKey,
    defaultGroupLabel: GROUP_LABELS.metadata.fallback,
  },
  // Enterprise Modeling Master Data
  {
    pageId: 'tianshu.page.modeling.currencies',
    pattern: '/modeling/currencies',
    pageResourceKey: 'tianshu.page.modeling.currencies',
    menuResourceKey: 'tianshu.menu.modeling.currencies',
    navLabelKey: 'nav.modelingCurrencies',
    defaultLabel: 'Currencies',
    groupKey: 'modeling',
    groupLabelKey: GROUP_LABELS.modeling.labelKey,
    defaultGroupLabel: GROUP_LABELS.modeling.fallback,
  },
  {
    pageId: 'tianshu.page.modeling.exchangeRates',
    pattern: '/modeling/exchange-rates',
    pageResourceKey: 'tianshu.page.modeling.exchangeRates',
    menuResourceKey: 'tianshu.menu.modeling.exchangeRates',
    navLabelKey: 'nav.modelingExchangeRates',
    defaultLabel: 'Exchange rates',
    groupKey: 'modeling',
    groupLabelKey: GROUP_LABELS.modeling.labelKey,
    defaultGroupLabel: GROUP_LABELS.modeling.fallback,
  },
  {
    pageId: 'tianshu.page.modeling.functionTypes',
    pattern: '/modeling/function-types',
    pageResourceKey: 'tianshu.page.modeling.functionTypes',
    menuResourceKey: 'tianshu.menu.modeling.functionTypes',
    navLabelKey: 'nav.modelingFunctionTypes',
    defaultLabel: 'Function types',
    groupKey: 'modeling',
    groupLabelKey: GROUP_LABELS.modeling.labelKey,
    defaultGroupLabel: GROUP_LABELS.modeling.fallback,
  },
  {
    pageId: 'tianshu.page.modeling.adminRegions',
    pattern: '/modeling/admin-regions',
    pageResourceKey: 'tianshu.page.modeling.adminRegions',
    menuResourceKey: 'tianshu.menu.modeling.adminRegions',
    navLabelKey: 'nav.modelingAdminRegions',
    defaultLabel: 'Administrative regions',
    groupKey: 'modeling',
    groupLabelKey: GROUP_LABELS.modeling.labelKey,
    defaultGroupLabel: GROUP_LABELS.modeling.fallback,
  },
  {
    pageId: 'tianshu.page.modeling.taxIdTypes',
    pattern: '/modeling/tax-id-types',
    pageResourceKey: 'tianshu.page.modeling.taxIdTypes',
    menuResourceKey: 'tianshu.menu.modeling.taxIdTypes',
    navLabelKey: 'nav.modelingTaxIdTypes',
    defaultLabel: 'Registration & tax IDs',
    groupKey: 'modeling',
    groupLabelKey: GROUP_LABELS.modeling.labelKey,
    defaultGroupLabel: GROUP_LABELS.modeling.fallback,
  },
  {
    pageId: 'tianshu.page.modeling.industries',
    pattern: '/modeling/industries',
    pageResourceKey: 'tianshu.page.modeling.industries',
    menuResourceKey: 'tianshu.menu.modeling.industries',
    navLabelKey: 'nav.modelingIndustries',
    defaultLabel: 'Industries',
    groupKey: 'modeling',
    groupLabelKey: GROUP_LABELS.modeling.labelKey,
    defaultGroupLabel: GROUP_LABELS.modeling.fallback,
  },
] as const

const resourceByKey = new Map<string, (typeof resources)[number]>(
  resources.map((resource) => [resource.key, resource]),
)
const resourceMessageByKey = new Map<string, string>(
  resourceMessages.map((entry) => [entry.key, entry.defaults['zh-CN']]),
)

const isResourceAllowed = (permission: TianshuPermissionChecker, resourceKey: string): boolean => {
  if (permission.allowsResource) return permission.allowsResource(resourceKey)
  const resource = resourceByKey.get(resourceKey)
  if (!resource) return false
  return permission.allows('requirement' in resource ? resource.requirement : { access: resource.access })
}

export const canAccessTianshuRoute = (
  permission: TianshuPermissionChecker,
  route: TianshuRouteDefinition,
): boolean => {
  if (!isResourceAllowed(permission, route.pageResourceKey)) return false
  if (route.menuResourceKey && !isResourceAllowed(permission, route.menuResourceKey)) return false
  return true
}

const matchPattern = (
  pattern: string,
  path: string,
): Readonly<Record<string, string>> | null => {
  const patternParts = pattern.split('/').filter(Boolean)
  const pathParts = path.split('/').filter(Boolean)
  if (patternParts.length !== pathParts.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < patternParts.length; i += 1) {
    const patternPart = patternParts[i]
    const pathPart = pathParts[i]
    if (patternPart.startsWith(':')) {
      const paramName = patternPart.slice(1)
      try {
        params[paramName] = decodeURIComponent(pathPart)
      } catch {
        return null
      }
      continue
    }
    if (patternPart !== pathPart) return null
  }
  return params
}

export interface MatchedTianshuRoute {
  readonly route: TianshuRouteDefinition
  readonly params: Readonly<Record<string, string>>
}

const sortedRoutesForMatching = [...tianshuWorkbenchRoutes].sort((a, b) => {
  const aDynamic = a.pattern.split('/').filter((segment) => segment.startsWith(':')).length
  const bDynamic = b.pattern.split('/').filter((segment) => segment.startsWith(':')).length
  if (aDynamic !== bDynamic) return aDynamic - bDynamic
  return b.pattern.length - a.pattern.length
})

export const matchTianshuRoute = (rawPath: string): MatchedTianshuRoute | null => {
  const normalizedPath = rawPath === '/' || rawPath === '/dashboard' ? '/workbench' : rawPath
  if (!validateRelativeRoutePath(normalizedPath)) return null
  for (const route of sortedRoutesForMatching) {
    const params = matchPattern(route.pattern, normalizedPath)
    if (params) return { route, params }
  }
  return null
}

export const resolveRouteLabel = (
  route: TianshuRouteDefinition,
  translate?: (key: string, fallback?: string) => string,
): string => {
  if (translate && route.navLabelKey) {
    const translated = translate(route.navLabelKey, route.defaultLabel)
    if (translated && translated !== route.navLabelKey) return translated
  }
  return resourceMessageByKey.get(route.pageResourceKey) ?? route.defaultLabel
}

export const buildTianshuCatalogPages = (
  permission: TianshuPermissionChecker,
  translate?: (key: string, fallback?: string) => string,
): readonly AppPageDescriptor[] =>
  tianshuWorkbenchRoutes
    .filter((route) => canAccessTianshuRoute(permission, route))
    .map((route) => {
      const label = resolveRouteLabel(route, translate)
      const groupLabel = route.groupKey && route.groupLabelKey
        ? (() => {
            const candidate = translate?.(route.groupLabelKey, route.defaultGroupLabel)
            return candidate && candidate !== route.groupLabelKey ? candidate : route.defaultGroupLabel
          })()
        : route.defaultGroupLabel
      return {
        pageId: route.pageId,
        pattern: route.pattern,
        label,
        ...(route.groupKey ? { groupKey: route.groupKey, groupLabel: groupLabel ?? route.groupKey } : {}),
        identityParams: route.identityParams ?? [],
        queryKeys: route.queryKeys ?? [],
      }
    })
