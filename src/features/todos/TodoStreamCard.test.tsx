import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', async importOriginal => {
  const actual = await importOriginal<typeof import('@tauri-apps/api/core')>()
  return { ...actual, invoke: invokeMock }
})

import MainView from '../../MainView'
import type { TodoItem } from '../../services/todoService'
import { useTodos } from '../../stores/workspace'
import { presetDate, reorderTodoIds, selectTodos, summarizeTodoTitle } from './todoModel'
import { useVisual } from '../../stores/runtime'
import { TodoEditSheet } from './TodoEditSheet'
import { TodoStreamCard } from './TodoStreamCard'

const makeTodo = (id: string, fields: Partial<TodoItem> = {}): TodoItem => ({
  id,
  title: `任务-${id}`,
  priority: 1,
  tag: null,
  note: null,
  dueDate: '2026-11-30',
  dueTime: null,
  pinned: false,
  isCompleted: false,
  completedAt: null,
  sortOrder: 0,
  createdAt: 0,
  updatedAt: 0,
  ...fields,
})

beforeEach(() => {
  invokeMock.mockReset()
  invokeMock.mockImplementation(async (command: string) => {
    if (command === 'list_todos') return []
    return makeTodo('saved')
  })
})

afterEach(() => {
  cleanup()
  useTodos.setState({ items: [] })
  useVisual.setState({ todoSortMode: 'smart' })
  vi.restoreAllMocks()
})

