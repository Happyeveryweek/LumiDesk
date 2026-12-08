import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as windowService from '../../services/windowService'
import { setVisibility, useVisual } from '../../stores/runtime'
import { MiniWidgetView } from '../mini/MiniWidgetView'
import { EdgeTriggerView } from './EdgeTriggerView'

afterEach(() => {
  cleanup()
  setVisibility(false)
  useVisual.setState({ edgeTriggerMode: 'hover', edgeHoverDelayMs: 160, edgeStripVisible: true, miniAlwaysOnTop: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('EdgeTriggerView', () => {
  it('opens main sidebar after hover delay when edgeTriggerMode is hover', () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(windowService, 'showMain').mockResolvedValue()
    useVisual.setState({ edgeTriggerMode: 'hover', edgeHoverDelayMs: 160, visible: true })

    const view = render(<EdgeTriggerView />)
    const trigger = view.getByRole('button', { name: /唤出 LumiDesk 侧栏/ })
    expect(trigger.getAttribute('data-strip-visible')).toBe('true')
    fireEvent.pointerEnter(trigger)
    act(() => vi.advanceTimersByTime(100))
    expect(spy).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(70))
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('supports invisible edge trigger strip while still allowing hover wake', () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(windowService, 'showMain').mockResolvedValue()
    useVisual.setState({ edgeTriggerMode: 'hover', edgeHoverDelayMs: 120, edgeStripVisible: false, visible: true })

    const view = render(<EdgeTriggerView />)
    const trigger = view.getByRole('button', { name: /唤出 LumiDesk 侧栏/ })
    expect(trigger.getAttribute('data-strip-visible')).toBe('false')
    fireEvent.pointerEnter(trigger)
    act(() => vi.advanceTimersByTime(130))
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('requires click when edgeTriggerMode is click', () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(windowService, 'showMain').mockResolvedValue()
    useVisual.setState({ edgeTriggerMode: 'click', visible: true })

    const view = render(<EdgeTriggerView />)
    const trigger = view.getByRole('button', { name: /唤出 LumiDesk 侧栏/ })
    fireEvent.pointerEnter(trigger)
    act(() => vi.advanceTimersByTime(500))
    expect(spy).not.toHaveBeenCalled()
    fireEvent.click(trigger)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('MiniWidgetView', () => {
  it('renders time, date, weather, city and todo count and expands back to sidebar', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const spy = vi.spyOn(windowService, 'showMain').mockResolvedValue()
    const view = render(
      <MiniWidgetView
        now={new Date(2026, 10, 27, 8, 32)}
        city="华龙"
        lunarShort="农历十月十九"
        todoCount={3}
        weather={{ temp: 14.2, weatherText: '晴' }}
      />,
    )
    expect(view.getByText('08:32')).toBeTruthy()
    expect(view.getByText(/11月27日/)).toBeTruthy()
    expect(view.getByText('14°')).toBeTruthy()
    expect(view.getByText('华龙')).toBeTruthy()
    expect(view.getByText('3 待办')).toBeTruthy()

    fireEvent.click(view.getByRole('button', { name: '展开完整侧栏' }))
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
