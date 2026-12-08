import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setVisibility, useVisual } from '../../stores/runtime'
import { MiniWidgetView } from './MiniWidgetView'

beforeEach(() => {
  HTMLImageElement.prototype.decode ??= () => Promise.resolve()
  useVisual.setState({
    scene: 'snow',
    weatherPhotoEnabled: true,
    weatherFxEnabled: true,
    weatherFxIntensity: 'normal',
    sceneReady: true,
    miniAlwaysOnTop: true,
  })
  setVisibility(false)
})

afterEach(() => {
  cleanup()
  setVisibility(false)
  vi.restoreAllMocks()
})

describe('MiniWidgetView weather atmosphere', () => {
  it('renders scene photo, particle canvas, and vignette, and respects weatherPhotoEnabled', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const view = render(
      <MiniWidgetView
        now={new Date(2026, 11, 7, 21, 39)}
        city="兰考"
        lunarShort="农历十月廿九"
        todoCount={7}
        weather={{ temp: 2, weatherText: '小雪' }}
      />,
    )

    const widget = view.getByLabelText('LumiDesk 精简信息小窗')
    expect(widget.classList.contains('no-scene')).toBe(false)
    expect(widget.querySelector('.stage-photos')?.getAttribute('data-enabled')).toBe('true')
    expect(widget.querySelector('canvas.weather-canvas')).toBeTruthy()
    expect(widget.querySelector('.mini-vignette')).toBeTruthy()

    act(() => useVisual.setState({ weatherPhotoEnabled: false }))
    expect(widget.classList.contains('no-scene')).toBe(true)
    expect(widget.querySelector('.stage-photos')?.getAttribute('data-enabled')).toBe('false')
  })

  it('starts mini canvas animation when visible and stops immediately when hidden', () => {
    const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D)

    render(
      <MiniWidgetView
        now={new Date(2026, 11, 7, 21, 39)}
        city="兰考"
        lunarShort="农历十月廿九"
        todoCount={7}
        weather={{ temp: 2, weatherText: '小雪' }}
      />,
    )

    expect(request).not.toHaveBeenCalled()
    act(() => setVisibility(true))
    expect(request).toHaveBeenCalledTimes(1)
    act(() => setVisibility(false))
    expect(cancel).toHaveBeenCalledWith(42)
  })
})
