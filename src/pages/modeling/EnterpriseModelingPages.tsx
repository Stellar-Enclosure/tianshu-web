import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusOutlined, SyncOutlined } from '@ant-design/icons'
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  message,
} from 'antd'
import {
  DEFAULT_WORKSPACE_PAGE_SIZE,
  DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
  WorkspaceEllipsisText,
  WorkspaceList,
  WorkspaceSearchField,
  WorkspaceTable,
  type WorkspaceTableColumn,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useAuth } from '../../auth/AuthContext'
import { useModelingActions } from '../../permissions/access'
import type { modelingPermissions } from '../../permissions/tianquan'
import { usePageMessages } from '../../i18n/AdminI18nProvider'
import {
  modelingRequest,
  type AdminRegionItem,
  type CurrencyItem,
  type ExchangeRateItem,
  type IndustryItem,
  type ModelingPageData,
  type ModelingScope,
  type OrgFunctionTypeItem,
  type SyncBaselineResult,
  type TaxIdTypeItem,
} from '../../api/modeling'

function formatLocalTime(iso?: string | null): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function EllipsisCell({ value, mono }: { value?: string | null; mono?: boolean }) {
  return <WorkspaceEllipsisText value={value?.trim() || undefined} mono={mono} />
}

function ModelingScaffold<T extends { id: number }>({
  moduleKey,
  scope,
  onScopeChange,
  showScopeSwitch,
  filters,
  onCreate,
  columns,
  data,
  loading,
  pageNo,
  pageSize,
  onPageChange,
  onSynced,
}: {
  moduleKey: keyof typeof modelingPermissions
  scope: ModelingScope
  onScopeChange: (next: ModelingScope) => void
  showScopeSwitch: boolean
  filters: ReactNode
  onCreate: () => void
  columns: readonly WorkspaceTableColumn<T>[]
  data?: ModelingPageData<T>
  loading: boolean
  pageNo: number
  pageSize: number
  onPageChange: (nextPage: number, nextSize: number) => void
  onSynced: () => void
}) {
  const { canCreate, canSync } = useModelingActions(moduleKey)
  const { t } = usePageMessages('tianshu.modeling')
  const [msg, ctxHolder] = message.useMessage()

  const syncMut = useMutation({
    mutationFn: () =>
      modelingRequest<SyncBaselineResult>('/sync-from-baseline', {
        method: 'POST',
        query: { module: moduleKey },
      }),
    onSuccess: (res) => {
      if (res.totalSynced > 0) {
        msg.success(t('msg.synced', { count: res.totalSynced }))
      } else {
        msg.info(t('msg.syncedNone'))
      }
      onSynced()
    },
    onError: (err: Error) => msg.error(err.message),
  })

  const total = data?.page.total ?? 0

  return (
    <div className="tianshu-list-page">
      {ctxHolder}
      <WorkspaceList
        preserveTableOnEmpty
        pageState={{ loading: false, empty: false, error: null }}
        filters={
          <Space wrap align="center">
            {showScopeSwitch && (
              <Segmented<ModelingScope>
                value={scope}
                onChange={onScopeChange}
                options={[
                  { value: 'TENANT', label: t('scope.tenant') },
                  { value: 'PLATFORM', label: t('scope.platform') },
                ]}
              />
            )}
            {filters}
          </Space>
        }
        actions={
          <Space>
            {scope === 'TENANT' && (
              <Button disabled={!canSync} icon={<SyncOutlined />} loading={syncMut.isPending} onClick={() => { if (canSync) syncMut.mutate() }}>
                {t('action.syncBaseline')}
              </Button>
            )}
            <Button type="primary" disabled={!canCreate} icon={<PlusOutlined />} onClick={onCreate}>
              {t('action.create')}
            </Button>
          </Space>
        }
        table={
          <WorkspaceTable<T>
            rowKey="id"
            loading={loading}
            dataSource={data?.records ?? []}
            columns={columns}
            locale={{ emptyText: t('common.empty') }}
          />
        }
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          total,
          showSizeChanger: true,
          showQuickJumper: true,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: onPageChange,
        }}
        footer={t('pager.total', { total })}
      />
    </div>
  )
}

function useCountries(scope: ModelingScope) {
  return useQuery({
    queryKey: ['ts', 'modeling', 'countries', scope],
    queryFn: () => modelingRequest<AdminRegionItem[]>('/admin-regions/countries', { query: { scope } }),
  })
}

