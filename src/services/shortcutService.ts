import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export type TargetType = 'app' | 'folder' | 'url'
export type ShortcutInput = { name: string; targetPath: string; targetType: TargetType }
export type PickedTarget = ShortcutInput & { iconDataUrl?: string | null }
export type ShortcutItem = PickedTarget & {
  id: string; iconCacheKey: string | null; sortOrder: number; createdAt: number
}

export const listShortcuts = () => invoke<ShortcutItem[]>('list_shortcuts')
export const pickLocalTarget = (type: 'app' | 'folder') => invoke<PickedTarget | null>(
  type === 'folder' ? 'pick_local_folder' : 'pick_local_file',
)
export const shortcutPresets = (targetType: TargetType) => invoke<PickedTarget[]>('shortcut_presets', { targetType })
export const addShortcut = (input: ShortcutInput) => invoke<ShortcutItem>('add_shortcut', { input })
export const reorderShortcuts = (orderedIds: string[]) => invoke<void>('reorder_shortcuts', { orderedIds })
export const deleteShortcut = (id: string) => invoke<void>('delete_shortcut', { id })
export const launchShortcut = (id: string) => invoke<void>('launch_shortcut', { id })
export const observeShortcutDrop = (update: (target: PickedTarget) => void, error: (message: string) => void) =>
  listen<{ Ok: PickedTarget } | { Err: string }>('lumi://shortcut-dropped', ({ payload }) => {
    if ('Ok' in payload) update(payload.Ok)
    else error(payload.Err)
  })
