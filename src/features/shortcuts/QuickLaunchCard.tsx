import { useRef, useState, type PointerEvent } from 'react'
import { AppWindow, Folder, Globe, Plus, X } from 'lucide-react'
import { deleteShortcut, launchShortcut, reorderShortcuts, type PickedTarget, type ShortcutItem, type TargetType } from '../../services/shortcutService'
import { refreshShortcuts, useShortcuts } from '../../stores/workspace'

export const targetLabels: Record<TargetType, string> = { app: '应用', folder: '目录', url: '网页' }
const targetIcons = { app: AppWindow, folder: Folder, url: Globe }
type Category = 'all' | TargetType
const categories: [Category, string][] = [['all', '全部'], ['app', '应用'], ['folder', '目录'], ['url', '网页']]

export function TargetIcon({ target, size = 18 }: { target: Pick<PickedTarget, 'targetType' | 'iconDataUrl'>; size?: number }) {
  const Icon = targetIcons[target.targetType]
  return target.iconDataUrl
    ? <img src={target.iconDataUrl} alt="" width={size} height={size} draggable={false} />
    : <Icon size={size} strokeWidth={1.6} aria-hidden="true" />
}

export function reorderInCategory(all: ShortcutItem[], visible: ShortcutItem[], from: string, to: string) {
  const source = visible.findIndex(item => item.id === from)
  const destination = visible.findIndex(item => item.id === to)
  if (source < 0 || destination < 0 || source === destination) return all.map(item => item.id)
  const ids = visible.map(item => item.id)
  ids.splice(destination, 0, ids.splice(source, 1)[0])
  const visibleIds = new Set(ids)
  let position = 0
  return all.map(item => visibleIds.has(item.id) ? ids[position++] : item.id)
}

export function QuickLaunchCard({ onAdd, dragOver }: { onAdd: () => void; dragOver?: boolean }) {
  const all = useShortcuts(s => s.items)
  const [category, setCategory] = useState<Category>('all')
  const [editing, setEditing] = useState(false)
  const [over, setOver] = useState<string | null>(null)
  const [error, setError] = useState('')
  const drag = useRef<{ id: string; x: number; y: number; active: boolean } | null>(null)
  const suppressClick = useRef(false)
  const items = all.filter(item => category === 'all' || item.targetType === category)
  const targetAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-shortcut]')?.dataset.shortcut

  async function change(action: () => Promise<unknown>) {
    setError('')
    try { await action(); await refreshShortcuts() }
    catch (reason) { setError(String(reason)) }
  }

  function start(event: PointerEvent<HTMLButtonElement>, id: string) {
    suppressClick.current = false
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id, x: event.clientX, y: event.clientY, active: false }
  }
  function move(event: PointerEvent<HTMLButtonElement>, id: string) {
    const current = drag.current
    if (!current || current.id !== id || !event.buttons) return
    if (!current.active && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return
    current.active = true
    setOver(targetAt(event.clientX, event.clientY) ?? null)
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    drag.current = null
    setOver(null)
    if (!current?.active) return
    suppressClick.current = true
    const target = targetAt(event.clientX, event.clientY)
    if (target && target !== current.id) {
      void change(() => reorderShortcuts(reorderInCategory(all, items, current.id, target)))
    }
  }

  return <section className="section-block" aria-labelledby="shortcut-heading">
    <header className="section-head">
      <div className="section-title-group">
        <h2 className="section-title" id="shortcut-heading">快捷启动舱</h2>
        {all.length > 0 && <button className="mini-action-btn" type="button" aria-pressed={editing}
          data-tip={editing ? '完成整理' : '整理快捷项'} data-tip-sub={editing ? undefined : '可删除或拖动调整顺序'}
          onClick={() => setEditing(!editing)}>
          {editing ? '完成' : '整理'}
        </button>}
      </div>
      <div className="filter-pills">
        {categories.map(([key, label]) => <button className={`pill-btn${category === key ? ' active' : ''}`} type="button" key={key}
          aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</button>)}
      </div>
    </header>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className={`launch-grid${editing ? ' is-editing' : ''}${dragOver ? ' is-dragover' : ''}`}>
      {items.map(item => <div className="launch-tile-wrap" key={item.id} data-shortcut={item.id} data-over={over === item.id}>
        <button className="launch-tile" type="button" data-tip={item.name} data-tip-sub={item.targetPath}
          onPointerDown={event => start(event, item.id)} onPointerMove={event => move(event, item.id)}
          onPointerUp={finish} onPointerCancel={() => { drag.current = null; setOver(null) }}
          onClick={event => {
            if (editing || (event.detail !== 0 && suppressClick.current)) return
            setError('')
            void launchShortcut(item.id).catch(reason => setError(String(reason)))
          }}>
          <span className="launch-icon"><TargetIcon target={item} size={18} /></span>
          <span className="launch-label">{item.name}</span>
        </button>
        {editing && <button className="tile-del-btn" type="button" data-tip={`删除 ${item.name}`} aria-label={`删除 ${item.name}`}
          onClick={() => void change(() => deleteShortcut(item.id))}><X size={11} /></button>}
      </div>)}
      <button className="launch-tile add-tile" type="button" onClick={onAdd} data-tip="添加快捷启动" data-tip-sub="点击添加或直接从桌面拖入">
        <span className="launch-icon"><Plus size={16} /></span>
        <span className="launch-label">拖入/添加</span>
      </button>
    </div>
  </section>
}
