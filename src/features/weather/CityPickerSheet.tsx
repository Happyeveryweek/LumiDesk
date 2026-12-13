import { useEffect, useMemo, useState } from 'react'
import { LocateFixed, Search } from 'lucide-react'
import { SelectField } from '../../components/SelectField'
import { allProvinces, citiesInProvince, offlineCities, placesInCity, siblingDistricts } from '../../data/cities'
import type { CityLocation } from '../../services/configService'
import { autoLocateCity, searchCities, setCityMode, setManualCity } from '../../services/weatherService'
import { useVisual } from '../../stores/runtime'
import { Sheet } from '../Sheet'

const key = (city: CityLocation) => `${city.name}|${city.lat.toFixed(2)}|${city.lon.toFixed(2)}`
const number = (value: number, plus: string, minus: string) => `${Math.abs(value).toFixed(2)}°${value < 0 ? minus : plus}`

export function CityPickerSheet({ onClose }: { onClose: () => void }) {
  const city = useVisual(s => s.city)
  const mode = useVisual(s => s.cityMode)
  const recent = useVisual(s => s.recentCities)
  const visible = useVisual(s => s.visible)
  const [query, setQuery] = useState('')
  const [remote, setRemote] = useState<CityLocation[]>([])
  const [searchStatus, setSearchStatus] = useState('')
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const keyword = query.trim()

  const siblings = useMemo(() => siblingDistricts(city), [city])
  const provinces = useMemo(() => allProvinces(), [])
  const [selectedProvince, setSelectedProvince] = useState(() => siblings?.province ?? provinces[0] ?? '')
  const provinceCities = useMemo(() => citiesInProvince(selectedProvince), [selectedProvince])
  const [selectedCity, setSelectedCity] = useState(() => siblings?.city ?? provinceCities[0] ?? '')

  useEffect(() => {
    if (!provinceCities.includes(selectedCity)) {
      setSelectedCity(provinceCities[0] ?? '')
    }
  }, [provinceCities, selectedCity])

  const localMatches = useMemo(() => (keyword ? offlineCities(keyword, 40) : []), [keyword])
  const browsedPlaces = useMemo(
    () => (selectedProvince && selectedCity ? placesInCity(selectedProvince, selectedCity) : []),
    [selectedProvince, selectedCity],
  )

  useEffect(() => {
    if (!visible || !keyword || localMatches.length >= 6) {
      setRemote([])
      setSearchStatus('')
      return
    }
    let active = true
    setSearchStatus('正在补充在线搜索…')
    const timer = setTimeout(() => {
      void searchCities(keyword).then(found => {
        if (active) { setRemote(found); setSearchStatus('') }
      }).catch(() => {
        if (active) setSearchStatus(localMatches.length ? '' : '在线搜城暂不可用，请从下方省市区县选择')
      })
    }, 300)
    const stop = useVisual.subscribe(state => {
      if (!state.visible) { active = false; clearTimeout(timer) }
    })
    return () => { active = false; clearTimeout(timer); stop() }
  }, [keyword, localMatches.length, visible])

  const displayList = useMemo(() => {
    if (!keyword) return browsedPlaces
    return Array.from(new Map([...localMatches, ...remote].map(place => [key(place), place])).values())
  }, [browsedPlaces, keyword, localMatches, remote])

  const choose = (location: CityLocation) => {
    setError('')
    void setManualCity(location).then(onClose).catch(reason => setError(String(reason)))
  }
  const locate = () => {
    setLocating(true)
    setError('')
    void autoLocateCity().then(onClose).catch(reason => setError(String(reason))).finally(() => setLocating(false))
  }
  const toggleAuto = (enabled: boolean) => {
    setError('')
    if (!enabled) {
      void setCityMode('manual').catch(reason => setError(String(reason)))
      return
    }
    setLocating(true)
    void setCityMode('auto')
      .then(() => autoLocateCity())
      .catch(reason => setError(String(reason)))
      .finally(() => setLocating(false))
  }

  return <Sheet title={<>选择城市与区县 <span className="badge accent">{mode === 'manual' ? '手动锁定' : '自动定位'}</span></>} onClose={onClose}>
    <div className="set-box">
      <label className="set-row">
        <span>自动定位当前位置<small>开启后，即使手动选择城市，启动或刷新天气时也会按 IP 自动跟随</small></span>
        <input className="switch" type="checkbox" checked={mode === 'auto'} disabled={locating}
          onChange={e => toggleAuto(e.target.checked)} />
      </label>
      <div className="set-row">
        <span>立即获取当前位置<small>通过网络 IP 定位到当前地级市，并开启自动跟随</small></span>
        <button className="btn-primary" type="button" disabled={locating} onClick={locate}>
          <LocateFixed size={13} /> {locating ? '定位中…' : '立即定位'}
        </button>
      </div>
    </div>
    <label className="field">
      搜索省 / 市 / 区县
      <div className="search-field"><Search size={14} /><input value={query} maxLength={80}
        placeholder="输入区县、城市或拼音，如 华龙区 / 清丰 / 北京 朝阳 / haidian" onChange={e => {
          const text = e.target.value
          setQuery(text)
          if (!text.trim()) { setRemote([]); setSearchStatus('') }
        }} /></div>
    </label>
    {!keyword && recent.length > 0 && <div className="field">最近使用<div className="quick-presets">
      {recent.map(place => <button type="button" className="preset-pill" key={key(place)}
        aria-pressed={key(city) === key(place)} onClick={() => choose(place)}>{place.name}</button>)}
    </div></div>}
    {!keyword && siblings && siblings.places.length > 1 && <div className="field">
      {siblings.city}下属区县
      <div className="quick-presets">
        {siblings.places.map(place => <button type="button" className="preset-pill" key={key(place)}
          aria-pressed={key(city) === key(place)} onClick={() => choose(place)}>{place.name}</button>)}
      </div>
    </div>}
    {!keyword && <div className="field">
      按省 / 市浏览区县
      <div className="region-filters">
        <SelectField label="选择省份" value={selectedProvince}
          options={provinces.map(value => ({ value, label: value }))} onChange={province => {
            setSelectedProvince(province)
            setSelectedCity(citiesInProvince(province)[0] ?? '')
          }} />
        <SelectField label="选择城市" value={selectedCity}
          options={provinceCities.map(value => ({ value, label: value }))} onChange={setSelectedCity} />
      </div>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {searchStatus && <p className="status-text" role="status">{searchStatus}</p>}
    {!displayList.length && !searchStatus && <p className="empty-state">未找到匹配的城市或区县</p>}
    <div className="city-list">
      {displayList.map(place => <button type="button" className="city-row" aria-pressed={key(city) === key(place)}
        key={key(place)} onClick={() => choose(place)}>
        <span><strong>{place.name}</strong><small>{place.region}</small></span>
        <small>{number(place.lat, 'N', 'S')}，{number(place.lon, 'E', 'W')}</small>
      </button>)}
    </div>
  </Sheet>
}
