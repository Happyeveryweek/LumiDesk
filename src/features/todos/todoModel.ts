import type { TodoItem } from '../../services/todoService'
import { dateKey, shiftDay } from '../calendar/lunarHelper'

export const TODO_TITLE_MAX_LENGTH = 2000

export type TodoFilter = 'pending' | 'today' | 'all' | 'high' | 'done'
export type DatePreset = 'today' | 'tomorrow' | 'dayAfter' | 'nextMonday'

export const filterLabels: Record<TodoFilter, string> = {
  pending: '未办',
  today: '今日',
  all: '全部',
  high: '高优',
  done: '已办',
}
export const dateLabels: Record<DatePreset, string> = {
  today: '今天',
  tomorrow: '明天',
  dayAfter: '后天',
  nextMonday: '下周一',
}
export const priorityLabels = ['低优先级', '中优先级', '高优先级']
export const priorityColor = ['var(--prio-low)', 'var(--prio-mid)', 'var(--prio-high)']

export function parseTodo(text: string) {
  const trimmed = text.trim()
  const match = trimmed.match(/#([^\s#]+)/u)
  if (!match) return { title: trimmed, tag: null }
  return { title: trimmed.replace(match[0], '').replace(/ {2,}/g, ' ').trim() || match[1], tag: match[1] }
}

export function summarizeTodoTitle(title: string): { summary: string; multiline: boolean } {
  const lines = title
    .split(/\r?\n/u)
    .map(line => line.trim())
    .filter(Boolean)
  if (lines.length <= 1) return { summary: lines[0] ?? title.trim(), multiline: false }
  return { summary: lines[0], multiline: true }
}

export function clipTodoTooltip(text: string, max = 240): string {
  const trimmed = text.trim()
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed
}

export function presetDate(now: Date, preset: DatePreset) {
  if (preset === 'today') return dateKey(now)
  if (preset === 'tomorrow') return dateKey(shiftDay(now, 1))
  if (preset === 'dayAfter') return dateKey(shiftDay(now, 2))
  const day = now.getDay()
  const offset = day === 0 ? 1 : 8 - day
  return dateKey(shiftDay(now, offset))
}

export function selectTodos(items: TodoItem[], filter: TodoFilter, today: string, selected: string | null, query: string) {
  const needle = query.trim().toLocaleLowerCase()
  const date = filter === 'today' ? today : selected
  return items.filter(item => {
    if (date && item.dueDate !== date) return false
    if (filter === 'done' && !item.isCompleted) return false
    if ((filter === 'pending' || filter === 'today' || filter === 'high') && item.isCompleted) return false
    if (filter === 'high' && item.priority !== 2) return false
    return !needle || [item.title, item.tag, item.note].some(text => text?.toLocaleLowerCase().includes(needle))
  }).sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted)
    || Number(b.pinned) - Number(a.pinned)
    || b.priority - a.priority
    || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')
    || (a.dueTime ?? '99:99').localeCompare(b.dueTime ?? '99:99')
    || a.sortOrder - b.sortOrder || b.createdAt - a.createdAt)
}
