import {DashboardLoading} from '@stellar-enclosure/stellar-enclosure-web-shared'
import type {ReactNode} from 'react'
import {Spin} from 'antd'
import {useInRouterContext, useLocation} from 'react-router-dom'
import {useAuth} from './AuthContext'
import LoginPage from './LoginPage'
import {usePageMessages} from '../i18n/AdminI18nProvider'

const isDashboardPath = (pathname: string): boolean => {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  return normalized === '/' || normalized === '/workbench' || normalized === '/dashboard' || normalized === '/overview'
}

function RoutedAuthLoading({description}: {description: string}) {
  const {pathname} = useLocation()
  if (isDashboardPath(pathname)) {
    return (
      <div style={{width: '100%', height: '100%', padding: 16, boxSizing: 'border-box', overflowY: 'auto'}}>
        <DashboardLoading
          loading
          description={description}
          kpiCount={4}
          chartColumns={[14, 10]}
          tableColumns={[24]}
        />
      </div>
    )
  }
  return (
    <div className="tianshu-content-loading" role="status" aria-live="polite">
      <Spin size="large" description={description} />
    </div>
  )
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const {t} = usePageMessages('common')
  const {authorized, loading} = useAuth()
  const inRouter = useInRouterContext()
  if (loading) {
    const description = t('auth.checking')
    if (inRouter) return <RoutedAuthLoading description={description} />
    return (
      <div className="tianshu-content-loading" role="status" aria-live="polite">
        <Spin size="large" description={description} />
      </div>
    )
  }
  if (!authorized) return <LoginPage/>
  return <>{children}</>
}
