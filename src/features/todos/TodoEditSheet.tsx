import { useState } from 'react'
import { SelectField } from '../../components/SelectField'
import { upsertTodo, type Priority, type TodoItem } from '../../services/todoService'
import { refreshTodos } from '../../stores/workspace'
import { Sheet } from '../Sheet'
import { ScheduleField } from './ScheduleField'
import { priorityLabels } from './todoModel'

const priorityOptions = priorityLabels.map((label, index) => ({ value: index as Priority, label }))

export function TodoEditSheet({ todo, onClose }: { todo: TodoItem; onClose: () => void }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [priority, setPriority] = useState(todo.priority)
  return <Sheet title="编辑待办详情" onClose={onClose}>
    <form className="sheet-form" onSubmit={event => {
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
      <label className="field">标题<input name="title" defaultValue={todo.title} required maxLength={300} /></label>
      <div className="field-row">
        <div className="field">优先级<SelectField label="优先级" value={priority} options={priorityOptions} onChange={setPriority} /></div>
        <label className="field">标签<input name="tag" defaultValue={todo.tag ?? ''} maxLength={80} /></label>
      </div>
      <div className="field-row">
        <ScheduleField type="date" label="计划日期" defaultValue={todo.dueDate ?? ''} />
        <ScheduleField type="time" label="提醒时间" defaultValue={todo.dueTime ?? ''} />
      </div>
      <label className="field">备注<textarea name="note" rows={5} defaultValue={todo.note ?? ''} maxLength={20_000} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="sheet-foot">
        <button type="button" className="btn-ghost" onClick={onClose}>取消</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? '保存中…' : '保存修改'}</button>
      </footer>
    </form>
  </Sheet>
}
