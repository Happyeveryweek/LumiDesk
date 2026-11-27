import type { CityLocation } from '../services/configService'
import rawDataset from './cnLocations.json'

type RawDataset = {
  provinces: string[]
  cities: [string, number][]
  places: [string, string, number, number, number, number][]
}

type IndexedPlace = {
  location: CityLocation
  nameNorm: string
  pinyin: string
  province: string
  provinceNorm: string
  city: string
  cityNorm: string
  isCityLevel: boolean
}

const SUFFIX = /(?:特别行政区|维吾尔自治区|回族自治区|壮族自治区|自治区|自治州|自治县|新区|地区|省|市|区|县|盟)$/

const stripSuffix = (value: string) => {
  const cleaned = value.trim().toLowerCase()
  if (cleaned.length <= 1) return cleaned
  const stripped = cleaned.replace(SUFFIX, '')
  return stripped.length > 0 ? stripped : cleaned
}

const dataset = rawDataset as unknown as RawDataset

let cachedIndex: IndexedPlace[] | null = null
let cachedCitiesByProvince: Map<string, string[]> | null = null

function ensureIndex(): IndexedPlace[] {
  if (cachedIndex) return cachedIndex
  const { provinces, cities, places } = dataset
  const byProvince = new Map<string, string[]>()
  for (const [cityName, provinceIdx] of cities) {
    const province = provinces[provinceIdx]
    const list = byProvince.get(province)
    if (list) list.push(cityName)
    else byProvince.set(province, [cityName])
  }
  cachedCitiesByProvince = byProvince
  cachedIndex = places.map(([name, pinyin, cityIdx, lat, lon, cityFlag]) => {
    const [city, provinceIdx] = cities[cityIdx]
    const province = provinces[provinceIdx]
    const region = province === city ? province : `${province} · ${city}`
    return {
      location: { name, region, lat, lon },
      nameNorm: stripSuffix(name),
      pinyin,
      province,
      provinceNorm: stripSuffix(province),
      city,
      cityNorm: stripSuffix(city),
      isCityLevel: cityFlag === 1,
    }
  })
  return cachedIndex
}

export function allProvinces(): string[] {
  return dataset.provinces
}

export function citiesInProvince(province: string): string[] {
  ensureIndex()
  return cachedCitiesByProvince?.get(province) ?? []
}

export function placesInCity(province: string, city: string): CityLocation[] {
  return ensureIndex()
    .filter(item => item.province === province && item.city === city)
    .sort((a, b) => Number(b.isCityLevel) - Number(a.isCityLevel))
    .map(item => item.location)
}

export function siblingDistricts(current: CityLocation): {
  province: string
  city: string
  places: CityLocation[]
} | null {
  const items = ensureIndex()
  const nameNorm = stripSuffix(current.name)
  const regionNorm = current.region.toLowerCase()
  let matched = items.find(
    item =>
      item.nameNorm === nameNorm &&
      (regionNorm.includes(item.cityNorm) || regionNorm.includes(item.provinceNorm)),
  )
  if (!matched) {
    let bestDist = 0.35
    for (const item of items) {
      const dist = Math.hypot(item.location.lat - current.lat, item.location.lon - current.lon)
      if (dist < bestDist) {
        bestDist = dist
        matched = item
      }
    }
  }
  if (!matched) return null
  return {
    province: matched.province,
    city: matched.city,
    places: placesInCity(matched.province, matched.city),
  }
}

export function offlineCities(query: string, limit = 40): CityLocation[] {
  const trimmed = query.trim()
  if (!trimmed) return []
  const tokens = trimmed
    .split(/[\s·/,，]+/)
    .map(token => token.trim())
    .filter(Boolean)
    .map(token => ({
      raw: token.toLowerCase(),
      norm: stripSuffix(token),
      latin: token.toLowerCase().replace(/[^a-z0-9]/g, ''),
    }))
  if (!tokens.length) return []

  const items = ensureIndex()
  const scored: { score: number; item: IndexedPlace }[] = []

  for (const item of items) {
    let total = 0
    let ok = true
    for (const token of tokens) {
      let best = 0
      const nameLower = item.location.name.toLowerCase()
      const cityLower = item.city.toLowerCase()
      const provLower = item.province.toLowerCase()
      if (nameLower === token.raw || item.nameNorm === token.norm) best = 100
      else if (token.latin && item.pinyin === token.latin) best = 95
      else if (nameLower.startsWith(token.raw) || item.nameNorm.startsWith(token.norm)) best = 80
      else if (token.latin && item.pinyin.startsWith(token.latin)) best = 75
      else if (cityLower === token.raw || item.cityNorm === token.norm) best = 68
      else if (nameLower.includes(token.norm)) best = 60
      else if (cityLower.includes(token.norm)) best = 52
      else if (provLower === token.raw || item.provinceNorm === token.norm) best = 45
      else if (provLower.includes(token.norm)) best = 36
      else if (token.latin && token.latin.length >= 2 && item.pinyin.includes(token.latin)) best = 30
      if (best === 0) {
        ok = false
        break
      }
      total += best
    }
    if (!ok) continue
    // Slightly prioritize prefecture city entry when searching by city name, while still surfacing all its counties/districts.
    const bonus = item.isCityLevel ? 4 : 0
    scored.push({ score: total + bonus, item })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map(entry => entry.item.location)
}
