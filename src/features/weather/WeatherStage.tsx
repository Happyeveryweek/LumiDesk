import { useEffect, useId, useRef } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { ChevronDown, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, EyeOff, Heart, Image as ImageIcon, MapPin, MoonStar, Snowflake, Sun } from 'lucide-react'
import {
  blockCurrentPhoto,
  nextAmbientPhoto,
  nextAmbientQuote,
  resolvePhotoSourceLabel,
  resolveQuoteSourceLabel,
  toggleFavoriteCurrentPhoto,
  toggleFavoriteCurrentQuote,
  useAmbient,
} from '../../stores/ambient'
import { formatTime, useVisual } from '../../stores/runtime'
import { builtinPhotosByScene } from '../../theme/weatherPhotos'
import { sceneNames, type Scene } from '../../theme/weatherQuotes'
import { WeatherCanvasEngine } from './WeatherCanvasEngine'
import { mainSceneReady } from '../../services/windowService'
import type { WeatherForecast, WeatherSnapshot } from '../../services/weatherService'

const icons = { rain: CloudRain, storm: CloudLightning, snow: Snowflake, sunny: Sun, mist: CloudFog, starry: MoonStar }
const cloudIcons = new Map([['阴', Cloud], ['多云', CloudSun], ['少云', CloudSun], ['晴间多云', CloudSun]])

export function SceneIcon({ scene, weatherText }: { scene: Scene; weatherText?: string | null }) {
  const Icon = cloudIcons.get(weatherText ?? '') ?? icons[scene]
  return <Icon size={14} aria-hidden="true" />
}

export function ScenePhotos({ scene }: { scene: Scene }) {
  const enabled = useVisual(state => state.weatherPhotoEnabled)
  const ready = useVisual(state => state.sceneReady)
  const currentPhoto = useAmbient(state => state.currentPhoto)
  const photoSrc = currentPhoto.src || builtinPhotosByScene[scene][0].src
  const reported = useRef(false)
  const active = useRef(0)
  const layers = useRef<[HTMLImageElement | null, HTMLImageElement | null]>([null, null])

  useEffect(() => {
    if (!ready) return
    const report = () => {
      if (reported.current || !isTauri()) return
      reported.current = true
      void mainSceneReady().catch(() => undefined)
    }
    if (!enabled) {
      report()
      return
    }
    const incoming = layers.current[1 - active.current]
    const outgoing = layers.current[active.current]
    if (!incoming || !outgoing || outgoing.getAttribute('src') === photoSrc) {
      report()
      return
    }
    let cancelled = false
    incoming.src = photoSrc
    const readyToShow = typeof incoming.decode === 'function' ? incoming.decode() : Promise.resolve()
    void readyToShow.then(() => {
      if (cancelled) return
      incoming.classList.add('active')
      outgoing.classList.remove('active')
      active.current = 1 - active.current
    }).catch(() => undefined).finally(() => { if (!cancelled) report() })
    return () => { cancelled = true }
  }, [enabled, ready, photoSrc])

  return <div className="stage-photos" data-enabled={enabled} aria-hidden="true">
    <img ref={element => { layers.current[0] = element }} className="weather-photo" alt="" />
    <img ref={element => { layers.current[1] = element }} className="weather-photo" alt="" />
  </div>
}

function QuoteRow({ scene }: { scene: Scene }) {
  const currentQuote = useAmbient(state => state.currentQuote)
  const favoriteQuotes = useAmbient(state => state.favoriteQuotes)
  const quoteLoading = useAmbient(state => state.quoteLoading)
  const isFavorited = favoriteQuotes.some(item => item.text === currentQuote.text)
  const sourceLabel = resolveQuoteSourceLabel(currentQuote.source)
  const subTip = currentQuote.author ? `${currentQuote.author} · ${sourceLabel}` : sourceLabel

  return <div className="weather-quote-row">
    <button
      className="weather-poem"
      type="button"
      data-tip={quoteLoading ? '正在换一句…' : '点击换一句'}
      data-tip-sub={subTip}
      onClick={() => void nextAmbientQuote(scene)}
    >
      {currentQuote.text}
    </button>
    <button
      type="button"
      className={`ambient-fav-btn${isFavorited ? ' is-favorited' : ''}`}
      aria-pressed={isFavorited}
      aria-label={isFavorited ? '取消收藏当前语句' : '收藏当前语句'}
      data-tip={isFavorited ? '已收藏该语句' : '收藏该语句'}
      data-tip-sub={isFavorited ? '点击取消收藏' : '收藏后可在我的收藏里随时回看'}
      onClick={() => void toggleFavoriteCurrentQuote().catch(console.error)}
    >
      <Heart size={12} fill={isFavorited ? 'currentColor' : 'none'} />
    </button>
  </div>
}

