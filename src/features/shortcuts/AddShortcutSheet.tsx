import { useEffect, useState } from 'react'
import { FilePlus2, FolderOpen, Globe } from 'lucide-react'
import { addShortcut, pickLocalTarget, shortcutPresets, type PickedTarget, type TargetType } from '../../services/shortcutService'
import { refreshShortcuts } from '../../stores/workspace'
import { Sheet } from '../Sheet'
import { TargetIcon } from './QuickLaunchCard'

const types = [
  ['app', '应用 / 文件', FilePlus2], ['folder', '本地目录', FolderOpen], ['url', '常用网页', Globe],
] as const
const webPresets = [['公众号后台', 'https://mp.weixin.qq.com'], ['GitHub', 'https://github.com'], ['知乎', 'https://www.zhihu.com']]

function webAddress(value: string) {
  const parsed = new URL(value)
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
    throw new Error('请输入有效的 HTTP 或 HTTPS 网址')
  }
  return parsed.href
}

export function AddShortcutSheet({ dropped, serial, onClose }: {
  dropped: PickedTarget | null; serial?: number; onClose: () => void
}) {
  const [type, setType] = useState<TargetType>(dropped?.targetType ?? 'app')
  const [picked, setPicked] = useState<PickedTarget | null>(dropped?.targetType === 'url' ? null : dropped)
  const [name, setName] = useState(dropped?.name ?? '')
  const [url, setUrl] = useState(dropped?.targetType === 'url' ? dropped.targetPath : '')
  const [presets, setPresets] = useState<PickedTarget[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!dropped) return
    setType(dropped.targetType)
    setPicked(dropped.targetType === 'url' ? null : dropped)
    setName(dropped.name)
    setUrl(dropped.targetType === 'url' ? dropped.targetPath : '')
    setError('')
  }, [dropped, serial])

  useEffect(() => {
    if (type === 'url') return
    let current = true
    void shortcutPresets(type).then(targets => { if (current) setPresets(targets) }).catch(() => undefined)
    return () => { current = false }
  }, [type])
  const applyTarget = (target: PickedTarget) => {
    setPicked(target)
    setName(target.name)
  }
  const selectType = (next: TargetType) => {
    if (type === next) return
    setPresets([])
    setPicked(null)
    setName('')
    setUrl('')
    setError('')
    setType(next)
  }
  const browse = () => {
    if (type === 'url' || busy) return
    setBusy(true)
    setError('')
    void pickLocalTarget(type).then(target => { if (target) applyTarget(target) })
      .catch(reason => setError(String(reason))).finally(() => setBusy(false))
  }
  return <Sheet title="添加快捷启动" onClose={onClose}>
    <form className="sheet-form" onSubmit={e => {
      e.preventDefault()
      if (busy) return
      setError('')
      let target = picked?.targetPath ?? ''
      try { if (type === 'url') target = webAddress(url.trim()) }
      catch { setError('请输入有效的 HTTP 或 HTTPS 网址'); return }
      if (!target) { setError('请先选择本地文件或文件夹'); return }
      const displayName = name.trim() || (type === 'url' ? new URL(target).hostname : '')
      if (!displayName) { setError('请输入显示名称'); return }
      setBusy(true)
      void addShortcut({ name: displayName, targetPath: target, targetType: type }).then(refreshShortcuts)
        .then(onClose).catch(reason => { setError(String(reason)); setBusy(false) })
    }}>
      <div className="seg-tabs">
        {types.map(([key, label, Icon]) => <button key={key} type="button" className="seg-tab"
          aria-pressed={type === key} disabled={busy} onClick={() => selectType(key)}><Icon size={14} /> {label}</button>)}
      </div>
      {type === 'url' ? <>
        <label className="field">网页地址<input name="url" type="url" value={url}
          onChange={e => setUrl(e.target.value)} placeholder="https://example.com" required /></label>
        <div className="field">常用网页<div className="quick-presets">
          {webPresets.map(([label, url]) => <button className="preset-pill" key={label} type="button"
            onClick={() => { setName(label); setUrl(url) }}>{label}</button>)}
        </div></div>
      </> : <>
        {picked ? <div className="picked-card">
          <span className="shortcut-icon"><TargetIcon target={picked} size={25} /></span>
          <span><strong>{picked.name}</strong><small data-tip={picked.targetPath} data-tip-truncated="true">{picked.targetPath}</small></span>
          <button className="btn-ghost" type="button" disabled={busy} onClick={browse}>重新选择</button>
        </div> : <button className="picker-zone" type="button" disabled={busy} onClick={browse}>
          {type === 'folder' ? <FolderOpen size={27} /> : <FilePlus2 size={27} />}
          <strong>{type === 'folder' ? '浏览选择文件夹…' : '浏览选择应用 / 文件…'}</strong>
          <small>也可直接从桌面或资源管理器拖入</small>
        </button>}
        {presets.length > 0 && <div className="field">{type === 'folder' ? '常用目录' : '常用系统应用'}<div className="quick-presets">
          {presets.map(item => <button type="button" className="preset-pill" disabled={busy}
            key={item.targetPath} onClick={() => applyTarget(item)}>{item.name}</button>)}
        </div></div>}
      </>}
      <label className="field">显示名称<input value={name} maxLength={120}
        placeholder={type === 'url' ? '留空使用网页域名' : '选择后自动填写'} onChange={event => setName(event.target.value)} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="sheet-foot">
        <button type="button" className="btn-ghost" onClick={onClose}>取消</button>
        <button type="submit" className="btn-primary" disabled={busy}>添加到启动舱</button>
      </footer>
    </form>
  </Sheet>
}
