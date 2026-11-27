import type { HolidayTable } from '../../services/calendarService'
import { dateKey, dayDetails, holidayCountdown } from './lunarHelper'

export function DayStatus({ info }: { info: ReturnType<typeof dayDetails> }) {
  if (info.holiday) {
    const rest = info.holiday.type === 'rest'
    return <span className={`badge ${info.holiday.type}`}>{rest ? '休' : '班'} · {info.holiday.name}</span>
  }
  return info.weekend ? <span className="badge weekend">周末休</span> : null
}

export function TodayCalendarCard({ date, today, holidays, count, onOpen, onToday }: {
  date: Date; today: Date; holidays: HolidayTable; count: number; onOpen: () => void; onToday: () => void
}) {
  const detail = dayDetails(date, holidays)
  const isToday = detail.key === dateKey(today)
  const countdown = holidayCountdown(date, holidays)
  const shortWeek = detail.weekday.replace('星期', '周')
  return <section className="calendar-card-wrap" aria-label={isToday ? '今日日历' : '选定日期'}>
    <button className="calendar-card" type="button" onClick={onOpen}
      data-tip="查看完整假期月历" data-tip-sub={`宜 ${detail.yi} · 忌 ${detail.ji}`}>
      <div className="cal-left">
        <div className="cal-day-col">
          <span className="cal-day-num">{String(detail.day).padStart(2, '0')}</span>
          <span className="cal-week">{shortWeek}</span>
        </div>
        <div className="cal-info">
          <span className="cal-lunar">{detail.month}月 {detail.ganzhi.split(' ')[0]}{detail.lunarDate} <DayStatus info={detail} /></span>
          <span className="cal-yiji">宜 {detail.yi} / 忌 {detail.ji}</span>
        </div>
      </div>
      <div className="cal-right">
        {countdown && <span className="holiday-pill">{countdown}</span>}
        <span className="cal-todo-meta">{isToday ? '今日' : `${detail.month}/${detail.day}`} {count} 项未完</span>
      </div>
    </button>
    {!isToday && <button className="mini-action-btn cal-back-btn" type="button" onClick={onToday}>回今天</button>}
  </section>
}
