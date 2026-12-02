import { cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ScheduleField } from './ScheduleField'

afterEach(cleanup)

it('keeps saved time on Escape and writes HH:mm to the form on confirmation', () => {
  const submit = vi.fn()
  const view = render(<form onSubmit={submit}>
    <ScheduleField type="time" label="提醒时间" defaultValue="16:17" />
  </form>)
  const input = view.getByLabelText('提醒时间') as HTMLInputElement
  const trigger = view.getByRole('button', { name: '选择提醒时间' })
  const group = (name: string) => within(view.getByRole('group', { name }))
  fireEvent.click(trigger)
  fireEvent.click(group('小时').getByRole('radio', { name: '00' }))
  fireEvent.keyDown(trigger, { key: 'Escape' })
  expect(input.value).toBe('16:17')
  fireEvent.click(trigger)
  fireEvent.click(group('小时').getByRole('radio', { name: '00' }))
  const minute = group('分钟').getByRole('radio', { name: '05' })
  fireEvent.click(minute)
  fireEvent.keyDown(minute, { key: 'Enter' })
  expect(new FormData(input.form!).get('time')).toBe('00:05')
  expect(submit).not.toHaveBeenCalled()
})

it('chooses a leap day and clears it through the calendar popup', () => {
  const view = render(<ScheduleField type="date" label="计划日期" defaultValue="2028-01-31" />)
  const input = view.getByLabelText('计划日期') as HTMLInputElement
  const trigger = view.getByRole('button', { name: '选择计划日期' })
  fireEvent.click(trigger)
  fireEvent.click(view.getByRole('button', { name: '下个月' }))
  expect(view.queryByRole('button', { name: '2028-02-30' })).toBeNull()
  fireEvent.click(view.getByRole('button', { name: '2028-02-29' }))
  expect(input.value).toBe('2028-02-29')
  fireEvent.click(trigger)
  fireEvent.click(view.getByRole('button', { name: '清除' }))
  expect(input.value).toBe('')
})
