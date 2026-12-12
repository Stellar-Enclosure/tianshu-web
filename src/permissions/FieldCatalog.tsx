import {usePermission} from '@stellar-enclosure/stellar-enclosure-web-shared/react-permissions'
import {createContext, useContext, type ReactNode} from 'react'
import {useQuery} from '@tanstack/react-query'
import {
  catalogScopeKey,
  evaluateFieldAccess,
  isCatalogScope,
  loadFieldCatalog,
  type BackendFieldCatalog,
  type PermissionSnapshot,
} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {ddcApi} from '../api/client'
import {TIANQUAN_SESSION_ISSUER} from '../auth/tianquanSession'
import {useAuth} from '../auth/AuthContext'
import {fieldReferences, inputFields} from './fieldReferences'

const CatalogContext = createContext<BackendFieldCatalog | null>(null)

const isCatalogCurrentForSnapshot = (
  catalog: BackendFieldCatalog | null,
  snapshot: PermissionSnapshot,
): catalog is BackendFieldCatalog =>
  Boolean(
    catalog
    && isCatalogScope(catalog.catalogScope)
    && catalogScopeKey(catalog.catalogScope) === catalogScopeKey(snapshot.catalogScope)
    && catalog.catalogVersion === snapshot.catalogVersion
    && catalog.fields
    && typeof catalog.fields === 'object'
    && !Array.isArray(catalog.fields),
  )

export function FieldCatalogProvider({children}: {children: ReactNode}) {
  const {authorization} = useAuth()
  const query = useQuery({
    queryKey: ['tianshu-field-catalog', authorization?.binding],
    queryFn: ({signal}) => loadFieldCatalog(fieldReferences.map(reference => reference.key), query =>
      ddcApi<BackendFieldCatalog>(`/api/v1/authorization/field-catalog?${query}`, {signal})),
    enabled: !!authorization && authorization.snapshot.issuer !== TIANQUAN_SESSION_ISSUER,
    staleTime: 30_000,
    retry: false,
  })
  return <CatalogContext.Provider value={authorization && !query.error ? query.data ?? null : null}>{children}</CatalogContext.Provider>
}

/**
 * Defaults to writable when the actor holds a current valid authorization snapshot and
 * the field catalog is unavailable or has a differing version, so forms are governed by
 * action permissions unless an active field catalog explicitly restricts a field.
 */
export function useDdcWritable(dto: keyof typeof inputFields): boolean {
  const catalog = useContext(CatalogContext)
  const {authorization} = useAuth()
  const snapshot = authorization?.snapshot ?? null
  const binding = authorization?.binding ?? null
  const permission = usePermission(snapshot, binding)
  if (!permission.allows({access: 'PUBLIC'}) || !snapshot) return false
  if (!isCatalogCurrentForSnapshot(catalog, snapshot)) return true
  return inputFields[dto].every(key =>
    !Object.hasOwn(catalog.fields, key) || evaluateFieldAccess(key, catalog, snapshot, binding).writable)
}
