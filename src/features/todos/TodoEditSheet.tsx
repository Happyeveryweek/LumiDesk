import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { SelectField } from '../../components/SelectField'
import { upsertTodo, type Priority, type TodoItem } from '../../services/todoService'
import { refreshTodos } from '../../stores/workspace'
import { Sheet } from '../Sheet'
import { ScheduleField } from './ScheduleField'
import { priorityLabels, TODO_TITLE_MAX_LENGTH } from './todoModel'

const priorityOptions = priorityLabels.map((label, index) => ({ value: index as Priority, label }))

export function TodoEditSheet({ todo, onClose }: { todo: TodoItem; onClose: () => void }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [priority, setPriority] = useState(todo.priority)
  const [noteOpen, setNoteOpen] = useState(() => Boolean(todo.note?.trim()))
  const formRef = useRef<HTMLFormElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const focusNoteRef = useRef(false)

  useEffect(() => {
    if (noteOpen && focusNoteRef.current) {
      focusNoteRef.current = false
      noteRef.current?.focus()
    }
  }, [noteOpen])

  const submitWithShortcut = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      formRef.current?.requestSubmit()
    }
  }

  return <Sheet title="编辑待办详情" onClose={onClose}>
    <form ref={formRef} className="sheet-form" onSubmit={event => {
      event.preventDefault()
      if (saving) return
      const fields = new FormData(event.currentTarget)
      const value = (key: string) => String(fields.get(key) ?? '').trim()
      setSaving(true)
      setError('')
      void upsertTodo({
        id: todo.id, title: value('title'), tag: value('tag') || null, note: value('note') || null,
        priority, dueDate: value('date') || null, dueTime: value('time') || null,
      }).then(refreshTodos).then(onClose).catch(reason => {
        setError(String(reason)); setSaving(false)
      })
    }}>
      <label className="field">待办内容
        <textarea name="title" className="todo-content-textarea" rows={6} defaultValue={todo.title} required
          maxLength={TODO_TITLE_MAX_LENGTH} placeholder="输入待办事项内容，支持多行…"
          onKeyDown={submitWithShortcut} />
      </label>
      <div className="field-row">
        <div className="field">优先级<SelectField label="优先级" value={priority} options={priorityOptions} onChange={setPriority} /></div>
        <label className="field">标签<input name="tag" defaultValue={todo.tag ?? ''} maxLength={80} placeholder="如：选题、工作" /></label>
      </div>
      <div className="field-row">
        <ScheduleField type="date" label="计划日期" defaultValue={todo.dueDate ?? ''} />
        <ScheduleField type="time" label="提醒时间" defaultValue={todo.dueTime ?? ''} />
      </div>
      {noteOpen ? <label className="field">补充备注
        <textarea ref={noteRef} name="note" rows={4} defaultValue={todo.note ?? ''} maxLength={20_000}
          placeholder="可粘贴参考资料、链接或额外说明…" onKeyDown={submitWithShortcut} />
      </label> : <button type="button" className="note-toggle-btn" onClick={() => {
        focusNoteRef.current = true
        setNoteOpen(true)
      }}>
        <Plus size={13} aria-hidden="true" />
        <span>添加补充备注</span>
      </button>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="sheet-foot">
        <button type="button" className="btn-ghost" onClick={onClose}>取消</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? '保存中…' : '保存修改'}</button>
      </footer>
    </form>
  </Sheet>
}
