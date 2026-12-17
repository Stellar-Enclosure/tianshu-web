import { Flex, Typography } from 'antd'
import type { ReactNode } from 'react'

type Props = {
  title: string
  description?: string
  extra?: ReactNode
}

export default function AdminPageHeader({ title, extra }: Props) {
  return (
    <Flex justify="space-between" align="center" gap={16} wrap style={{ flex: '0 0 auto' }}>
      <Typography.Title level={3} style={{ margin: 0 }}>{title}</Typography.Title>
      {extra}
    </Flex>
  )
}
