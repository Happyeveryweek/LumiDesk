import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export type Priority = 0 | 1 | 2
export interface TodoInput {
  id?: string
  title: string
  tag: string | null
  note: string | null
  priority: Priority
  dueDate: string | null
  dueTime: string | null
}
export interface TodoItem extends TodoInput {
  id: string
  pinned: boolean
  isCompleted: boolean
  completedAt: number | null
  sortOrder: number
  createdAt: number
  updatedAt: number
}

export const listTodos = () => invoke<TodoItem[]>('list_todos')
export const upsertTodo = (input: TodoInput) => invoke<TodoItem>('upsert_todo', { input })
export const toggleTodo = (id: string) => invoke<TodoItem>('toggle_todo', { id })
export const togglePinTodo = (id: string) => invoke<TodoItem>('toggle_pin_todo', { id })
export const deleteTodo = (id: string) => invoke<void>('delete_todo', { id })
export const clearCompletedTodos = () => invoke<number>('clear_completed_todos')
export const reorderTodos = (ids: string[]) => invoke<void>('reorder_todos', { ids })
export const activeTodoCount = () => invoke<number>('get_active_todo_count')
export const observeTodoCount = (update: (count: number) => void) =>
  listen<{ activeCount: number }>('lumi://todos-changed', ({ payload }) => update(payload.activeCount))

export const exportBackup = () => invoke<string | null>('export_backup_json')
export const importBackup = (mode: 'merge' | 'replace') =>
  invoke<{ todosCount: number; shortcutsCount: number }>('import_backup_json', { mode })
