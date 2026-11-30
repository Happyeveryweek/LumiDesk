import type { TodoItem } from '../../services/todoService'
import { dateKey, shiftDay } from '../calendar/lunarHelper'

export type TodoFilter = 'pending' | 'today' | 'all' | 'high' | 'done'
export type DatePreset = 'today' | 'tomorrow' | 'week'

export const filterLabels: Record<TodoFilter, string> = {
  pending: '未办',
  today: '今日',
  all: '全部',
  high: '高优',
  done: '已办',
}
export const dateLabels: Record<DatePreset, string> = { today: '今天', tomorrow: '明天', week: '本周' }
export const priorityLabels = ['低优先级', '中优先级', '高优先级']
export const priorityColor = ['var(--prio-low)', 'var(--prio-mid)', 'var(--prio-high)']

export function parseTodo(text: string) {
  const trimmed = text.trim()
  const match = trimmed.match(/#([^\s#]+)/u)
  if (!match) return { title: trimmed, tag: null }
  return { title: trimmed.replace(match[0], '').replace(/ {2,}/g, ' ').trim() || match[1], tag: match[1] }
}

export function presetDate(now: Date, preset: DatePreset) {
  const offset = preset === 'today' ? 0 : preset === 'tomorrow' ? 1 : (7 - now.getDay()) % 7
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
