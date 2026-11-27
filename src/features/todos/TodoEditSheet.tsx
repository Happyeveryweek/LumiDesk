import { useState } from 'react'
import { upsertTodo, type Priority, type TodoItem } from '../../services/todoService'
import { refreshTodos } from '../../stores/workspace'
import { Sheet } from '../Sheet'
import { priorityLabels } from './todoModel'

export function TodoEditSheet({ todo, onClose }: { todo: TodoItem; onClose: () => void }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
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
        priority: Number(value('priority')) as Priority, dueDate: value('date') || null, dueTime: value('time') || null,
      }).then(refreshTodos).then(onClose).catch(reason => {
        setError(String(reason)); setSaving(false)
      })
    }}>
      <label className="field">标题<input name="title" defaultValue={todo.title} required maxLength={300} /></label>
      <div className="field-row">
        <label className="field">优先级<select name="priority" defaultValue={todo.priority}>
          {priorityLabels.map((label, index) => <option key={label} value={index}>{label}</option>)}
        </select></label>
        <label className="field">标签<input name="tag" defaultValue={todo.tag ?? ''} maxLength={80} /></label>
      </div>
      <div className="field-row">
        <label className="field">计划日期<input name="date" type="date" defaultValue={todo.dueDate ?? ''} /></label>
        <label className="field">提醒时间<input name="time" type="time" defaultValue={todo.dueTime ?? ''} /></label>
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
