import { useEffect, useId, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { ChevronDown, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, MapPin, MoonStar, Snowflake, Sun } from 'lucide-react'
import rain from '../../assets/weather/rain.webp'
import snow from '../../assets/weather/snow.webp'
import sunny from '../../assets/weather/sunny.webp'
import mist from '../../assets/weather/mist.webp'
import storm from '../../assets/weather/storm.webp'
import starry from '../../assets/weather/starry.webp'
import { formatTime, useVisual } from '../../stores/runtime'
import { sceneNames, weatherQuotes, type Scene } from '../../theme/weatherQuotes'
import { WeatherCanvasEngine } from './WeatherCanvasEngine'
import { mainSceneReady } from '../../services/windowService'
import type { WeatherForecast, WeatherSnapshot } from '../../services/weatherService'

const photos = { rain, snow, sunny, mist, storm, starry }
const icons = { rain: CloudRain, storm: CloudLightning, snow: Snowflake, sunny: Sun, mist: CloudFog, starry: MoonStar }
const cloudIcons = new Map([['阴', Cloud], ['多云', CloudSun], ['少云', CloudSun], ['晴间多云', CloudSun]])

export function SceneIcon({ scene, weatherText }: { scene: Scene; weatherText?: string | null }) {
  const Icon = cloudIcons.get(weatherText ?? '') ?? icons[scene]
  return <Icon size={14} aria-hidden="true" />
}

export function ScenePhotos({ scene }: { scene: Scene }) {
  const enabled = useVisual(state => state.weatherPhotoEnabled)
  const ready = useVisual(state => state.sceneReady)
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
    if (!incoming || !outgoing || outgoing.getAttribute('src') === photos[scene]) return
    let cancelled = false
    incoming.src = photos[scene]
    const readyToShow = typeof incoming.decode === 'function' ? incoming.decode() : Promise.resolve()
    void readyToShow.then(() => {
      if (cancelled) return
      incoming.classList.add('active')
      outgoing.classList.remove('active')
      active.current = 1 - active.current
    }).catch(() => undefined).finally(() => { if (!cancelled) report() })
    return () => { cancelled = true }
  }, [enabled, ready, scene])
  return <div className="stage-photos" data-enabled={enabled} aria-hidden="true">
    <img ref={element => { layers.current[0] = element }} className="weather-photo" alt="" />
    <img ref={element => { layers.current[1] = element }} className="weather-photo" alt="" />
  </div>
}

function Quote({ scene }: { scene: Scene }) {
  const [index, setIndex] = useState(0)
  const quotes = weatherQuotes[scene]
  return <button className="weather-poem" type="button" data-tip="点击换一句" onClick={() => setIndex(i => (i + 1) % quotes.length)}>
    {quotes[index]}
  </button>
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
  const detailsId = useId()
  const [hours, minutes] = formatTime(now).split(':')
  const displayCity = region && !region.endsWith(city) ? `${city} · ${region}` : (region || city)
  const cityTip = cityMode === 'manual' ? '手动锁定 · 点击切换或开启自动定位' : '自动定位已开启 · 刷新天气自动跟随'
  const aqiText = weather?.aqi != null ? `AQI ${Math.round(weather.aqi)} ${weather.aqiLevel ?? ''}`.trim() : '—'
  const aqiGood = weather?.aqi != null && weather.aqi <= 100

  return <section className={`weather-hero${photoEnabled ? '' : ' no-scene'}`} aria-label="天气氛围窗景">
    <ScenePhotos scene={scene} />
    <WeatherCanvasEngine scene={scene} />
    <div className="weather-vignette" />
    <div className="weather-fg">
      <div className="weather-top-row">
        <button className="weather-pill-btn" type="button" data-tip={cityTip} data-tip-sub={displayCity} data-tip-pos="bottom"
          onClick={onCity} disabled={!onCity}>
          <MapPin size={13} />
          <span className="city-label-txt">{displayCity}</span>
        </button>
        <button className="weather-pill-btn" type="button" data-tip={status || '刷新实况天气'} data-tip-pos="bottom"
          onClick={onWeather} disabled={!onWeather || loading}>
          <SceneIcon scene={scene} />
          <span>{loading ? '更新中…' : status && !weather ? '天气离线' : weather?.weatherText ?? sceneNames[scene]}{weather?.isStale ? ' · 缓存' : ''}</span>
        </button>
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
      <Quote key={scene} scene={scene} />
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
