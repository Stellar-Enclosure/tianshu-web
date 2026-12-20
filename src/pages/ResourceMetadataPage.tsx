import {Link} from 'react-router-dom'
import { DEFAULT_WORKSPACE_PAGE_SIZE, DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS, WorkspaceList, WorkspaceSearchBar, WorkspaceTable, type WorkspaceTableColumn, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {Alert, Descriptions, Input, Select, Space, Tag, Typography} from 'antd'
import {useAuth} from '../auth/AuthContext'
import {getResourceMetadata, type ResourceMetadata, type ResourceMetadataQuery} from '../api/resourceMetadata'
import ScopeSelects from '../components/scope/ScopeSelects'
import {currentCatalogTarget} from '../components/scope/CatalogTargetInputs'
import AdminPageHeader from '../components/page/AdminPageHeader'
import {usePageMessages} from '../i18n/AdminI18nProvider'
import {formatAdminError} from '../i18n/errors'

export default function ResourceMetadataPage() {
  const {authorization} = useAuth()
  const {embedded} = useEmbeddedWorkbench()
  const {t} = usePageMessages('tianshu.metadata')
  const defaultQuery = (): ResourceMetadataQuery => ({...currentCatalogTarget(authorization!.binding), pageNo: 1, pageSize: DEFAULT_WORKSPACE_PAGE_SIZE})
  const [filters, setFilters] = useState<ResourceMetadataQuery>(defaultQuery)
  const [query, setQuery] = useState(filters)
  const result = useQuery({queryKey: ['resource-metadata', authorization?.binding, query],
    queryFn: ({signal}) => getResourceMetadata(query, signal), enabled: !!authorization})
  const resourceTypeOptions = ['APP', 'MENU', 'PAGE', 'BUTTON', 'API', 'METHOD', 'FIELD'].map(value => ({value, label: value}))
  const metadataKindOptions = ['RESOURCE', 'PERMISSION'].map(value => ({value, label: value}))
  const lifecycleOptions = ['ACTIVE', 'DEPRECATED'].map(value => ({value, label: value}))
  const columns: readonly WorkspaceTableColumn<ResourceMetadata>[] = [
    {title: t('metadata.key'), dataIndex: 'definitionKey', key: 'definitionKey', fieldType: 'text', render: value => <Typography.Text code>{value}</Typography.Text>},
    {
      title: t('metadata.type'),
      key: 'type',
      fieldType: 'enum',
      sortValue: row => row.resourceType ?? row.metadataKind,
      filterValue: row => row.resourceType ?? row.metadataKind,
      filterOptions: [...resourceTypeOptions, ...metadataKindOptions],
      render: (_, row) => <Tag>{row.resourceType ?? row.metadataKind}</Tag>,
    },
    {title: t('metadata.lifecycle'), dataIndex: 'lifecycle', key: 'lifecycle', fieldType: 'enum', filterOptions: lifecycleOptions},
    {
      title: t('metadata.producer'),
      key: 'producer',
      fieldType: 'text',
      sortValue: row => `${row.producerId} · ${row.producerVersion}`,
      filterValue: row => `${row.producerId} · ${row.producerVersion}`,
      render: (_, row) => `${row.producerId} · ${row.producerVersion}`,
    },
    {
      title: t('metadata.permissions'),
      dataIndex: 'permissionCodes',
      key: 'permissionCodes',
      fieldType: 'text',
      render: (_, row) => row.permissionCodes.map(code => <Tag key={code}>{code}</Tag>),
    },
    {
      title: t('metadata.label'),
      key: 'label',
      fieldType: 'text',
      sortValue: row => `${row.pageCode}/${row.labelKey}`,
      filterValue: row => `${row.pageCode}/${row.labelKey}`,
      render: (_, row) => <Link to={`/metadata/i18n?${new URLSearchParams({
        bizCode: row.catalogScope.businessCode, namespaceCode: row.catalogScope.namespaceCode, env: row.catalogScope.environment,
        appCode: row.catalogScope.applicationCode, catalogScopeId: row.catalogScope.catalogScopeId,
        catalogActivationVersion: row.catalogActivationVersion, sourcePage: row.pageCode,
      })}`}>{row.pageCode}/{row.labelKey}</Link>,
    },
  ]
  const hiddenActiveCount = Number(Boolean(filters.lifecycle))
    + Number(Boolean(filters.producerId?.trim()))
    + Number(Boolean(filters.permissionCode?.trim()))
    + Number(Boolean(filters.catalogScopeId?.trim()))
  const resetFilters = () => {
    const next = defaultQuery()
    setFilters(next)
    setQuery(next)
  }
  return <div className="tianshu-list-page">
    {!embedded && <AdminPageHeader title={t('metadata.title')} description={t('metadata.description')} />}
    <WorkspaceList
      ariaLabel={t('metadata.title')}
      preserveTableOnEmpty
      filters={(
        <Space orientation="vertical" size={8} style={{width: '100%'}}>
          <ScopeSelects labeled value={filters} onChange={scope => setFilters({...filters, ...scope})} />
          <WorkspaceSearchBar
            fields={[
              {
                key: 'query',
                label: t('common.keyword'),
                control: (
                  <Input aria-label={t('metadata.search')} placeholder={t('common.inputPlaceholder')} value={filters.query ?? ''}
                    onChange={event => setFilters({...filters, query: event.target.value})} />
                ),
              },
              {
                key: 'resourceType',
                label: t('metadata.type'),
                control: (
                  <Select aria-label={t('metadata.type')} placeholder={t('common.selectPlaceholder')} allowClear style={{width: '100%'}}
                    value={filters.resourceType} onChange={resourceType => setFilters({...filters, resourceType})}
                    options={resourceTypeOptions} />
                ),
              },
              {
                key: 'metadataKind',
                label: t('metadata.kind'),
                control: (
                  <Select aria-label={t('metadata.kind')} placeholder={t('common.selectPlaceholder')} allowClear style={{width: '100%'}}
                    value={filters.metadataKind} onChange={metadataKind => setFilters({...filters, metadataKind})}
                    options={metadataKindOptions} />
                ),
              },
              {
                key: 'catalogActivationVersion',
                label: t('catalog.version'),
                control: (
                  <Input aria-label={t('catalog.version')} placeholder={t('common.inputPlaceholder')} value={filters.catalogActivationVersion ?? ''}
                    onChange={event => setFilters({...filters, catalogActivationVersion: event.target.value})} />
                ),
              },
              {
                key: 'catalogScopeId',
                label: t('catalog.scopeId'),
                control: (
                  <Input aria-label={t('catalog.scopeId')} placeholder={t('common.inputPlaceholder')} value={filters.catalogScopeId ?? ''}
                    onChange={event => setFilters({...filters, catalogScopeId: event.target.value})} />
                ),
              },
              {
                key: 'lifecycle',
                label: t('metadata.lifecycle'),
                control: (
                  <Select aria-label={t('metadata.lifecycle')} placeholder={t('common.selectPlaceholder')} allowClear style={{width: '100%'}}
                    value={filters.lifecycle} onChange={lifecycle => setFilters({...filters, lifecycle})}
                    options={lifecycleOptions} />
                ),
              },
              {
                key: 'producerId',
                label: t('metadata.producer'),
                control: (
                  <Input aria-label={t('metadata.producer')} placeholder={t('common.inputPlaceholder')} value={filters.producerId ?? ''}
                    onChange={event => setFilters({...filters, producerId: event.target.value})} />
                ),
              },
              {
                key: 'permissionCode',
                label: t('metadata.permissions'),
                control: (
                  <Input aria-label={t('metadata.permissions')} placeholder={t('common.inputPlaceholder')} value={filters.permissionCode ?? ''}
                    onChange={event => setFilters({...filters, permissionCode: event.target.value})} />
                ),
              },
            ]}
            defaultVisibleCount={4}
            onSearch={() => setQuery({...filters, pageNo: 1})}
            onReset={resetFilters}
            loading={result.isFetching}
            searchLabel={t('metadata.search')}
            resetLabel={t('common.reset')}
            hiddenActiveCount={hiddenActiveCount}
          />
        </Space>
      )}
      pageState={{loading: false, error: undefined, empty: false}}
      table={(
        <div style={{flex: '1 1 0%', minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%'}}>
          {result.error && <Alert type="error" title={formatAdminError(result.error, t)} />}
          <WorkspaceTable<ResourceMetadata> rowKey={row => `${row.producerId}:${row.metadataKind}:${row.definitionKey}`}
            columns={columns} dataSource={result.data?.records ?? []} loading={result.isFetching}
            locale={{emptyText: t('common.empty')}}
            expandable={{expandedRowRender: row => <Descriptions column={1} size="small" bordered items={[
              {key: 'scope', label: t('catalog.scopeId'), children: row.catalogScope.catalogScopeId},
              {key: 'version', label: t('catalog.version'), children: row.catalogActivationVersion},
              {key: 'source', label: t('metadata.sourceVersion'), children: row.sourceVersion},
              {key: 'policy', label: t('metadata.policy'), children: <pre style={{whiteSpace: 'pre-wrap'}}>{JSON.stringify({target: row.target, policy: row.policy, i18nRefs: row.i18nRefs}, null, 2)}</pre>},
            ]} />}} />
        </div>
      )}
      pagination={{
        mode: 'page',
        current: query.pageNo ?? 1,
        pageSize: query.pageSize ?? DEFAULT_WORKSPACE_PAGE_SIZE,
        total: result.data?.page.total ?? 0,
        showSizeChanger: true,
        pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
        onChange: (pageNo, pageSize) => setQuery({...query, pageNo, pageSize}),
      }}
    />
  </div>
}