type Props = {
  now: Date
  city: string
  region?: string
  cityMode?: 'auto' | 'manual'
  onCity?: () => void
  onWeather?: () => void
  forecastOpen: boolean
  onToggleForecast: () => void
  status?: string
  loading?: boolean
  weather?: WeatherSnapshot
}

const degrees = (value?: number) => value === undefined ? '—' : `${Math.round(value)}°`

function ForecastCards({ forecast, now, loading }: { forecast?: WeatherForecast | null; now: Date; loading?: boolean }) {
  const offset = forecast?.utcOffsetSeconds
  const cityDate = offset == null ? null : new Date(now.getTime() + offset * 1000)
  const upcoming = cityDate && ['今天', '明天', '后天'].map((label, index) => {
    const date = new Date(cityDate)
    date.setUTCDate(date.getUTCDate() + index)
    const key = date.toISOString().slice(0, 10)
    return { label, key, day: forecast?.days.find(day => day.date === key) }
  })
  if (!upcoming?.some(({ day }) => day)) {
    return <div className="metric-box weather-forecast-empty" role="status">{loading ? '正在更新预报…' : '暂无可用预报'}</div>
  }

  return upcoming.map(({ day, label, key }) => <div className="metric-box weather-forecast-day" key={key}>
    <time className="metric-label" dateTime={key}>{label}</time>
    <span className="weather-forecast-condition">
      {day?.scene && <SceneIcon scene={day.scene} weatherText={day.weatherText} />}
      <span>{day ? day.weatherText ?? '天气未知' : '暂无预报'}</span>
    </span>
    {day && <span className="metric-val">
      <span aria-hidden="true">{degrees(day.tempMax)} / {degrees(day.tempMin)}</span>
      <span className="sr-only">最高 {degrees(day.tempMax)}，最低 {degrees(day.tempMin)}</span>
    </span>}
  </div>)
}

