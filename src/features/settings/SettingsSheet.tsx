import { useState, type ReactNode } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { Heart, X } from 'lucide-react'
import { SelectField } from '../../components/SelectField'
import {
  removeFavoriteQuote,
  removeFavoriteWallpaper,
  resolvePhotoSourceLabel,
  resolveQuoteSourceLabel,
  selectFavoriteQuote,
  selectFavoriteWallpaper,
  useAmbient,
} from '../../stores/ambient'
import { updateConfig, useVisual, type Appearance, type Intensity, type ThemeName } from '../../stores/runtime'
import {
  openDataDirectory,
  type AmbientRotation,
  type ConfigPatch,
  type EdgeTriggerMode,
  type QuoteSource,
  type WallpaperSource,
} from '../../services/configService'
import { exportBackup, importBackup } from '../../services/todoService'
import { refreshWorkspace } from '../../stores/workspace'
import { Sheet } from '../Sheet'

const themeOptions: [ThemeName, string][] = [
  ['obsidian-dark', '深空曜石黑'],
  ['abyss-teal', '深海青黛'],
  ['graphite-amber', '石墨暖珀'],
  ['frost-light', '微光浅色'],
]
const intensityOptions: { value: Intensity; label: string }[] = [
  { value: 'soft', label: '柔和极简' },
  { value: 'normal', label: '标准氛围' },
  { value: 'rich', label: '沉浸浓郁' },
]
const providerOptions = [
  { value: 'open_meteo', label: 'Open-Meteo（免 Key）' },
  { value: 'qweather', label: '和风天气' },
] as const
const wallpaperSourceOptions: { value: WallpaperSource; label: string }[] = [
  { value: 'bing', label: '必应风景精选' },
  { value: 'builtin', label: '内置天气实景' },
  { value: 'favorites', label: '仅看我的收藏' },
]
const quoteSourceOptions: { value: QuoteSource; label: string }[] = [
  { value: 'mixed', label: '混合随机' },
  { value: 'builtin', label: '内置治愈句' },
  { value: 'hitokoto', label: 'Hitokoto 一言' },
  { value: 'jinrishici', label: '今日诗词' },
  { value: 'favorites', label: '仅看我的收藏' },
]
const rotationOptions: { value: AmbientRotation; label: string }[] = [
  { value: 'off', label: '关闭' },
  { value: '15m', label: '每 15 分钟' },
  { value: '30m', label: '每 30 分钟' },
  { value: '1h', label: '每 1 小时' },
  { value: 'period', label: '早中晚夜' },
  { value: 'daily', label: '每天' },
]

