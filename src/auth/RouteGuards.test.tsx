import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {RequireAuth} from './RouteGuards'

const auth = vi.hoisted(() => ({authorized: false, loading: true}))
vi.mock('./AuthContext', () => ({useAuth: () => auth}))
vi.mock('./LoginPage', () => ({default: () => <div>Sign in</div>}))

afterEach(cleanup)

describe('RequireAuth content loading', () => {
  it('keeps the Portal banner usable during a pending child session check', () => {
    const navigate = vi.fn()
    auth.loading = true
    render(<>
      <button onClick={navigate}>Portal applications</button>
      <main><RequireAuth><div>Private application</div></RequireAuth></main>
    </>)
    expect(screen.getByRole('status')).toHaveTextContent('校验统一登录态')
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('status'))
    expect(document.querySelector('.ant-spin-fullscreen')).toBeNull()
    expect(screen.queryByText('Private application')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'Portal applications'}))
    expect(navigate).toHaveBeenCalledOnce()
  })

  it('renders the sign-in page or private content when authentication settles', () => {
    auth.loading = false
    auth.authorized = false
    const view = render(<RequireAuth><div>Private application</div></RequireAuth>)
    expect(screen.getByText('Sign in')).toBeInTheDocument()
    auth.authorized = true
    view.rerender(<RequireAuth><div>Private application</div></RequireAuth>)
    expect(screen.getByText('Private application')).toBeInTheDocument()
    expect(screen.queryByText('Sign in')).not.toBeInTheDocument()
  })
})