export function WeatherStage({ now, city, region, cityMode = 'auto', weather, onCity, onWeather, forecastOpen, onToggleForecast, status, loading }: Props) {
  const scene = useVisual(state => state.scene)
  const photoEnabled = useVisual(state => state.weatherPhotoEnabled)
  const currentPhoto = useAmbient(state => state.currentPhoto)
  const favoriteWallpapers = useAmbient(state => state.favoriteWallpapers)
  const photoLoading = useAmbient(state => state.photoLoading)
  const photoFavorited = favoriteWallpapers.some(item => item.id === currentPhoto.id)
  const detailsId = useId()
  const [hours, minutes] = formatTime(now).split(':')
  const displayCity = region && !region.endsWith(city) ? `${city} · ${region}` : (region || city)
  const cityTip = cityMode === 'manual' ? '手动锁定 · 点击切换或开启自动定位' : '自动定位已开启 · 刷新天气自动跟随'
  const aqiText = weather?.aqi != null ? `AQI ${Math.round(weather.aqi)} ${weather.aqiLevel ?? ''}`.trim() : '—'
  const aqiGood = weather?.aqi != null && weather.aqi <= 100
  const photoSub = `${currentPhoto.title} · ${resolvePhotoSourceLabel(currentPhoto.source)}`

  return <section className={`weather-hero${photoEnabled ? '' : ' no-scene'}`} aria-label="天气氛围窗景">
    <ScenePhotos scene={scene} />
    <div className="weather-vignette" />
    <WeatherCanvasEngine scene={scene} weatherText={weather?.weatherText} />
    <div className="weather-fg">
      <div className="weather-top-row">
        <button className="weather-pill-btn" type="button" data-tip={cityTip} data-tip-sub={displayCity} data-tip-pos="bottom"
          onClick={onCity} disabled={!onCity}>
          <MapPin size={13} />
          <span className="city-label-txt">{displayCity}</span>
        </button>
        <div className="weather-top-right">
          {photoEnabled && <div className="weather-stage-tools">
            <button
              type="button"
              className="weather-tool-btn"
              data-tip={photoLoading ? '正在切换风景…' : '换一张风景'}
              data-tip-sub={photoSub}
              data-tip-pos="bottom"
              aria-label="换一张风景背景"
              disabled={photoLoading}
              onClick={() => void nextAmbientPhoto(scene)}
            >
              <ImageIcon size={12} />
            </button>
            {currentPhoto.source === 'bing' && <button
              type="button"
              className="weather-tool-btn"
              data-tip="不再显示此图"
              data-tip-sub="屏蔽并立即切至下一张风景"
              data-tip-pos="bottom"
              aria-label="屏蔽当前风景并切换下一张"
              disabled={photoLoading}
              onClick={() => void blockCurrentPhoto(scene).catch(console.error)}
            >
              <EyeOff size={12} />
            </button>}
            <button
              type="button"
              className={`weather-tool-btn${photoFavorited ? ' is-favorited' : ''}`}
              aria-pressed={photoFavorited}
              aria-label={photoFavorited ? '取消收藏当前风景' : '收藏当前风景'}
              data-tip={photoFavorited ? '已收藏当前风景' : '收藏当前风景'}
              data-tip-sub={photoFavorited ? '已缓存至本地，点击取消收藏' : '收藏后自动缓存至本地永久保留'}
              data-tip-pos="bottom"
              onClick={() => void toggleFavoriteCurrentPhoto().catch(console.error)}
            >
              <Heart size={12} fill={photoFavorited ? 'currentColor' : 'none'} />
            </button>
          </div>}
          <button className="weather-pill-btn" type="button" data-tip={status || '刷新实况天气'} data-tip-pos="bottom"
            onClick={onWeather} disabled={!onWeather || loading}>
            <SceneIcon scene={scene} />
            <span>{loading ? '更新中…' : status && !weather ? '天气离线' : weather?.weatherText ?? sceneNames[scene]}{weather?.isStale ? ' · 缓存' : ''}</span>
          </button>
        </div>
      </div>
      <div className="weather-main-row">
        <time className="clock-display" dateTime={formatTime(now)}>
          {hours}<span className="stage-colon">:</span>{minutes}
        </time>
        <button className="temp-cluster" type="button" aria-pressed={forecastOpen} aria-controls={detailsId}
          aria-label={weather ? `3 天预报，当前 ${degrees(weather.temp)}，最高 ${degrees(weather.tempMax)}，最低 ${degrees(weather.tempMin)}` : '3 天预报'}
          data-tip={forecastOpen ? '返回实况' : '查看 3 天预报'} onClick={onToggleForecast}>
          <span className="temp-big">{degrees(weather?.temp)}<ChevronDown size={14} aria-hidden="true" /></span>
          {weather && <span className="temp-sub">最高 {degrees(weather.tempMax)} / 最低 {degrees(weather.tempMin)}</span>}
        </button>
      </div>
      <QuoteRow scene={scene} />
      <div className="weather-metrics" id={detailsId} role="group" aria-label={forecastOpen ? '3 天预报' : '实况指标'}>
        {forecastOpen ? <ForecastCards forecast={weather?.forecast} now={now} loading={loading} /> : <>
          <div className="metric-box">
            <span className="metric-label">空气湿度</span>
            <span className="metric-val">{weather ? `${Math.round(weather.humidity)}%` : '—'}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">空气质量</span>
            <span className={`metric-val${aqiGood ? ' good' : ''}`}>{aqiText}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">体感温度</span>
            <span className="metric-val">{degrees(weather?.feelsLike)}</span>
          </div>
        </>}
      </div>
    </div>
  </section>
}
