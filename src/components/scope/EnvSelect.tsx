import {usePageMessages} from '../../i18n/AdminI18nProvider'
import { Select, type SelectProps } from 'antd'
import { useScopeOption, withParams } from './useScopeOptions'

type Props = {
  value?: string
  onChange?: (value: string) => void
  bizCode?: string
  namespaceCode?: string
  disabled?: boolean
  placeholder?: string
  ariaLabel?: string
}

const filterOption: SelectProps['filterOption'] = (input, option) => {
  const needle = input.trim().toLowerCase()
  if (!needle) return true
  return String(option?.value ?? '').toLowerCase().includes(needle)
    || String(option?.label ?? '').toLowerCase().includes(needle)
}

export default function EnvSelect({ value, onChange, bizCode = '', namespaceCode = '', disabled, placeholder, ariaLabel }: Props) {
  const {t} = usePageMessages('common')
  const query = useScopeOption(withParams(
    '/api/v1/tianshu/envs',
    { bizCode, namespaceCode },
  ))
  const envs = query.data ?? []
  return (
    <Select<string>
      aria-label={ariaLabel}
      allowClear
      showSearch
      value={value || undefined}
      onChange={(next) => onChange?.(next ?? '')}
      options={envs.map((option) => ({ value: option.value, label: option.label }))}
      filterOption={filterOption}
      loading={query.isFetching}
      disabled={disabled}
      placeholder={placeholder ?? t('scope.envPlaceholder')}
      style={{ width: '100%' }}
      notFoundContent={t('scope.noOptions')}
    />
  )
}
