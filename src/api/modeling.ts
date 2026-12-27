import {
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import { gatewayAuth } from '../auth/gatewayAuth'
import { handleDdcUnauthorized } from './client'

export type ModelingScope = 'TENANT' | 'PLATFORM'

export interface ModelingPageMeta {
  pageNo: number
  pageSize: number
  total: number
  totalPages: number
  hasPrevious: boolean
  hasNext: boolean
}

export interface ModelingPageData<T> {
  records: T[]
  page: ModelingPageMeta
}

export interface CurrencyItem {
  id: number
  tenantId: number
  code: string
  name: string
  nameEn: string
  symbol: string
  decimalPlaces: number
  isBase: boolean
  sortOrder: number
  status: string
  note: string
  isPreset: boolean
  updatedAt?: string | null
}

export interface ExchangeRateItem {
  id: number
  tenantId: number
  countryCode: string
  rateType: string
  sourceCurrency: string
  targetCurrency: string
  rate: string
  effectiveDate: string
  expireDate: string
  status: string
  note: string
  isPreset: boolean
  updatedAt?: string | null
}

export interface OrgFunctionTypeItem {
  id: number
  tenantId: number
  countryCode: string
  code: string
  name: string
  description: string
  sortOrder: number
  status: string
  isPreset: boolean
  updatedAt?: string | null
}

export interface AdminRegionItem {
  id: number
  tenantId: number
  countryCode: string
  parentId: number | null
  parentCode: string
  parentName: string
  code: string
  name: string
  nameEn: string
  levelNo: number
  postalPrefix: string
  sortOrder: number
  status: string
  isPreset: boolean
  updatedAt?: string | null
}

export interface TaxIdTypeItem {
  id: number
  tenantId: number
  countryCode: string
  code: string
  name: string
  idCategory: string
  formatPattern: string
  sampleValue: string
  description: string
  sortOrder: number
  status: string
  isPreset: boolean
  updatedAt?: string | null
}

export interface IndustryItem {
  id: number
  tenantId: number
  countryCode: string
  standardName: string
  parentId: number | null
  parentCode: string
  parentName: string
  code: string
  name: string
  nameEn: string
  levelNo: number
  sortOrder: number
  status: string
  isPreset: boolean
  updatedAt?: string | null
}

export interface SyncBaselineResult {
  tenantId: number
  module: string
  totalSynced: number
  derived: Record<string, number>
}

interface ApiEnvelope<T> {
  success: boolean
  code: number
  message?: string
  data: T
}

function modelingBasePrefix(): string {
  const base = gatewayAuth.apiBaseUrl().replace(/\/$/, '')
  return `${base}/api/v1/tianshu/modeling`
}

export async function modelingRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    query?: Record<string, string | number | boolean | undefined | null>
    body?: unknown
  },
): Promise<T> {
  const params = new URLSearchParams()
  if (options?.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && v !== '') {
        params.set(k, String(v))
      }
    }
  }
  const qs = params.toString()
  const url = `${modelingBasePrefix()}${path}${qs ? `?${qs}` : ''}`
  const headers: Record<string, string> = {
    Accept: 'application/json',
    [STELLAR_CSRF_HEADER]: STELLAR_CSRF_HEADER_VALUE,
  }
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const resp = await fetch(url, {
    method: options?.method ?? 'GET',
    credentials: 'same-origin',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  if (resp.status === 401) {
    handleDdcUnauthorized()
  }
  const text = await resp.text()
  const parsed = text ? (JSON.parse(text) as ApiEnvelope<T>) : ({ success: resp.ok, code: resp.status, data: undefined as T })
  if (!resp.ok || !parsed.success) {
    throw new Error(parsed.message || `HTTP ${resp.status}`)
  }
  return parsed.data
}