// ============================================================================
// 1. 币种管理 (/modeling/currencies)
// ============================================================================
export function CurrenciesPage() {
  const { superAdmin } = useAuth()
  const { canCreate, canEdit, canDelete } = useModelingActions('currencies')
  const { t } = usePageMessages('tianshu.modeling')
  const qc = useQueryClient()
  const [msg, ctxHolder] = message.useMessage()
  const [scope, setScope] = useState<ModelingScope>('TENANT')
  const [filters, setFilters] = useState({ code: '', name: '', status: '' })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CurrencyItem | null>(null)
  const [form] = Form.useForm()

  const listQ = useQuery({
    queryKey: ['ts', 'modeling', 'currencies', scope, filters, pageNo, pageSize],
    queryFn: () =>
      modelingRequest<ModelingPageData<CurrencyItem>>('/currencies/page', {
        query: { scope, ...filters, pageNo, pageSize },
      }),
  })

  const saveMut = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      editing
        ? modelingRequest(`/currencies/${editing.id}`, { method: 'PUT', query: { scope }, body: v })
        : modelingRequest('/currencies', { method: 'POST', query: { scope }, body: v }),
    onSuccess: () => {
      msg.success(t('msg.saved'))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'currencies'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: number) => modelingRequest(`/currencies/${id}`, { method: 'DELETE', query: { scope } }),
    onSuccess: () => {
      msg.success(t('msg.deleted'))
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'currencies'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const statusOptions = [
    { value: 'ACTIVE', label: t('status.active') },
    { value: 'DISABLED', label: t('status.disabled') },
  ]

  const columns: readonly WorkspaceTableColumn<CurrencyItem>[] = [
    { title: t('col.code'), dataIndex: 'code', width: 100, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.name'), dataIndex: 'name', width: 140, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.nameEn'), dataIndex: 'nameEn', width: 170, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.symbol'), dataIndex: 'symbol', width: 90, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.decimalPlaces'), dataIndex: 'decimalPlaces', width: 95, fieldType: 'number' },
    {
      title: t('col.isBase'),
      dataIndex: 'isBase',
      width: 90,
      fieldType: 'enum',
      filterOptions: [
        { label: t('tag.yes'), value: true },
        { label: t('tag.no'), value: false },
      ],
      render: (v: boolean) => <Tag color={v ? 'blue' : 'default'}>{v ? t('tag.yes') : t('tag.no')}</Tag>,
    },
    {
      title: t('col.source'),
      dataIndex: 'isPreset',
      width: 95,
      fieldType: 'enum',
      filterOptions: [
        { label: t('source.preset'), value: true },
        { label: t('source.custom'), value: false },
      ],
      render: (v: boolean) => <Tag color={v ? 'cyan' : 'purple'}>{v ? t('source.preset') : t('source.custom')}</Tag>,
    },
    {
      title: t('col.status'),
      dataIndex: 'status',
      width: 95,
      fieldType: 'enum',
      filterOptions: statusOptions,
      render: (v: string) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v === 'ACTIVE' ? t('status.active') : t('status.disabled')}</Tag>,
    },
    { title: t('col.note'), dataIndex: 'note', width: 200, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.updatedAt'), dataIndex: 'updatedAt', width: 170, fieldType: 'datetime', render: (v?: string | null) => <EllipsisCell value={formatLocalTime(v)} mono /> },
    {
      title: t('col.actions'),
      key: 'actions',
      isAction: true,
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!canEdit} onClick={() => { if (!canEdit) return; setEditing(r); form.setFieldsValue(r); setOpen(true) }}>
            {t('action.edit')}
          </Button>
          <Popconfirm disabled={!canDelete} title={t('confirm.delete')} onConfirm={() => { if (canDelete) delMut.mutate(r.id) }}>
            <Button type="link" danger size="small" disabled={!canDelete}>{t('action.delete')}</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      {ctxHolder}
      <ModelingScaffold
        moduleKey="currencies"
        scope={scope}
        onScopeChange={(s) => { setScope(s); setPageNo(1) }}
        showScopeSwitch={Boolean(superAdmin)}
        filters={
          <>
            <WorkspaceSearchField label={t('filter.code')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.code')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 130 }}
                value={filters.code}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, code: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.name')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.name')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 150 }}
                value={filters.name}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, name: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.statusLabel')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.statusLabel')}
                placeholder={t('filter.status')}
                style={{ width: 120 }}
                value={filters.status || undefined}
                allowClear
                options={statusOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, status: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <Button onClick={() => { setFilters({ code: '', name: '', status: '' }); setPageNo(1) }}>
              {t('action.reset')}
            </Button>
          </>
        }
        onCreate={() => {
          if (!canCreate) return
          setEditing(null)
          form.resetFields()
          form.setFieldsValue({ decimalPlaces: 2, isBase: false, sortOrder: 100, status: 'ACTIVE' })
          setOpen(true)
        }}
        columns={columns}
        data={listQ.data}
        loading={listQ.isPending}
        pageNo={pageNo}
        pageSize={pageSize}
        onPageChange={(p, s) => { setPageNo(s === pageSize ? p : 1); setPageSize(s) }}
        onSynced={() => void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'currencies'] })}
      />
      <Modal
        title={editing ? t('modal.currency.edit') : t('modal.currency.create')}
        open={open && (editing ? canEdit : canCreate)}
        width={600}
        onCancel={() => setOpen(false)}
        onOk={() => { if (editing ? canEdit : canCreate) void form.submit() }}
        confirmLoading={saveMut.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => { if (editing ? canEdit : canCreate) saveMut.mutate(v) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
            <Form.Item name="code" label={t('col.code')} rules={[{ required: true }]}>
              <Input maxLength={16} />
            </Form.Item>
            <Form.Item name="name" label={t('col.name')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="nameEn" label={t('col.nameEn')}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="symbol" label={t('col.symbol')}>
              <Input maxLength={16} />
            </Form.Item>
            <Form.Item name="decimalPlaces" label={t('col.decimalPlaces')}>
              <InputNumber min={0} max={6} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="sortOrder" label={t('col.sortOrder')}>
              <InputNumber min={0} max={9999} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="isBase" label={t('col.isBase')} valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="status" label={t('col.status')}>
              <Select options={statusOptions} />
            </Form.Item>
          </div>
          <Form.Item name="note" label={t('col.note')}>
            <Input maxLength={255} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}

// ============================================================================
// 2. 汇率管理 (/modeling/exchange-rates)
// ============================================================================
export function ExchangeRatesPage() {
  const { superAdmin } = useAuth()
  const { canCreate, canEdit, canDelete } = useModelingActions('exchange-rates')
  const { t } = usePageMessages('tianshu.modeling')
  const qc = useQueryClient()
  const [msg, ctxHolder] = message.useMessage()
  const [scope, setScope] = useState<ModelingScope>('TENANT')
  const [filters, setFilters] = useState({ countryCode: '', rateType: '', sourceCurrency: '', targetCurrency: '', status: '' })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ExchangeRateItem | null>(null)
  const [form] = Form.useForm()

  const countriesQ = useCountries(scope)
  const currenciesQ = useQuery({
    queryKey: ['ts', 'modeling', 'currencies-all', scope],
    queryFn: () => modelingRequest<CurrencyItem[]>('/currencies', { query: { scope, status: 'ACTIVE' } }),
  })
  const listQ = useQuery({
    queryKey: ['ts', 'modeling', 'exchange-rates', scope, filters, pageNo, pageSize],
    queryFn: () =>
      modelingRequest<ModelingPageData<ExchangeRateItem>>('/exchange-rates/page', {
        query: { scope, ...filters, pageNo, pageSize },
      }),
  })

  const saveMut = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      editing
        ? modelingRequest(`/exchange-rates/${editing.id}`, { method: 'PUT', query: { scope }, body: v })
        : modelingRequest('/exchange-rates', { method: 'POST', query: { scope }, body: v }),
    onSuccess: () => {
      msg.success(t('msg.saved'))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'exchange-rates'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: number) => modelingRequest(`/exchange-rates/${id}`, { method: 'DELETE', query: { scope } }),
    onSuccess: () => {
      msg.success(t('msg.deleted'))
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'exchange-rates'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const countryOptions = useMemo(
    () => [
      { value: 'GLOBAL', label: t('country.GLOBAL') },
      ...(countriesQ.data ?? []).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    ],
    [countriesQ.data, t],
  )
  const currencyOptions = useMemo(
    () => (currenciesQ.data ?? []).map((c) => ({ value: c.code, label: `${c.code} - ${c.name}` })),
    [currenciesQ.data],
  )
  const rateTypeOptions = [
    { value: 'ACCOUNTING', label: t('rateType.ACCOUNTING') },
    { value: 'SPOT', label: t('rateType.SPOT') },
    { value: 'BUDGET', label: t('rateType.BUDGET') },
    { value: 'CLOSING', label: t('rateType.CLOSING') },
  ]
  const statusOptions = [
    { value: 'ACTIVE', label: t('status.active') },
    { value: 'DISABLED', label: t('status.disabled') },
  ]

  const columns: readonly WorkspaceTableColumn<ExchangeRateItem>[] = [
    { title: t('col.countryCode'), dataIndex: 'countryCode', width: 110, fieldType: 'enum', render: (v: string) => <Tag color="geekblue">{v}</Tag> },
    { title: t('col.rateType'), dataIndex: 'rateType', width: 115, fieldType: 'enum', filterOptions: rateTypeOptions, render: (v: string) => <Tag>{rateTypeOptions.find((x) => x.value === v)?.label ?? v}</Tag> },
    { title: t('col.sourceCurrency'), dataIndex: 'sourceCurrency', width: 95, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.targetCurrency'), dataIndex: 'targetCurrency', width: 95, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.rate'), dataIndex: 'rate', width: 130, fieldType: 'number', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.effectiveDate'), dataIndex: 'effectiveDate', width: 120, fieldType: 'datetime', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.expireDate'), dataIndex: 'expireDate', width: 120, fieldType: 'datetime', render: (v: string) => <EllipsisCell value={v} mono /> },
    {
      title: t('col.status'),
      dataIndex: 'status',
      width: 95,
      fieldType: 'enum',
      filterOptions: statusOptions,
      render: (v: string) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v === 'ACTIVE' ? t('status.active') : t('status.disabled')}</Tag>,
    },
    { title: t('col.note'), dataIndex: 'note', width: 200, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.updatedAt'), dataIndex: 'updatedAt', width: 170, fieldType: 'datetime', render: (v?: string | null) => <EllipsisCell value={formatLocalTime(v)} mono /> },
    {
      title: t('col.actions'),
      key: 'actions',
      isAction: true,
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!canEdit} onClick={() => { if (!canEdit) return; setEditing(r); form.setFieldsValue(r); setOpen(true) }}>
            {t('action.edit')}
          </Button>
          <Popconfirm disabled={!canDelete} title={t('confirm.delete')} onConfirm={() => { if (canDelete) delMut.mutate(r.id) }}>
            <Button type="link" danger size="small" disabled={!canDelete}>{t('action.delete')}</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      {ctxHolder}
      <ModelingScaffold
        moduleKey="exchange-rates"
        scope={scope}
        onScopeChange={(s) => { setScope(s); setPageNo(1) }}
        showScopeSwitch={Boolean(superAdmin)}
        filters={
          <>
            <WorkspaceSearchField label={t('filter.country')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.country')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 160 }}
                value={filters.countryCode || undefined}
                allowClear
                options={countryOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, countryCode: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.rateType')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.rateType')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 130 }}
                value={filters.rateType || undefined}
                allowClear
                options={rateTypeOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, rateType: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.sourceCurrency')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.sourceCurrency')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 135 }}
                value={filters.sourceCurrency || undefined}
                allowClear
                options={currencyOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, sourceCurrency: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.targetCurrency')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.targetCurrency')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 135 }}
                value={filters.targetCurrency || undefined}
                allowClear
                options={currencyOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, targetCurrency: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <Button onClick={() => { setFilters({ countryCode: '', rateType: '', sourceCurrency: '', targetCurrency: '', status: '' }); setPageNo(1) }}>
              {t('action.reset')}
            </Button>
          </>
        }
        onCreate={() => {
          if (!canCreate) return
          setEditing(null)
          form.resetFields()
          form.setFieldsValue({ countryCode: 'CN', rateType: 'ACCOUNTING', effectiveDate: new Date().toISOString().slice(0, 10), status: 'ACTIVE' })
          setOpen(true)
        }}
        columns={columns}
        data={listQ.data}
        loading={listQ.isPending}
        pageNo={pageNo}
        pageSize={pageSize}
        onPageChange={(p, s) => { setPageNo(s === pageSize ? p : 1); setPageSize(s) }}
        onSynced={() => void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'exchange-rates'] })}
      />
      <Modal
        title={editing ? t('modal.exchangeRate.edit') : t('modal.exchangeRate.create')}
        open={open && (editing ? canEdit : canCreate)}
        width={620}
        onCancel={() => setOpen(false)}
        onOk={() => { if (editing ? canEdit : canCreate) void form.submit() }}
        confirmLoading={saveMut.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => { if (editing ? canEdit : canCreate) saveMut.mutate(v) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
            <Form.Item name="countryCode" label={t('col.countryCode')} rules={[{ required: true }]}>
              <Select options={countryOptions} showSearch />
            </Form.Item>
            <Form.Item name="rateType" label={t('col.rateType')} rules={[{ required: true }]}>
              <Select options={rateTypeOptions} />
            </Form.Item>
            <Form.Item name="sourceCurrency" label={t('col.sourceCurrency')} rules={[{ required: true }]}>
              <Select options={currencyOptions} showSearch />
            </Form.Item>
            <Form.Item name="targetCurrency" label={t('col.targetCurrency')} rules={[{ required: true }]}>
              <Select options={currencyOptions} showSearch />
            </Form.Item>
            <Form.Item name="rate" label={t('col.rate')} rules={[{ required: true }]}>
              <InputNumber min={0.000001} step={0.0001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="status" label={t('col.status')}>
              <Select options={statusOptions} />
            </Form.Item>
            <Form.Item name="effectiveDate" label={t('col.effectiveDate')} rules={[{ required: true }]}>
              <Input maxLength={32} />
            </Form.Item>
            <Form.Item name="expireDate" label={t('col.expireDate')}>
              <Input maxLength={32} />
            </Form.Item>
          </div>
          <Form.Item name="note" label={t('col.note')}>
            <Input maxLength={255} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}

// ============================================================================
// 3. 职能类型 (/modeling/function-types)
// ============================================================================
export function FunctionTypesPage() {
  const { superAdmin } = useAuth()
  const { canCreate, canEdit, canDelete } = useModelingActions('function-types')
  const { t } = usePageMessages('tianshu.modeling')
  const qc = useQueryClient()
  const [msg, ctxHolder] = message.useMessage()
  const [scope, setScope] = useState<ModelingScope>('TENANT')
  const [filters, setFilters] = useState({ countryCode: '', code: '', name: '', status: '' })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<OrgFunctionTypeItem | null>(null)
  const [form] = Form.useForm()

  const countriesQ = useCountries(scope)
  const listQ = useQuery({
    queryKey: ['ts', 'modeling', 'function-types', scope, filters, pageNo, pageSize],
    queryFn: () =>
      modelingRequest<ModelingPageData<OrgFunctionTypeItem>>('/function-types/page', {
        query: { scope, ...filters, pageNo, pageSize },
      }),
  })

  const saveMut = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      editing
        ? modelingRequest(`/function-types/${editing.id}`, { method: 'PUT', query: { scope }, body: v })
        : modelingRequest('/function-types', { method: 'POST', query: { scope }, body: v }),
    onSuccess: () => {
      msg.success(t('msg.saved'))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'function-types'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: number) => modelingRequest(`/function-types/${id}`, { method: 'DELETE', query: { scope } }),
    onSuccess: () => {
      msg.success(t('msg.deleted'))
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'function-types'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const countryOptions = useMemo(
    () => [
      { value: 'GLOBAL', label: t('country.GLOBAL') },
      ...(countriesQ.data ?? []).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    ],
    [countriesQ.data, t],
  )
  const statusOptions = [
    { value: 'ACTIVE', label: t('status.active') },
    { value: 'DISABLED', label: t('status.disabled') },
  ]

  const columns: readonly WorkspaceTableColumn<OrgFunctionTypeItem>[] = [
    { title: t('col.countryCode'), dataIndex: 'countryCode', width: 110, fieldType: 'enum', render: (v: string) => <Tag color="geekblue">{v}</Tag> },
    { title: t('col.code'), dataIndex: 'code', width: 150, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.name'), dataIndex: 'name', width: 150, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.description'), dataIndex: 'description', width: 280, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.sortOrder'), dataIndex: 'sortOrder', width: 85, fieldType: 'number' },
    {
      title: t('col.source'),
      dataIndex: 'isPreset',
      width: 95,
      fieldType: 'enum',
      filterOptions: [
        { label: t('source.preset'), value: true },
        { label: t('source.custom'), value: false },
      ],
      render: (v: boolean) => <Tag color={v ? 'cyan' : 'purple'}>{v ? t('source.preset') : t('source.custom')}</Tag>,
    },
    {
      title: t('col.status'),
      dataIndex: 'status',
      width: 95,
      fieldType: 'enum',
      filterOptions: statusOptions,
      render: (v: string) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v === 'ACTIVE' ? t('status.active') : t('status.disabled')}</Tag>,
    },
    { title: t('col.updatedAt'), dataIndex: 'updatedAt', width: 170, fieldType: 'datetime', render: (v?: string | null) => <EllipsisCell value={formatLocalTime(v)} mono /> },
    {
      title: t('col.actions'),
      key: 'actions',
      isAction: true,
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!canEdit} onClick={() => { if (!canEdit) return; setEditing(r); form.setFieldsValue(r); setOpen(true) }}>
            {t('action.edit')}
          </Button>
          <Popconfirm disabled={!canDelete} title={t('confirm.delete')} onConfirm={() => { if (canDelete) delMut.mutate(r.id) }}>
            <Button type="link" danger size="small" disabled={!canDelete}>{t('action.delete')}</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      {ctxHolder}
      <ModelingScaffold
        moduleKey="function-types"
        scope={scope}
        onScopeChange={(s) => { setScope(s); setPageNo(1) }}
        showScopeSwitch={Boolean(superAdmin)}
        filters={
          <>
            <WorkspaceSearchField label={t('filter.country')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.country')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 160 }}
                value={filters.countryCode || undefined}
                allowClear
                options={countryOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, countryCode: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.code')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.code')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 140 }}
                value={filters.code}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, code: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.name')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.name')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 150 }}
                value={filters.name}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, name: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <Button onClick={() => { setFilters({ countryCode: '', code: '', name: '', status: '' }); setPageNo(1) }}>
              {t('action.reset')}
            </Button>
          </>
        }
        onCreate={() => {
          if (!canCreate) return
          setEditing(null)
          form.resetFields()
          form.setFieldsValue({ countryCode: 'GLOBAL', sortOrder: 120, status: 'ACTIVE' })
          setOpen(true)
        }}
        columns={columns}
        data={listQ.data}
        loading={listQ.isPending}
        pageNo={pageNo}
        pageSize={pageSize}
        onPageChange={(p, s) => { setPageNo(s === pageSize ? p : 1); setPageSize(s) }}
        onSynced={() => void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'function-types'] })}
      />
      <Modal
        title={editing ? t('modal.functionType.edit') : t('modal.functionType.create')}
        open={open && (editing ? canEdit : canCreate)}
        width={580}
        onCancel={() => setOpen(false)}
        onOk={() => { if (editing ? canEdit : canCreate) void form.submit() }}
        confirmLoading={saveMut.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => { if (editing ? canEdit : canCreate) saveMut.mutate(v) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
            <Form.Item name="countryCode" label={t('col.countryCode')} rules={[{ required: true }]}>
              <Select options={countryOptions} showSearch />
            </Form.Item>
            <Form.Item name="code" label={t('col.code')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="name" label={t('col.name')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="sortOrder" label={t('col.sortOrder')}>
              <InputNumber min={0} max={9999} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="status" label={t('col.status')}>
              <Select options={statusOptions} />
            </Form.Item>
          </div>
          <Form.Item name="description" label={t('col.description')}>
            <Input maxLength={255} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}

// ============================================================================
// 4. 行政区划 (/modeling/admin-regions)
// ============================================================================
export function AdminRegionsPage() {
  const { superAdmin } = useAuth()
  const { canCreate, canEdit, canDelete } = useModelingActions('admin-regions')
  const { t } = usePageMessages('tianshu.modeling')
  const qc = useQueryClient()
  const [msg, ctxHolder] = message.useMessage()
  const [scope, setScope] = useState<ModelingScope>('TENANT')
  const [filters, setFilters] = useState<{ countryCode: string; levelNo?: number; code: string; name: string; status: string }>({
    countryCode: '',
    code: '',
    name: '',
    status: '',
  })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<AdminRegionItem | null>(null)
  const [form] = Form.useForm()

  const countriesQ = useCountries(scope)
  const allRegionsQ = useQuery({
    queryKey: ['ts', 'modeling', 'admin-regions-all', scope],
    enabled: open,
    queryFn: () => modelingRequest<AdminRegionItem[]>('/admin-regions', { query: { scope } }),
  })
  const listQ = useQuery({
    queryKey: ['ts', 'modeling', 'admin-regions', scope, filters, pageNo, pageSize],
    queryFn: () =>
      modelingRequest<ModelingPageData<AdminRegionItem>>('/admin-regions/page', {
        query: { scope, ...filters, pageNo, pageSize },
      }),
  })

  const saveMut = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      editing
        ? modelingRequest(`/admin-regions/${editing.id}`, { method: 'PUT', query: { scope }, body: v })
        : modelingRequest('/admin-regions', { method: 'POST', query: { scope }, body: v }),
    onSuccess: () => {
      msg.success(t('msg.saved'))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'admin-regions'] })
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'countries'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: number) => modelingRequest(`/admin-regions/${id}`, { method: 'DELETE', query: { scope } }),
    onSuccess: () => {
      msg.success(t('msg.deleted'))
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'admin-regions'] })
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'countries'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const countryOptions = useMemo(
    () => (countriesQ.data ?? []).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    [countriesQ.data],
  )
  const levelOptions = [
    { value: 0, label: t('level.0') },
    { value: 1, label: t('level.1') },
    { value: 2, label: t('level.2') },
    { value: 3, label: t('level.3') },
  ]
  const statusOptions = [
    { value: 'ACTIVE', label: t('status.active') },
    { value: 'DISABLED', label: t('status.disabled') },
  ]

  const columns: readonly WorkspaceTableColumn<AdminRegionItem>[] = [
    { title: t('col.countryCode'), dataIndex: 'countryCode', width: 100, fieldType: 'enum', render: (v: string) => <Tag color="geekblue">{v}</Tag> },
    {
      title: t('col.level'),
      dataIndex: 'levelNo',
      width: 115,
      fieldType: 'enum',
      filterOptions: levelOptions,
      render: (v: number) => <Tag color={v === 0 ? 'blue' : v === 1 ? 'cyan' : 'default'}>{levelOptions.find((x) => x.value === v)?.label ?? String(v)}</Tag>,
    },
    { title: t('col.code'), dataIndex: 'code', width: 130, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.name'), dataIndex: 'name', width: 150, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.nameEn'), dataIndex: 'nameEn', width: 160, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.parent'), dataIndex: 'parentName', width: 140, fieldType: 'text', render: (v: string) => <EllipsisCell value={v || t('tag.root')} /> },
    { title: t('col.postalPrefix'), dataIndex: 'postalPrefix', width: 100, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    {
      title: t('col.status'),
      dataIndex: 'status',
      width: 95,
      fieldType: 'enum',
      filterOptions: statusOptions,
      render: (v: string) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v === 'ACTIVE' ? t('status.active') : t('status.disabled')}</Tag>,
    },
    { title: t('col.updatedAt'), dataIndex: 'updatedAt', width: 170, fieldType: 'datetime', render: (v?: string | null) => <EllipsisCell value={formatLocalTime(v)} mono /> },
    {
      title: t('col.actions'),
      key: 'actions',
      isAction: true,
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!canEdit} onClick={() => { if (!canEdit) return; setEditing(r); form.setFieldsValue(r); setOpen(true) }}>
            {t('action.edit')}
          </Button>
          <Popconfirm disabled={!canDelete} title={t('confirm.delete')} onConfirm={() => { if (canDelete) delMut.mutate(r.id) }}>
            <Button type="link" danger size="small" disabled={!canDelete}>{t('action.delete')}</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      {ctxHolder}
      <ModelingScaffold
        moduleKey="admin-regions"
        scope={scope}
        onScopeChange={(s) => { setScope(s); setPageNo(1) }}
        showScopeSwitch={Boolean(superAdmin)}
        filters={
          <>
            <WorkspaceSearchField label={t('filter.country')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.country')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 160 }}
                value={filters.countryCode || undefined}
                allowClear
                options={countryOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, countryCode: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.level')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.level')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 130 }}
                value={filters.levelNo}
                allowClear
                options={levelOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, levelNo: v })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.code')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.code')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 130 }}
                value={filters.code}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, code: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.name')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.name')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 140 }}
                value={filters.name}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, name: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <Button onClick={() => { setFilters({ countryCode: '', code: '', name: '', status: '' }); setPageNo(1) }}>
              {t('action.reset')}
            </Button>
          </>
        }
        onCreate={() => {
          if (!canCreate) return
          setEditing(null)
          form.resetFields()
          form.setFieldsValue({ countryCode: 'CN', sortOrder: 100, status: 'ACTIVE' })
          setOpen(true)
        }}
        columns={columns}
        data={listQ.data}
        loading={listQ.isPending}
        pageNo={pageNo}
        pageSize={pageSize}
        onPageChange={(p, s) => { setPageNo(s === pageSize ? p : 1); setPageSize(s) }}
        onSynced={() => void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'admin-regions'] })}
      />
      <Modal
        title={editing ? t('modal.adminRegion.edit') : t('modal.adminRegion.create')}
        open={open && (editing ? canEdit : canCreate)}
        width={620}
        onCancel={() => setOpen(false)}
        onOk={() => { if (editing ? canEdit : canCreate) void form.submit() }}
        confirmLoading={saveMut.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => { if (editing ? canEdit : canCreate) saveMut.mutate(v) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
            <Form.Item name="parentId" label={t('col.parent')}>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                options={(allRegionsQ.data ?? [])
                  .filter((x) => x.id !== editing?.id)
                  .map((x) => ({ value: x.id, label: `[${x.countryCode}] ${x.name} (${x.code})` }))}
              />
            </Form.Item>
            <Form.Item name="countryCode" label={t('col.countryCode')} rules={[{ required: true }]}>
              <Input maxLength={16} />
            </Form.Item>
            <Form.Item name="code" label={t('col.code')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="name" label={t('col.name')} rules={[{ required: true }]}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="nameEn" label={t('col.nameEn')}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="postalPrefix" label={t('col.postalPrefix')}>
              <Input maxLength={32} />
            </Form.Item>
            <Form.Item name="sortOrder" label={t('col.sortOrder')}>
              <InputNumber min={0} max={9999} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="status" label={t('col.status')}>
              <Select options={statusOptions} />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </>
  )
}

// ============================================================================
// 5. 注册与纳税标识 (/modeling/tax-id-types)
// ============================================================================
export function TaxIdTypesPage() {
  const { superAdmin } = useAuth()
  const { canCreate, canEdit, canDelete } = useModelingActions('tax-id-types')
  const { t } = usePageMessages('tianshu.modeling')
  const qc = useQueryClient()
  const [msg, ctxHolder] = message.useMessage()
  const [scope, setScope] = useState<ModelingScope>('TENANT')
  const [filters, setFilters] = useState({ countryCode: '', idCategory: '', code: '', name: '', status: '' })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<TaxIdTypeItem | null>(null)
  const [form] = Form.useForm()

  const countriesQ = useCountries(scope)
  const listQ = useQuery({
    queryKey: ['ts', 'modeling', 'tax-id-types', scope, filters, pageNo, pageSize],
    queryFn: () =>
      modelingRequest<ModelingPageData<TaxIdTypeItem>>('/tax-id-types/page', {
        query: { scope, ...filters, pageNo, pageSize },
      }),
  })

  const saveMut = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      editing
        ? modelingRequest(`/tax-id-types/${editing.id}`, { method: 'PUT', query: { scope }, body: v })
        : modelingRequest('/tax-id-types', { method: 'POST', query: { scope }, body: v }),
    onSuccess: () => {
      msg.success(t('msg.saved'))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'tax-id-types'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: number) => modelingRequest(`/tax-id-types/${id}`, { method: 'DELETE', query: { scope } }),
    onSuccess: () => {
      msg.success(t('msg.deleted'))
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'tax-id-types'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const countryOptions = useMemo(
    () => [
      { value: 'GLOBAL', label: t('country.GLOBAL') },
      ...(countriesQ.data ?? []).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    ],
    [countriesQ.data, t],
  )
  const categoryOptions = [
    { value: 'BOTH', label: t('category.BOTH') },
    { value: 'REGISTRATION', label: t('category.REGISTRATION') },
    { value: 'TAX', label: t('category.TAX') },
  ]
  const statusOptions = [
    { value: 'ACTIVE', label: t('status.active') },
    { value: 'DISABLED', label: t('status.disabled') },
  ]

  const columns: readonly WorkspaceTableColumn<TaxIdTypeItem>[] = [
    { title: t('col.countryCode'), dataIndex: 'countryCode', width: 105, fieldType: 'enum', render: (v: string) => <Tag color="geekblue">{v}</Tag> },
    { title: t('col.code'), dataIndex: 'code', width: 140, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.name'), dataIndex: 'name', width: 200, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    {
      title: t('col.idCategory'),
      dataIndex: 'idCategory',
      width: 135,
      fieldType: 'enum',
      filterOptions: categoryOptions,
      render: (v: string) => <Tag color="blue">{categoryOptions.find((x) => x.value === v)?.label ?? v}</Tag>,
    },
    { title: t('col.sampleValue'), dataIndex: 'sampleValue', width: 160, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.formatPattern'), dataIndex: 'formatPattern', width: 180, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.description'), dataIndex: 'description', width: 220, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    {
      title: t('col.status'),
      dataIndex: 'status',
      width: 95,
      fieldType: 'enum',
      filterOptions: statusOptions,
      render: (v: string) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v === 'ACTIVE' ? t('status.active') : t('status.disabled')}</Tag>,
    },
    { title: t('col.updatedAt'), dataIndex: 'updatedAt', width: 170, fieldType: 'datetime', render: (v?: string | null) => <EllipsisCell value={formatLocalTime(v)} mono /> },
    {
      title: t('col.actions'),
      key: 'actions',
      isAction: true,
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!canEdit} onClick={() => { if (!canEdit) return; setEditing(r); form.setFieldsValue(r); setOpen(true) }}>
            {t('action.edit')}
          </Button>
          <Popconfirm disabled={!canDelete} title={t('confirm.delete')} onConfirm={() => { if (canDelete) delMut.mutate(r.id) }}>
            <Button type="link" danger size="small" disabled={!canDelete}>{t('action.delete')}</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      {ctxHolder}
      <ModelingScaffold
        moduleKey="tax-id-types"
        scope={scope}
        onScopeChange={(s) => { setScope(s); setPageNo(1) }}
        showScopeSwitch={Boolean(superAdmin)}
        filters={
          <>
            <WorkspaceSearchField label={t('filter.country')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.country')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 160 }}
                value={filters.countryCode || undefined}
                allowClear
                options={countryOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, countryCode: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.category')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.category')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 150 }}
                value={filters.idCategory || undefined}
                allowClear
                options={categoryOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, idCategory: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.code')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.code')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 130 }}
                value={filters.code}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, code: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.name')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.name')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 150 }}
                value={filters.name}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, name: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <Button onClick={() => { setFilters({ countryCode: '', idCategory: '', code: '', name: '', status: '' }); setPageNo(1) }}>
              {t('action.reset')}
            </Button>
          </>
        }
        onCreate={() => {
          if (!canCreate) return
          setEditing(null)
          form.resetFields()
          form.setFieldsValue({ countryCode: 'CN', idCategory: 'BOTH', sortOrder: 100, status: 'ACTIVE' })
          setOpen(true)
        }}
        columns={columns}
        data={listQ.data}
        loading={listQ.isPending}
        pageNo={pageNo}
        pageSize={pageSize}
        onPageChange={(p, s) => { setPageNo(s === pageSize ? p : 1); setPageSize(s) }}
        onSynced={() => void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'tax-id-types'] })}
      />
      <Modal
        title={editing ? t('modal.taxIdType.edit') : t('modal.taxIdType.create')}
        open={open && (editing ? canEdit : canCreate)}
        width={640}
        onCancel={() => setOpen(false)}
        onOk={() => { if (editing ? canEdit : canCreate) void form.submit() }}
        confirmLoading={saveMut.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => { if (editing ? canEdit : canCreate) saveMut.mutate(v) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
            <Form.Item name="countryCode" label={t('col.countryCode')} rules={[{ required: true }]}>
              <Select options={countryOptions} showSearch />
            </Form.Item>
            <Form.Item name="idCategory" label={t('col.idCategory')} rules={[{ required: true }]}>
              <Select options={categoryOptions} />
            </Form.Item>
            <Form.Item name="code" label={t('col.code')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="name" label={t('col.name')} rules={[{ required: true }]}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="sampleValue" label={t('col.sampleValue')}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="formatPattern" label={t('col.formatPattern')}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="sortOrder" label={t('col.sortOrder')}>
              <InputNumber min={0} max={9999} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="status" label={t('col.status')}>
              <Select options={statusOptions} />
            </Form.Item>
          </div>
          <Form.Item name="description" label={t('col.description')}>
            <Input maxLength={255} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}

// ============================================================================
// 6. 行业分类 (/modeling/industries)
// ============================================================================
export function IndustriesPage() {
  const { superAdmin } = useAuth()
  const { canCreate, canEdit, canDelete } = useModelingActions('industries')
  const { t } = usePageMessages('tianshu.modeling')
  const qc = useQueryClient()
  const [msg, ctxHolder] = message.useMessage()
  const [scope, setScope] = useState<ModelingScope>('TENANT')
  const [filters, setFilters] = useState({ countryCode: '', standardName: '', code: '', name: '', status: '' })
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<IndustryItem | null>(null)
  const [form] = Form.useForm()

  const countriesQ = useCountries(scope)
  const allIndustriesQ = useQuery({
    queryKey: ['ts', 'modeling', 'industries-all', scope],
    enabled: open,
    queryFn: () => modelingRequest<IndustryItem[]>('/industries', { query: { scope } }),
  })
  const listQ = useQuery({
    queryKey: ['ts', 'modeling', 'industries', scope, filters, pageNo, pageSize],
    queryFn: () =>
      modelingRequest<ModelingPageData<IndustryItem>>('/industries/page', {
        query: { scope, ...filters, pageNo, pageSize },
      }),
  })

  const saveMut = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      editing
        ? modelingRequest(`/industries/${editing.id}`, { method: 'PUT', query: { scope }, body: v })
        : modelingRequest('/industries', { method: 'POST', query: { scope }, body: v }),
    onSuccess: () => {
      msg.success(t('msg.saved'))
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'industries'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: number) => modelingRequest(`/industries/${id}`, { method: 'DELETE', query: { scope } }),
    onSuccess: () => {
      msg.success(t('msg.deleted'))
      void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'industries'] })
    },
    onError: (e: Error) => msg.error(e.message),
  })

  const countryOptions = useMemo(
    () => [
      { value: 'GLOBAL', label: t('country.GLOBAL') },
      ...(countriesQ.data ?? []).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    ],
    [countriesQ.data, t],
  )
  const statusOptions = [
    { value: 'ACTIVE', label: t('status.active') },
    { value: 'DISABLED', label: t('status.disabled') },
  ]
  const levelLabel = (lv: number) =>
    lv === 1 ? t('indLevel.1') : lv === 2 ? t('indLevel.2') : t('indLevel.3')

  const columns: readonly WorkspaceTableColumn<IndustryItem>[] = [
    { title: t('col.countryCode'), dataIndex: 'countryCode', width: 105, fieldType: 'enum', render: (v: string) => <Tag color="geekblue">{v}</Tag> },
    { title: t('col.standardName'), dataIndex: 'standardName', width: 130, fieldType: 'text', render: (v: string) => <Tag color="purple">{v}</Tag> },
    { title: t('col.code'), dataIndex: 'code', width: 120, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} mono /> },
    { title: t('col.name'), dataIndex: 'name', width: 220, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.nameEn'), dataIndex: 'nameEn', width: 200, fieldType: 'text', render: (v: string) => <EllipsisCell value={v} /> },
    { title: t('col.parent'), dataIndex: 'parentName', width: 150, fieldType: 'text', render: (v: string) => <EllipsisCell value={v || t('tag.root')} /> },
    {
      title: t('col.level'),
      dataIndex: 'levelNo',
      width: 105,
      fieldType: 'enum',
      filterOptions: [
        { label: t('indLevel.1'), value: 1 },
        { label: t('indLevel.2'), value: 2 },
        { label: t('indLevel.3'), value: 3 },
      ],
      render: (v: number) => <Tag>{levelLabel(v)}</Tag>,
    },
    {
      title: t('col.status'),
      dataIndex: 'status',
      width: 95,
      fieldType: 'enum',
      filterOptions: statusOptions,
      render: (v: string) => <Tag color={v === 'ACTIVE' ? 'success' : 'default'}>{v === 'ACTIVE' ? t('status.active') : t('status.disabled')}</Tag>,
    },
    { title: t('col.updatedAt'), dataIndex: 'updatedAt', width: 170, fieldType: 'datetime', render: (v?: string | null) => <EllipsisCell value={formatLocalTime(v)} mono /> },
    {
      title: t('col.actions'),
      key: 'actions',
      isAction: true,
      width: 120,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" disabled={!canEdit} onClick={() => { if (!canEdit) return; setEditing(r); form.setFieldsValue(r); setOpen(true) }}>
            {t('action.edit')}
          </Button>
          <Popconfirm disabled={!canDelete} title={t('confirm.delete')} onConfirm={() => { if (canDelete) delMut.mutate(r.id) }}>
            <Button type="link" danger size="small" disabled={!canDelete}>{t('action.delete')}</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <>
      {ctxHolder}
      <ModelingScaffold
        moduleKey="industries"
        scope={scope}
        onScopeChange={(s) => { setScope(s); setPageNo(1) }}
        showScopeSwitch={Boolean(superAdmin)}
        filters={
          <>
            <WorkspaceSearchField label={t('filter.country')} className="tianshu-inline-search-field">
              <Select
                aria-label={t('filter.country')}
                placeholder={t('common.selectPlaceholder')}
                style={{ width: 160 }}
                value={filters.countryCode || undefined}
                allowClear
                options={countryOptions}
                onChange={(v) => { setFilters((f) => ({ ...f, countryCode: v ?? '' })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.standard')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.standard')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 140 }}
                value={filters.standardName}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, standardName: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.code')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.code')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 120 }}
                value={filters.code}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, code: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filter.name')} className="tianshu-inline-search-field">
              <Input
                aria-label={t('filter.name')}
                placeholder={t('common.inputPlaceholder')}
                style={{ width: 150 }}
                value={filters.name}
                allowClear
                onChange={(e) => { setFilters((f) => ({ ...f, name: e.target.value })); setPageNo(1) }}
              />
            </WorkspaceSearchField>
            <Button onClick={() => { setFilters({ countryCode: '', standardName: '', code: '', name: '', status: '' }); setPageNo(1) }}>
              {t('action.reset')}
            </Button>
          </>
        }
        onCreate={() => {
          if (!canCreate) return
          setEditing(null)
          form.resetFields()
          form.setFieldsValue({ countryCode: 'CN', standardName: 'GB/T 4754', sortOrder: 100, status: 'ACTIVE' })
          setOpen(true)
        }}
        columns={columns}
        data={listQ.data}
        loading={listQ.isPending}
        pageNo={pageNo}
        pageSize={pageSize}
        onPageChange={(p, s) => { setPageNo(s === pageSize ? p : 1); setPageSize(s) }}
        onSynced={() => void qc.invalidateQueries({ queryKey: ['ts', 'modeling', 'industries'] })}
      />
      <Modal
        title={editing ? t('modal.industry.edit') : t('modal.industry.create')}
        open={open && (editing ? canEdit : canCreate)}
        width={640}
        onCancel={() => setOpen(false)}
        onOk={() => { if (editing ? canEdit : canCreate) void form.submit() }}
        confirmLoading={saveMut.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(v) => { if (editing ? canEdit : canCreate) saveMut.mutate(v) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 14px' }}>
            <Form.Item name="parentId" label={t('col.parent')}>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                options={(allIndustriesQ.data ?? [])
                  .filter((x) => x.id !== editing?.id)
                  .map((x) => ({ value: x.id, label: `[${x.countryCode}] ${x.name} (${x.code})` }))}
              />
            </Form.Item>
            <Form.Item name="countryCode" label={t('col.countryCode')} rules={[{ required: true }]}>
              <Select options={countryOptions} showSearch />
            </Form.Item>
            <Form.Item name="standardName" label={t('col.standardName')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="code" label={t('col.code')} rules={[{ required: true }]}>
              <Input maxLength={64} />
            </Form.Item>
            <Form.Item name="name" label={t('col.name')} rules={[{ required: true }]}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="nameEn" label={t('col.nameEn')}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="sortOrder" label={t('col.sortOrder')}>
              <InputNumber min={0} max={9999} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="status" label={t('col.status')}>
              <Select options={statusOptions} />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </>
  )
}
