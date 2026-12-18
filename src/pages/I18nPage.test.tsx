import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { App as AntdApp } from 'antd'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDdcQueryClient } from '../query/queryClient'
import { permissionSnapshot } from '../test/permissionFixture'
import I18nPage from './I18nPage'

const mockAuthState = vi.hoisted(() => ({
  identity: 'admin',
  tenantId: '1001',
  superAdmin: true,
  sessionGeneration: 1,
  authorized: true,
  authorization: null as null | {
    snapshot: ReturnType<typeof permissionSnapshot>
    binding: ReturnType<typeof permissionSnapshot> & { requestEpoch: number }
  },
}))

mockAuthState.authorization = (() => {
  const snapshot = permissionSnapshot('1001')
  return { snapshot, binding: { ...snapshot, requestEpoch: 1 } }
})()

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockAuthState,
}))

vi.mock('../i18n/AdminI18nProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../i18n/AdminI18nProvider')>()
  return {
    ...actual,
    usePageMessages: () => ({
      t: (key: string) => key,
      locale: 'zh-CN',
      messages: {},
      source: 'test',
    }),
  }
})

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    ddcApi: vi.fn(() => Promise.resolve([
      { id: '1', bizCode: 'ziwei', appCode: 'tianshu', appName: '天枢', enabled: true },
    ])),
  }
})

const i18nV2Mock = vi.hoisted(() => ({
  listLocales: vi.fn(),
  createLocale: vi.fn(),
  updateLocale: vi.fn(),
  deleteLocale: vi.fn(),
  pageEntries: vi.fn(),
  listPageCodes: vi.fn(),
  createEntry: vi.fn(),
  updateEntry: vi.fn(),
  deleteEntry: vi.fn(),
  batchUpsertElement: vi.fn(),
  queryRuntimePages: vi.fn(),
}))

vi.mock('../api/i18nV2', () => ({
  i18nV2Api: i18nV2Mock,
}))

beforeEach(() => {
  i18nV2Mock.listLocales.mockReset().mockResolvedValue([
    { id: '1', localeCode: 'zh-CN', localeName: '简体中文', nativeName: '简体中文', isDefault: true, enabled: true, sortOrder: 10, description: '' },
    { id: '2', localeCode: 'en-US', localeName: 'English', nativeName: 'English (US)', isDefault: false, enabled: true, sortOrder: 20, description: '' },
  ])
  i18nV2Mock.listPageCodes.mockReset().mockResolvedValue([
    { appCode: 'common', pageCode: 'common', elementCount: 1, entryCount: 2 },
  ])
  i18nV2Mock.pageEntries.mockReset().mockResolvedValue({
    records: [
      { id: '10', scope: 'PLATFORM', appCode: 'common', pageCode: 'common', elementKey: 'action.save', localeCode: 'zh-CN', textValue: '保存', description: '', enabled: true },
      { id: '11', scope: 'PLATFORM', appCode: 'common', pageCode: 'common', elementKey: 'action.save', localeCode: 'en-US', textValue: 'Save', description: '', enabled: true },
    ],
    page: { pageNo: 1, pageSize: 20, total: 2, totalPages: 1, hasPrevious: false, hasNext: false },
  })
  i18nV2Mock.queryRuntimePages.mockReset().mockResolvedValue({
    locale: 'en-US',
    defaultLocale: 'zh-CN',
    pages: { common: { 'action.save': 'Save' } },
    elements: { 'action.save': 'Save' },
  })
})

afterEach(() => {
  cleanup()
})

describe('I18nPage v2', () => {
  it('renders single element entries table without tabs/tenant-override and opens Manage Locales modal', async () => {
    const qc = createDdcQueryClient()
    render(
      <AntdApp>
        <QueryClientProvider client={qc}>
          <I18nPage />
        </QueryClientProvider>
      </AntdApp>,
    )

    expect(await screen.findByTestId('tianshu-i18n-v2-page')).toBeInTheDocument()
    expect(await screen.findByText('保存')).toBeInTheDocument()
    expect(screen.getByText('Save')).toBeInTheDocument()
    expect(screen.queryByText('v2.scope.tenant')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()

    // Click Manage Locales button to open the locale management modal
    fireEvent.click(screen.getByTestId('btn-manage-locales'))
    await waitFor(() => {
      expect(screen.getByText('zh-CN')).toBeInTheDocument()
      expect(screen.getByText('en-US')).toBeInTheDocument()
    })
  })
})
