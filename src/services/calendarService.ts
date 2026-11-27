import { invoke } from '@tauri-apps/api/core'

export type Holiday = { type: 'rest' | 'work'; name: string }
export type HolidayTable = Record<string, Holiday>
export const holidaysOverride = () => invoke<HolidayTable>('get_holidays_override')
