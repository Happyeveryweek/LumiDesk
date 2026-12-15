import type { Scene } from './weatherQuotes'

export type EffectMode = Scene | 'cloudy'

export type ParticlePalette = {
  primary: string
  highlight: string
  secondary: string
  glow: string
}

export const particleShadow = '10,20,38'

export const particleColors: Record<Scene, readonly [number, number, number]> = {
  rain: [186, 230, 253],
  snow: [240, 249, 255],
  sunny: [255, 243, 202],
  mist: [215, 238, 232],
  storm: [216, 226, 255],
  starry: [235, 240, 255],
}

export const particlePalettes: Record<EffectMode, ParticlePalette> = {
  snow: {
    primary: '238,247,255',
    highlight: '255,255,255',
    secondary: '206,228,248',
    glow: '220,238,255',
  },
  rain: {
    primary: '186,230,253',
    highlight: '236,248,255',
    secondary: '158,210,245',
    glow: '194,228,252',
  },
  storm: {
    primary: '198,216,255',
    highlight: '242,247,255',
    secondary: '164,186,238',
    glow: '226,236,255',
  },
  mist: {
    primary: '220,238,236',
    highlight: '240,248,248',
    secondary: '194,218,224',
    glow: '224,240,238',
  },
  cloudy: {
    primary: '232,240,250',
    highlight: '255,248,230',
    secondary: '204,218,236',
    glow: '255,244,214',
  },
  sunny: {
    primary: '255,242,198',
    highlight: '255,251,232',
    secondary: '255,228,166',
    glow: '255,238,186',
  },
  starry: {
    primary: '232,240,255',
    highlight: '255,253,242',
    secondary: '186,210,255',
    glow: '224,236,255',
  },
}
