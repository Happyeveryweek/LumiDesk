import { describe, expect, it } from 'vitest'
import { builtInHolidays, dateFromKey, dateKey, dayDetails, holidayCountdown, monthGrid } from './lunarHelper'
import { parseTodo, presetDate, selectTodos } from '../todos/todoModel'
import type { TodoItem } from '../../services/todoService'

const todo = (id: string, fields: Partial<TodoItem>): TodoItem => ({
  id, title: '纸上', priority: 1, tag: null, note: null, dueDate: '2026-11-26', dueTime: null,
  pinned: false, isCompleted: false, completedAt: null, sortOrder: 0, createdAt: 0, updatedAt: 0, ...fields,
})

describe('offline calendar and todo date linkage', () => {
  it('includes the announced 2027 makeup days and computes actual lunar New Year', () => {
    const newYear = dayDetails(dateFromKey('2027-02-06'), builtInHolidays)
    expect(newYear.lunarDate).toBe('正月初一')
    expect(newYear.ganzhi).toContain('丁未')
    expect(newYear.holiday?.type).toBe('rest')
    expect(builtInHolidays['2027-02-13']?.type).toBe('rest')
    expect(builtInHolidays['2027-04-25']).toBeUndefined()
    expect(builtInHolidays['2027-05-08']?.type).toBe('work')
    expect(holidayCountdown(dateFromKey('2026-11-26'), builtInHolidays)).toBe('距元旦 36 天')
    expect(dateKey(monthGrid(2027, 2)[0])).toBe('2027-02-01')
  })

  it('parses the first tag, handles dates across months, and sorts the selected day by pin, priority and time', () => {
    expect(parseTodo('阅读 #书单  两页 #晚间')).toEqual({ title: '阅读 两页 #晚间', tag: '书单' })
    expect(parseTodo('#书单')).toEqual({ title: '书单', tag: '书单' })
    expect(presetDate(dateFromKey('2026-12-31'), 'tomorrow')).toBe('2027-01-01')
    const items = [
      todo('later', { priority: 2, dueTime: '22:00', tag: '夜读' }),
      todo('other-day', { pinned: true, dueDate: '2026-11-27', tag: '夜读' }),
      todo('pinned', { pinned: true, priority: 0, note: '夜读' }),
      todo('early', { priority: 2, dueTime: '09:00', title: '夜读' }),
    ]
    expect(selectTodos(items, 'all', '2026-11-27', '2026-11-26', '夜读').map(item => item.id))
      .toEqual(['pinned', 'early', 'later'])
  })
})
