import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { Check, FileText, Search, Star, X } from 'lucide-react'
import { clearCompletedTodos, deleteTodo, togglePinTodo, toggleTodo, upsertTodo, type Priority, type TodoItem } from '../../services/todoService'
import { refreshTodos, useTodos } from '../../stores/workspace'
import { dateKey, shiftDay } from '../calendar/lunarHelper'
import { filterLabels, parseTodo, priorityColor, priorityLabels, selectTodos, type TodoFilter } from './todoModel'

export function TodoStreamCard({ now, filter, selected, focus, onFilter, onEdit }: {
  now: Date; filter: TodoFilter; selected: string | null; focus: number
  onFilter: (filter: TodoFilter) => void; onEdit: (todo: TodoItem) => void
}) {
  const todos = useTodos(s => s.items)
  const [text, setText] = useState('')
  const [priority, setPriority] = useState<Priority>(1)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const today = dateKey(now)
  const tomorrow = dateKey(shiftDay(now, 1))
  const todayItems = todos.filter(todo => todo.dueDate === today)
  const todayDone = todayItems.filter(todo => todo.isCompleted).length
  const filtered = selectTodos(todos, filter, today, selected, query)
  const due = selected ?? today

  useEffect(() => { if (focus) input.current?.focus() }, [focus])
  useEffect(() => { if (searching) search.current?.focus() }, [searching])

  async function change(action: () => Promise<unknown>) {
    setError('')
    try { await action(); await refreshTodos() }
    catch (reason) { setError(String(reason)) }
  }

  function add(event: FormEvent) {
    event.preventDefault()
    const { title, tag } = parseTodo(text)
    if (!title || saving) return
    setSaving(true)
    void change(async () => {
      await upsertTodo({ title, tag, note: null, priority, dueDate: due, dueTime: null })
      setText(current => current === text ? '' : current)
    }).finally(() => setSaving(false))
  }

  const dateLabel = (day: string | null) => !day ? '' : day === today ? '今天' : day === tomorrow ? '明天' : day.slice(5).replace('-', '/')
  const percent = todayItems.length ? Math.round((todayDone / todayItems.length) * 100) : 0

  return <section className="todo-section" aria-labelledby="todo-heading">
    <header className="section-head">
      <div className="section-title-group">
        <h2 className="section-title" id="todo-heading">极速待办流</h2>
        {selected && <span className="badge accent">{dateLabel(selected)}</span>}
        <button className="mini-action-btn" type="button" data-tip={searching ? '收起搜索' : '搜索待办'}
          aria-label={searching ? '收起待办搜索' : '搜索待办'}
          aria-expanded={searching} onClick={() => { if (searching) setQuery(''); setSearching(!searching) }}>
          <Search size={12} />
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
      <input ref={input} className="quick-input" aria-label="添加待办" placeholder="速记待办，支持 #标签 回车添加…" value={text}
        maxLength={380} onChange={e => setText(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
        }} />
      <kbd className="kbd-chip">Enter</kbd>
    </form>

    {error && <p className="form-error" role="alert">{error}</p>}

    <div className="todo-list">
      {!filtered.length && <div className="empty-box">
        <span className="empty-title">{query.trim() ? '未找到匹配待办' : '当前视图暂无待办'}</span>
        <span className="empty-desc">{query.trim() ? '换个关键词试试' : '在上方输入内容并按 Enter 即可速记'}</span>
      </div>}
      {filtered.map(todo => <div className={`todo-row${todo.isCompleted ? ' is-done' : ''}`} key={todo.id}
        data-completed={todo.isCompleted} data-pinned={todo.pinned}
        style={{ '--todo-priority': priorityColor[todo.priority] } as CSSProperties}>
        <button type="button" className={`check-btn${todo.isCompleted ? ' is-done' : ''}`}
          data-tip={todo.isCompleted ? '恢复为未完成' : '标记为已完成'}
          aria-label={todo.isCompleted ? '恢复未完成' : '标为完成'}
          onClick={() => void change(() => toggleTodo(todo.id))}>
          {todo.isCompleted && <Check size={12} strokeWidth={2.8} />}
        </button>
        <button type="button" className="todo-content" onClick={() => onEdit(todo)}>
          <span className="todo-title" data-tip={todo.title} data-tip-truncated="true">{todo.title}</span>
          <span className="todo-sub">
            <span className="prio-dot" style={{ background: priorityColor[todo.priority] }} />
            <span>{dateLabel(todo.dueDate) || '未排期'}{todo.dueTime ? ` ${todo.dueTime}` : ''}</span>
            {todo.tag && <span className="todo-tag-text">#{todo.tag}</span>}
            {todo.note && <span className="note-indicator" data-tip="包含备注，点击待办可查看编辑"><FileText size={11} aria-label="有备注" /></span>}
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
      </div>)}
    </div>
  </section>
}
