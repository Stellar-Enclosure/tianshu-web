import {useQuery} from '@tanstack/react-query'
import {WorkspaceList, useEmbeddedWorkbench} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, DatePicker, Descriptions, Drawer, Grid, Input, InputNumber, Select, Space, Table, Typography} from 'antd'
import type {TableColumnsType} from 'antd'
import type {Dayjs} from 'dayjs'
import {Link} from 'react-router-dom'
import {useRef, useState} from 'react'
import {DdcApiError} from '../api/client'
import {
  getOperationLogDetail, operationLogOutcomes, pageOperationLogs,
  type OperationLogDetail, type OperationLogPageQuery, type OperationLogSummary,
} from '../api/operationLog'
import {useAuth} from '../auth/AuthContext'
import AdminPageHeader from '../components/page/AdminPageHeader'
import {AdminPageState} from '../components/page/AdminPageState'
import {usePageMessages} from '../i18n/AdminI18nProvider'
import {formatTime} from '../lib/query'
import {useDdcPermission} from '../permissions/access'

const textFilters = [
  ['actionCode', 96], ['actorId', 512], ['resourceType', 64], ['resourceId', 128],
  ['bizCode', 128], ['namespaceCode', 128], ['env', 32], ['appCode', 128],
] as const

// A browser-local calendar day can span 23 or 25 hours. Resolve both local
// midnights independently and keep server-provided exact locators as strings.
export function operationLogDateWindow(dates: readonly [Dayjs | null, Dayjs | null]) {
  const [first, last] = dates
  if (!first || !last) throw new DdcApiError(400, 'TIANSHU_INVALID_REQUEST', 'TIANSHU_INVALID_REQUEST')
  return {
    from: new Date(first.year(), first.month(), first.date()).toISOString(),
    to: new Date(last.year(), last.month(), last.date() + 1).toISOString(),
  }
}

export default function OperationLogsPage() {
  const {t} = usePageMessages('tianshu.operationLogs')
  const {authorization, tenantId, sessionGeneration} = useAuth()
  const allowed = useDdcPermission('tianshu.page.operationLogs')
  const detailAllowed = useDdcPermission('tianshu.button.OperationLogsPage.detail')
  const publishAllowed = useDdcPermission('tianshu.page.publishTasks')
  const identity = JSON.stringify([tenantId, sessionGeneration, authorization?.binding,
    authorization?.snapshot.permissionCodes])
  if (!allowed) return <Alert type="warning" title={t('error.denied')} />
  return <OperationLogSession key={identity} identity={identity} detailAllowed={detailAllowed} publishAllowed={publishAllowed} />
}

