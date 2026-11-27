import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setVisibility, useClock } from '../../stores/runtime'
import { weatherQuotes } from '../../theme/weatherQuotes'
import { createWeatherLoop } from './WeatherCanvasEngine'
import { WeatherStage } from './WeatherStage'

afterEach(() => {
  cleanup()
  setVisibility(false)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('weather lifecycle', () => {
  it('synchronously cancels and restarts animation frames with native visibility', () => {
    const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(17)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue({ setTransform: vi.fn(), clearRect: vi.fn() } as unknown as CanvasRenderingContext2D)
    const dispose = createWeatherLoop(canvas, 'rain', 1, false)!
    expect(request).not.toHaveBeenCalled()
    setVisibility(true)
    expect(request).toHaveBeenCalledTimes(1)
    setVisibility(false)
    expect(cancel).toHaveBeenCalledWith(17)
    expect(document.documentElement.dataset.visible).toBe('false')
    setVisibility(true)
    expect(request).toHaveBeenCalledTimes(2)
    dispose()
    expect(cancel).toHaveBeenCalledTimes(2)
  })

  it('stops its clock while hidden and synchronizes immediately on wake', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 26, 10, 55, 50))
    const { result } = renderHook(useClock)
    expect(vi.getTimerCount()).toBe(0)
    act(() => setVisibility(true))
    expect(vi.getTimerCount()).toBe(1)
    act(() => vi.advanceTimersByTime(10_000))
    expect(result.current.getMinutes()).toBe(56)
    act(() => setVisibility(false))
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(4 * 60_000)
    expect(result.current.getMinutes()).toBe(56)
    act(() => setVisibility(true))
    expect(result.current.getHours()).toBe(11)
  })

  it('provides three unique quotes per scene and advances the displayed quote on click', () => {
    for (const quotes of Object.values(weatherQuotes)) expect(new Set(quotes).size).toBeGreaterThanOrEqual(3)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    HTMLImageElement.prototype.decode ??= () => Promise.resolve()
    const status = render(<WeatherStage city="濮阳" now={new Date(2026, 10, 26, 10, 22)} />)
    const quote = status.getByRole('button', { name: weatherQuotes.sunny[0] })
    act(() => quote.click())
    expect(quote.textContent).toBe(weatherQuotes.sunny[1])
  })
})
