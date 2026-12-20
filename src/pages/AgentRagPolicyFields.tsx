import {Col, Form, InputNumber, Row, Select, Switch} from 'antd'
import {usePageMessages} from '../i18n/AdminI18nProvider'

export type AgentRagPolicy = {
  orchestrationMode?: 'WORKFLOW' | 'AGENTIC' | 'AUTO'
  searchMode?: 'HYBRID' | 'VECTOR' | 'KEYWORD'
  maxRounds?: number
  maxToolCalls?: number
  maxModelCalls?: number
  topK?: number
  maxEvidenceTokens?: number
  timeoutSeconds?: number
  rerankEnabled?: boolean
  queryRewriteEnabled?: boolean
}

const defaults: Required<AgentRagPolicy> = {
  orchestrationMode: 'WORKFLOW', searchMode: 'HYBRID', maxRounds: 3, maxToolCalls: 8,
  maxModelCalls: 10, topK: 8, maxEvidenceTokens: 16000, timeoutSeconds: 60,
  rerankEnabled: false, queryRewriteEnabled: true,
}

const budgets = [
  ['maxRounds', 'ragMaxRounds', 1, 8],
  ['maxToolCalls', 'ragMaxToolCalls', 1, 32],
  ['maxModelCalls', 'ragMaxModelCalls', 1, 32],
  ['topK', 'ragTopK', 1, 30],
  ['maxEvidenceTokens', 'ragMaxEvidenceTokens', 1024, 64000],
  ['timeoutSeconds', 'ragTimeout', 5, 300],
] as const

export const validRagPolicyBudgets = (policy: AgentRagPolicy | undefined): boolean =>
  !policy || budgets.every(([key, , min, max]) =>
    policy[key] === undefined || Number.isInteger(policy[key]) && policy[key]! >= min && policy[key]! <= max)

export default function AgentRagPolicyFields({value, onChange}: {
  value: AgentRagPolicy | undefined
  onChange: (policy: AgentRagPolicy | undefined) => void
}) {
  const {t} = usePageMessages('tianshu.si')
  const effective = {...defaults, ...value}
  const change = <K extends keyof AgentRagPolicy>(key: K, next: AgentRagPolicy[K]) =>
    onChange({...value, [key]: next})
  return <>
    <Form.Item label={t('si.agent.ragEnabled')}>
      <Switch aria-label={t('si.agent.ragEnabled')} checked={value !== undefined}
        onChange={(checked) => onChange(checked ? {...defaults} : undefined)} />
    </Form.Item>
    {value !== undefined && <>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item label={t('si.agent.ragMode')}>
            <Select aria-label={t('si.agent.ragMode')} value={effective.orchestrationMode}
              onChange={(mode) => change('orchestrationMode', mode)}
              options={[
                {value: 'WORKFLOW', label: t('si.agent.ragWorkflow')},
                {value: 'AGENTIC', label: t('si.agent.ragAgentic')},
                {value: 'AUTO', label: t('si.agent.ragAuto')},
              ]} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label={t('si.agent.ragSearchMode')}>
            <Select aria-label={t('si.agent.ragSearchMode')} value={effective.searchMode}
              onChange={(mode) => change('searchMode', mode)}
              options={[
                {value: 'HYBRID', label: t('si.agent.ragHybrid')},
                {value: 'VECTOR', label: t('si.agent.ragVector')},
                {value: 'KEYWORD', label: t('si.agent.ragKeyword')},
              ]} />
          </Form.Item>
        </Col>
        {budgets.map(([key, label, min, max]) => <Col xs={24} sm={12} md={8} key={key}>
          <Form.Item label={t('si.agent.' + label)}>
            <InputNumber aria-label={t('si.agent.' + label)} min={min} max={max} precision={0}
              value={effective[key]} onChange={(next) => change(key, next ?? defaults[key])} style={{width: '100%'}} />
          </Form.Item>
        </Col>)}
        <Col xs={24} md={12}>
          <Form.Item label={t('si.agent.ragRerank')}>
            <Switch aria-label={t('si.agent.ragRerank')} checked={effective.rerankEnabled}
              onChange={(enabled) => change('rerankEnabled', enabled)} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label={t('si.agent.ragQueryRewrite')}>
            <Switch aria-label={t('si.agent.ragQueryRewrite')} checked={effective.queryRewriteEnabled}
              onChange={(enabled) => change('queryRewriteEnabled', enabled)} />
          </Form.Item>
        </Col>
      </Row>
    </>}
  </>
}
