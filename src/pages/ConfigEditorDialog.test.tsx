import {fireEvent, screen, waitFor} from '@testing-library/react'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {setDdcUnauthorizedHandler} from '../api/client'
import type {DdcConfig} from '../api/types'
import {renderWithQueryClient} from '../test/renderWithQueryClient'
import ConfigEditorDialog from './ConfigEditorDialog'

vi.mock('../components/scope/ScopeSelects', () => ({
  default: ({ onChange, disabled }: {
    onChange: (scope: { bizCode: string; namespaceCode: string; env: string; appCode: string }) => void
    disabled?: boolean
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange({ bizCode: 'pay', namespaceCode: 'default', env: 'dev', appCode: 'orders' })}
    >
      选择测试作用域
    </button>
  ),
}))

const record = (data: unknown) => ({
  success: true, code: 0, status: 'SUCCESS', message: '', data, traceId: 't', timestamp: 1,
})

const jsonResponse = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

const config: DdcConfig = {
  id: 'cfg-1', bizCode: 'pay', appCode: 'orders', env: 'dev', visibleNamespaces: ['default'],
  resourceName: 'application.yml', content: 'feature:\n  enabled: true\n', format: 'YAML',
  currentVersion: 3, description: '业务配置', updatedAt: '2026-08-08T00:00:00Z',
}

describe('ConfigEditorDialog', () => {
  beforeEach(() => {
    setDdcUnauthorizedHandler(() => {})
    vi.stubGlobal('fetch', vi.fn())
  })

  it('creates one YAML document without legacy key, type, or default fields', async () => {
    const onSaved = vi.fn()
    vi.mocked(fetch).mockImplementation((input) => {
      if (String(input).includes('/namespace-env-app-bindings')) {
        return Promise.resolve(jsonResponse(record([{ enabled: true }])))
      }
      return Promise.resolve(jsonResponse(record(config)))
    })

    renderWithQueryClient(
      <ConfigEditorDialog
        open
        config={null}
        defaultScope={{ bizCode: '', namespaceCode: '', env: '', appCode: '' }}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )

    expect(await screen.findByText('新建 application.yml')).toBeInTheDocument()
    expect(screen.queryByText('配置 Key')).not.toBeInTheDocument()
    expect(screen.queryByText('值类型')).not.toBeInTheDocument()
    expect(screen.queryByText('默认值')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '选择测试作用域' }))
    fireEvent.change(screen.getByLabelText('YAML 内容'), { target: { value: 'feature:\n  enabled: false\n' } })
    fireEvent.change(screen.getByLabelText('描述'), { target: { value: '支付业务配置' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    const create = vi.mocked(fetch).mock.calls.find(([input, init]) =>
      String(input) === 'https://tianshu.example.invalid/api/v1/tianshu/configs' && init?.method === 'POST')
    expect(create).toBeDefined()
    expect(JSON.parse(String(create?.[1]?.body))).toEqual({
      bizCode: 'pay', namespaceCode: 'default', env: 'dev', appCode: 'orders',
      resourceName: 'application.yml', content: 'feature:\n  enabled: false\n', format: 'YAML',
      description: '支付业务配置',
    })
  })

  it('shows server-classified deleted keys and Secret references without saving or publishing', async () => {
    const onSaved = vi.fn()
    vi.mocked(fetch).mockResolvedValue(jsonResponse(record({
      publishedRevision: '2', rolloutRequired: true,
      changes: [{key: 'feature.removed', mode: 'HOT', change: 'REMOVED'}],
      secretReferences: [{key: 'db.password', name: 'database-credentials', version: '8'}],
      targets: [{bindingId: 'orders-app', clusterId: 'dev-1', namespace: 'apps', workloadName: 'orders'}],
    })))
    renderWithQueryClient(<ConfigEditorDialog open config={config}
      defaultScope={{bizCode: '', namespaceCode: '', env: '', appCode: ''}}
      onClose={() => {}} onSaved={onSaved} />)
    const editor = await screen.findByLabelText('YAML 内容')
    await waitFor(() => expect(editor).toHaveValue(config.content))
    fireEvent.click(screen.getByRole('button', {name: /预\s*览\s*发\s*布/}))
    expect(await screen.findByText('feature.removed')).toBeInTheDocument()
    expect(screen.getByText('db.password / database-credentials / 8')).toBeInTheDocument()
    expect(screen.getByText('dev-1 / apps / orders')).toBeInTheDocument()
    const [url, request] = vi.mocked(fetch).mock.calls[0]
    expect(new URL(String(url)).pathname).toBe('/api/v1/tianshu/configs/preview')
    expect(request).toMatchObject({method: 'POST', credentials: 'same-origin'})
    expect(JSON.parse(String(request?.body))).toMatchObject({configId: 'cfg-1', expectedVersion: 3, content: config.content})
    fireEvent.change(editor, {target: {value: 'feature: {}'}})
    await waitFor(() => expect(screen.queryByText('feature.removed')).toBeNull())
    expect(onSaved).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('updates YAML with the optimistic current version', async () => {
    const onSaved = vi.fn()
    vi.mocked(fetch).mockResolvedValue(jsonResponse(record(config)))

    renderWithQueryClient(
      <ConfigEditorDialog
        open
        config={config}
        defaultScope={{ bizCode: '', namespaceCode: '', env: '', appCode: '' }}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )

    const editor = await screen.findByLabelText('YAML 内容')
    await waitFor(() => expect(editor).toHaveValue(config.content))
    fireEvent.change(editor, { target: { value: 'feature:\n  enabled: false\n' } })
    fireEvent.change(screen.getByLabelText('变更原因'), { target: { value: '关闭功能' } })
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    const update = vi.mocked(fetch).mock.calls.find(([input, init]) =>
      String(input) === 'https://tianshu.example.invalid/api/v1/tianshu/configs/cfg-1' && init?.method === 'PUT')
    expect(JSON.parse(String(update?.[1]?.body))).toEqual({
      content: 'feature:\n  enabled: false\n',
      changeReason: '关闭功能',
      currentVersion: 3,
    })
  })

  it('uses a viewport-safe width on narrow screens', async () => {
    renderWithQueryClient(
      <ConfigEditorDialog
        open
        config={config}
        defaultScope={{ bizCode: '', namespaceCode: '', env: '', appCode: '' }}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )

    await screen.findByText('编辑 application.yml')
    expect(document.querySelector('.ant-modal'))
      .toHaveStyle({ width: 'calc(100vw - 24px)' })
  })
})
