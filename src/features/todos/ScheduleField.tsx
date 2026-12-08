import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react'
import { FieldPopup, revealOption } from '../../components/FieldPopup'
import { dateKey } from '../calendar/lunarHelper'
import { dateLabels, presetDate, type DatePreset } from './todoModel'

const pad = (value: number) => String(value).padStart(2, '0')
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const quickDatePresets: DatePreset[] = ['today', 'tomorrow', 'dayAfter', 'nextMonday']
const quickTimePresets = ['09:00', '12:00', '14:00', '18:00', '21:00']

export function ScheduleField({ type, label, defaultValue }: {
  type: 'date' | 'time'; label: string; defaultValue: string
}) {
  const id = useId()
  const field = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const dismiss = () => { close(); button.current?.focus({ preventScroll: true }) }
  const apply = (value: string) => {
    if (input.current) input.current.value = value
    dismiss()
  }
  const Icon = type === 'date' ? CalendarDays : Clock
  const value = input.current?.value ?? defaultValue
  const popupLabel = `选择${label}`

  return <div className="field" onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    }
  }}>
    <label htmlFor={id}>{label}</label>
    <div ref={field} className="schedule-control">
      <input ref={input} id={id} name={type} type={type} defaultValue={defaultValue}
        onKeyDown={event => {
          if (event.key === 'F4' || (event.altKey && event.key === 'ArrowDown')) {
            event.preventDefault()
            setOpen(true)
          }
        }} />
      <button ref={button} type="button" className="schedule-picker-button" aria-label={popupLabel}
        aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? `${id}-popup` : undefined}
        onClick={() => setOpen(!open)}><Icon size={15} aria-hidden="true" /></button>
    </div>
    {open && <FieldPopup id={`${id}-popup`} label={popupLabel} role="dialog" anchor={field} onClose={close}>
      {type === 'date' ? <DateOptions value={value} apply={apply} /> : <TimeOptions value={value} apply={apply} />}
    </FieldPopup>}
  </div>
}

function DateOptions({ value, apply, today = dateKey(new Date()) }: {
  value: string; apply: (value: string) => void; today?: string
}) {
  const [year, month] = (value || today).split('-').map(Number)
  const [visibleMonth, setVisibleMonth] = useState(year * 12 + month - 1)
  const visibleYear = Math.floor(visibleMonth / 12)
  const visibleMonthOfYear = visibleMonth % 12
  const first = new Date(0)
  first.setFullYear(visibleYear, visibleMonthOfYear, 1)
  const last = new Date(first)
  last.setMonth(visibleMonthOfYear + 1, 0)
  const offset = (first.getDay() + 6) % 7
  const prefix = `${String(visibleYear).padStart(4, '0')}-${pad(visibleMonthOfYear + 1)}`
  return <>
    <div className="date-options-header">
      <button type="button" className="mini-btn" aria-label="上个月" data-popup-focus
        disabled={visibleMonth <= 12} onClick={() => setVisibleMonth(visibleMonth - 1)}><ChevronLeft size={14} /></button>
      <span aria-live="polite">{visibleYear} 年 {visibleMonthOfYear + 1} 月</span>
      <button type="button" className="mini-btn" aria-label="下个月"
        disabled={visibleMonth >= 9999 * 12 + 11} onClick={() => setVisibleMonth(visibleMonth + 1)}><ChevronRight size={14} /></button>
    </div>
    <div className="date-options-grid">
      {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={index} aria-hidden="true" />)}
      {Array.from({ length: last.getDate() }, (_, index) => {
        const day = index + 1
        const date = `${prefix}-${pad(day)}`
        return <button key={date} type="button" className="popup-option" aria-label={date}
          aria-pressed={date === value} aria-current={date === today ? 'date' : undefined}
          onClick={() => apply(date)}>{day}</button>
      })}
    </div>
    <div className="popup-actions">
      <button type="button" className="mini-btn" onClick={() => apply('')}>清除</button>
      <button type="button" className="mini-btn active" onClick={() => apply(today)}>今天</button>
    </div>
  </>
}

function TimeOptions({ value, apply }: { value: string; apply: (value: string) => void }) {
  const now = new Date()
  const [initialHour, initialMinute] = value.split(':').map(Number)
  const [hour, setHour] = useState(value ? initialHour : now.getHours())
  const [minute, setMinute] = useState(value ? initialMinute : now.getMinutes())
  const confirm = () => apply(`${pad(hour)}:${pad(minute)}`)
  return <>
    <div className="time-options" onKeyDown={event => {
      if (event.key === 'Enter') {
        event.preventDefault()
        confirm()
      }
    }}>
      <TimeColumn label="小时" count={24} value={hour} onChange={setHour} initialFocus />
      <TimeColumn label="分钟" count={60} value={minute} onChange={setMinute} />
    </div>
    <div className="popup-actions">
      <button type="button" className="mini-btn" onClick={() => apply('')}>清除</button>
      <button type="button" className="mini-btn active" onClick={confirm}>确定</button>
    </div>
  </>
}

