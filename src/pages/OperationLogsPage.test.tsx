import {act, cleanup, fireEvent, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {snapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {beginDdcSession, getDdcRequestContext, setDdcExpectedTenantId} from '../api/client'
import {getOperationLogDetail, pageOperationLogs, type OperationLogDetail, type OperationLogPage, type OperationLogSummary} from '../api/operationLog'
import {gatewayAuth} from '../auth/gatewayAuth'
import type {TianshuAuthorization} from '../auth/AuthContext'
import {authorizationFixture} from '../test/permissionFixture'
import {fixtureT} from '../test/i18nFixture'
import {render} from '@testing-library/react'
import {QueryClientProvider} from '@tanstack/react-query'
import {App as AntdApp} from 'antd'
import {createDdcQueryClient} from '../query/queryClient'
import OperationLogsPage, {operationLogDateWindow} from './OperationLogsPage'
import dayjs from 'dayjs'

const state = vi.hoisted(() => ({authorization: undefined as TianshuAuthorization | undefined, locale: 'zh-CN'}))
vi.unmock('../permissions/access')
vi.mock('../i18n/AdminI18nProvider', async importOriginal => {
  const actual = await importOriginal<typeof import('../i18n/AdminI18nProvider')>()
  const {fixtureT} = await import('../test/i18nFixture')
  return {...actual, usePageMessages: (pageCode: string) => ({t: fixtureT(pageCode, state.locale),
    locale: state.locale, loading: false, error: null, refresh: vi.fn(), messages: {}})}
})

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    authorization: state.authorization, tenantId: state.authorization?.identity.tenantId ?? '',
    sessionGeneration: getDdcRequestContext().sessionGeneration, authorized: !!state.authorization,
  }),
}))

const READ = 'TIANSHU_OPERATION_LOG_READ'
const DETAIL = 'TIANSHU_OPERATION_LOG_DETAIL'
const occurredAt = '2026-11-23T01:02:03.123456Z'
const from = '2026-11-22T02:00:00.111222Z'
const to = '2026-11-23T02:00:00.333444Z'
const eventId = '9007199254740993'
const row: OperationLogSummary = {
  eventId, operationId: 'change-23', occurredAt, sourceService: 'tianshu-admin', moduleCode: 'CONFIG',
  actionCode: 'TIANSHU_CONFIG_PUBLISH', resourceType: 'CONFIG', resourceId: 'config-23',
  actorType: 'USER', actorId: 'user:alice', actorName: null, phase: 'COMMAND', outcome: 'ACCEPTED',
  routePattern: '/api/v1/tianshu/configs/{id}/publish',
}
const detail: OperationLogDetail = {
  ...row, schemaVersion: 1, recordedAt: '2026-11-23T01:02:03.234567Z', bizCode: 'trade',
  namespaceCode: 'default', env: 'test', appCode: 'orders', triggerType: 'HTTP', reasonCode: null,
  httpMethod: 'POST', requestUrl: 'https://tianshu.example/api/v1/tianshu/configs/23/publish',
  handlerMethod: 'example.PublishService#publish(example.Command,java.lang.String)',
  traceId: 'trace-audit', requestId: null, durationMs: 12,
  details: {changeId: 'change-23', targetRevision: '8'},
}
const page = (records = [row], nextCursor: OperationLogPage['nextCursor'] = null): OperationLogPage =>
  ({from, to, records, nextCursor})
