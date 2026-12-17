import {usePageMessages, type AdminTranslate} from '../../i18n/AdminI18nProvider'
import { useQuery } from '@tanstack/react-query'
import { ddcApi } from '../../api/client'

export type ScopeOption = { value: string; label: string }

export const scopeOptionQueryKey = ['tianshu', 'scope-options'] as const

export const scopeOptionKey = (path: string) => [
  ...scopeOptionQueryKey,
  path,
] as const

export const withParams = (
  path: string,
  values: Record<string, string>,
): string => {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    const trimmed = value.trim()
    if (trimmed !== '') params.set(key, trimmed)
  })
  const query = params.toString()
  return query === '' ? path : `${path}?${query}`
}

const toOptions = (data: unknown, t: AdminTranslate): ScopeOption[] => {
  if (!Array.isArray(data)) return []
  return data
    .filter((item) => {
      if (typeof item === 'string') return true
      const record = item as Record<string, unknown>
      return record.enabled !== false
    })
    .map((item) => {
      if (typeof item === 'string') return { value: item, label: item }
      const record = item as Record<string, unknown>
      const name = String(
        record.bizName
          ?? record.appName
          ?? record.namespace
          ?? record.description
          ?? '',
      ).trim()
      const code = String(
        record.appCode
          ?? record.namespaceCode
          ?? record.envCode
          ?? record.bizCode
          ?? '',
      )
      return { value: code, label: name ? t('scope.optionLabel', {code, name}) : code }
    })
    .filter((option) => option.value !== '')
}

export function useScopeOption(path: string) {
  const {t} = usePageMessages('common')
  return useQuery({
    queryKey: scopeOptionKey(path),
    queryFn: ({ signal }) => ddcApi<unknown>(path, { signal }),
    select: (data) => toOptions(data, t),
    staleTime: 0,
    refetchOnMount: 'always',
  })
}
