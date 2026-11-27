import { describe, expect, it } from 'vitest'
import { allProvinces, citiesInProvince, offlineCities, placesInCity, siblingDistricts } from './cities'

describe('China district-level location dataset', () => {
  it('covers all 34 provincial regions and county/district entries', () => {
    const provinces = allProvinces()
    expect(provinces.length).toBe(34)
    expect(provinces).toContain('河南省')
    expect(provinces).toContain('北京市')
    expect(provinces).toContain('台湾省')
    expect(citiesInProvince('河南省')).toContain('濮阳市')
    expect(placesInCity('河南省', '濮阳市').map(item => item.name)).toEqual(
      expect.arrayContaining(['濮阳', '华龙', '清丰', '南乐', '范县', '台前', '濮阳县']),
    )
  })

  it('matches district names with or without administrative suffixes, pinyin, and multi-token queries', () => {
    expect(offlineCities('华龙区')[0]?.name).toBe('华龙')
    expect(offlineCities('清丰县')[0]?.name).toBe('清丰')
    expect(offlineCities('haidian')[0]?.name).toBe('海淀')
    expect(offlineCities('北京 朝阳')[0]).toMatchObject({ name: '朝阳', region: '北京市' })
    expect(offlineCities('濮阳 清丰')[0]).toMatchObject({ name: '清丰', region: '河南省 · 濮阳市' })
    expect(offlineCities('台北')[0]).toMatchObject({ name: '台北', region: '台湾省 · 台北市' })
  })

  it('resolves sibling districts for the current city', () => {
    const siblings = siblingDistricts({ name: '濮阳', region: '河南省 · 濮阳市', lat: 35.762, lon: 115.029 })
    expect(siblings?.province).toBe('河南省')
    expect(siblings?.city).toBe('濮阳市')
    expect(siblings?.places.map(item => item.name)).toContain('华龙')
    expect(siblings?.places.map(item => item.name)).toContain('清丰')
  })
})
