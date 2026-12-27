import {
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import { gatewayAuth } from '../auth/gatewayAuth'
import { handleDdcUnauthorized } from './client'

export interface I18nLocaleItem {
  id: string
  localeCode: string
  localeName: string
  nativeName: string
  isDefault: boolean
  enabled: boolean
  sortOrder: number
  description: string
  updatedBy?: string
  updatedAt?: string | null
}

export interface I18nEntryItem {
  id: string
  scope: 'PLATFORM' | 'TENANT'
  appCode: string
  pageCode: string
  elementKey: string
  localeCode: string
  textValue: string
  description: string
  enabled: boolean
  updatedBy?: string
  updatedAt?: string | null
}

export interface I18nPageCodeSummary {
  appCode: string
  pageCode: string
  elementCount: number
  entryCount: number
}

export interface I18nEntryPageData {
  records: I18nEntryItem[]
  page: {
    pageNo: number
    pageSize: number
    total: number
    totalPages: number
    hasPrevious: boolean
    hasNext: boolean
  }
}

export interface I18nRuntimePagesResult {
  locale: string
  defaultLocale: string
  pages: Record<string, Record<string, string>>
  elements: Record<string, string>
}

interface Envelope<T> {
  success: boolean
  code: number
  message?: string
  data: T
}

function i18nV2BasePrefix(): string {
  const base = gatewayAuth.apiBaseUrl().replace(/\/$/, '')
  return `${base}/api/v1/tianshu/i18n`
}

async function i18nV2Request<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    query?: Record<string, string | number | boolean | undefined | null>
    body?: unknown
    signal?: AbortSignal
  },
): Promise<T> {
  const params = new URLSearchParams()
  if (options?.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v).trim())
      }
    }
  }
  const qs = params.toString()
  const url = `${i18nV2BasePrefix()}${path}${qs ? `?${qs}` : ''}`
  const headers: Record<string, string> = {
    Accept: 'application/json',
    [STELLAR_CSRF_HEADER]: STELLAR_CSRF_HEADER_VALUE,
  }
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const resp = await fetch(url, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options?.signal,
    credentials: 'same-origin',
  })
  if (resp.status === 401) {
    handleDdcUnauthorized()
  }
  const text = await resp.text()
  const parsed = text
    ? (JSON.parse(text) as Envelope<T>)
    : ({ success: resp.ok, code: resp.status, data: undefined as T })
  if (!resp.ok || !parsed.success) {
    throw new Error(parsed.message || `HTTP ${resp.status}`)
  }
  return parsed.data
}

export const i18nV2Api = {
  listLocales: (params?: { keyword?: string; enabledOnly?: boolean }, signal?: AbortSignal) =>
    i18nV2Request<I18nLocaleItem[]>('/locales', { query: params, signal }),

  createLocale: (body: {
    localeCode: string
    localeName: string
    nativeName?: string
    isDefault?: boolean
    enabled?: boolean
    sortOrder?: number
    description?: string
  }) => i18nV2Request<I18nLocaleItem>('/locales', { method: 'POST', body }),

  updateLocale: (
    id: string,
    body: {
      localeName?: string
      nativeName?: string
      isDefault?: boolean
      enabled?: boolean
      sortOrder?: number
      description?: string
    },
  ) => i18nV2Request<I18nLocaleItem>(`/locales/${encodeURIComponent(id)}`, { method: 'PUT', body }),

  deleteLocale: (id: string) =>
    i18nV2Request<null>(`/locales/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  pageEntries: (
    params: {
      scope?: 'PLATFORM' | 'TENANT'
      appCode?: string
      pageCode?: string
      elementKey?: string
      localeCode?: string
      keyword?: string
      pageNo?: number
      pageSize?: number
    },
    signal?: AbortSignal,
  ) => i18nV2Request<I18nEntryPageData>('/entries', { query: params, signal }),

  listPageCodes: (params?: { scope?: 'PLATFORM' | 'TENANT'; appCode?: string }, signal?: AbortSignal) =>
    i18nV2Request<I18nPageCodeSummary[]>('/entries/page-codes', { query: params, signal }),

  createEntry: (
    body: {
      appCode: string
      pageCode: string
      elementKey: string
      localeCode: string
      textValue: string
      description?: string
      enabled?: boolean
    },
    scope?: 'PLATFORM' | 'TENANT',
  ) => i18nV2Request<I18nEntryItem>('/entries', { method: 'POST', query: { scope }, body }),

  updateEntry: (
    id: string,
    body: {
      appCode?: string
      pageCode?: string
      elementKey?: string
      localeCode?: string
      textValue?: string
      description?: string
      enabled?: boolean
    },
    scope?: 'PLATFORM' | 'TENANT',
  ) => i18nV2Request<I18nEntryItem>(`/entries/${encodeURIComponent(id)}`, { method: 'PUT', query: { scope }, body }),

  deleteEntry: (id: string, scope?: 'PLATFORM' | 'TENANT') =>
    i18nV2Request<null>(`/entries/${encodeURIComponent(id)}`, { method: 'DELETE', query: { scope } }),

  batchUpsertElement: (
    body: {
      appCode: string
      pageCode: string
      elementKey: string
      description?: string
      translations: Record<string, string>
    },
    scope?: 'PLATFORM' | 'TENANT',
  ) => i18nV2Request<{ created: number; updated: number }>('/entries/batch-upsert', { method: 'POST', query: { scope }, body }),

  queryRuntimePages: (
    params: { pageCodes: string; locale?: string; appCode?: string },
    signal?: AbortSignal,
  ) => i18nV2Request<I18nRuntimePagesResult>('/runtime/pages', { query: params, signal }),
}
