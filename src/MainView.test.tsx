import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { invokeMock, isTauriMock, listenMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  isTauriMock: vi.fn(() => false),
  listenMock: vi.fn(async () => () => {}),
}))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock,
  isTauri: isTauriMock,
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: listenMock,
}))

import MainView from './MainView'
import { useVisual } from './stores/runtime'

beforeEach(() => {
  invokeMock.mockReset()
  isTauriMock.mockReturnValue(false)
  listenMock.mockClear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  HTMLImageElement.prototype.decode ??= () => Promise.resolve()
  useVisual.setState({
    mainLocked: false,
    layer: 'overlay',
    visible: true,
    configReady: true,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('MainView header lock button', () => {
  it('toggles mainLocked state and updates aria/tooltip attributes', () => {
    const view = render(<MainView />)
    const lockBtn = view.getByRole('button', { name: '锁定侧栏在前端' })
    expect(lockBtn.getAttribute('aria-pressed')).toBe('false')
    expect(lockBtn.getAttribute('data-tip')).toBe('锁定侧栏在前端')

    fireEvent.click(lockBtn)
    expect(useVisual.getState().mainLocked).toBe(true)
    const lockedBtn = view.getByRole('button', { name: '取消侧栏锁定' })
    expect(lockedBtn.getAttribute('aria-pressed')).toBe('true')
    expect(lockedBtn.getAttribute('data-tip')).toBe('已锁定在前端')

    fireEvent.click(lockedBtn)
    expect(useVisual.getState().mainLocked).toBe(false)
    expect(view.getByRole('button', { name: '锁定侧栏在前端' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('persists mainLocked in native mode, blocks Esc hide when locked, and still allows manual collapse', async () => {
    isTauriMock.mockReturnValue(true)
    invokeMock.mockImplementation(async (command: string) => {
      if (command === 'get_holidays_override') return {}
      if (command === 'list_todos') return []
      if (command === 'list_shortcuts') return []
      return null
    })

    const view = render(<MainView />)

    // Esc hides when unlocked
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('hide_main_window'))
    invokeMock.mockClear()

    // Lock button sends save_config patch
    fireEvent.click(view.getByRole('button', { name: '锁定侧栏在前端' }))
    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith('save_config', {
        patch: { mainLocked: true, qweatherApiKey: undefined, resetWindowPositions: undefined },
      }),
    )

    // Simulate config-changed synced from Rust
    act(() => useVisual.setState({ mainLocked: true }))
    invokeMock.mockClear()

    // Esc does not hide main window while locked
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(invokeMock).not.toHaveBeenCalledWith('hide_main_window')

    // Esc still closes open settings panel while locked
    fireEvent.click(view.getByRole('button', { name: '偏好设置' }))
    expect(view.getByRole('dialog', { name: '偏好设置' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(view.queryByRole('dialog', { name: '偏好设置' })).toBeNull()
    expect(invokeMock).not.toHaveBeenCalledWith('hide_main_window')

    // Manual collapse button still works even while locked
    fireEvent.click(view.getByRole('button', { name: '收起至右侧贴边' }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('hide_main_window'))
  })
})
