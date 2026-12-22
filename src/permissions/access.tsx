import {usePageMessages} from '../i18n/AdminI18nProvider'
import type {ReactNode} from 'react'
import {Alert, Button} from 'antd'
import {usePermission} from '@stellar-enclosure/stellar-enclosure-web-shared/react-permissions'
import type {ResourceKey} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {useAuth} from '../auth/AuthContext'
import {resources} from './resources'
import {allowsTianquanModelingAction, allowsTianquanResource, isTianquanSnapshot, type modelingPermissions} from './tianquan'
import {useCallback, useMemo} from 'react'

export type DdcResourceKey = ResourceKey<typeof resources>

export function useDdcResourceChecker() {
  const {authorization} = useAuth()
  const permission = usePermission(authorization?.snapshot ?? null, authorization?.binding ?? null)
  const allowsResource = useCallback((key: string): boolean => {
    if (authorization && isTianquanSnapshot(authorization.snapshot)) {
      return allowsTianquanResource(key, authorization.snapshot, authorization.binding)
    }
    const resource = resources.find(value => value.key === key)
    return resource ? permission.allows('requirement' in resource ? resource.requirement : {access: resource.access}) : false
  }, [authorization, permission])
  return useMemo(() => ({...permission, allowsResource}), [permission, allowsResource])
}

export function useDdcPermission(resourceKey: DdcResourceKey): boolean {
  return useDdcResourceChecker().allowsResource(resourceKey)
}

export function useModelingActions(module: keyof typeof modelingPermissions) {
  const {authorization} = useAuth()
  const allows = (action: 'create' | 'edit' | 'delete' | 'sync') => {
    if (!authorization) return false
    if (!isTianquanSnapshot(authorization.snapshot)) return true
    return allowsTianquanModelingAction(module, action, authorization.snapshot, authorization.binding)
  }
  return {canCreate: allows('create'), canEdit: allows('edit'), canDelete: allows('delete'), canSync: allows('sync')}
}

export function RequirePermission({resourceKey, children}: {resourceKey: DdcResourceKey; children: ReactNode}) {
  const {t} = usePageMessages('common')
  return useDdcPermission(resourceKey) ? children : <Alert type="warning" title={t('error.forbidden')} />
}

export function PermissionButton({resourceKey, disabled, ...props}: import('antd').ButtonProps & {resourceKey: DdcResourceKey}) {
  const allowed = useDdcPermission(resourceKey)
  return <Button {...props} disabled={!allowed || disabled} />
}
