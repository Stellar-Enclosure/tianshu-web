import {Alert, Button, Empty, Skeleton} from 'antd'
import type {CSSProperties} from 'react'
import type {PageStateProps} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {usePageMessages} from '../../i18n/AdminI18nProvider'
import {formatAdminError} from '../../i18n/errors'

const CENTER_FILL_STYLE: CSSProperties = {
  flex: '1 1 0%',
  width: '100%',
  height: '100%',
  minHeight: 180,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
}

export function AdminPageState({loading, error, empty, emptyDescription, skeleton, showPartial = false, onRetry, children}: PageStateProps) {
  const {t} = usePageMessages('common')
  if (loading) {
    return (
      <div style={CENTER_FILL_STYLE}>
        <div style={{width: '100%', maxWidth: 720}}>
          {skeleton ?? <Skeleton active paragraph={{rows: 5}} />}
        </div>
      </div>
    )
  }
  if (error !== null && error !== undefined) {
    const message = formatAdminError(error, t)
    const banner = <Alert type="error" showIcon title={showPartial ? t('error.partial', {message}) : message}
      action={onRetry ? <Button size="small" onClick={onRetry}>{t('common.retry')}</Button> : undefined}
      style={{marginBottom: showPartial ? 12 : 0}} />
    if (showPartial) {
      return (
        <div style={{flex: '1 1 0%', display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%'}}>
          <div style={{flex: '0 0 auto', padding: '8px 12px 0'}}>{banner}</div>
          <div style={{flex: '1 1 0%', display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%'}}>{children}</div>
        </div>
      )
    }
    return (
      <div style={CENTER_FILL_STYLE}>
        <div style={{width: '100%', maxWidth: 640}}>{banner}</div>
      </div>
    )
  }
  if (empty) {
    return (
      <div style={CENTER_FILL_STYLE}>
        <Empty description={emptyDescription ?? t('common.empty')} />
      </div>
    )
  }
  return children
}
