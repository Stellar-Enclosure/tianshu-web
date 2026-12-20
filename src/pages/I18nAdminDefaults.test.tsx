import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {App as AntdApp} from 'antd'
import {createMemoryRouter, RouterProvider} from 'react-router-dom'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {beginDdcSession, setDdcExpectedTenantId} from '../api/client'
import {fixtureT} from '../test/i18nFixture'
import I18nPage from './I18nPage'

const state = vi.hoisted(() => ({
  superAdmin: true, initialize: vi.fn(), pageEntries: vi.fn(), listLocales: vi.fn(),
  listPageCodes: vi.fn(), batchUpsertElement: vi.fn(), createLocale: vi.fn(),
}))
vi.mock('../auth/AuthContext', () => ({useAuth: () => ({superAdmin: state.superAdmin})}))
vi.mock('../api/adminI18n', () => ({initializeAdminI18n: state.initialize}))
vi.mock('../api/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/client')>(),
  ddcApi: vi.fn().mockResolvedValue([]),
}))
vi.mock('../api/i18nV2', () => ({i18nV2Api: {
  pageEntries: state.pageEntries, listLocales: state.listLocales, listPageCodes: state.listPageCodes,
  batchUpsertElement: state.batchUpsertElement, createLocale: state.createLocale,
}}))
vi.mock('../i18n/AdminI18nProvider', () => ({
  usePageMessages: (page: string) => ({t: fixtureT(page), locale: 'zh-CN'}),
}))

const show = () => {
  const client = new QueryClient({defaultOptions: {queries: {retry: false}}})
  const router = createMemoryRouter([{path: '/', element: <I18nPage />}], {
    initialEntries: ['/?bizCode=retail&namespaceCode=shop&env=prod&appCode=orders'],
  })
  return render(<QueryClientProvider client={client}><AntdApp><RouterProvider router={router} /></AntdApp></QueryClientProvider>)
}

describe('administration catalog explicit writes and scope', () => {
  beforeEach(() => {
    beginDdcSession()
    setDdcExpectedTenantId('tenant-a')
    state.superAdmin = true
    state.listLocales.mockReset().mockResolvedValue([
      {id: '1', localeCode: 'zh-CN', localeName: '简体中文', nativeName: '简体中文', isDefault: true, enabled: true, sortOrder: 10},
      {id: '2', localeCode: 'en-US', localeName: 'English', nativeName: 'English', isDefault: false, enabled: true, sortOrder: 20},
    ])
    state.listPageCodes.mockReset().mockResolvedValue([])
    state.pageEntries.mockReset().mockResolvedValue({records: [], page: {total: 0, pageNo: 1, pageSize: 50}})
    state.batchUpsertElement.mockReset().mockResolvedValue({created: 2, updated: 0})
    state.createLocale.mockReset()
    state.initialize.mockReset()
  })
  afterEach(() => { cleanup(); setDdcExpectedTenantId(undefined) })

  it('uses the platform scope and writes translations only after an explicit validated save', async () => {
    show()
    await waitFor(() => expect(state.pageEntries).toHaveBeenCalledWith({
      scope: 'PLATFORM', appCode: undefined, pageCode: undefined, elementKey: undefined,
      localeCode: undefined, keyword: undefined, pageNo: 1, pageSize: 50,
    }, expect.anything()))
    expect(state.initialize).not.toHaveBeenCalled()
    expect(state.batchUpsertElement).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: /新增元素文案/}))
    const modal = await screen.findByRole('dialog')
    expect(state.batchUpsertElement).not.toHaveBeenCalled()
    fireEvent.change(within(modal).getByPlaceholderText('例如：portal.home、tianshu.dashboard、common'), {target: {value: 'tianshu.si'}})
    fireEvent.change(within(modal).getByPlaceholderText('例如：header.title、action.create、table.col.status'), {target: {value: 'test.text'}})
    fireEvent.change(within(modal).getByPlaceholderText('输入 zh-CN 展示文本'), {target: {value: '测试文案'}})
    fireEvent.change(within(modal).getByPlaceholderText('输入 en-US 展示文本'), {target: {value: 'Test copy'}})
    fireEvent.click(within(modal).getByRole('button', {name: /保\s*存/}))
    await waitFor(() => expect(state.batchUpsertElement).toHaveBeenCalledWith({
      appCode: 'common', pageCode: 'tianshu.si', elementKey: 'test.text', description: '',
      translations: {'zh-CN': '测试文案', 'en-US': 'Test copy'},
    }, 'PLATFORM'))
    expect(state.batchUpsertElement).toHaveBeenCalledTimes(1)
    expect(state.initialize).not.toHaveBeenCalled()
  })

  it('prevents locale creation for non-super-admin users and never initializes legacy bundles', async () => {
    state.superAdmin = false
    show()
    await waitFor(() => expect(state.pageEntries).toHaveBeenCalled())
    expect(screen.queryByRole('button', {name: '初始化默认文案'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /语种管理/}))
    expect(within(await screen.findByRole('dialog')).getByRole('button', {name: /新增语种/})).toBeDisabled()
    expect(state.createLocale).not.toHaveBeenCalled()
    expect(state.initialize).not.toHaveBeenCalled()
  })
})
