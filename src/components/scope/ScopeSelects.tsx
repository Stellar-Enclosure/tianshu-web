import { WorkspaceSearchField } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { Space } from 'antd'
import type { ReactNode } from 'react'
import { usePageMessages } from '../../i18n/AdminI18nProvider'
import AppSelect from './AppSelect'
import BizSelect from './BizSelect'
import EnvSelect from './EnvSelect'
import NamespaceSelect from './NamespaceSelect'

export type ScopeValue = {
  bizCode: string
  namespaceCode: string
  env: string
  appCode: string
}

type Props = {
  value: ScopeValue
  onChange: (value: ScopeValue) => void
  includeNamespace?: boolean
  includeApp?: boolean
  includeEnv?: boolean
  disabled?: boolean
  labeled?: boolean
}

export default function ScopeSelects({
  value,
  onChange,
  includeNamespace = true,
  includeApp = true,
  includeEnv = true,
  disabled = false,
  labeled = false,
}: Props) {
  const { t } = usePageMessages('common')
  const wrapField = (label: string, width: number, node: ReactNode) => labeled ? (
    <WorkspaceSearchField label={label} className="tianshu-inline-search-field">
      <span style={{ width, display: 'inline-block' }}>{node}</span>
    </WorkspaceSearchField>
  ) : (
    <span style={{ width, display: 'inline-block' }}>{node}</span>
  )
  const placeholder = labeled ? t('common.selectPlaceholder') : undefined
  return (
    <Space wrap>
      {wrapField(
        t('scope.bizLabel'),
        200,
        <BizSelect
          value={value.bizCode}
          disabled={disabled}
          placeholder={placeholder}
          ariaLabel={labeled ? t('scope.bizLabel') : undefined}
          onChange={(bizCode) =>
            onChange(
              includeNamespace
                ? { ...value, bizCode, namespaceCode: '', env: '', appCode: '' }
                : { ...value, bizCode, appCode: '' },
            )
          }
        />,
      )}
      {includeNamespace && wrapField(
        t('scope.namespaceLabel'),
        200,
        <NamespaceSelect
          value={value.namespaceCode}
          bizCode={value.bizCode}
          disabled={disabled}
          placeholder={placeholder}
          ariaLabel={labeled ? t('scope.namespaceLabel') : undefined}
          onChange={(namespaceCode) => onChange({ ...value, namespaceCode, env: '', appCode: '' })}
        />,
      )}
      {includeEnv && wrapField(
        t('scope.envLabel'),
        180,
        <EnvSelect
          value={value.env}
          bizCode={includeNamespace ? value.bizCode : ''}
          namespaceCode={includeNamespace ? value.namespaceCode : ''}
          disabled={disabled}
          placeholder={placeholder}
          ariaLabel={labeled ? t('scope.envLabel') : undefined}
          onChange={(env) =>
            onChange(includeNamespace ? { ...value, env, appCode: '' } : { ...value, env })
          }
        />,
      )}
      {includeApp && wrapField(
        t('scope.appLabel'),
        200,
        <AppSelect
          value={value.appCode}
          bizCode={value.bizCode}
          namespaceCode={includeNamespace ? value.namespaceCode : ''}
          env={includeNamespace ? value.env : ''}
          disabled={disabled}
          placeholder={placeholder}
          ariaLabel={labeled ? t('scope.appLabel') : undefined}
          onChange={(appCode) => onChange({ ...value, appCode })}
        />,
      )}
    </Space>
  )
}
