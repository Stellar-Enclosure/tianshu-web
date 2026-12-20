import { DEFAULT_WORKSPACE_PAGE_SIZE } from '@stellar-enclosure/stellar-enclosure-web-shared'
import { useCallback, useState } from 'react'

export function usePageState(initialPageSize = DEFAULT_WORKSPACE_PAGE_SIZE) {
  const [page, setPage] = useState({ pageNo: 1, pageSize: initialPageSize, revision: 0 })

  const resetPage = useCallback(() => {
    setPage((current) => ({ ...current, pageNo: 1, revision: current.revision + 1 }))
  }, [])

  const onTableChange = useCallback((pageNo: number, pageSize: number) => {
    setPage((current) => ({
      pageNo: current.pageSize === pageSize ? pageNo : 1,
      pageSize,
      revision: current.revision,
    }))
  }, [])

  return { page, resetPage, onTableChange }
}
