import { useEffect, useMemo, useRef, useState } from 'react'
import type { HolidayTable } from '../../services/calendarService'
import type { TodoItem } from '../../services/todoService'
import { Sheet } from '../Sheet'
import { dateFromKey, dateKey, dayDetails, monthGrid } from './lunarHelper'
import { DayStatus } from './TodayCalendarCard'

const jumps = [['国庆', '国庆节'], ['元旦', '元旦'], ['春节', '春节'], ['清明', '清明节'], ['五一', '劳动节']]
const week = ['一', '二', '三', '四', '五', '六', '日']
const wheelThrottleMs = 220
const shiftMonth = (date: Date, months: number) => new Date(date.getFullYear(), date.getMonth() + months, 1, 12)

export function FullCalendarSheet({ date, today, holidays, todos, onClose, onPick }: {
  date: Date; today: Date; holidays: HolidayTable; todos: TodoItem[];
  onClose: () => void; onPick: (date: Date, addTodo: boolean) => void
}) {
  const [active, setActive] = useState(date)
  const bodyRef = useRef<HTMLDivElement>(null)
  const year = active.getFullYear()
  const month = active.getMonth() + 1
  const previousOrNext = (months: number) => setActive(day => shiftMonth(day, months))
  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    let lastFlip = -Infinity
    const flipWithWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || event.ctrlKey) return
      event.preventDefault()
      const now = performance.now()
      if (now - lastFlip < wheelThrottleMs) return
      lastFlip = now
      setActive(day => shiftMonth(day, Math.sign(event.deltaY)))
    }
    body.addEventListener('wheel', flipWithWheel, { passive: false })
    return () => body.removeEventListener('wheel', flipWithWheel)
  }, [])
  const grid = useMemo(() => monthGrid(year, month).map(day => ({ day, detail: dayDetails(day, holidays) })), [year, month, holidays])
  const todayKey = dateKey(today)
  const selected = dayDetails(active, holidays)
  const pendingDays = new Set(todos.flatMap(todo => !todo.isCompleted && todo.dueDate ? [todo.dueDate] : []))
  const firstRestDays = Object.keys(holidays).sort().filter(day => {
    const current = holidays[day]
    if (current.type !== 'rest') return false
    const preceding = dateFromKey(day)
    preceding.setDate(preceding.getDate() - 1)
    return holidays[dateKey(preceding)]?.name !== current.name
  })
  const jumpDay = (name: string) => {
    const days = firstRestDays.filter(day => holidays[day].name === name)
    return days.find(day => day >= todayKey) ?? days.at(-1)
  }
  return <Sheet title={`${year} 年 ${month} 月`} onClose={onClose} bodyRef={bodyRef}>
    <div className="calendar-nav">
      <div className="quick-presets">
        <button className="mini-btn" type="button" onClick={() => previousOrNext(-1)}>‹ 上月</button>
        <button className="mini-btn active" type="button" onClick={() => setActive(today)}>今天</button>
        <button className="mini-btn" type="button" onClick={() => previousOrNext(1)}>下月 ›</button>
      </div>
      <div className="quick-presets">
        {jumps.map(([label, name]) => {
          const day = jumpDay(name)
          return <button className="preset-pill" type="button" key={name} disabled={!day}
            onClick={() => { if (day) setActive(dateFromKey(day)) }}>{label}</button>
        })}
      </div>
      <span className="calendar-legend"><b className="status-rest">休</b> 放假 · <b className="status-work">班</b> 补班</span>
    </div>
    <div className="calendar-grid">
      {week.map(label => <div className="calendar-weekday" key={label}>{label}</div>)}
      {grid.map(({ day, detail }) => {
        const weekendRest = detail.weekend && detail.holiday?.type !== 'work'
        const status = detail.holiday?.type ?? (weekendRest ? 'weekend' : undefined)
        return <button type="button" key={detail.key}
          className={`calendar-cell ${detail.holiday?.type ?? ''}`} data-today={detail.key === todayKey}
          data-weekend={weekendRest || undefined}
          disabled={detail.month !== month} aria-pressed={detail.key === selected.key}
          aria-label={`${detail.key} ${detail.cellLabel}${detail.holiday ? ` · ${detail.holiday.name}` : weekendRest ? ' · 周末休' : ''}`}
          onClick={() => setActive(day)}>
          {pendingDays.has(detail.key) && <span className="calendar-dot" />}
          {status && <span className={`calendar-corner ${status}`}>{status === 'work' ? '班' : '休'}</span>}
          <span className="calendar-number">{detail.day}</span>
          <span className={`calendar-lunar ${detail.highlight ? 'highlight' : ''}`}>{detail.cellLabel}</span>
        </button>
      })}
    </div>
    <div className="calendar-detail">
      <div>
        <div className="day-lunar-main">{selected.month} 月 {selected.day} 日 · {selected.weekday} <DayStatus info={selected} /></div>
        <div className="status-text">农历 {selected.ganzhi} {selected.lunarDate}{selected.term && ` · ${selected.term}`}</div>
        <div className="day-almanac"><span><b className="status-rest">宜</b> {selected.yi}　<b className="status-work">忌</b> {selected.ji}</span></div>
      </div>
      <div className="card-actions">
        <button className="btn-ghost" type="button" onClick={() => onPick(active, false)}>卡片查看该日</button>
        <button className="btn-primary" type="button" onClick={() => onPick(active, true)}>+ 建该日待办</button>
      </div>
    </div>
  </Sheet>
}