export function SettingsSheet({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  const config = useVisual()
  const favoriteWallpapers = useAmbient(s => s.favoriteWallpapers)
  const favoriteQuotes = useAmbient(s => s.favoriteQuotes)
  const [hotkey, setHotkey] = useState(config.hotkey)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [opacity, setOpacity] = useState(Math.round(config.glassOpacity * 100))
  const [provider, setProvider] = useState(config.weatherProvider)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [favoriteTab, setFavoriteTab] = useState<'wallpapers' | 'quotes'>('wallpapers')

  const change = (patch: ConfigPatch) => {
    setError('')
    void updateConfig(patch).catch(reason => setError(String(reason)))
  }

  const runBackup = async (mode: 'export' | 'merge' | 'replace') => {
    setBusy(true); setStatus(''); setError(''); setReplace(false)
    try {
      if (mode === 'export') {
        if (await exportBackup()) setStatus('JSON 备份已保存')
      } else {
        const result = await importBackup(mode)
        await refreshWorkspace()
        if (result.todosCount || result.shortcutsCount) setStatus(`已导入 ${result.todosCount} 项待办和 ${result.shortcutsCount} 项快捷启动`)
        else setStatus('没有新增待办或快捷启动')
      }
    } catch (reason) { setError(String(reason)) }
    finally { setBusy(false) }
  }

  return <Sheet title="偏好设置" onClose={onClose}>
    <div className="set-group-title">外观主题与氛围解耦</div>
    <div className="set-box">
      <div className="theme-grid" role="radiogroup" aria-label="选择外观主题">
        {themeOptions.map(([id, label]) => <button key={id} type="button"
          className={`theme-chip${config.appearance === id ? ' active' : ''}`}
          aria-pressed={config.appearance === id}
          onClick={() => change({ appearance: id as Appearance })}>{label}</button>)}
      </div>
      <label className="set-row">
        <span>跟随系统深浅外观<small>自动在深空曜石黑与微光浅色之间切换</small></span>
        <input className="switch" type="checkbox" checked={config.appearance === 'system'}
          onChange={e => change({ appearance: e.target.checked ? 'system' : 'obsidian-dark' })} />
      </label>
      <label className="set-row">
        <span>亚克力材质浓度<small>当前 {opacity}%（锁定可读性下界）</small></span>
        <input type="range" min={68} max={96} value={opacity}
          onChange={e => setOpacity(e.target.valueAsNumber)}
          onPointerUp={() => change({ glassOpacity: opacity / 100 })}
          onKeyUp={() => { if (opacity !== Math.round(config.glassOpacity * 100)) change({ glassOpacity: opacity / 100 }) }} />
      </label>
      <label className="set-row">
        <span>天气实景风景背景<small>独立于明暗主题，展现 6 种实景窗景</small></span>
        <input className="switch" type="checkbox" checked={config.weatherPhotoEnabled} onChange={e => change({ weatherPhotoEnabled: e.target.checked })} />
      </label>
      <label className="set-row">
        <span>动态天气粒子动画<small>轻量化 Canvas 晴光、雨雪与星芒粒子</small></span>
        <input className="switch" type="checkbox" checked={config.weatherFxEnabled} onChange={e => change({ weatherFxEnabled: e.target.checked })} />
      </label>
      {config.weatherFxEnabled && <div className="set-row">
        <span>粒子视觉强度</span>
        <SelectField label="粒子视觉强度" value={config.weatherFxIntensity} options={intensityOptions}
          onChange={weatherFxIntensity => change({ weatherFxIntensity })} />
      </div>}
    </div>

    <div className="set-group-title">治愈背景、语句与收藏</div>
    <div className="set-box">
      <div className="set-row">
        <span>背景图源<small>仅保留纯风景并优先匹配当前天气，缺失时自动回落内置天气实景</small></span>
        <SelectField label="背景图源" value={config.wallpaperSource} options={wallpaperSourceOptions}
          onChange={wallpaperSource => change({ wallpaperSource })} />
      </div>
      <div className="set-row">
        <span>治愈语句源<small>断网时自动平滑回落至本地 108 句治愈文案</small></span>
        <SelectField label="治愈语句源" value={config.quoteSource} options={quoteSourceOptions}
          onChange={quoteSource => change({ quoteSource })} />
      </div>
      <div className="set-row">
        <span>自动轮换周期<small>隐藏窗口零后台耗电，唤出时按周期无感换新</small></span>
        <SelectField label="自动轮换周期" value={config.ambientRotation} options={rotationOptions}
          onChange={ambientRotation => change({ ambientRotation })} />
      </div>
      <div className="set-row">
        <span>我的本地收藏<small>已收藏 {favoriteWallpapers.length} 张风景 · {favoriteQuotes.length} 条语句</small></span>
        <button className="btn-ghost" type="button" aria-expanded={favoritesOpen}
          onClick={() => setFavoritesOpen(open => !open)}>
          <Heart size={12} aria-hidden="true" />
          <span>{favoritesOpen ? '收起' : '管理'}</span>
        </button>
      </div>
      {favoritesOpen && <div className="favorites-panel">
        <div className="filter-pills">
          <button type="button" className={`pill-btn${favoriteTab === 'wallpapers' ? ' active' : ''}`}
            aria-pressed={favoriteTab === 'wallpapers'} onClick={() => setFavoriteTab('wallpapers')}>
            风景 ({favoriteWallpapers.length})
          </button>
          <button type="button" className={`pill-btn${favoriteTab === 'quotes' ? ' active' : ''}`}
            aria-pressed={favoriteTab === 'quotes'} onClick={() => setFavoriteTab('quotes')}>
            语句 ({favoriteQuotes.length})
          </button>
        </div>
        {favoriteTab === 'wallpapers' ? (
          favoriteWallpapers.length ? <div className="favorites-list">
            {favoriteWallpapers.map(item => <div className="favorite-row" key={item.id}>
              <button type="button" className="favorite-pick" onClick={() => {
                void selectFavoriteWallpaper(item)
                setStatus(`已切换至「${item.title}」`)
              }}>
                <span className="favorite-title">{item.title}</span>
                <small>{resolvePhotoSourceLabel(item.source)}</small>
              </button>
              <button type="button" className="mini-action-btn" aria-label={`取消收藏 ${item.title}`}
                data-tip="取消收藏" onClick={() => void removeFavoriteWallpaper(item).catch(reason => setError(String(reason)))}>
                <X size={12} />
              </button>
            </div>)}
          </div> : <p className="status-text">悬停天气卡片点击心形图标，即可把喜欢的风景永久收藏到本地。</p>
        ) : (
          favoriteQuotes.length ? <div className="favorites-list">
            {favoriteQuotes.map(item => <div className="favorite-row" key={item.id}>
              <button type="button" className="favorite-pick" onClick={() => {
                selectFavoriteQuote(item)
                setStatus('已切换至该收藏语句')
              }}>
                <span className="favorite-title">{item.text}</span>
                <small>{item.author ? `${item.author} · ` : ''}{resolveQuoteSourceLabel(item.source)}</small>
              </button>
              <button type="button" className="mini-action-btn" aria-label={`取消收藏 ${item.text}`}
                data-tip="取消收藏" onClick={() => void removeFavoriteQuote(item).catch(reason => setError(String(reason)))}>
                <X size={12} />
              </button>
            </div>)}
          </div> : <p className="status-text">点击语句旁的心形图标，即可将打动你的治愈短句收藏下来。</p>
        )}
      </div>}
    </div>

    {isTauri() && <>
      <div className="set-group-title">右侧贴边唤出与精简小窗</div>
      <div className="set-box">
        <label className="set-row">
          <span>右侧贴边唤出<small>在屏幕最右缘开启滑出热区，随时唤出主侧栏</small></span>
          <input className="switch" type="checkbox" checked={config.edgeTriggerEnabled} onChange={e => change({ edgeTriggerEnabled: e.target.checked })} />
        </label>
        {config.edgeTriggerEnabled && <>
          <label className="set-row">
            <span>平时显示贴边细条<small>关闭后平时完全隐形，鼠标移到最右缘悬浮仍可感应唤出</small></span>
            <input className="switch" type="checkbox" checked={config.edgeStripVisible} onChange={e => change({ edgeStripVisible: e.target.checked })} />
          </label>
          <div className="set-row">
            <span>触发条唤出方式<small>悬停自动滑出或仅点击触发</small></span>
            <div className="filter-pills">
              {([['hover', '悬停'], ['click', '点击']] as [EdgeTriggerMode, string][]).map(([mode, label]) =>
                <button key={mode} type="button" className={`pill-btn${config.edgeTriggerMode === mode ? ' active' : ''}`}
                  aria-pressed={config.edgeTriggerMode === mode}
                  onClick={() => change({ edgeTriggerMode: mode })}>{label}</button>)}
            </div>
          </div>
          {config.edgeTriggerMode === 'hover' && <label className="set-row">
            <span>悬停触发延迟（毫秒）</span>
            <input className="text-field delay-field" type="number" min={80} max={1000} defaultValue={config.edgeHoverDelayMs}
              onBlur={e => { if (e.target.validity.valid && e.target.value) change({ edgeHoverDelayMs: e.target.valueAsNumber }) }} />
          </label>}
        </>}
        <div className="set-row">
          <span>顶层侧栏收回方式<small>默认鼠标离开即自动收回，也可改为点击外部再收回</small></span>
          <div className="filter-pills">
            {([[true, '离开自动收'], [false, '点击再收回']] as [boolean, string][]).map(([auto, label]) =>
              <button key={String(auto)} type="button" className={`pill-btn${config.edgeAutoDismiss === auto ? ' active' : ''}`}
                aria-pressed={config.edgeAutoDismiss === auto}
                onClick={() => change({ edgeAutoDismiss: auto })}>{label}</button>)}
          </div>
        </div>
        <label className="set-row">
          <span>锁定侧栏在前端<small>开启后保持置顶，不因失焦、鼠标移出或启动快捷项而自动收回</small></span>
          <input className="switch" type="checkbox" checked={config.mainLocked} onChange={e => change({ mainLocked: e.target.checked })} />
        </label>
        <label className="set-row">
          <span>精简小窗保持置顶<small>最小化为天气日期模块时始终浮在窗口上方</small></span>
          <input className="switch" type="checkbox" checked={config.miniAlwaysOnTop} onChange={e => change({ miniAlwaysOnTop: e.target.checked })} />
        </label>
        <label className="set-row">
          <span>全屏游戏 / 视频静默避让<small>检测到独占全屏时自动隐藏右侧贴边热区</small></span>
          <input className="switch" type="checkbox" checked={config.fullscreenSilence} onChange={e => change({ fullscreenSilence: e.target.checked })} />
        </label>
        <form className="set-row" onSubmit={e => { e.preventDefault(); change({ hotkey }) }}>
          <label htmlFor="hotkey">全局唤出热键</label>
          <div className="micro-tools">
            <input id="hotkey" className="text-field" value={hotkey} onChange={e => setHotkey(e.target.value)} required />
            <button className="btn-ghost" type="submit">注册</button>
          </div>
        </form>
        <div className="set-row">
          <span>窗口与小窗位置<small>恢复默认侧栏、精简小窗与贴边条停靠位</small></span>
          <button className="btn-ghost" type="button" onClick={() => {
            setStatus('')
            change({ resetWindowPositions: true })
            setStatus('已恢复默认停靠位置')
          }}>重置位置</button>
        </div>
        <label className="set-row">
          <span>开机静默启动</span>
          <input className="switch" type="checkbox" checked={config.autoStart} onChange={e => change({ autoStart: e.target.checked })} />
        </label>
      </div>

      <div className="set-group-title">天气数据源与本地数据备份</div>
      <div className="set-box">
        <div className="set-row">
          <span>天气数据源</span>
          <SelectField label="天气数据源" value={provider} options={providerOptions} onChange={value => {
            setProvider(value)
            if (value === 'open_meteo') change({ weatherProvider: value })
          }} />
        </div>
        {provider === 'qweather' && <form className="sheet-form" onSubmit={event => {
          event.preventDefault()
          const form = event.currentTarget
          const fields = new FormData(form)
          const qweatherApiKey = String(fields.get('key') ?? '').trim()
          setError(''); setStatus('')
          void updateConfig({
            weatherProvider: 'qweather',
            qweatherHost: String(fields.get('host') ?? ''),
            ...(qweatherApiKey ? { qweatherApiKey } : {}),
          }).then(() => {
            const input = form.elements.namedItem('key')
            if (input instanceof HTMLInputElement) input.value = ''
            setStatus('和风天气设置已保存')
          }).catch(reason => setError(String(reason)))
        }}>
          <label className="field">API Host<input name="host" defaultValue={config.qweatherHost} placeholder="控制台中的 qweatherapi.com 域名" required /></label>
          <label className="field">API Key<input name="key" type="password" autoComplete="off" spellCheck={false}
            placeholder={config.qweatherKeyConfigured ? '已保存，留空沿用' : ''} required={!config.qweatherKeyConfigured} /></label>
          <button className="btn-primary align-end" type="submit">保存天气设置</button>
        </form>}
        <div className="set-row">
          <span>本地数据目录</span>
          <button className="btn-ghost" type="button" onClick={() => {
            setError('')
            void openDataDirectory().catch(reason => setError(String(reason)))
          }}>打开目录</button>
        </div>
        <div className="set-row">
          <span>JSON 备份</span>
          <div className="card-actions">
            <button className="btn-ghost" type="button" disabled={busy} onClick={() => void runBackup('export')}>导出</button>
            <button className="btn-ghost" type="button" disabled={busy} onClick={() => void runBackup('merge')}>合并</button>
            <button className="btn-ghost" type="button" disabled={busy} onClick={() => setReplace(true)}>覆盖</button>
          </div>
        </div>
        {replace && <div className="set-row" role="alert">
          <span>覆盖导入会替换当前待办与快捷项。</span>
          <div className="card-actions">
            <button className="btn-ghost" type="button" onClick={() => setReplace(false)}>取消</button>
            <button className="btn-primary" type="button" onClick={() => void runBackup('replace')}>确认覆盖</button>
          </div>
        </div>}
      </div>
    </>}

    {status && <p className="status-text" role="status">{status}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {children}
  </Sheet>
}
