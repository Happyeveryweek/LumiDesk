import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FullCalendarSheet } from './FullCalendarSheet'
import { TodayCalendarCard } from './TodayCalendarCard'
import { builtInHolidays, dateFromKey } from './lunarHelper'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const openCalendar = (date: Date) => render(<FullCalendarSheet date={date} today={date}
  holidays={builtInHolidays} todos={[]} onClose={vi.fn()} onPick={vi.fn()} />)

it('turns the month from the grid or the sheet body and throttles each wheel gesture', () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  const view = openCalendar(dateFromKey('2026-12-26'))
  const body = view.container.querySelector('.sheet-body')!
  const grid = view.container.querySelector('.calendar-grid')!
  const wheel = (target: Element, deltaY: number) => {
    const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
    act(() => { target.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
  }
  wheel(grid.querySelector('button')!, 1)
  expect(view.getByRole('heading', { level: 2 }).textContent).toBe('2027 年 1 月')
  clock.mockReturnValue(219)
  wheel(body, 1)
  expect(view.getByRole('heading', { level: 2 }).textContent).toBe('2027 年 1 月')
  clock.mockReturnValue(220)
  wheel(body, -1)
  expect(view.getByRole('heading', { level: 2 }).textContent).toBe('2026 年 12 月')
})

it('distinguishes a weekend off, a public holiday, and a makeup workday', () => {
  const day = dateFromKey('2027-05-09')
  const view = openCalendar(day)
  const cell = (date: string) => view.getByRole('button', { name: new RegExp('^' + date) })
  for (const date of ['2027-05-09', '2027-05-15']) {
    expect(cell(date).getAttribute('data-weekend')).toBe('true')
    expect(cell(date).querySelector('.calendar-corner.weekend')?.textContent).toBe('休')
    fireEvent.click(cell(date))
    expect(view.container.querySelector('.calendar-detail .badge.weekend')?.textContent).toBe('周末休')
  }
  expect(cell('2027-05-01').querySelector('.calendar-corner.rest')?.textContent).toBe('休')
  const makeup = cell('2027-05-08')
  expect(makeup.hasAttribute('data-weekend')).toBe(false)
  expect(makeup.querySelector('.calendar-corner.work')?.textContent).toBe('班')
  fireEvent.click(makeup)
  expect(view.container.querySelector('.calendar-detail .badge.work')?.textContent).toContain('班')

  const card = render(<TodayCalendarCard date={day} today={day} holidays={builtInHolidays}
    count={0} onOpen={vi.fn()} onToday={vi.fn()} />)
  expect(card.getByText('周末休').classList.contains('weekend')).toBe(true)
})
