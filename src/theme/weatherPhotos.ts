import mist1 from '../assets/weather/mist.webp'
import mist2 from '../assets/weather/mist-2.jpg'
import rain1 from '../assets/weather/rain.webp'
import rain2 from '../assets/weather/rain-2.jpg'
import snow1 from '../assets/weather/snow.webp'
import starry1 from '../assets/weather/starry.webp'
import storm1 from '../assets/weather/storm.webp'
import sunny1 from '../assets/weather/sunny.webp'
import sunny2 from '../assets/weather/sunny-2.jpg'
import type { Scene } from './weatherQuotes'

export interface BuiltinPhoto {
  id: string
  assetKey: string
  scene: Scene
  title: string
  src: string
}

export const builtinPhotos: readonly BuiltinPhoto[] = [
  { id: 'builtin-sunny-1', assetKey: 'sunny-1', scene: 'sunny', title: '晴日碧湖山峦', src: sunny1 },
  { id: 'builtin-sunny-2', assetKey: 'sunny-2', scene: 'sunny', title: '暖阳青翠梯田', src: sunny2 },
  { id: 'builtin-rain-1', assetKey: 'rain-1', scene: 'rain', title: '烟雨松林静湖', src: rain1 },
  { id: 'builtin-rain-2', assetKey: 'rain-2', scene: 'rain', title: '檐下听雨山湖', src: rain2 },
  { id: 'builtin-snow-1', assetKey: 'snow-1', scene: 'snow', title: '初雪松林素白', src: snow1 },
  { id: 'builtin-mist-1', assetKey: 'mist-1', scene: 'mist', title: '晨雾青黛山谷', src: mist1 },
  { id: 'builtin-mist-2', assetKey: 'mist-2', scene: 'mist', title: '薄雾静流杉林', src: mist2 },
  { id: 'builtin-storm-1', assetKey: 'storm-1', scene: 'storm', title: '远山云海阵雨', src: storm1 },
  { id: 'builtin-starry-1', assetKey: 'starry-1', scene: 'starry', title: '静夜银河湖光', src: starry1 },
]

export const builtinPhotosByScene: Record<Scene, readonly BuiltinPhoto[]> = {
  sunny: builtinPhotos.filter(item => item.scene === 'sunny'),
  rain: builtinPhotos.filter(item => item.scene === 'rain'),
  snow: builtinPhotos.filter(item => item.scene === 'snow'),
  mist: builtinPhotos.filter(item => item.scene === 'mist'),
  storm: builtinPhotos.filter(item => item.scene === 'storm'),
  starry: builtinPhotos.filter(item => item.scene === 'starry'),
}

export function findBuiltinPhoto(assetKeyOrId: string | null | undefined): BuiltinPhoto | undefined {
  if (!assetKeyOrId) return undefined
  return builtinPhotos.find(item => item.assetKey === assetKeyOrId || item.id === assetKeyOrId)
}