function OperationLogSession({identity, detailAllowed, publishAllowed}: {identity: string; detailAllowed: boolean; publishAllowed: boolean}) {
  const {t, locale} = usePageMessages('tianshu.operationLogs')
  const {embedded, active} = useEmbeddedWorkbench()
  const [draft, setDraft] = useState<OperationLogPageQuery>({limit: 50})
  const [dates, setDates] = useState<[Dayjs | null, Dayjs | null] | null>(null)
  const [pages, setPages] = useState<OperationLogPageQuery[]>([{limit: 50}])
  const [pageIndex, setPageIndex] = useState(0)
  const [selected, setSelected] = useState<OperationLogSummary | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const query = pages[pageIndex]
  const screens = Grid.useBreakpoint()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  const list = useQuery({
    queryKey: ['tianshu', 'operation-logs', identity, query],
    queryFn: ({signal}) => pageOperationLogs(query, {signal}),
    enabled: active,
    staleTime: 0,
  })
  const detail = useQuery({
    queryKey: ['tianshu', 'operation-log-detail', identity, selected?.eventId, selected?.occurredAt],
    queryFn: ({signal}) => getOperationLogDetail(selected!.eventId, selected!.occurredAt, {signal}),
    enabled: active && detailAllowed && selected !== null,
    staleTime: 0,
  })
  const errorMessage = (error: unknown) => {
    if (error instanceof DdcApiError) {
      if (error.status === 401 || error.status === 403) return t('error.denied')
      if (error.status === 404) return t('error.notFound')
      if (error.status === 503 || error.status === 0) return t('error.unavailable')
      if (error.status === 400) return t('error.invalid')
    }
    return t('error.generic')
  }
  const localizedError = (error: unknown) => error ? new Error(errorMessage(error)) : null
  const applyFilters = () => {
    const filtered = Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined && String(value).trim() !== ''))
    setPages([filtered])
    setPageIndex(0)
    setSelected(null)
  }
  const reset = () => {
    setDraft({limit: 50})
    setDates(null)
    setPages([{limit: 50}])
    setPageIndex(0)
    setSelected(null)
  }
  const next = () => {
    if (!list.data?.nextCursor) return
    const current = {...query, from: list.data.from, to: list.data.to}
    setPages([...pages.slice(0, pageIndex), current, {...current, ...list.data.nextCursor}])
    setPageIndex(pageIndex + 1)
    setSelected(null)
  }
  const text = (value: string | number | null | undefined, copy = false) =>
    <Typography.Text style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}
      copyable={copy && value != null ? {text: String(value), tooltips: [t('detail.copy'), t('detail.copy')]} : undefined}>
      {value == null ? '—' : String(value)}
    </Typography.Text>
  const detailItems = (value: OperationLogDetail) => [
    {key: 'eventId', label: t('detail.eventId'), children: text(value.eventId, true)},
    {key: 'operationId', label: t('detail.operationId'), children:
      publishAllowed && value.resourceType === 'CONFIG' && typeof value.details.changeId === 'string'
        ? <Link to={'/publish-tasks?changeId=' + encodeURIComponent(value.details.changeId)}>{value.operationId}</Link>
        : text(value.operationId, true)},
    {key: 'schemaVersion', label: t('detail.schemaVersion'), children: text(value.schemaVersion)},
    {key: 'moduleCode', label: t('detail.moduleCode'), children: text(value.moduleCode)},
    {key: 'source', label: t('table.source'), children: text(value.sourceService)},
    {key: 'occurredAt', label: t('table.occurredAt'), children: text(value.occurredAt)},
    {key: 'recordedAt', label: t('detail.recordedAt'), children: text(value.recordedAt)},
    {key: 'action', label: t('table.action'), children: text(value.actionCode)},
    {key: 'resource', label: t('table.resource'), children: text([value.resourceType, value.resourceId].filter(Boolean).join(' / '))},
    {key: 'actorType', label: t('detail.actorType'), children: text(value.actorType)},
    {key: 'actor', label: t('table.actor'), children: text(value.actorId)},
    {key: 'actorName', label: t('detail.actorName'), children: text(value.actorName)},
    {key: 'phase', label: t('table.phase'), children: t('phase.' + value.phase)},
    {key: 'outcome', label: t('table.outcome'), children: t('outcome.' + value.outcome)},
    {key: 'triggerType', label: t('detail.triggerType'), children: text(value.triggerType)},
    {key: 'httpMethod', label: t('detail.httpMethod'), children: text(value.httpMethod)},
    {key: 'requestUrl', label: t('detail.requestUrl'), children: text(value.requestUrl, true)},
    {key: 'routePattern', label: t('detail.routePattern'), children: text(value.routePattern)},
    {key: 'handlerMethod', label: t('detail.handlerMethod'), children: text(value.handlerMethod, true)},
    {key: 'reasonCode', label: t('detail.reasonCode'), children: text(value.reasonCode)},
    {key: 'durationMs', label: t('detail.durationMs'), children: text(value.durationMs)},
    {key: 'traceId', label: t('detail.traceId'), children: text(value.traceId, true)},
    {key: 'requestId', label: t('detail.requestId'), children: text(value.requestId)},
    ...(['bizCode', 'namespaceCode', 'env', 'appCode'] as const).map(key =>
      ({key, label: t('filter.' + key), children: text(value[key])})),
    {key: 'details', label: t('detail.details'), children:
      <pre style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0}}>{JSON.stringify(value.details, null, 2)}</pre>},
  ]
  const columns: TableColumnsType<OperationLogSummary> = [
    {key: 'occurredAt', title: t('table.occurredAt'), render: (_, row) =>
      <span title={row.occurredAt}>{formatTime(row.occurredAt, locale, timeZone)}</span>},
    {key: 'actor', title: t('table.actor'), render: (_, row) => text(row.actorName || row.actorId)},
    {dataIndex: 'actionCode', key: 'action', title: t('table.action')},
    {key: 'resource', title: t('table.resource'), render: (_, row) => text([row.resourceType, row.resourceId].filter(Boolean).join(' / '))},
    {dataIndex: 'sourceService', key: 'source', title: t('table.source')},
    {key: 'phase', title: t('table.phase'), render: (_, row) => t('phase.' + row.phase)},
    {key: 'outcome', title: t('table.outcome'), render: (_, row) => t('outcome.' + row.outcome)},
    ...(detailAllowed ? [{
      key: 'details', title: t('common.actions'),
      render: (_: unknown, row: OperationLogSummary) =>
        <Button size="small" onClick={event => { trigger.current = event.currentTarget; event.currentTarget.focus(); setSelected(row) }}>
          {t('detail.open')}
        </Button>,
    }] : []),
  ]

  return <div>
    {!embedded && <AdminPageHeader title={t('title')} description={t('time.zone', {timeZone})} />}
    <WorkspaceList ariaLabel={t('title')}
      filters={<form onSubmit={event => { event.preventDefault(); applyFilters() }}>
        <Space wrap>
          <DatePicker.RangePicker value={dates} format="YYYY-MM-DD"
            placeholder={[t('filter.dateFrom'), t('filter.dateTo')]}
            onChange={value => {
              setDates(value)
              setDraft({...draft, ...(value ? operationLogDateWindow(value) : {from: undefined, to: undefined})})
            }} />
          {textFilters.map(([key, max]) => <Input key={key} aria-label={t('filter.' + key)}
            style={{width: 230}} maxLength={max} placeholder={t('filter.' + key)}
            value={draft[key] ?? ''} onChange={event => setDraft({...draft, [key]: event.target.value})} />)}
          <Select aria-label={t('filter.outcome')} placeholder={t('filter.outcome')} allowClear style={{width: 150}}
            value={draft.outcome} onChange={outcome => setDraft({...draft, outcome})}
            options={operationLogOutcomes.map(value => ({value, label: t('outcome.' + value)}))} />
          <InputNumber aria-label={t('filter.limit')} min={1} max={100} value={draft.limit}
            onChange={limit => setDraft({...draft, limit: limit ?? undefined})} />
          <Button htmlType="submit" type="primary" aria-label={t('filter.apply')}>{t('filter.apply')}</Button>
          <Button onClick={reset} aria-label={t('filter.reset')}>{t('filter.reset')}</Button>
        </Space>
      </form>}
      pageState={{loading: false, error: undefined, empty: false}}
      table={<AdminPageState loading={list.isPending} error={localizedError(list.error)}
        empty={!list.data?.records.length} emptyDescription={t('empty')} onRetry={() => { void list.refetch() }}>
        <Table<OperationLogSummary> size="small" rowKey="eventId" columns={columns}
          dataSource={list.data?.records ?? []} pagination={false} scroll={{x: 'max-content'}} loading={list.isFetching} />
      </AdminPageState>}
      footer={<Space>
        <Button disabled={pageIndex === 0 || list.isFetching} onClick={() => {setPageIndex(pageIndex - 1); setSelected(null)}}>
          {t('pagination.previous')}
        </Button>
        <Button disabled={!list.data?.nextCursor || list.isFetching || !!list.error} onClick={next}>{t('pagination.next')}</Button>
        {list.data && <Typography.Text type="secondary">{list.data.from + ' / ' + list.data.to}</Typography.Text>}
      </Space>} />
    <Drawer open={selected !== null && detailAllowed} title={t('detail.title')} size={screens.md ? 720 : '100%'}
      destroyOnHidden onClose={() => setSelected(null)} afterOpenChange={open => {if (!open) trigger.current?.focus()}}>
      <AdminPageState loading={detail.isPending} error={localizedError(detail.error)} empty={false}
        onRetry={() => { void detail.refetch() }}>
        {detail.data && <Descriptions column={1} size="small" bordered items={detailItems(detail.data)} />}
      </AdminPageState>
    </Drawer>
  </div>
}
