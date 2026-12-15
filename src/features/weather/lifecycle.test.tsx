import { act, cleanup, fireEvent, render, renderHook, within } from '@testing-library/react'
import * as weatherService from '../../services/weatherService'
import type { WeatherSnapshot } from '../../services/weatherService'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setVisibility, useClock, useVisual } from '../../stores/runtime'
import { weatherQuotes } from '../../theme/weatherQuotes'
import { CityPickerSheet } from './CityPickerSheet'
import { createWeatherLoop, resolveEffectMode, resolveWeatherScale } from './WeatherCanvasEngine'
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
    expect(dispose).toBeTypeOf('function')
    dispose()
    expect(cancel).toHaveBeenCalledTimes(2)
  })

  it('distinguishes cloudy sky from clear sunny and scales particle density by weather intensity', () => {
    expect(resolveEffectMode('sunny', '多云')).toBe('cloudy')
    expect(resolveEffectMode('sunny', '晴间多云')).toBe('cloudy')
    expect(resolveEffectMode('sunny', '阴')).toBe('cloudy')
    expect(resolveEffectMode('sunny', '晴')).toBe('sunny')
    expect(resolveEffectMode('snow', '中雪')).toBe('snow')
    expect(resolveEffectMode('mist', '雾')).toBe('mist')

    expect(resolveWeatherScale('暴雪')).toBeGreaterThan(1)
    expect(resolveWeatherScale('大雨')).toBeGreaterThan(1)
    expect(resolveWeatherScale('小雪')).toBeLessThan(1)
    expect(resolveWeatherScale('多云')).toBe(1)
    expect(resolveWeatherScale(undefined)).toBe(1)
  })

  it('renders weather canvas above vignette so natural effects are not darkened by the photo mask', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const stage = render(<WeatherStage city="兰考" now={new Date(2026, 11, 15, 9, 10)} forecastOpen={false} onToggleForecast={() => {}} />)
    const hero = stage.container.querySelector('.weather-hero')!
    const vignette = hero.querySelector('.weather-vignette')!
    const canvas = hero.querySelector('.weather-canvas')!
    expect(Boolean(vignette.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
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
    const status = render(<WeatherStage city="濮阳" now={new Date(2026, 10, 26, 10, 22)} forecastOpen={false} onToggleForecast={() => {}} />)
    const quote = status.getByRole('button', { name: weatherQuotes.sunny[0] })
    act(() => quote.click())
    expect(quote.textContent).toBe(weatherQuotes.sunny[1])
  })

  it('switches the metric region to the selected city dates and excludes expired cache days', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const onToggleForecast = vi.fn()
    const weather: WeatherSnapshot = {
      scene: 'starry', temp: 5, tempMin: -3, tempMax: 9, feelsLike: 3, humidity: 71,
      aqi: 171, aqiLevel: '中度', weatherText: '晴夜', isStale: true, fetchedAt: 0,
      cityKey: '34.83,114.82', source: 'open_meteo',
      forecast: {
        utcOffsetSeconds: 28800,
        days: [
          { date: '2026-12-10', scene: 'rain', weatherText: '大雨', tempMin: -3, tempMax: 9 },
          { date: '2026-12-11', scene: 'snow', weatherText: '中雪', tempMin: -5, tempMax: 2 },
          { date: '2026-12-12', scene: 'sunny', weatherText: '晴', tempMin: -3, tempMax: 7 },
        ],
      },
    }
    const props = { city: '兰考', now: new Date('2026-12-10T16:05:00Z'), weather, onToggleForecast }
    const stage = render(<WeatherStage {...props} forecastOpen={false} />)
    expect(stage.getByText('空气湿度')).toBeTruthy()
    const toggle = stage.getByRole('button', { name: /^3 天预报/ })
    fireEvent.click(toggle)
    expect(onToggleForecast).toHaveBeenCalledOnce()

    stage.rerender(<WeatherStage {...props} forecastOpen />)
    const forecast = within(stage.getByRole('group', { name: '3 天预报' }))
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(forecast.getByText('今天').getAttribute('datetime')).toBe('2026-12-11')
    expect(forecast.getByText('中雪')).toBeTruthy()
    expect(forecast.getByText('最高 2°，最低 -5°')).toBeTruthy()
    expect(forecast.getByText('后天').getAttribute('datetime')).toBe('2026-12-13')
    expect(forecast.getByText('暂无预报')).toBeTruthy()
    expect(forecast.queryByText('大雨')).toBeNull()
    expect(stage.getByText('晴夜 · 缓存')).toBeTruthy()

    stage.rerender(<WeatherStage {...props} now={new Date('2026-12-13T16:00:00Z')} forecastOpen />)
    expect(forecast.getByRole('status').textContent).toBe('暂无可用预报')
    stage.rerender(<WeatherStage {...props} weather={{ ...weather, forecast: null }} forecastOpen loading />)
    expect(forecast.getByRole('status').textContent).toBe('正在更新预报…')
  })

  it('exposes auto vs manual city mode in the city button tooltip', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const stage = render(<WeatherStage city="郑州" region="河南省 · 郑州市" cityMode="auto" now={new Date(2026, 11, 13, 13, 20)} forecastOpen={false} onToggleForecast={() => {}} />)
    const cityBtn = stage.getByRole('button', { name: '郑州 · 河南省 · 郑州市' })
    expect(cityBtn.getAttribute('data-tip')).toContain('自动定位')

    stage.rerender(<WeatherStage city="兰考" region="河南省 · 开封市" cityMode="manual" now={new Date(2026, 11, 13, 13, 20)} forecastOpen={false} onToggleForecast={() => {}} />)
    expect(stage.getByRole('button', { name: '兰考 · 河南省 · 开封市' }).getAttribute('data-tip')).toContain('手动锁定')
  })

  it('toggles auto-locate switch via setCityMode without turning it off on city selection', async () => {
    useVisual.setState({
      cityMode: 'auto',
      city: { name: '郑州', region: '河南省 · 郑州市', lat: 34.758, lon: 113.665 },
      recentCities: [],
    })
    const setModeSpy = vi.spyOn(weatherService, 'setCityMode').mockResolvedValue({} as never)
    const locateSpy = vi.spyOn(weatherService, 'autoLocateCity').mockResolvedValue({
      name: '郑州', region: '河南省 · 郑州市', lat: 34.758, lon: 113.665,
    })

    const sheet = render(<CityPickerSheet onClose={() => {}} />)
    const toggle = sheet.getByRole('checkbox', { name: /自动定位当前位置/ }) as HTMLInputElement
    expect(toggle.checked).toBe(true)

    fireEvent.click(toggle)
    expect(setModeSpy).toHaveBeenCalledWith('manual')

    act(() => useVisual.setState({ cityMode: 'manual' }))
    fireEvent.click(sheet.getByRole('checkbox', { name: /自动定位当前位置/ }))
    expect(setModeSpy).toHaveBeenCalledWith('auto')
    await Promise.resolve()
    expect(locateSpy).toHaveBeenCalledOnce()
  })
})
