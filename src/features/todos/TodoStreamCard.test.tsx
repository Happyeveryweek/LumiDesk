import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MainView from '../../MainView'
import type { TodoItem } from '../../services/todoService'
import { useTodos } from '../../stores/workspace'
import { selectTodos } from './todoModel'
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

afterEach(() => {
  cleanup()
  useTodos.setState({ items: [] })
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
})
