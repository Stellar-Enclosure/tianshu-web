import {allowsSnapshotRequirement, type PermissionSnapshot, type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {TIANQUAN_SESSION_ISSUER} from '../auth/tianquanSession'

const pages = [
  'dashboard', 'bizs', 'envs', 'apps', 'i18n', 'prompts', 'skills', 'siAgents', 'siMcps',
  'modeling.currencies', 'modeling.exchangeRates', 'modeling.functionTypes',
  'modeling.adminRegions', 'modeling.taxIdTypes', 'modeling.industries',
].map(page => `tianshu.page.${page}`)
const aiPages = ['tianshu.page.prompts', 'tianshu.page.skills']
const siPages = ['tianshu.page.siAgents', 'tianshu.page.siMcps']
const buttonPage: Readonly<Record<string, readonly string[]>> = {
  'AppsPage': ['tianshu.page.apps'],
  'BizsPage': ['tianshu.page.bizs'],
  'EnvPage': ['tianshu.page.envs'],
  'I18nPageEditor': ['tianshu.page.i18n'],
  'AiResourcesPage': aiPages,
  'AiResourceEditorPage': aiPages,
  'AiVersionsPanel': aiPages,
  'AiOptimizationPanel': aiPages,
  'AiPromotionDialog': aiPages,
  'SiCatalogPage': siPages,
  'SiResourceEditorPage': siPages,
  'SiEnvMatrixPage': siPages,
  'SiServiceBindingPanel': siPages,
}

export function isTianquanSnapshot(snapshot?: PermissionSnapshot): boolean {
  return snapshot?.issuer === TIANQUAN_SESSION_ISSUER
}

export function allowsTianquanResource(key: string, snapshot: PermissionSnapshot, binding: PermissionSnapshotContext): boolean {
  if (key === 'tianshu.page.login') return true
  const page = key.replace('tianshu.menu.', 'tianshu.page.')
  const component = key.split('.')[2]
  const codes = key === 'tianshu.app.console' ? pages
    : page === 'tianshu.page.aiEditor' ? aiPages
      : page === 'tianshu.page.siEditor' ? siPages
        : pages.includes(page) ? [page]
          : key.startsWith('tianshu.button.') ? buttonPage[component] ?? [] : []
  return codes.length > 0 && allowsSnapshotRequirement(snapshot, binding, {mode: 'ANY', codes})
}

export const modelingPermissions = {
  'currencies': {page: 'tianshu.page.modeling.currencies', action: 'tianshu:currency'},
  'exchange-rates': {page: 'tianshu.page.modeling.exchangeRates', action: 'tianshu:exchangeRate'},
  'function-types': {page: 'tianshu.page.modeling.functionTypes', action: 'tianshu:functionType'},
  'admin-regions': {page: 'tianshu.page.modeling.adminRegions', action: 'tianshu:adminRegion'},
  'tax-id-types': {page: 'tianshu.page.modeling.taxIdTypes', action: 'tianshu:taxIdType'},
  'industries': {page: 'tianshu.page.modeling.industries', action: 'tianshu:industry'},
} as const

export function allowsTianquanModelingAction(
  module: keyof typeof modelingPermissions,
  action: 'create' | 'edit' | 'delete' | 'sync',
  snapshot: PermissionSnapshot,
  binding: PermissionSnapshotContext,
): boolean {
  const owner = modelingPermissions[module]
  return allowsSnapshotRequirement(snapshot, binding, {mode: 'ALL', codes: [owner.page, `${owner.action}:${action}`]})
}