function TimeColumn({ label, count, value, onChange, initialFocus }: {
  label: string; count: number; value: number; onChange: (value: number) => void; initialFocus?: boolean
}) {
  const name = useId()
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const selected = list.current?.querySelector<HTMLElement>('label:has(input:checked)')
    if (list.current && selected) revealOption(list.current, selected)
  }, [value])

  return <fieldset className="time-column">
    <legend>{label}</legend>
    <div ref={list} className="time-column-scroll">
      {Array.from({ length: count }, (_, number) => <label key={number} className="popup-option">
        <input type="radio" className="sr-only" name={name} checked={value === number}
          data-popup-focus={initialFocus && value === number ? '' : undefined} onChange={() => onChange(number)} />
        {pad(number)}
      </label>)}
    </div>
  </fieldset>
}

export function QuickSchedulePicker({
  now,
  dueDate,
  dueTime,
  defaultDate,
  isCustom,
  label,
  onChange,
  onDone,
}: {
  now: Date
  dueDate: string | null
  dueTime: string | null
  defaultDate: string
  isCustom: boolean
  label: string
  onChange: (next: { dueDate: string | null; dueTime: string | null }) => void
  onDone?: () => void
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'date' | 'time'>('date')
  const today = dateKey(now)
  const close = useCallback(() => setOpen(false), [])
  const finish = useCallback(() => {
    setOpen(false)
    if (onDone) onDone()
    else trigger.current?.focus({ preventScroll: true })
  }, [onDone])

  useEffect(() => {
    if (!open) return
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      event.stopImmediatePropagation()
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onEscape, true)
    return () => window.removeEventListener('keydown', onEscape, true)
  }, [open])

  const applyTime = (nextTime: string) => {
    if (nextTime) onChange({ dueDate: dueDate ?? defaultDate, dueTime: nextTime })
    else onChange({ dueDate, dueTime: null })
    finish()
  }

  return <>
    <button
      ref={trigger}
      type="button"
      className={`quick-schedule-btn${isCustom ? ' is-custom' : ''}`}
      data-tip="设置计划日期与提醒时间"
      data-tip-sub={isCustom ? `当前排期：${label}` : '点击可直接选择日期或提醒时刻'}
      aria-label={`设置待办排期，当前${label}`}
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-controls={open ? `${id}-popup` : undefined}
      onClick={() => {
        if (!open) setTab('date')
        setOpen(!open)
      }}
    >
      {dueTime ? <Clock size={11} aria-hidden="true" /> : <CalendarDays size={11} aria-hidden="true" />}
      <span>{label}</span>
    </button>
    {open && <FieldPopup id={`${id}-popup`} label="设置待办排期" role="dialog" anchor={trigger} onClose={close}>
      <div className="quick-schedule-popover">
        <div className="quick-schedule-presets" role="group" aria-label="快捷日期">
          {quickDatePresets.map(preset => {
            const target = presetDate(now, preset)
            return <button key={preset} type="button" className="preset-pill" aria-pressed={dueDate === target}
              onClick={() => onChange({ dueDate: target, dueTime })}>{dateLabels[preset]}</button>
          })}
          <button type="button" className="preset-pill" aria-pressed={dueDate === null}
            onClick={() => onChange({ dueDate: null, dueTime: null })}>无日期</button>
        </div>
        <div className="quick-schedule-bar">
          <div className="quick-schedule-tabs" role="group" aria-label="排期选项">
            <button type="button" className="mini-btn" aria-pressed={tab === 'date'}
              onClick={() => setTab('date')}>日期</button>
            <button type="button" className="mini-btn" aria-pressed={tab === 'time'}
              onClick={() => setTab('time')}>{dueTime ? `提醒 ${dueTime}` : '提醒时间'}</button>
          </div>
          <button type="button" className="mini-btn active" onClick={finish}>完成</button>
        </div>
        {tab === 'date' ? <DateOptions
          value={dueDate ?? ''}
          today={today}
          apply={nextDate => onChange({ dueDate: nextDate || null, dueTime: nextDate ? dueTime : null })}
        /> : <div className="quick-time-panel">
          <div className="quick-schedule-presets" role="group" aria-label="常用提醒时刻">
            {quickTimePresets.map(preset => <button key={preset} type="button" className="preset-pill"
              aria-pressed={dueTime === preset} onClick={() => applyTime(preset)}>{preset}</button>)}
          </div>
          <TimeOptions value={dueTime ?? ''} apply={applyTime} />
        </div>}
      </div>
    </FieldPopup>}
  </>
}