const response = (data: unknown, status = 200) => new Response(
  JSON.stringify(status === 200 ? {success: true, code: 10000, status: 'SUCCESS', message: 'success', data, timestamp: 1}
    : {success: false, code: status, status: 'ERROR', message: 'controlled failure', data: null, timestamp: 1}),
  {status, headers: {'Content-Type': 'application/json'}},
)
const authorize = (codes = [READ, DETAIL], tenantId = '1001', configRead = true) => {
  const authorization = authorizationFixture(tenantId)
  const snapshot = {...authorization.snapshot, permissionCodes: [...(configRead ? ['TIANSHU_READ'] : []), ...codes]}
  state.authorization = {...authorization, snapshot, binding: snapshotContext(snapshot, gatewayAuth.context.epoch)}
  setDdcExpectedTenantId(tenantId)
}
const show = () => {
  const client = createDdcQueryClient()
  const element = () => <QueryClientProvider client={client}><AntdApp><MemoryRouter><OperationLogsPage /></MemoryRouter></AntdApp></QueryClientProvider>
  const view = render(element())
  return {...view, rerender: () => view.rerender(element())}
}
const paths = () => vi.mocked(fetch).mock.calls.map(([input]) => new URL(String(input)))
const listCalls = () => paths().filter(url => url.pathname.endsWith('/operation-logs/page'))
const detailCalls = () => paths().filter(url => url.pathname === '/api/v1/tianshu/operation-logs/' + eventId)

beforeEach(() => {
  beginDdcSession()
  state.locale = 'zh-CN'
  authorize()
  vi.stubGlobal('fetch', vi.fn(async input => response(String(input).includes('/page') ? page() : detail)))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); state.authorization = undefined })

