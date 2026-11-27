import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setVisibility } from '../stores/runtime'
import { TooltipLayer } from './TooltipLayer'

afterEach(() => {
  cleanup()
  setVisibility(false)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('TooltipLayer', () => {
  it('shows rounded tooltip with main and sub text after hover delay and hides on click or leave', () => {
    vi.useFakeTimers()
    setVisibility(true)
    const view = render(
      <div>
        <button type="button" data-tip="星标置顶" data-tip-sub="重要待办固定排在最前面">
          星标
        </button>
        <button type="button" data-tip="删除待办">
          删除
        </button>
        <TooltipLayer />
      </div>,
    )

    const starBtn = view.getByText('星标')
    const delBtn = view.getByText('删除')

    fireEvent.pointerOver(starBtn, { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(180))
    expect(view.queryByRole('tooltip')).toBeNull()

    act(() => vi.advanceTimersByTime(80))
    const tip = view.getByRole('tooltip')
    expect(tip.textContent).toContain('星标置顶')
    expect(tip.textContent).toContain('重要待办固定排在最前面')

    // Even after staying open for 2s, warm switch to adjacent button appears faster
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.pointerOut(starBtn)
    fireEvent.pointerOver(delBtn, { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(70))
    expect(view.getByRole('tooltip').textContent).toBe('删除待办')

    // Click immediately dismisses tooltip
    fireEvent.pointerDown(delBtn)
    expect(view.queryByRole('tooltip')).toBeNull()
  })

  it('dismisses active tooltip when window visibility becomes false', () => {
    vi.useFakeTimers()
    setVisibility(true)
    const view = render(
      <div>
        <button type="button" data-tip="关闭">关闭</button>
        <TooltipLayer />
      </div>,
    )

    fireEvent.pointerOver(view.getByText('关闭'), { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(260))
    expect(view.getByRole('tooltip').textContent).toBe('关闭')

    act(() => setVisibility(false))
    expect(view.queryByRole('tooltip')).toBeNull()
  })

  it('skips tooltip when data-tip-truncated is true and text does not overflow', () => {
    vi.useFakeTimers()
    setVisibility(true)
    const view = render(
      <div>
        <span data-tip="短标题" data-tip-truncated="true">短标题</span>
        <TooltipLayer />
      </div>,
    )
    const span = view.getByText('短标题')
    Object.defineProperty(span, 'scrollWidth', { value: 60, configurable: true })
    Object.defineProperty(span, 'clientWidth', { value: 120, configurable: true })

    fireEvent.pointerOver(span, { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(300))
    expect(view.queryByRole('tooltip')).toBeNull()

    // When text overflows, tooltip appears
    Object.defineProperty(span, 'scrollWidth', { value: 220, configurable: true })
    fireEvent.pointerOut(span)
    fireEvent.pointerOver(span, { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(300))
    expect(view.getByRole('tooltip').textContent).toBe('短标题')
  })
})
