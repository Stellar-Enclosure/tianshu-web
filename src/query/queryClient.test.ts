import {focusManager, onlineManager, QueryObserver} from '@tanstack/react-query'
import {afterEach, expect, it, vi} from 'vitest'
import {createDdcQueryClient} from './queryClient'

afterEach(() => {
  focusManager.setFocused(undefined)
  onlineManager.setOnline(true)
  vi.useRealTimers()
})

it('keeps an entered page idle across stale time, focus and reconnect until explicitly refreshed', async () => {
  vi.useFakeTimers()
  const client = createDdcQueryClient()
  const request = vi.fn(async () => ({items: []}))
  const observer = new QueryObserver(client, {queryKey: ['idle-page'], queryFn: request})
  client.mount()
  const unsubscribe = observer.subscribe(() => {})
  try {
    await observer.refetch()
    expect(request).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(120_000)
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(request).toHaveBeenCalledOnce()

    await observer.refetch()
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    unsubscribe()
    client.unmount()
    client.clear()
  }
})