describe('todo filters and TodoStreamCard', () => {
  it('filters pending, today, all, high, and done views correctly', () => {
    const items = [
      makeTodo('past-open', { dueDate: '2026-11-27', priority: 1 }),
      makeTodo('today-open', { dueDate: '2026-11-30', priority: 2 }),
      makeTodo('today-done', { dueDate: '2026-11-30', priority: 2, pinned: true, isCompleted: true }),
    ]

    expect(selectTodos(items, 'pending', '2026-11-30', null, '').map(t => t.id)).toEqual(['today-open', 'past-open'])
    expect(selectTodos(items, 'today', '2026-11-30', null, '').map(t => t.id)).toEqual(['today-open'])
    expect(selectTodos(items, 'all', '2026-11-30', null, '').map(t => t.id)).toEqual(['today-open', 'past-open', 'today-done'])
    expect(selectTodos(items, 'high', '2026-11-30', null, '').map(t => t.id)).toEqual(['today-open'])
    expect(selectTodos(items, 'done', '2026-11-30', null, '').map(t => t.id)).toEqual(['today-done'])
  })

  it('summarizes multiline titles to first non-empty line and calculates date presets', () => {
    expect(summarizeTodoTitle('单行待办')).toEqual({ summary: '单行待办', multiline: false })
    expect(summarizeTodoTitle('\n第一行重点\n第二行细节\n')).toEqual({ summary: '第一行重点', multiline: true })

    // 2026-11-30 is Monday
    const monday = new Date(2026, 10, 30, 8, 37)
    expect(presetDate(monday, 'today')).toBe('2026-11-30')
    expect(presetDate(monday, 'tomorrow')).toBe('2026-12-01')
    expect(presetDate(monday, 'dayAfter')).toBe('2026-12-02')
    expect(presetDate(monday, 'nextMonday')).toBe('2026-12-07')
    // 2026-12-06 is Sunday -> next Monday is 2026-12-07
    expect(presetDate(new Date(2026, 11, 6, 9, 0), 'nextMonday')).toBe('2026-12-07')
  })

  it('renders 待办事项 heading and all five filter pills', () => {
    const view = render(
      <TodoStreamCard
        now={new Date(2026, 10, 30, 8, 37)}
        filter="pending"
        selected={null}
        focus={0}
        onFilter={vi.fn()}
        onEdit={vi.fn()}
      />,
    )

    expect(view.getByRole('heading', { name: '待办事项' })).toBeTruthy()
    for (const label of ['未办', '今日', '全部', '高优', '已办']) {
      expect(view.getByRole('button', { name: label })).toBeTruthy()
    }
    expect(view.getByRole('button', { name: '未办' }).getAttribute('aria-pressed')).toBe('true')
    expect(view.getByRole('button', { name: '今日' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('lets quick add pick date and reminder time via schedule capsule and resets after submit', async () => {
    const view = render(
      <TodoStreamCard
        now={new Date(2026, 10, 30, 8, 37)}
        filter="today"
        selected={null}
        focus={0}
        onFilter={vi.fn()}
        onEdit={vi.fn()}
      />,
    )

    const scheduleBtn = view.getByRole('button', { name: '设置待办排期，当前今天' })
    fireEvent.click(scheduleBtn)
    const dialog = view.getByRole('dialog', { name: '设置待办排期' })
    fireEvent.click(within(dialog).getByRole('button', { name: '明天' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '提醒时间' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '14:00' }))

    expect(view.queryByRole('dialog', { name: '设置待办排期' })).toBeNull()
    expect(view.getByRole('button', { name: '设置待办排期，当前明天 14:00' })).toBeTruthy()

    const input = view.getByLabelText('添加待办') as HTMLInputElement
    fireEvent.change(input, { target: { value: '视频脚本结合热点 #选题' } })
    fireEvent.submit(input.form!)

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('upsert_todo', {
        input: {
          title: '视频脚本结合热点',
          tag: '选题',
          note: null,
          priority: 1,
          dueDate: '2026-12-01',
          dueTime: '14:00',
        },
      })
    })
    await waitFor(() => {
      expect(view.getByRole('button', { name: '设置待办排期，当前今天' })).toBeTruthy()
    })
    expect(view.getByRole('status').textContent).toContain('明天 14:00')
  })

  it('clears dueTime when switching to 无日期 and auto-fills date when picking time from 无日期', async () => {
    const view = render(
      <TodoStreamCard
        now={new Date(2026, 10, 30, 8, 37)}
        filter="pending"
        selected={null}
        focus={0}
        onFilter={vi.fn()}
        onEdit={vi.fn()}
      />,
    )

    fireEvent.click(view.getByRole('button', { name: '设置待办排期，当前今天' }))
    let dialog = view.getByRole('dialog', { name: '设置待办排期' })
    fireEvent.click(within(dialog).getByRole('button', { name: '无日期' }))
    expect(view.getByRole('button', { name: '设置待办排期，当前无日期' })).toBeTruthy()

    // Picking a reminder time while date is null automatically restores default date (today)
    fireEvent.click(within(dialog).getByRole('button', { name: '提醒时间' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '09:00' }))
    expect(view.getByRole('button', { name: '设置待办排期，当前今天 09:00' })).toBeTruthy()

    // Switching back to 无日期 clears time as well
    fireEvent.click(view.getByRole('button', { name: '设置待办排期，当前今天 09:00' }))
    dialog = view.getByRole('dialog', { name: '设置待办排期' })
    fireEvent.click(within(dialog).getByRole('button', { name: '无日期' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '完成' }))

    const input = view.getByLabelText('添加待办') as HTMLInputElement
    fireEvent.change(input, { target: { value: '不限定时间的灵感' } })
    fireEvent.submit(input.form!)

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('upsert_todo', {
        input: {
          title: '不限定时间的灵感',
          tag: null,
          note: null,
          priority: 1,
          dueDate: null,
          dueTime: null,
        },
      })
    })
  })

  it('renders first line summary in list and multiline textarea + collapsible note in TodoEditSheet', async () => {
    const multilineTodo = makeTodo('m1', {
      title: '视频和现实结合，比如牵扯到网络热搜\n第二行补充拆解角度',
      note: null,
    })
    useTodos.setState({ items: [multilineTodo] })
    const onEdit = vi.fn()
    const stream = render(
      <TodoStreamCard
        now={new Date(2026, 10, 30, 8, 37)}
        filter="pending"
        selected={null}
        focus={0}
        onFilter={vi.fn()}
        onEdit={onEdit}
      />,
    )

    const titleSpan = stream.getByText('视频和现实结合，比如牵扯到网络热搜')
    expect(titleSpan.getAttribute('data-tip')).toContain('第二行补充拆解角度')
    expect(titleSpan.getAttribute('data-tip-truncated')).toBeNull()
    stream.unmount()

    const onClose = vi.fn()
    const sheet = render(<TodoEditSheet todo={multilineTodo} onClose={onClose} />)
    const contentField = sheet.getByLabelText('待办内容') as HTMLTextAreaElement
    expect(contentField.tagName).toBe('TEXTAREA')
    expect(contentField.value).toBe(multilineTodo.title)
    expect(sheet.queryByLabelText('补充备注')).toBeNull()

    fireEvent.click(sheet.getByRole('button', { name: '添加补充备注' }))
    const noteField = sheet.getByLabelText('补充备注') as HTMLTextAreaElement
    fireEvent.change(contentField, { target: { value: '第一行修改\n第二行追加' } })
    fireEvent.change(noteField, { target: { value: '参考热搜链接' } })
    fireEvent.click(sheet.getByRole('button', { name: '保存修改' }))

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith('upsert_todo', {
        input: {
          id: 'm1',
          title: '第一行修改\n第二行追加',
          tag: null,
          note: '参考热搜链接',
          priority: 1,
          dueDate: '2026-11-30',
          dueTime: null,
        },
      })
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('defaults MainView to 未办 instead of 今日', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    })
    useTodos.setState({
      items: [
        makeTodo('1', { title: '历史未办任务', dueDate: '2026-11-27', isCompleted: false }),
        makeTodo('2', { title: '已完成任务', dueDate: '2026-11-30', isCompleted: true }),
      ],
    })

    const view = render(<MainView />)
    expect(view.getByRole('button', { name: '未办' }).getAttribute('aria-pressed')).toBe('true')
    expect(view.getByRole('button', { name: '今日' }).getAttribute('aria-pressed')).toBe('false')
    expect(view.getByText('历史未办任务')).toBeTruthy()
    expect(view.queryByText('已完成任务')).toBeNull()
  })

  it('sorts todos by due, priority, created_desc, created_asc, and manual sortOrder', () => {
    const items = [
      makeTodo('early-low', { dueDate: '2026-11-28', priority: 0, createdAt: 100, sortOrder: 2 }),
      makeTodo('late-high', { dueDate: '2026-12-05', priority: 2, createdAt: 300, sortOrder: 0 }),
      makeTodo('mid-mid', { dueDate: '2026-11-30', priority: 1, createdAt: 200, sortOrder: 1 }),
    ]

    expect(selectTodos(items, 'pending', '2026-11-30', null, '', 'due').map(t => t.id)).toEqual(['early-low', 'mid-mid', 'late-high'])
    expect(selectTodos(items, 'pending', '2026-11-30', null, '', 'priority').map(t => t.id)).toEqual(['late-high', 'mid-mid', 'early-low'])
    expect(selectTodos(items, 'pending', '2026-11-30', null, '', 'created_desc').map(t => t.id)).toEqual(['late-high', 'mid-mid', 'early-low'])
    expect(selectTodos(items, 'pending', '2026-11-30', null, '', 'created_asc').map(t => t.id)).toEqual(['early-low', 'mid-mid', 'late-high'])
    expect(selectTodos(items, 'pending', '2026-11-30', null, '', 'manual').map(t => t.id)).toEqual(['late-high', 'mid-mid', 'early-low'])

    const manualVisible = selectTodos(items, 'pending', '2026-11-30', null, '', 'manual')
    expect(reorderTodoIds(items, manualVisible, 'early-low', 'late-high')).toEqual(['early-low', 'late-high', 'mid-mid'])
  })

  it('lets user switch sort mode via toolbar popup and exposes drag handles in manual mode', () => {
    useTodos.setState({
      items: [
        makeTodo('a', { title: '先建任务', dueDate: '2026-12-02', priority: 1, createdAt: 10, sortOrder: 1 }),
        makeTodo('b', { title: '后建高优', dueDate: '2026-12-01', priority: 2, createdAt: 20, sortOrder: 0 }),
      ],
    })
    const view = render(
      <TodoStreamCard
        now={new Date(2026, 10, 30, 8, 37)}
        filter="pending"
        selected={null}
        focus={0}
        onFilter={vi.fn()}
        onEdit={vi.fn()}
      />,
    )

    const sortBtn = view.getByRole('button', { name: '排序方式，当前默认综合' })
    fireEvent.click(sortBtn)
    const menu = view.getByRole('listbox', { name: '待办排序方式' })
    fireEvent.click(within(menu).getByRole('option', { name: '手动拖拽' }))

    expect(useVisual.getState().todoSortMode).toBe('manual')
    expect(view.getByRole('button', { name: '拖动排序 后建高优' })).toBeTruthy()
  })
})
