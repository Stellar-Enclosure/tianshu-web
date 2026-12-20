import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { usePageState } from './usePageState'

describe('usePageState', () => {
  it('resets page number when filters or page size change', () => {
    const { result } = renderHook(() => usePageState())

    expect(result.current.page).toEqual({ pageNo: 1, pageSize: 50, revision: 0 })

    act(() => result.current.onTableChange(3, 50))
    expect(result.current.page).toEqual({ pageNo: 3, pageSize: 50, revision: 0 })

    act(() => result.current.resetPage())
    expect(result.current.page).toEqual({ pageNo: 1, pageSize: 50, revision: 1 })

    act(() => result.current.onTableChange(2, 100))
    expect(result.current.page).toEqual({ pageNo: 1, pageSize: 100, revision: 1 })
  })
})
