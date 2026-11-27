import { Solar } from 'lunar-typescript'
import type { HolidayTable } from '../../services/calendarService'
import holidays from '../../data/holidays.json'

export const builtInHolidays = holidays as HolidayTable
const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
const pad = (number: number) => String(number).padStart(2, '0')
const dayMs = 86_400_000

export const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
export const dateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}
export const shiftDay = (date: Date, amount: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount, 12)

function utcDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs
}

function weekOfYear(date: Date) {
  const thursday = shiftDay(date, 3 - (date.getDay() + 6) % 7)
  return 1 + Math.floor((utcDay(thursday) - Date.UTC(thursday.getFullYear(), 0, 1) / dayMs) / 7)
}

export function dayDetails(date: Date, table: HolidayTable) {
  const solar = Solar.fromYmd(date.getFullYear(), date.getMonth() + 1, date.getDate())
  const lunar = solar.getLunar()
  const key = dateKey(date)
  const holiday = table[key]
  const firstHoliday = holiday?.type === 'rest' && table[dateKey(shiftDay(date, -1))]?.name !== holiday.name
  const term = lunar.getJieQi()
  const festivals = [...new Set([...lunar.getFestivals(), ...solar.getFestivals()])]
  const lunarMonth = lunar.getMonthInChinese() + '月'
  const lunarDay = lunar.getDayInChinese()
  return {
    key, year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(),
    weekday: week[date.getDay()], weekNumber: weekOfYear(date), weekend: date.getDay() % 6 === 0,
    holiday, term, festivals, lunarDate: lunarMonth + lunarDay,
    ganzhi: `${lunar.getYearInGanZhi()}年（${lunar.getYearShengXiao()}年）`,
    yi: lunar.getDayYi().slice(0, 3).join(' · '),
    ji: lunar.getDayJi().slice(0, 3).join(' · '),
    cellLabel: term || festivals[0] || (firstHoliday ? holiday.name : '') || (lunar.getDay() === 1 ? lunarMonth : lunarDay),
    highlight: Boolean(term || festivals.length || firstHoliday || lunar.getDay() === 1),
  }
}

export function holidayCountdown(date: Date, table: HolidayTable) {
  const key = dateKey(date)
  if (table[key]?.type === 'rest') return `${table[key].name}假期`
  const next = Object.keys(table).sort().find(day => day > key && table[day].type === 'rest')
  if (!next) return null
  return `距${table[next].name} ${utcDay(dateFromKey(next)) - utcDay(date)} 天`
}

export function monthGrid(year: number, month: number) {
  const first = new Date(year, month - 1, 1, 12)
  const offset = (first.getDay() + 6) % 7
  const days = new Date(year, month, 0).getDate()
  const cells = Math.ceil((offset + days) / 7) * 7
  return Array.from({ length: cells }, (_, index) => shiftDay(first, index - offset))
}
