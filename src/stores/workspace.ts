import { create } from 'zustand'
import { listShortcuts, type ShortcutItem } from '../services/shortcutService'
import { listTodos, type TodoItem } from '../services/todoService'

export const useTodos = create<{ items: TodoItem[] }>(() => ({ items: [] }))
export const useShortcuts = create<{ items: ShortcutItem[] }>(() => ({ items: [] }))

export async function refreshTodos() {
  useTodos.setState({ items: await listTodos() })
}

export async function refreshShortcuts() {
  useShortcuts.setState({ items: await listShortcuts() })
}

export async function refreshWorkspace() {
  await Promise.all([refreshTodos(), refreshShortcuts()])
}
