import {
  AppstoreOutlined,
  BankOutlined,
  BarChartOutlined,
  ClusterOutlined,
  DatabaseOutlined,
  DeploymentUnitOutlined,
  FileTextOutlined,
  GlobalOutlined,
  LinkOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons'
import { DashboardLoading, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Segmented,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ddcApi } from '../api/client'
import { pageAiResources } from '../api/ai'
import { i18nV2Api } from '../api/i18nV2'
import { modelingRequest, type ModelingPageData } from '../api/modeling'
import { searchSiResources } from '../api/si'
import type { DdcApp, DdcBiz, DdcEnv } from '../api/types'
import BizSelect from '../components/scope/BizSelect'
import EnvSelect from '../components/scope/EnvSelect'
import { usePageMessages } from '../i18n/AdminI18nProvider'
import { formatTime } from '../lib/query'
import { useDdcPermission } from '../permissions/access'

interface DonutSlice {
  readonly key: string
  readonly label: string
  readonly value: number
  readonly color: string
}

interface StackedBarItem {
  readonly key: string
  readonly label: string
  readonly agent: number
  readonly mcp: number
  readonly prompt: number
  readonly skill: number
  readonly total: number
}

interface DomainCoverageRow {
  readonly bizCode: string
  readonly bizName: string
  readonly enabled: boolean
  readonly totalApps: number
  readonly enabledApps: number
  readonly siCount: number
  readonly aiCount: number
}

interface RecentAssetRow {
  readonly key: string
  readonly kind: 'AGENT' | 'MCP' | 'PROMPT' | 'SKILL'
  readonly resourceKey: string
  readonly displayName: string
  readonly bizCode: string
  readonly env: string
  readonly appCode: string
  readonly published: boolean
  readonly versionLabel: string
  readonly updatedAt?: string
  readonly editPath: string
}

interface ModelingDomainStat {
  readonly key: string
  readonly labelKey: string
  readonly path: string
  readonly count: number
  readonly color: string
}

const ASSET_COLORS = {
  AGENT: '#1677ff',
  MCP: '#722ed1',
  PROMPT: '#13c2c2',
  SKILL: '#fa8c16',
} as const

const MODELING_MODULES = [
  { key: 'currencies', endpoint: '/currencies/page', labelKey: 'nav.modelingCurrencies', path: '/modeling/currencies', color: '#1677ff' },
  { key: 'exchangeRates', endpoint: '/exchange-rates/page', labelKey: 'nav.modelingExchangeRates', path: '/modeling/exchange-rates', color: '#13c2c2' },
  { key: 'functionTypes', endpoint: '/function-types/page', labelKey: 'nav.modelingFunctionTypes', path: '/modeling/function-types', color: '#722ed1' },
  { key: 'adminRegions', endpoint: '/admin-regions/page', labelKey: 'nav.modelingAdminRegions', path: '/modeling/admin-regions', color: '#2f54eb' },
  { key: 'taxIdTypes', endpoint: '/tax-id-types/page', labelKey: 'nav.modelingTaxIdTypes', path: '/modeling/tax-id-types', color: '#fa8c16' },
  { key: 'industries', endpoint: '/industries/page', labelKey: 'nav.modelingIndustries', path: '/modeling/industries', color: '#52c41a' },
] as const

function SvgDonutChart({
  ariaLabel,
  centerLabel,
  centerValue,
  slices,
}: {
  ariaLabel: string
  centerLabel: string
  centerValue: number
  slices: readonly DonutSlice[]
}) {
  const total = slices.reduce((sum, item) => sum + Math.max(0, item.value), 0)
  const radius = 50
  const circumference = 2 * Math.PI * radius
  let cumulative = 0

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
      <svg width={136} height={136} viewBox="0 0 136 136" role="img" aria-label={ariaLabel}>
        <circle cx={68} cy={68} r={radius} fill="none" stroke="#f0f0f0" strokeWidth={18} />
        {total > 0 && slices.map((slice) => {
          if (slice.value <= 0) return null
          const fraction = slice.value / total
          const dash = fraction * circumference
          const offset = -cumulative * circumference
          cumulative += fraction
          return (
            <circle
              key={slice.key}
              cx={68}
              cy={68}
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth={18}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={offset}
              transform="rotate(-90 68 68)"
            />
          )
        })}
        <text x={68} y={64} textAnchor="middle" style={{ fontSize: 22, fontWeight: 700, fill: '#1f2937' }}>
          {centerValue}
        </text>
        <text x={68} y={83} textAnchor="middle" style={{ fontSize: 11, fill: '#6b7280' }}>
          {centerLabel}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: 160 }}>
        {slices.map((slice) => {
          const pct = total > 0 ? Math.round((slice.value * 100) / total) : 0
          return (
            <div
              key={slice.key}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                fontSize: 13,
              }}
            >
              <Space size={8}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: slice.color,
                  }}
                />
                <Typography.Text>{slice.label}</Typography.Text>
              </Space>
              <Space size={6}>
                <Typography.Text strong>{slice.value}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {`(${pct}%)`}
                </Typography.Text>
              </Space>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function SvgStackedBarChart({
  ariaLabel,
  items,
  emptyLabel,
  legend,
}: {
  ariaLabel: string
  items: readonly StackedBarItem[]
  emptyLabel: string
  legend: ReadonlyArray<{ key: string; label: string; color: string }>
}) {
  if (items.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyLabel} />
  }
  const maxTotal = Math.max(1, ...items.map((item) => item.total))
  const rowHeight = 32
  const leftLabelWidth = 104
  const rightCountWidth = 42
  const barAreaWidth = 280
  const svgWidth = leftLabelWidth + barAreaWidth + rightCountWidth
  const svgHeight = Math.max(120, items.length * rowHeight + 12)

  return (
    <div>
      <Space wrap size={14} style={{ marginBottom: 10 }}>
        {legend.map((entry) => (
          <Space key={entry.key} size={6}>
            <span
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: 2,
                background: entry.color,
              }}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {entry.label}
            </Typography.Text>
          </Space>
        ))}
      </Space>
      <svg
        width="100%"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label={ariaLabel}
        style={{ display: 'block', overflow: 'visible' }}
      >
        {items.map((item, idx) => {
          const y = idx * rowHeight + 6
          const barY = y + 4
          const barHeight = 16
          const segments = [
            { key: 'agent', value: item.agent, color: ASSET_COLORS.AGENT },
            { key: 'mcp', value: item.mcp, color: ASSET_COLORS.MCP },
            { key: 'prompt', value: item.prompt, color: ASSET_COLORS.PROMPT },
            { key: 'skill', value: item.skill, color: ASSET_COLORS.SKILL },
          ]
          let xCursor = leftLabelWidth
          return (
            <g key={item.key}>
              <text
                x={leftLabelWidth - 10}
                y={y + 16}
                textAnchor="end"
                style={{ fontSize: 12, fill: '#334155', fontWeight: 500 }}
              >
                {item.label.length > 13 ? `${item.label.slice(0, 12)}…` : item.label}
              </text>
              <rect
                x={leftLabelWidth}
                y={barY}
                width={barAreaWidth}
                height={barHeight}
                rx={4}
                fill="#f1f5f9"
              />
              {segments.map((seg) => {
                if (seg.value <= 0) return null
                const width = Math.max(4, (seg.value / maxTotal) * barAreaWidth)
                const segX = xCursor
                xCursor += width
                return (
                  <rect
                    key={seg.key}
                    x={segX}
                    y={barY}
                    width={Math.min(width, leftLabelWidth + barAreaWidth - segX)}
                    height={barHeight}
                    rx={3}
                    fill={seg.color}
                  />
                )
              })}
              <text
                x={leftLabelWidth + barAreaWidth + 8}
                y={y + 16}
                textAnchor="start"
                style={{ fontSize: 12, fontWeight: 600, fill: '#0f172a' }}
              >
                {item.total}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export default function DashboardPage() {
  const { t, locale } = usePageMessages('tianshu.dashboard')
  const { embedded } = useEmbeddedWorkbench()
  const navigate = useNavigate()
  const canReadMetadata = useDdcPermission('tianshu.page.bizs')
  const canReadSi = useDdcPermission('tianshu.page.siAgents')
  const canReadAi = useDdcPermission('tianshu.page.prompts')
  const [bizCode, setBizCode] = useState('')
  const [envCode, setEnvCode] = useState('')
  const [distributionDimension, setDistributionDimension] = useState<'env' | 'biz'>('env')

  const bizsQuery = useQuery({
    enabled: canReadMetadata,
    queryKey: ['tianshu', 'dashboard', 'bizs'],
    queryFn: ({ signal }) => ddcApi<DdcBiz[]>('/api/v1/tianshu/bizs', { signal }),
    staleTime: 30_000,
  })

  const envsQuery = useQuery({
    enabled: canReadMetadata,
    queryKey: ['tianshu', 'dashboard', 'envs'],
    queryFn: ({ signal }) => ddcApi<DdcEnv[]>('/api/v1/tianshu/envs', { signal }),
    staleTime: 30_000,
  })

  const appsQuery = useQuery({
    enabled: canReadMetadata,
    queryKey: ['tianshu', 'dashboard', 'apps'],
    queryFn: ({ signal }) => ddcApi<DdcApp[]>('/api/v1/tianshu/apps', { signal }),
    staleTime: 30_000,
  })

  const agentsQuery = useQuery({
    enabled: canReadSi,
    queryKey: ['tianshu', 'dashboard', 'agents', bizCode, envCode],
    queryFn: ({ signal }) => searchSiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { envCode } : {}),
      kind: 'AGENT',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 30_000,
  })

  const mcpsQuery = useQuery({
    enabled: canReadSi,
    queryKey: ['tianshu', 'dashboard', 'mcps', bizCode, envCode],
    queryFn: ({ signal }) => searchSiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { envCode } : {}),
      kind: 'MCP',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 30_000,
  })

  const promptsQuery = useQuery({
    enabled: canReadAi,
    queryKey: ['tianshu', 'dashboard', 'prompts', bizCode, envCode],
    queryFn: ({ signal }) => pageAiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { env: envCode } : {}),
      kind: 'PROMPT',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 30_000,
  })

  const skillsQuery = useQuery({
    enabled: canReadAi,
    queryKey: ['tianshu', 'dashboard', 'skills', bizCode, envCode],
    queryFn: ({ signal }) => pageAiResources({
      ...(bizCode ? { bizCode } : {}),
      ...(envCode ? { env: envCode } : {}),
      kind: 'SKILL',
      pageNo: 1,
      pageSize: 100,
    }, { signal }),
    staleTime: 30_000,
  })

  const i18nQuery = useQuery({
    enabled: canReadMetadata,
    queryKey: ['tianshu', 'dashboard', 'i18n-v2'],
    queryFn: ({ signal }) => i18nV2Api.listPageCodes(undefined, signal),
    staleTime: 30_000,
  })

  const modelingQuery = useQuery({
    enabled: canReadMetadata,
    queryKey: ['tianshu', 'dashboard', 'modeling'],
    queryFn: async () => {
      const settled = await Promise.allSettled(
        MODELING_MODULES.map((mod) =>
          modelingRequest<ModelingPageData<unknown>>(mod.endpoint, {
            query: { scope: 'TENANT', pageNo: 1, pageSize: 1 },
          }).then((pageData) => ({ key: mod.key, total: pageData?.page?.total ?? 0 })),
        ),
      )
      const counts: Record<string, number> = {}
      for (const item of settled) {
        if (item.status === 'fulfilled') {
          counts[item.value.key] = item.value.total
        }
      }
      return counts
    },
    staleTime: 60_000,
  })

  const bizs = useMemo(() => bizsQuery.data ?? [], [bizsQuery.data])
  const envs = useMemo(() => envsQuery.data ?? [], [envsQuery.data])
  const apps = useMemo(() => appsQuery.data ?? [], [appsQuery.data])
  const agents = useMemo(() => agentsQuery.data?.records ?? [], [agentsQuery.data])
  const mcps = useMemo(() => mcpsQuery.data?.records ?? [], [mcpsQuery.data])
  const prompts = useMemo(() => promptsQuery.data?.records ?? [], [promptsQuery.data])
  const skills = useMemo(() => skillsQuery.data?.records ?? [], [skillsQuery.data])
  const i18nPages = useMemo(() => i18nQuery.data ?? [], [i18nQuery.data])

  const agentsTotal = agentsQuery.data?.page.total ?? agents.length
  const mcpsTotal = mcpsQuery.data?.page.total ?? mcps.length
  const promptsTotal = promptsQuery.data?.page.total ?? prompts.length
  const skillsTotal = skillsQuery.data?.page.total ?? skills.length
  const i18nTotal = i18nPages.length

  const agentsPublished = useMemo(() => agents.filter((item) => item.lifecycleStatus === 'PUBLISHED').length, [agents])
  const mcpsPublished = useMemo(() => mcps.filter((item) => item.lifecycleStatus === 'PUBLISHED').length, [mcps])
  const promptsPublished = useMemo(() => prompts.filter((item) => item.currentVersionNo != null).length, [prompts])
  const skillsPublished = useMemo(() => skills.filter((item) => item.currentVersionNo != null).length, [skills])
  const i18nPublished = useMemo(() => i18nPages.reduce((sum, item) => sum + item.entryCount, 0), [i18nPages])

  const filteredBizs = useMemo(
    () => (bizCode ? bizs.filter((item) => item.bizCode === bizCode) : bizs),
    [bizCode, bizs],
  )
  const filteredApps = useMemo(
    () => (bizCode ? apps.filter((item) => item.bizCode === bizCode) : apps),
    [apps, bizCode],
  )
  const enabledAppsCount = useMemo(() => filteredApps.filter((item) => item.enabled).length, [filteredApps])

  const modelingStats = useMemo<ModelingDomainStat[]>(() => {
    const counts = modelingQuery.data ?? {}
    return MODELING_MODULES.map((mod) => ({
      key: mod.key,
      labelKey: mod.labelKey,
      path: mod.path,
      count: counts[mod.key] ?? 0,
      color: mod.color,
    }))
  }, [modelingQuery.data])

  const modelingTotal = useMemo(
    () => modelingStats.reduce((sum, item) => sum + item.count, 0),
    [modelingStats],
  )

  const maxModelingCount = useMemo(
    () => Math.max(1, ...modelingStats.map((item) => item.count)),
    [modelingStats],
  )

  const totalAiSiAssets = agentsTotal + mcpsTotal + promptsTotal + skillsTotal
  const siPublishedRate = agents.length + mcps.length > 0
    ? Math.round(((agentsPublished + mcpsPublished) * 100) / (agents.length + mcps.length))
    : 0
  const aiPublishedRate = prompts.length + skills.length > 0
    ? Math.round(((promptsPublished + skillsPublished) * 100) / (prompts.length + skills.length))
    : 0

  const donutSlices = useMemo<DonutSlice[]>(() => [
    { key: 'agent', label: t('dashboard.kind.agent'), value: agentsTotal, color: ASSET_COLORS.AGENT },
    { key: 'mcp', label: t('dashboard.kind.mcp'), value: mcpsTotal, color: ASSET_COLORS.MCP },
    { key: 'prompt', label: t('dashboard.kind.prompt'), value: promptsTotal, color: ASSET_COLORS.PROMPT },
    { key: 'skill', label: t('dashboard.kind.skill'), value: skillsTotal, color: ASSET_COLORS.SKILL },
  ], [agentsTotal, mcpsTotal, promptsTotal, skillsTotal, t])

  const stackedBars = useMemo<StackedBarItem[]>(() => {
    const buckets = new Map<string, { label: string; agent: number; mcp: number; prompt: number; skill: number }>()

    const ensureBucket = (key: string, label: string) => {
      const normalizedKey = key || 'unknown'
      const existing = buckets.get(normalizedKey)
      if (existing) return existing
      const created = { label: label || normalizedKey, agent: 0, mcp: 0, prompt: 0, skill: 0 }
      buckets.set(normalizedKey, created)
      return created
    }

    if (distributionDimension === 'env') {
      const orderedEnvs = [...envs].sort((left, right) => left.sortOrder - right.sortOrder)
      for (const env of orderedEnvs) {
        if (envCode && env.envCode !== envCode) continue
        ensureBucket(env.envCode, env.envCode)
      }
      for (const item of agents) ensureBucket(item.envCode, item.envCode).agent += 1
      for (const item of mcps) ensureBucket(item.envCode, item.envCode).mcp += 1
      for (const item of prompts) ensureBucket(item.scope.env, item.scope.env).prompt += 1
      for (const item of skills) ensureBucket(item.scope.env, item.scope.env).skill += 1
    } else {
      for (const biz of filteredBizs) {
        ensureBucket(biz.bizCode, biz.bizName || biz.bizCode)
      }
      const bizNameMap = new Map(bizs.map((item) => [item.bizCode, item.bizName || item.bizCode]))
      for (const item of agents) ensureBucket(item.bizCode, bizNameMap.get(item.bizCode) ?? item.bizCode).agent += 1
      for (const item of mcps) ensureBucket(item.bizCode, bizNameMap.get(item.bizCode) ?? item.bizCode).mcp += 1
      for (const item of prompts) ensureBucket(item.scope.bizCode, bizNameMap.get(item.scope.bizCode) ?? item.scope.bizCode).prompt += 1
      for (const item of skills) ensureBucket(item.scope.bizCode, bizNameMap.get(item.scope.bizCode) ?? item.scope.bizCode).skill += 1
    }

    return [...buckets.entries()].map(([key, bucket]) => ({
      key,
      label: bucket.label,
      agent: bucket.agent,
      mcp: bucket.mcp,
      prompt: bucket.prompt,
      skill: bucket.skill,
      total: bucket.agent + bucket.mcp + bucket.prompt + bucket.skill,
    }))
  }, [agents, bizs, distributionDimension, envCode, envs, filteredBizs, mcps, prompts, skills])

  const domainCoverageRows = useMemo<DomainCoverageRow[]>(() => {
    return filteredBizs.map((biz) => {
      const domainApps = apps.filter((item) => item.bizCode === biz.bizCode)
      const siCount = agents.filter((item) => item.bizCode === biz.bizCode).length
        + mcps.filter((item) => item.bizCode === biz.bizCode).length
      const aiCount = prompts.filter((item) => item.scope.bizCode === biz.bizCode).length
        + skills.filter((item) => item.scope.bizCode === biz.bizCode).length
      return {
        bizCode: biz.bizCode,
        bizName: biz.bizName,
        enabled: biz.enabled,
        totalApps: domainApps.length,
        enabledApps: domainApps.filter((item) => item.enabled).length,
        siCount,
        aiCount,
      }
    })
  }, [agents, apps, filteredBizs, mcps, prompts, skills])

  const recentAssets = useMemo<RecentAssetRow[]>(() => {
    const rows: RecentAssetRow[] = [
      ...agents.map((item): RecentAssetRow => ({
        key: `AGENT:${item.id}`,
        kind: 'AGENT',
        resourceKey: item.resourceKey,
        displayName: item.displayName || item.resourceKey,
        bizCode: item.bizCode,
        env: item.envCode,
        appCode: item.appCode,
        published: item.lifecycleStatus === 'PUBLISHED',
        versionLabel: item.currentVersionNo != null ? `v${item.currentVersionNo}` : t('dashboard.status.draft'),
        updatedAt: item.updateTime ?? item.createTime,
        editPath: `/si/agents/${item.id}`,
      })),
      ...mcps.map((item): RecentAssetRow => ({
        key: `MCP:${item.id}`,
        kind: 'MCP',
        resourceKey: item.resourceKey,
        displayName: item.displayName || item.resourceKey,
        bizCode: item.bizCode,
        env: item.envCode,
        appCode: item.appCode,
        published: item.lifecycleStatus === 'PUBLISHED',
        versionLabel: item.currentVersionNo != null ? `v${item.currentVersionNo}` : t('dashboard.status.draft'),
        updatedAt: item.updateTime ?? item.createTime,
        editPath: `/si/mcps/${item.id}`,
      })),
      ...prompts.map((item): RecentAssetRow => ({
        key: `PROMPT:${item.id}`,
        kind: 'PROMPT',
        resourceKey: item.resourceKey,
        displayName: item.displayName || item.resourceKey,
        bizCode: item.scope.bizCode,
        env: item.scope.env,
        appCode: item.scope.appCode,
        published: item.currentVersionNo != null,
        versionLabel: item.currentVersionNo != null ? `v${item.currentVersionNo}` : t('dashboard.status.draft'),
        updatedAt: item.updatedAt,
        editPath: `/ai/prompts/${encodeURIComponent(item.id)}`,
      })),
      ...skills.map((item): RecentAssetRow => ({
        key: `SKILL:${item.id}`,
        kind: 'SKILL',
        resourceKey: item.resourceKey,
        displayName: item.displayName || item.resourceKey,
        bizCode: item.scope.bizCode,
        env: item.scope.env,
        appCode: item.scope.appCode,
        published: item.currentVersionNo != null,
        versionLabel: item.currentVersionNo != null ? `v${item.currentVersionNo}` : t('dashboard.status.draft'),
        updatedAt: item.updatedAt,
        editPath: `/ai/skills/${encodeURIComponent(item.id)}`,
      })),
    ]
    rows.sort((left, right) => {
      const leftTs = left.updatedAt ? Date.parse(left.updatedAt) : 0
      const rightTs = right.updatedAt ? Date.parse(right.updatedAt) : 0
      return rightTs - leftTs
    })
    return rows.slice(0, 8)
  }, [agents, mcps, prompts, skills, t])

  const isFetching = bizsQuery.isFetching
    || envsQuery.isFetching
    || appsQuery.isFetching
    || agentsQuery.isFetching
    || mcpsQuery.isFetching
    || promptsQuery.isFetching
    || skillsQuery.isFetching
    || i18nQuery.isFetching
    || modelingQuery.isFetching

  const hasLoadedAny = Boolean(
    bizsQuery.data || envsQuery.data || appsQuery.data
      || agentsQuery.data || mcpsQuery.data
      || promptsQuery.data || skillsQuery.data
      || i18nQuery.data || modelingQuery.data,
  )
  const isInitialLoading = !hasLoadedAny && (
    (canReadMetadata && (bizsQuery.isLoading || envsQuery.isLoading || appsQuery.isLoading))
    || (canReadSi && (agentsQuery.isLoading || mcpsQuery.isLoading))
    || (canReadAi && (promptsQuery.isLoading || skillsQuery.isLoading))
  )

  const hasError = Boolean(
    bizsQuery.error || envsQuery.error || appsQuery.error || agentsQuery.error || mcpsQuery.error || promptsQuery.error || skillsQuery.error,
  )

  const handleRefresh = () => {
    if (canReadMetadata) {
      void bizsQuery.refetch()
      void envsQuery.refetch()
      void appsQuery.refetch()
      void i18nQuery.refetch()
      void modelingQuery.refetch()
    }
    if (canReadSi) {
      void agentsQuery.refetch()
      void mcpsQuery.refetch()
    }
    if (canReadAi) {
      void promptsQuery.refetch()
      void skillsQuery.refetch()
    }
  }

  const readinessRows = useMemo(() => [
    {
      key: 'agent',
      label: t('dashboard.kind.agent'),
      ready: agentsPublished,
      total: agents.length,
      color: ASSET_COLORS.AGENT,
      path: '/si/agents',
    },
    {
      key: 'mcp',
      label: t('dashboard.kind.mcp'),
      ready: mcpsPublished,
      total: mcps.length,
      color: ASSET_COLORS.MCP,
      path: '/si/mcps',
    },
    {
      key: 'prompt',
      label: t('dashboard.kind.prompt'),
      ready: promptsPublished,
      total: prompts.length,
      color: ASSET_COLORS.PROMPT,
      path: '/ai/prompts',
    },
    {
      key: 'skill',
      label: t('dashboard.kind.skill'),
      ready: skillsPublished,
      total: skills.length,
      color: ASSET_COLORS.SKILL,
      path: '/ai/skills',
    },
  ], [agents.length, agentsPublished, mcps.length, mcpsPublished, prompts.length, promptsPublished, skills.length, skillsPublished, t])

  const domainColumns: ColumnsType<DomainCoverageRow> = [
    {
      title: t('dashboard.domainTable.domain'),
      key: 'domain',
      render: (_, row) => (
        <Space orientation="vertical" size={0}>
          <Space size={6}>
            <Typography.Text strong>{row.bizName}</Typography.Text>
            <Tag color={row.enabled ? 'success' : 'default'}>
              {row.enabled ? t('common.enabled') : t('common.disabled')}
            </Tag>
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {row.bizCode}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('dashboard.domainTable.apps'),
      key: 'apps',
      width: 150,
      render: (_, row) => {
        const pct = row.totalApps > 0 ? Math.round((row.enabledApps * 100) / row.totalApps) : 0
        return (
          <div>
            <Typography.Text style={{ fontSize: 12 }}>
              {t('dashboard.ratioLabel', { current: row.enabledApps, total: row.totalApps })}
            </Typography.Text>
            <Progress percent={pct} size="small" showInfo={false} strokeColor="#1677ff" />
          </div>
        )
      },
    },
    {
      title: t('dashboard.domainTable.siAssets'),
      dataIndex: 'siCount',
      key: 'siCount',
      width: 96,
      align: 'right',
      render: (value: number) => <Tag color={value > 0 ? 'blue' : 'default'}>{value}</Tag>,
    },
    {
      title: t('dashboard.domainTable.aiAssets'),
      dataIndex: 'aiCount',
      key: 'aiCount',
      width: 96,
      align: 'right',
      render: (value: number) => <Tag color={value > 0 ? 'cyan' : 'default'}>{value}</Tag>,
    },
  ]

  const recentColumns: ColumnsType<RecentAssetRow> = [
    {
      title: t('dashboard.recentTable.kind'),
      dataIndex: 'kind',
      key: 'kind',
      width: 92,
      render: (kind: RecentAssetRow['kind']) => {
        const color = kind === 'AGENT' ? 'blue' : kind === 'MCP' ? 'purple' : kind === 'PROMPT' ? 'cyan' : 'orange'
        return <Tag color={color}>{kind}</Tag>
      },
    },
    {
      title: t('dashboard.recentTable.asset'),
      key: 'asset',
      render: (_, row) => (
        <Space orientation="vertical" size={0}>
          <Typography.Text strong>{row.displayName}</Typography.Text>
          <Typography.Text type="secondary" code style={{ fontSize: 12 }}>
            {row.resourceKey}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('dashboard.recentTable.scope'),
      key: 'scope',
      width: 220,
      render: (_, row) => (
        <Space wrap size={4}>
          <Tag>{row.bizCode}</Tag>
          <Tag color="geekblue">{row.env}</Tag>
          {row.appCode && <Tag>{row.appCode}</Tag>}
        </Space>
      ),
    },
    {
      title: t('dashboard.recentTable.status'),
      key: 'status',
      width: 110,
      render: (_, row) => (
        <Tag color={row.published ? 'success' : 'default'}>
          {row.versionLabel}
        </Tag>
      ),
    },
    {
      title: t('dashboard.recentTable.updatedAt'),
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 170,
      render: (value?: string) => formatTime(value, locale),
    },
    {
      title: t('common.actions'),
      key: 'action',
      width: 90,
      render: (_, row) => (
        <Button type="link" size="small" onClick={() => navigate(row.editPath)}>
          {t('common.edit')}
        </Button>
      ),
    },
  ]

  const stackedLegend = useMemo(() => [
    { key: 'agent', label: t('dashboard.kind.agent'), color: ASSET_COLORS.AGENT },
    { key: 'mcp', label: t('dashboard.kind.mcp'), color: ASSET_COLORS.MCP },
    { key: 'prompt', label: t('dashboard.kind.prompt'), color: ASSET_COLORS.PROMPT },
    { key: 'skill', label: t('dashboard.kind.skill'), color: ASSET_COLORS.SKILL },
  ], [t])

  return (
    <div
      data-testid="tianshu-dashboard-page"
      style={{ flex: '1 1 0%', height: '100%', minHeight: 0, overflowY: 'auto', padding: embedded ? 4 : 8 }}
    >
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }} gutter={[12, 12]}>
        <Col>
          <Space align="center" size={10}>
            <BarChartOutlined style={{ fontSize: 20, color: '#1677ff' }} />
            <Typography.Title level={4} style={{ margin: 0 }}>
              {t('dashboard.title')}
            </Typography.Title>
          </Space>
        </Col>
        <Col>
          <Space wrap size={10}>
            <div style={{ width: 200 }}>
              <BizSelect value={bizCode} onChange={setBizCode} />
            </div>
            <div style={{ width: 180 }}>
              <EnvSelect value={envCode} onChange={setEnvCode} />
            </div>
            <Button
              icon={<ReloadOutlined />}
              loading={isFetching}
              onClick={handleRefresh}
            >
              {t('dashboard.refresh')}
            </Button>
          </Space>
        </Col>
      </Row>

      {hasError && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={t('dashboard.partialLoadError')}
          action={
            <Button size="small" onClick={handleRefresh}>
              {t('common.retry')}
            </Button>
          }
        />
      )}

      <DashboardLoading
        loading={isInitialLoading}
        refreshing={isFetching && !isInitialLoading}
        kpiCount={4}
        chartColumns={[14, 10]}
        tableColumns={[24]}
      >
        <>
          <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
            <Col xs={12} sm={12} md={6}>
              <Card
                size="small"
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/si/agents')}>
                    <RightOutlined />
                  </Button>
                }
                title={
                  <Space size={6}>
                    <ClusterOutlined style={{ color: ASSET_COLORS.AGENT }} />
                    <span>{t('dashboard.kpi.siTitle')}</span>
                  </Space>
                }
              >
                <Statistic
                  value={agentsTotal + mcpsTotal}
                  suffix={
                    <Tag color={siPublishedRate >= 50 ? 'success' : 'blue'} style={{ marginLeft: 8 }}>
                      {t('dashboard.publishedPct', { pct: siPublishedRate })}
                    </Tag>
                  }
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('dashboard.kpi.siDetail', { agents: agentsTotal, mcps: mcpsTotal })}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={12} md={6}>
              <Card
                size="small"
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/ai/prompts')}>
                    <RightOutlined />
                  </Button>
                }
                title={
                  <Space size={6}>
                    <FileTextOutlined style={{ color: ASSET_COLORS.PROMPT }} />
                    <span>{t('dashboard.kpi.aiTitle')}</span>
                  </Space>
                }
              >
                <Statistic
                  value={promptsTotal + skillsTotal}
                  suffix={
                    <Tag color={aiPublishedRate >= 50 ? 'success' : 'cyan'} style={{ marginLeft: 8 }}>
                      {t('dashboard.publishedPct', { pct: aiPublishedRate })}
                    </Tag>
                  }
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('dashboard.kpi.aiDetail', { prompts: promptsTotal, skills: skillsTotal })}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={12} md={6}>
              <Card
                size="small"
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/apps')}>
                    <RightOutlined />
                  </Button>
                }
                title={
                  <Space size={6}>
                    <AppstoreOutlined style={{ color: '#2f54eb' }} />
                    <span>{t('dashboard.kpi.metadataTitle')}</span>
                  </Space>
                }
              >
                <Statistic
                  value={filteredApps.length}
                  suffix={
                    <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                      {t('dashboard.kpi.appsUnit')}
                    </Typography.Text>
                  }
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('dashboard.kpi.metadataDetail', {
                    bizs: filteredBizs.length,
                    envs: envs.length,
                    enabled: enabledAppsCount,
                  })}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={12} md={6}>
              <Card
                size="small"
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/metadata/i18n')}>
                    <RightOutlined />
                  </Button>
                }
                title={
                  <Space size={6}>
                    <GlobalOutlined style={{ color: '#52c41a' }} />
                    <span>{t('dashboard.kpi.masterDataTitle')}</span>
                  </Space>
                }
              >
                <Statistic
                  value={modelingTotal}
                  suffix={
                    <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                      {t('dashboard.kpi.recordsUnit')}
                    </Typography.Text>
                  }
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('dashboard.kpi.masterDataDetail', { i18nPages: i18nTotal, i18nPublished })}
                </Typography.Text>
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
            <Col xs={24} lg={12}>
              <Card
                size="small"
                style={{ height: '100%' }}
                title={
                  <Space size={8}>
                    <DeploymentUnitOutlined style={{ color: ASSET_COLORS.AGENT }} />
                    <span>{t('dashboard.charts.assetComposition')}</span>
                  </Space>
                }
              >
                <SvgDonutChart
                  ariaLabel={t('dashboard.charts.assetComposition')}
                  centerLabel={t('dashboard.charts.totalAssets')}
                  centerValue={totalAiSiAssets}
                  slices={donutSlices}
                />
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #f0f0f0' }}>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 10, fontSize: 13 }}>
                    {t('dashboard.charts.publishReadiness')}
                  </Typography.Text>
                  <Row gutter={[12, 10]}>
                    {readinessRows.map((row) => {
                      const pct = row.total > 0 ? Math.round((row.ready * 100) / row.total) : 0
                      return (
                        <Col xs={12} key={row.key}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Button
                              type="link"
                              size="small"
                              style={{ padding: 0, height: 'auto', fontSize: 12 }}
                              onClick={() => navigate(row.path)}
                            >
                              {row.label}
                            </Button>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                              {t('dashboard.ratioLabel', { current: row.ready, total: row.total })}
                            </Typography.Text>
                          </div>
                          <Progress percent={pct} size="small" strokeColor={row.color} />
                        </Col>
                      )
                    })}
                  </Row>
                </div>
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                size="small"
                style={{ height: '100%' }}
                title={
                  <Space size={8}>
                    <LinkOutlined style={{ color: ASSET_COLORS.MCP }} />
                    <span>{t('dashboard.charts.scopeDistribution')}</span>
                  </Space>
                }
                extra={
                  <Segmented<'env' | 'biz'>
                    size="small"
                    value={distributionDimension}
                    onChange={setDistributionDimension}
                    options={[
                      { value: 'env', label: t('dashboard.charts.byEnv') },
                      { value: 'biz', label: t('dashboard.charts.byBiz') },
                    ]}
                  />
                }
              >
                <SvgStackedBarChart
                  ariaLabel={t('dashboard.charts.scopeDistribution')}
                  items={stackedBars}
                  emptyLabel={t('dashboard.emptyChart')}
                  legend={stackedLegend}
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
            <Col xs={24} lg={12}>
              <Card
                size="small"
                style={{ height: '100%' }}
                title={
                  <Space size={8}>
                    <DatabaseOutlined style={{ color: '#2f54eb' }} />
                    <span>{t('dashboard.charts.domainCoverage')}</span>
                  </Space>
                }
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/bizs')}>
                    {t('dashboard.viewAll')}
                  </Button>
                }
              >
                <Table<DomainCoverageRow>
                  size="small"
                  rowKey="bizCode"
                  columns={domainColumns}
                  dataSource={domainCoverageRows}
                  pagination={false}
                  locale={{ emptyText: t('common.empty') }}
                />
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                size="small"
                style={{ height: '100%' }}
                title={
                  <Space size={8}>
                    <BankOutlined style={{ color: '#52c41a' }} />
                    <span>{t('dashboard.charts.masterDataDistribution')}</span>
                  </Space>
                }
                extra={
                  <Button type="link" size="small" onClick={() => navigate('/modeling/currencies')}>
                    {t('dashboard.viewAll')}
                  </Button>
                }
              >
                <Space orientation="vertical" size={10} style={{ width: '100%' }}>
                  {modelingStats.map((item) => {
                    const pct = Math.round((item.count * 100) / maxModelingCount)
                    return (
                      <div key={item.key}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Button
                            type="link"
                            size="small"
                            style={{ padding: 0, height: 'auto', fontSize: 13 }}
                            onClick={() => navigate(item.path)}
                          >
                            {t(item.labelKey)}
                          </Button>
                          <Typography.Text strong style={{ fontSize: 13 }}>
                            {item.count}
                          </Typography.Text>
                        </div>
                        <Progress percent={item.count > 0 ? Math.max(4, pct) : 0} size="small" showInfo={false} strokeColor={item.color} />
                      </div>
                    )
                  })}
                  <div style={{ paddingTop: 8, borderTop: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Button
                      type="link"
                      size="small"
                      style={{ padding: 0, height: 'auto', fontSize: 13 }}
                      onClick={() => navigate('/metadata/i18n')}
                    >
                      {t('nav.i18n')}
                    </Button>
                    <Space size={6}>
                      <Tag color="green">{t('dashboard.i18nPublishedCount', { count: i18nPublished })}</Tag>
                      <Tag>{t('dashboard.i18nTotalCount', { count: i18nTotal })}</Tag>
                    </Space>
                  </div>
                </Space>
              </Card>
            </Col>
          </Row>

          <Card
            size="small"
            title={
              <Space size={8}>
                <FileTextOutlined style={{ color: ASSET_COLORS.AGENT }} />
                <span>{t('dashboard.charts.recentAssets')}</span>
              </Space>
            }
            extra={
              <Space size={8}>
                <Button size="small" onClick={() => navigate('/si/agents/new')}>
                  {t('dashboard.quickNewAgent')}
                </Button>
                <Button size="small" onClick={() => navigate('/si/mcps/new')}>
                  {t('dashboard.quickNewMcp')}
                </Button>
              </Space>
            }
          >
            <Table<RecentAssetRow>
              size="small"
              rowKey="key"
              columns={recentColumns}
              dataSource={recentAssets}
              pagination={false}
              locale={{ emptyText: t('dashboard.emptyRecent') }}
            />
          </Card>
        </>
      </DashboardLoading>
    </div>
  )
}