describe('operation log read contract', () => {
  it('uses the exact wire cursor, string identity and AbortSignal through the deployed authority', async () => {
    const controller = new AbortController()
    await pageOperationLogs({from, to, beforeTime: occurredAt, beforeId: eventId, actionCode: 'TIANSHU_CONFIG_PUBLISH'}, {signal: controller.signal})
    await getOperationLogDetail(eventId, occurredAt, {signal: controller.signal})
    const [list, record] = paths()
    expect(list.searchParams.get('beforeTime')).toBe(occurredAt)
    expect(list.searchParams.get('beforeId')).toBe(eventId)
    expect(record.pathname).toBe('/api/v1/tianshu/operation-logs/' + eventId)
    expect(record.searchParams.get('occurredAt')).toBe(occurredAt)
    expect(new Headers(vi.mocked(fetch).mock.calls[0][1]?.headers).get('X-Egon-Tianshu-Tenant')).toBe('1001')
    expect(vi.mocked(fetch).mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
  })

  it('requires paired boundaries and refuses a successful response without the declared page shape', async () => {
    await expect(pageOperationLogs({from})).rejects.toMatchObject({status: 400})
    expect(fetch).not.toHaveBeenCalled()
    vi.mocked(fetch).mockResolvedValue(response({records: []}))
    await expect(pageOperationLogs()).rejects.toMatchObject({status: 502})
  })

  it('rejects numeric wire identities before they can lose bigint precision', async () => {
    vi.mocked(fetch).mockResolvedValue(response({...page(), records: [{...row, eventId: 9007199254740992}]}))
    await expect(pageOperationLogs()).rejects.toMatchObject({status: 502})
  })

  it('rejects malformed exact locators before requesting a record', async () => {
    await expect(getOperationLogDetail('9223372036854775808', occurredAt)).rejects.toMatchObject({status: 400})
    await expect(getOperationLogDetail(eventId, '2026-11-23T01:02:03.1234567Z')).rejects.toMatchObject({status: 400})
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('browser-local calendar boundaries', () => {
  it.each([
    ['2026-03-08', '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z', 23],
    ['2026-11-01', '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', 25],
  ])('resolves both local midnights independently for %s', (date, expectedFrom, expectedTo, hours) => {
    const previousZone = process.env.TZ
    process.env.TZ = 'America/New_York'
    try {
      const window = operationLogDateWindow([dayjs(date), dayjs(date)])
      expect(window).toEqual({from: expectedFrom, to: expectedTo})
      expect((Date.parse(window.to) - Date.parse(window.from)) / 3_600_000).toBe(hours)
    } finally {
      if (previousZone === undefined) delete process.env.TZ
      else process.env.TZ = previousZone
    }
  })
})

describe('OperationLogsPage', () => {
  it('keeps the publication relation as text without the existing publication page permission', async () => {
    authorize([READ, DETAIL], '1001', false)
    show()
    fireEvent.click(await screen.findByRole('button', {name: '查看详情'}))
    await screen.findByText(detail.handlerMethod)
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText('change-23').closest('a')).toBeNull()
  })

  it('converts an inclusive local date range across spring DST into a 23-hour UTC window', async () => {
    const previousZone = process.env.TZ
    process.env.TZ = 'America/New_York'
    vi.useFakeTimers({shouldAdvanceTime: true})
    vi.setSystemTime(new Date('2026-03-08T12:00:00Z'))
    const springAt = '2026-03-08T06:30:00.123456Z'
    vi.mocked(fetch).mockImplementation(async input => {
      const url = new URL(String(input))
      if (!url.pathname.endsWith('/page')) return response({...detail, occurredAt: springAt})
      return response(url.searchParams.has('from')
        ? {...page([{...row, occurredAt: springAt}]), from: '2026-03-08T05:00:00.000Z', to: '2026-03-09T04:00:00.000Z'}
        : page())
    })
    try {
      show()
      await screen.findByText('user:alice')
      fireEvent.click(screen.getByPlaceholderText(fixtureT('tianshu.operationLogs')('filter.dateFrom')))
      fireEvent.click((await screen.findAllByTitle('2026-03-08'))[0])
      fireEvent.click((await screen.findAllByTitle('2026-03-08'))[0])
      fireEvent.click(screen.getByRole('button', {name: /查\s*询/}))
      await waitFor(() => expect(listCalls().at(-1)!.searchParams.get('from')).toBe('2026-03-08T05:00:00.000Z'))
      expect(listCalls().at(-1)!.searchParams.get('to')).toBe('2026-03-09T04:00:00.000Z')
      fireEvent.click(await screen.findByRole('button', {name: '查看详情'}))
      await screen.findByText(detail.handlerMethod)
      expect(detailCalls().at(-1)!.searchParams.get('occurredAt')).toBe(springAt)
    } finally {
      vi.useRealTimers()
      if (previousZone === undefined) delete process.env.TZ
      else process.env.TZ = previousZone
    }
  })

  it('retains the server time window and exact cursor while moving between visited pages', async () => {
    vi.mocked(fetch).mockImplementation(async input => {
      const query = new URL(String(input)).searchParams
      return response(query.has('beforeId')
        ? page([{...row, eventId: '9007199254740992', actorId: 'user:bob'}])
        : page([row], {beforeTime: occurredAt, beforeId: eventId}))
    })
    show()
    await screen.findByText('user:alice')
    expect(listCalls()[0].searchParams.has('from')).toBe(false)
    fireEvent.click(screen.getByRole('button', {name: '下一页'}))
    await screen.findByText('user:bob')
    expect(Object.fromEntries(listCalls().at(-1)!.searchParams)).toMatchObject({from, to, beforeTime: occurredAt, beforeId: eventId})
    fireEvent.click(screen.getByRole('button', {name: '上一页'}))
    await screen.findByText('user:alice')
  })

  it('opens an authorized exact detail as plain text and restores focus on close', async () => {
    show()
    const open = await screen.findByRole('button', {name: '查看详情'})
    fireEvent.click(open)
    const drawer = await screen.findByRole('dialog')
    await within(drawer).findByText(detail.handlerMethod)
    expect(within(drawer).getByText(detail.requestUrl!)).toBeInTheDocument()
    expect(within(drawer).getByText(detail.requestUrl!).closest('a')).toBeNull()
    expect(within(drawer).getByText(occurredAt)).toBeInTheDocument()
    expect(within(drawer).getByRole('link', {name: 'change-23'})).toHaveAttribute('href', '/publish-tasks?changeId=change-23')
    expect(detailCalls()[0].searchParams.get('occurredAt')).toBe(occurredAt)
    fireEvent.click(within(drawer).getByRole('button', {name: 'Close'}))
    await waitFor(() => expect(open).toHaveFocus())
  })

  it('uses the compiled English catalog for the same raw event and query window', async () => {
    state.locale = 'en-US'
    show()
    expect(await screen.findByRole('heading', {name: 'Operation logs'})).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', {name: 'View details'}))
    expect(await screen.findByText(detail.handlerMethod)).toBeInTheDocument()
    expect(screen.getByText(occurredAt)).toBeInTheDocument()
  })

  it('requires the audit read grant and prevents a detail request with only list permission', async () => {
    authorize([])
    const view = show()
    expect(await screen.findByText('无权查看操作日志')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
    authorize([READ])
    view.rerender()
    await screen.findByText('user:alice')
    expect(screen.queryByRole('button', {name: '查看详情'})).not.toBeInTheDocument()
    expect(detailCalls()).toHaveLength(0)
  })

  it('distinguishes unavailable storage from an empty page and retries with the same filters', async () => {
    let unavailable = false
    vi.mocked(fetch).mockImplementation(async () => unavailable ? response(null, 503) : response(page([])))
    show()
    await screen.findByText('暂无操作日志')
    fireEvent.change(screen.getByRole('textbox', {name: '操作者 ID'}), {target: {value: 'user:alice'}})
    unavailable = true
    fireEvent.click(screen.getByRole('button', {name: /查\s*询/}))
    await screen.findByText('审计存储暂不可用，筛选条件已保留')
    expect(screen.queryByText('暂无操作日志')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', {name: '操作者 ID'})).toHaveValue('user:alice')
    unavailable = false
    fireEvent.click(screen.getByRole('button', {name: /重\s*试/}))
    await screen.findByText('暂无操作日志')
    expect(listCalls().at(-1)!.searchParams.get('actorId')).toBe('user:alice')
  })

  it.each([[401, '无权查看操作日志'], [403, '无权查看操作日志'], [404, '该操作日志不存在'], [503, '审计存储暂不可用，筛选条件已保留']])(
    'displays the specific %s detail error', async (status, message) => {
      vi.mocked(fetch).mockImplementation(async input => response(String(input).includes('/page') ? page() : null,
        String(input).includes('/page') ? 200 : status))
      show()
      fireEvent.click(await screen.findByRole('button', {name: '查看详情'}))
      expect(await screen.findByText(message)).toBeInTheDocument()
    },
  )

  it('discards old tenant results and clears an open detail when the verified session changes', async () => {
    let resolveOld: (response: Response) => void = () => {}
    vi.mocked(fetch).mockImplementation(input => String(input).includes('/page')
      ? Promise.resolve(response(page()))
      : new Promise<Response>(resolve => { resolveOld = resolve }))
    const view = show()
    fireEvent.click(await screen.findByRole('button', {name: '查看详情'}))
    await waitFor(() => expect(detailCalls()).toHaveLength(1))
    beginDdcSession()
    authorize([READ, DETAIL], '2002')
    vi.mocked(fetch).mockResolvedValue(response(page([{...row, actorId: 'user:new-tenant'}])))
    view.rerender()
    await screen.findByText('user:new-tenant')
    await act(async () => { resolveOld(response(detail)) })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(detail.handlerMethod)).not.toBeInTheDocument()
    expect(screen.queryByText('user:alice')).not.toBeInTheDocument()
  })

  it('drops an old filtered response after a newer query has completed', async () => {
    let resolveOld: (response: Response) => void = () => {}
    vi.mocked(fetch).mockImplementation(input => {
      const actor = new URL(String(input)).searchParams.get('actorId')
      if (actor === 'user:old') return new Promise<Response>(resolve => { resolveOld = resolve })
      return Promise.resolve(response(page([{...row, actorId: actor || 'user:alice'}])))
    })
    show()
    await screen.findByText('user:alice')
    const filter = screen.getByRole('textbox', {name: '操作者 ID'})
    fireEvent.change(filter, {target: {value: 'user:old'}})
    fireEvent.click(screen.getByRole('button', {name: /查\s*询/}))
    await waitFor(() => expect(listCalls().some(url => url.searchParams.get('actorId') === 'user:old')).toBe(true))
    fireEvent.change(filter, {target: {value: 'user:new'}})
    fireEvent.click(screen.getByRole('button', {name: /查\s*询/}))
    await screen.findByText('user:new')
    await act(async () => { resolveOld(response(page([{...row, actorId: 'user:old'}]))) })
    expect(screen.queryByText('user:old')).not.toBeInTheDocument()
  })
})
