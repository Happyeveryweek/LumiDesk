import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react'
import { ArrowUpDown, Check, FileText, GripVertical, Search, Star, X } from 'lucide-react'
import { FieldPopup } from '../../components/FieldPopup'
import type { TodoSortMode } from '../../services/configService'
import { clearCompletedTodos, deleteTodo, reorderTodos, togglePinTodo, toggleTodo, upsertTodo, type Priority, type TodoItem } from '../../services/todoService'
import { updateConfig, useVisual } from '../../stores/runtime'
import { refreshTodos, useTodos } from '../../stores/workspace'
import { dateKey, shiftDay } from '../calendar/lunarHelper'
import { QuickSchedulePicker } from './ScheduleField'
import {
  clipTodoTooltip,
  filterLabels,
  parseTodo,
  priorityColor,
  priorityLabels,
  reorderTodoIds,
  selectTodos,
  sortModeLabels,
  summarizeTodoTitle,
  TODO_TITLE_MAX_LENGTH,
  type TodoFilter,
} from './todoModel'

const sortOptions = Object.entries(sortModeLabels) as [TodoSortMode, string][]

export function TodoStreamCard({ now, filter, selected, focus, onFilter, onEdit }: {
  now: Date; filter: TodoFilter; selected: string | null; focus: number
  onFilter: (filter: TodoFilter) => void; onEdit: (todo: TodoItem) => void
}) {
  const todos = useTodos(s => s.items)
  const sortMode = useVisual(s => s.todoSortMode)
  const [text, setText] = useState('')
  const [priority, setPriority] = useState<Priority>(1)
  const [schedule, setSchedule] = useState<{ dueDate: string | null; dueTime: string | null } | null>(null)
  const [feedback, setFeedback] = useState('')
  const [searching, setSearching] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const drag = useRef<{ id: string; y: number; active: boolean } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const sortAnchor = useRef<HTMLButtonElement>(null)
  const sortMenuId = useId()
  const today = dateKey(now)
  const tomorrow = dateKey(shiftDay(now, 1))
  const todayItems = todos.filter(todo => todo.dueDate === today)
  const todayDone = todayItems.filter(todo => todo.isCompleted).length
  const filtered = selectTodos(todos, filter, today, selected, query, sortMode)
  const defaultDue = selected ?? today
  const dueDate = schedule ? schedule.dueDate : defaultDue
  const dueTime = schedule ? schedule.dueTime : null
  const isCustomSchedule = schedule !== null && (schedule.dueDate !== defaultDue || schedule.dueTime !== null)
  const manualReorderEnabled = sortMode === 'manual'

  useEffect(() => { if (focus) input.current?.focus() }, [focus])
  useEffect(() => { if (searching) search.current?.focus() }, [searching])
  useEffect(() => { setSchedule(null) }, [selected])
  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(''), 2600)
    return () => window.clearTimeout(timer)
  }, [feedback])

  async function change(action: () => Promise<unknown>) {
    setError('')
    try { await action(); await refreshTodos() }
    catch (reason) { setError(String(reason)) }
  }

  function pickSort(mode: TodoSortMode) {
    setSortOpen(false)
    setError('')
    void updateConfig({ todoSortMode: mode }).catch(reason => setError(String(reason)))
  }

  const todoAtPoint = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-todo-id]')?.dataset.todoId ?? null

  function beginDrag(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (!manualReorderEnabled || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id, y: event.clientY, active: false }
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>, id: string) {
    const current = drag.current
    if (!current || current.id !== id || !event.buttons) return
    if (!current.active && Math.abs(event.clientY - current.y) < 4) return
    current.active = true
    setDraggingId(id)
    const target = todoAtPoint(event.clientX, event.clientY)
    setDragOverId(target && target !== id ? target : null)
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    drag.current = null
    setDraggingId(null)
    setDragOverId(null)
    if (!current?.active) return
    const target = todoAtPoint(event.clientX, event.clientY)
    if (!target || target === current.id) return
    const sourceTodo = filtered.find(item => item.id === current.id)
    const targetTodo = filtered.find(item => item.id === target)
    if (!sourceTodo || !targetTodo || sourceTodo.isCompleted !== targetTodo.isCompleted || sourceTodo.pinned !== targetTodo.pinned) return
    const nextIds = reorderTodoIds(todos, filtered, current.id, target)
    void change(() => reorderTodos(nextIds))
  }

  const dateLabel = (day: string | null) => !day ? '' : day === today ? '今天' : day === tomorrow ? '明天' : day.slice(5).replace('-', '/')
  const scheduleLabel = dueDate ? `${dateLabel(dueDate)}${dueTime ? ` ${dueTime}` : ''}` : '无日期'

  function add(event: FormEvent) {
    event.preventDefault()
    const { title, tag } = parseTodo(text)
    if (!title || saving) return
    const nextDate = dueDate
    const nextTime = dueTime
    const nextLabel = scheduleLabel
    const hiddenInView = filter === 'done'
      || (filter === 'today' && nextDate !== today)
      || (filter === 'high' && priority !== 2)
      || (selected !== null && filter !== 'today' && nextDate !== selected)
    setSaving(true)
    void change(async () => {
      await upsertTodo({ title, tag, note: null, priority, dueDate: nextDate, dueTime: nextTime })
      setText(current => current === text ? '' : current)
      setSchedule(null)
      setFeedback(hiddenInView ? `已添加至 ${nextLabel}` : '')
    }).finally(() => setSaving(false))
  }

  const percent = todayItems.length ? Math.round((todayDone / todayItems.length) * 100) : 0

  return <section className="todo-section" aria-labelledby="todo-heading">
    <header className="section-head">
      <div className="section-title-group">
        <h2 className="section-title" id="todo-heading">待办事项</h2>
        {selected && <span className="badge accent">{dateLabel(selected)}</span>}
        <button className="mini-action-btn" type="button" data-tip={searching ? '收起搜索' : '搜索待办'}
          aria-label={searching ? '收起待办搜索' : '搜索待办'}
          aria-expanded={searching} onClick={() => { if (searching) setQuery(''); setSearching(!searching) }}>
          <Search size={12} />
        </button>
        <button
          ref={sortAnchor}
          className={`mini-action-btn${sortMode !== 'smart' ? ' is-active' : ''}`}
          type="button"
          data-tip={`排序：${sortModeLabels[sortMode]}`}
          data-tip-sub={manualReorderEnabled ? '拖动待办左侧手柄可调整顺序' : '点击切换待办排序方式'}
          aria-label={`排序方式，当前${sortModeLabels[sortMode]}`}
          aria-haspopup="listbox"
          aria-expanded={sortOpen}
          aria-controls={sortOpen ? sortMenuId : undefined}
          onClick={() => setSortOpen(open => !open)}
        >
          <ArrowUpDown size={12} />
        </button>
      </div>
      <div className="filter-pills">
        {(Object.entries(filterLabels) as [TodoFilter, string][]).map(([key, label]) => <button type="button"
          className={`pill-btn${filter === key ? ' active' : ''}`} aria-pressed={filter === key} key={key}
          onClick={() => onFilter(key)}>{label}</button>)}
        {filter === 'done' && todos.some(todo => todo.isCompleted) && <button type="button" className="mini-action-btn status-work"
          data-tip="清空全部已完成待办" onClick={() => void change(clearCompletedTodos)}>清空</button>}
      </div>
    </header>

    {sortOpen && <FieldPopup
      id={sortMenuId}
      label="待办排序方式"
      role="listbox"
      anchor={sortAnchor}
      onClose={() => setSortOpen(false)}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setSortOpen(false) } }}
    >
      {sortOptions.map(([mode, label]) => <button
        key={mode}
        type="button"
        role="option"
        aria-selected={sortMode === mode}
        data-popup-focus={sortMode === mode ? 'true' : undefined}
        className="popup-option sort-option"
        onClick={() => pickSort(mode)}
      >
        <span>{label}</span>
        {sortMode === mode && <Check size={12} aria-hidden="true" />}
      </button>)}
    </FieldPopup>}

    <div className="progress-row" data-tip={`今日完成进度 ${todayDone} / ${todayItems.length}`}>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>
      <span className="progress-label">{todayDone}/{todayItems.length}</span>
    </div>

    {searching && <div className="quick-form">
      <Search size={13} />
      <input ref={search} className="quick-input" aria-label="搜索待办" placeholder="输入关键词或 #标签筛选…"
        value={query} onChange={e => setQuery(e.target.value)} />
      {query && <button type="button" className="mini-action-btn" data-tip="清空搜索" aria-label="清空搜索" onClick={() => setQuery('')}><X size={12} /></button>}
    </div>}

    <form className="quick-form" onSubmit={add}>
      <button type="button" className="priority-dot" style={{ '--todo-priority': priorityColor[priority] } as CSSProperties}
        data-tip={`优先级：${priorityLabels[priority]}`} data-tip-sub="点击循环切换高 / 中 / 低"
        aria-label={`切换优先级，当前${priorityLabels[priority]}`}
        onClick={() => setPriority(((priority + 2) % 3) as Priority)} />
      <input ref={input} className="quick-input" aria-label="添加待办" placeholder="速记待办，#标签 回车添加…" value={text}
        maxLength={TODO_TITLE_MAX_LENGTH} onChange={e => setText(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
        }} />
      <QuickSchedulePicker
        now={now}
        dueDate={dueDate}
        dueTime={dueTime}
        defaultDate={defaultDue}
        isCustom={isCustomSchedule}
        label={scheduleLabel}
        onChange={setSchedule}
        onDone={() => input.current?.focus()}
      />
    </form>

    {feedback && <p className="status-text todo-feedback" role="status">{feedback}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}

    <div className="todo-list">
      {!filtered.length && <div className="empty-box">
        <span className="empty-title">{query.trim() ? '未找到匹配待办' : '当前视图暂无待办'}</span>
        <span className="empty-desc">{query.trim() ? '换个关键词试试' : '在上方输入内容并按 Enter 即可速记'}</span>
      </div>}
      {filtered.map(todo => {
        const { summary, multiline } = summarizeTodoTitle(todo.title)
        return <div
          className={`todo-row${todo.isCompleted ? ' is-done' : ''}${draggingId === todo.id ? ' is-dragging' : ''}`}
          key={todo.id}
          data-todo-id={todo.id}
          data-over={dragOverId === todo.id ? 'true' : undefined}
          data-completed={todo.isCompleted}
          data-pinned={todo.pinned}
          style={{ '--todo-priority': priorityColor[todo.priority] } as CSSProperties}
        >
          {manualReorderEnabled && <button
            type="button"
            className="drag-handle-btn"
            data-tip="按住上下拖动调整顺序"
            aria-label={`拖动排序 ${summary}`}
            onPointerDown={event => beginDrag(event, todo.id)}
            onPointerMove={event => moveDrag(event, todo.id)}
            onPointerUp={finishDrag}
            onPointerCancel={() => { drag.current = null; setDraggingId(null); setDragOverId(null) }}
          >
            <GripVertical size={12} aria-hidden="true" />
          </button>}
          <button type="button" className={`check-btn${todo.isCompleted ? ' is-done' : ''}`}
            data-tip={todo.isCompleted ? '恢复为未完成' : '标记为已完成'}
            aria-label={todo.isCompleted ? '恢复未完成' : '标为完成'}
            onClick={() => void change(() => toggleTodo(todo.id))}>
            {todo.isCompleted && <Check size={12} strokeWidth={2.8} />}
          </button>
          <button type="button" className="todo-content" onClick={() => onEdit(todo)}>
            <span className="todo-title" data-tip={clipTodoTooltip(todo.title)} data-tip-truncated={multiline ? undefined : 'true'}>
              {summary}
            </span>
            <span className="todo-sub">
              <span className="prio-dot" style={{ background: priorityColor[todo.priority] }} />
              <span>{dateLabel(todo.dueDate) || '未排期'}{todo.dueTime ? ` ${todo.dueTime}` : ''}</span>
              {todo.tag && <span className="todo-tag-text">#{todo.tag}</span>}
              {(todo.note || multiline) && <span className="note-indicator"
                data-tip={todo.note && multiline ? '多行内容且含补充备注，点击查看编辑' : todo.note ? '包含补充备注，点击待办可查看编辑' : '包含多行内容，点击待办可查看全文'}>
                <FileText size={11} aria-label={todo.note ? '有备注' : '多行内容'} />
              </span>}
            </span>
          </button>
          <div className="todo-row-actions">
            {!todo.isCompleted && <button type="button" className={`star-btn${todo.pinned ? ' is-starred' : ''}`}
              data-tip={todo.pinned ? '取消星标置顶' : '星标置顶'}
              data-tip-sub={todo.pinned ? '取消后按普通顺序排列' : '重要待办固定排在最前面'}
              aria-label={todo.pinned ? '取消置顶' : '星标置顶'} aria-pressed={todo.pinned}
              onClick={() => void change(() => togglePinTodo(todo.id))}>
              <Star size={13} fill={todo.pinned ? 'currentColor' : 'none'} />
            </button>}
            <button type="button" className="star-btn row-del" data-tip="删除待办" aria-label="删除待办"
              onClick={() => void change(() => deleteTodo(todo.id))}><X size={13} /></button>
          </div>
        </div>
      })}
    </div>
  </section>
}
