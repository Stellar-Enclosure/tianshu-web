import {DdcApiError, ddcApi, type DdcRequestOptions} from './client'
import {buildQuery} from '../lib/query'

export const operationLogOutcomes = ['ACCEPTED', 'SUCCEEDED', 'FAILED', 'PARTIAL_SUCCESS', 'UNKNOWN', 'REJECTED', 'ROLLED_BACK'] as const
export type OperationLogOutcome = typeof operationLogOutcomes[number]
export type OperationLogPhase = 'COMMAND' | 'EXECUTION'
export type OperationLogCursor = {beforeTime: string; beforeId: string}
export type OperationLogSummary = {
  eventId: string
  operationId: string
  occurredAt: string
  sourceService: string
  moduleCode: string
  actionCode: string
  resourceType: string
  resourceId: string | null
  actorType: string
  actorId: string
  actorName: string | null
  phase: OperationLogPhase
  outcome: OperationLogOutcome
  routePattern: string | null
}
export type OperationLogDetail = OperationLogSummary & {
  schemaVersion: number
  recordedAt: string
  bizCode: string | null
  namespaceCode: string | null
  env: string | null
  appCode: string | null
  triggerType: string
  reasonCode: string | null
  httpMethod: string | null
  requestUrl: string | null
  handlerMethod: string
  traceId: string | null
  requestId: string | null
  durationMs: number
  details: Readonly<Record<string, string | number | boolean | null>>
}
export type OperationLogPage = {
  from: string
  to: string
  records: OperationLogSummary[]
  nextCursor: OperationLogCursor | null
}
export type OperationLogPageQuery = Partial<OperationLogCursor> & {
  from?: string
  to?: string
  limit?: number
  actionCode?: string
  actorId?: string
  resourceType?: string
  resourceId?: string
  bizCode?: string
  namespaceCode?: string
  env?: string
  appCode?: string
  outcome?: OperationLogOutcome
}
type RequestOptions = Pick<DdcRequestOptions, 'signal'>

const BASE_PATH = '/api/v1/tianshu/operation-logs'
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/
const MAX_ID = 9223372036854775807n
const textLimits = {actionCode: 96, actorId: 512, resourceType: 64, resourceId: 128,
  bizCode: 128, namespaceCode: 128, env: 32, appCode: 128} as const

const invalid = () => new DdcApiError(400, 'TIANSHU_INVALID_REQUEST', 'TIANSHU_INVALID_REQUEST')
const isInstant = (value: string) => typeof value === 'string' && INSTANT.test(value) && Number.isFinite(Date.parse(value))
const isId = (value: string) => typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= MAX_ID
const invalidResponse = () => new DdcApiError(502, 'TIANSHU_INVALID_RESPONSE', 'TIANSHU_INVALID_RESPONSE')

export async function pageOperationLogs(query: OperationLogPageQuery = {}, options: RequestOptions = {}): Promise<OperationLogPage> {
  if ((query.from === undefined) !== (query.to === undefined)
      || (query.beforeTime === undefined) !== (query.beforeId === undefined)
      || query.from !== undefined && (!isInstant(query.from) || !isInstant(query.to!))
      || query.beforeTime !== undefined && (!isInstant(query.beforeTime) || !isId(query.beforeId!) || query.from === undefined)
      || query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 100)
      || query.outcome !== undefined && !operationLogOutcomes.includes(query.outcome)) throw invalid()
  for (const [key, max] of Object.entries(textLimits)) {
    const value = query[key as keyof typeof textLimits]
    if (value !== undefined && (!value.trim() || value.trim().length > max || Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127))) throw invalid()
  }
  const result = await ddcApi<OperationLogPage>(BASE_PATH + '/page?' + buildQuery(query), options)
  if (!result || !isInstant(result.from) || !isInstant(result.to) || !Array.isArray(result.records)
      || result.records.some(row => !isId(row.eventId) || !isInstant(row.occurredAt))
      || result.nextCursor !== null && (!result.nextCursor || !isId(result.nextCursor.beforeId)
        || !isInstant(result.nextCursor.beforeTime))) throw invalidResponse()
  return result
}

export async function getOperationLogDetail(eventId: string, occurredAt: string, options: RequestOptions = {}): Promise<OperationLogDetail> {
  if (!isId(eventId) || !isInstant(occurredAt)) throw invalid()
  const result = await ddcApi<OperationLogDetail>(
    BASE_PATH + '/' + encodeURIComponent(eventId) + '?' + buildQuery({occurredAt}), options)
  if (!result || result.eventId !== eventId || !isInstant(result.occurredAt)
      || !result.details || typeof result.details !== 'object' || Array.isArray(result.details)
      || typeof result.handlerMethod !== 'string') throw invalidResponse()
  return result
}
