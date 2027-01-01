import { CanvasTexture, SRGBColorSpace } from 'three'
import hero from './chomp.png'
import { tier, type Kind, type Rarity, type Reward } from './rewards'

// Everything printed on the pack and its cards, drawn here so it stays sharp.
// Own artwork only: the XBorg mark, the Propr mark and Chomp.
// Each print comes with a foil map: green is roughness, blue is metalness, so
// some of the ink is matt and some of it is mirror.

export const VIOLET = '#8572fc'
const INK = '#0b0b10'
const X_TOP = 'M18.54.06c.19-.14.46 0 .46.23V5.1c0 .28-.13.54-.34.7l-4.8 3.67a.83.83 0 0 1-.52.18H5.66a.83.83 0 0 1-.52-.18L.34 5.8A.88.88 0 0 1 0 5.1V.29C0 .05.27-.09.46.06l8.87 6.71c.1.08.24.08.34 0L18.54.06Z'
const X_LOW = 'M18.54 19.94c.19.15.46.01.46-.23V14.9a.88.88 0 0 0-.34-.7l-4.8-3.67a.83.83 0 0 0-.52-.18H5.66a.83.83 0 0 0-.52.18L.34 14.2a.88.88 0 0 0-.34.7v4.81c0 .24.27.38.46.23l8.87-6.71c.1-.08.24-.08.34 0l8.87 6.71Z'
const PROPR =
  'M19.6667 8.66667C21.6917 8.66667 23.3333 10.3083 23.3333 12.3333C23.3333 14.3584 21.6917 16 19.6667 16H23.3333V19.6667C23.3333 21.6917 21.6917 23.3333 19.6667 23.3333C17.6416 23.3333 16 21.6917 16 19.6667V23.3333H12.3333C10.3083 23.3333 8.66667 21.6917 8.66667 19.6667C8.66667 17.7049 10.2073 16.1028 12.1446 16.0047L12.3333 16H8.66667V12.3333C8.66667 10.3083 10.3083 8.66667 12.3333 8.66667C14.3584 8.66667 16 10.3083 16 12.3333V8.66667H19.6667ZM17.3313 13.2862C16.495 13.7121 15.505 13.7121 14.6687 13.2862L11.8517 11.8517L13.2862 14.6687C13.7121 15.505 13.7121 16.495 13.2862 17.3313L11.8517 20.1483L14.6687 18.7138C15.505 18.2879 16.495 18.2879 17.3313 18.7138L20.1483 20.1483L18.7138 17.3313C18.2879 16.495 18.2879 15.505 18.7138 14.6687L20.1483 11.8517L17.3313 13.2862Z'

type Ctx = CanvasRenderingContext2D
export type Print = { map: CanvasTexture; foil: CanvasTexture }

function sheet(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}

function texture(g: Ctx, colour: boolean) {
  const t = new CanvasTexture(g.canvas)
  if (colour) t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

const matt = (rough: number, metal: number) => `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`

function mark(g: Ctx, fill: string | CanvasGradient, x: number, y: number, size: number) {
  g.save()
  g.translate(x, y)
  g.scale(size / 19, size / 19)
  g.fillStyle = fill
  g.fill(new Path2D(X_TOP))
  g.fill(new Path2D(X_LOW))
  g.restore()
}

function text(g: Ctx, s: string, x: number, y: number, size: number, weight: number, fill: string, align: CanvasTextAlign = 'left') {
  g.font = `${weight} ${size}px Geist, sans-serif`
  g.letterSpacing = size > 90 ? `${-size * 0.035}px` : '0px'
  g.textAlign = align
  g.fillStyle = fill
  g.fillText(s, x, y)
}

export async function loadFonts() {
  await Promise.all(['500', '600', '700'].map((w) => document.fonts.load(`${w} 40px Geist`))).catch(() => {})
}

// ---------- The pack ----------

export const PACK = { w: 2.5, h: 4 }

export function packPrint(season: number): Print {
  const W = 1280
  const H = 2048
  const g = sheet(W, H)
  const f = sheet(W, H)
  const base = g.createLinearGradient(0, 0, 0, H)
  base.addColorStop(0, '#5a5670')
  base.addColorStop(0.5, '#403d50')
  base.addColorStop(1, '#34323f')
  g.fillStyle = base
  g.fillRect(0, 0, W, H)
  f.fillStyle = matt(0.46, 1)
  f.fillRect(0, 0, W, H)
  // The mark, larger than the pack, in violet mirror.
  const v = g.createLinearGradient(0, H * 0.2, 0, H * 0.8)
  v.addColorStop(0, '#c4baff')
  v.addColorStop(1, '#8b78ff')
  const size = W * 1.34
  mark(g, v, (W - size) / 2, H * 0.5 - size * 0.527, size)
  mark(f, matt(0.13, 1), (W - size) / 2, H * 0.5 - size * 0.527, size)
  text(g, `Season ${season}`, 104, H - 268, 92, 600, '#ffffff')
  text(g, '3 cards', W - 170, H - 268, 56, 500, '#cfcbe6', 'right')
  text(f, `Season ${season}`, 104, H - 268, 92, 600, matt(0.7, 0))
  text(f, '3 cards', W - 170, H - 268, 56, 500, matt(0.7, 0), 'right')
  return { map: texture(g, true), foil: texture(f, false) }
}

// Folds pressed into the foil, as a normal map: ribs in both crimps, pleats
// running out of them, and a few long creases.
export function foldNormals() {
  const W = 640
  const H = 1024
  const hash = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const u = (x - xi) ** 2 * (3 - 2 * (x - xi))
    const v = (y - yi) ** 2 * (3 - 2 * (y - yi))
    return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v
  }
  const crease = (x: number, y: number) => 1 - Math.abs(noise(x, y) * 2 - 1)
  const height = new Float32Array(W * H)
  for (let j = 0; j < H; j++) {
    const y = j / H
    const end = Math.min(y, 1 - y) * PACK.h
    const crimp = end < 0.27 ? 1 : 0
    for (let i = 0; i < W; i++) {
      const x = i / W
      let h = 0
      if (crimp) h += Math.sin((end / 0.27) * Math.PI * 14) * 0.0085
      else {
        const d = end - 0.27
        const wander = noise(x * 5, y * 6 + 9) * 1.6
        h += Math.sin(x * 78 + wander * 5) * 0.013 * Math.exp(-d * 4.2) * Math.min(1, d / 0.14)
        h += (crease(x * 3.1 + y * 2.2, y * 4.4 - x * 1.3) ** 7) * 0.02
        h += (crease(x * 6.7 - y * 3.1 + 4, y * 8 + 2) ** 9) * 0.009
        h += noise(x * 9, y * 14) * 0.009
      }
      height[j * W + i] = h
    }
  }
  const g = sheet(W, H)
  const img = g.createImageData(W, H)
  const px = PACK.w / W
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const at = (a: number, b: number) => height[Math.min(H - 1, Math.max(0, b)) * W + Math.min(W - 1, Math.max(0, a))]
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * px)
      const dy = (at(i, j - 1) - at(i, j + 1)) / (2 * px)
      const l = Math.hypot(dx, dy, 1)
      const o = (j * W + i) * 4
      img.data[o] = (-dx / l) * 127 + 128
      img.data[o + 1] = (-dy / l) * 127 + 128
      img.data[o + 2] = (1 / l) * 127 + 128
      img.data[o + 3] = 255
    }
  g.putImageData(img, 0, 0)
  return texture(g, false)
}

// ---------- The cards ----------

export const CARD = { w: 2, h: 2.794 }
const CW = 1024
const CH = 1430

function card(draw: (g: Ctx, f: Ctx) => void): Print {
  const g = sheet(CW, CH)
  const f = sheet(CW, CH)
  f.fillStyle = matt(0.55, 0.1)
  f.fillRect(0, 0, CW, CH)
  draw(g, f)
  return { map: texture(g, true), foil: texture(f, false) }
}

function wash(g: Ctx, stops: string[]) {
  const l = g.createLinearGradient(0, 0, CW * 0.35, CH)
  stops.forEach((s, i) => l.addColorStop(i / (stops.length - 1), s))
  g.fillStyle = l
  g.fillRect(0, 0, CW, CH)
}

export const backPrint = () =>
  card((g, f) => {
    wash(g, ['#4a4759', '#2b2934'])
    f.fillStyle = matt(0.42, 0.9)
    f.fillRect(0, 0, CW, CH)
    const s = 470
    mark(g, '#aaa5c4', (CW - s) / 2, (CH - s * 1.05) / 2, s)
    mark(f, matt(0.14, 1), (CW - s) / 2, (CH - s * 1.05) / 2, s)
  })

// Each tier's own ink: the field behind, the art on it, and the small print. The
// colour says how rare a card is before a word is read.
type Ink = { field: string[]; art: [string, string]; small: string }
const INKS: Record<Rarity, Ink> = {
  common: { field: ['#565464', '#2e2d37', '#131217'], art: ['#ffffff', '#8d89a8'], small: '#c8c6d6' },
  rare: { field: ['#1c74e0', '#113f8c', '#061530'], art: ['#e8f4ff', '#3d9dff'], small: '#b9dcff' },
  epic: { field: ['#8a2fe8', '#4b178f', '#170630'], art: ['#fbefff', '#b04dff'], small: '#e3c8ff' },
  legendary: { field: ['#d98a12', '#7a4306', '#1e0f02'], art: ['#fff6da', '#ffae1f'], small: '#ffe0a0' },
}
// How much of a mirror the art is.
const SHINE: Record<Rarity, string> = { common: matt(0.34, 0.75), rare: matt(0.2, 1), epic: matt(0.13, 1), legendary: matt(0.1, 1) }

// The same shape in ink and in foil.
function shape(g: Ctx, f: Ctx, fill: string | CanvasGradient, shine: string, path: (c: Ctx) => void) {
  for (const [c, style] of [
    [g, fill],
    [f, shine],
  ] as const) {
    c.fillStyle = style
    c.beginPath()
    path(c)
    c.fill()
  }
}
const fall = (g: Ctx, y0: number, y1: number, [a, b]: readonly string[]) => {
  const l = g.createLinearGradient(0, y0, 0, y1)
  l.addColorStop(0, a)
  l.addColorStop(1, b)
  return l
}

const chevron = (c: Ctx, x: number, y: number, w: number, thick: number) => {
  const rise = w * 0.52
  c.moveTo(x, y - rise)
  c.lineTo(x + w, y)
  c.lineTo(x + w, y + thick)
  c.lineTo(x, y - rise + thick)
  c.lineTo(x - w, y + thick)
  c.lineTo(x - w, y)
  c.closePath()
}

// Something worked out dot by dot, drawn small and let out to fill the card.
function painted(g: Ctx, w: number, h: number, colour: (x: number, y: number) => [number, number, number]) {
  const small = sheet(w, h)
  const img = small.createImageData(w, h)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = colour(i / w, j / h)
      const o = (j * w + i) * 4
      for (let k = 0; k < 3; k++) img.data[o + k] = Math.min(255, Math.max(0, c[k] * 255))
      img.data[o + 3] = 255
    }
  small.putImageData(img, 0, 0)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(small.canvas, 0, 0, CW, CH)
}

const grain = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
const soft = (x: number, y: number) => {
  const [xi, yi] = [Math.floor(x), Math.floor(y)]
  const u = (x - xi) ** 2 * (3 - 2 * (x - xi))
  const v = (y - yi) ** 2 * (3 - 2 * (y - yi))
  return (grain(xi, yi) * (1 - u) + grain(xi + 1, yi) * u) * (1 - v) + (grain(xi, yi + 1) * (1 - u) + grain(xi + 1, yi + 1) * u) * v
}
const cloud = (x: number, y: number) => {
  let [a, t] = [0.5, 0]
  for (let i = 0; i < 5; i++) {
    t += a * soft(x, y)
    x = x * 2.03 + 7.1
    y = y * 2.03 + 3.7
    a *= 0.5
  }
  return t
}

// The art, one drawing for each kind of reward. It owns the top two thirds.
type Draw = (g: Ctx, f: Ctx, r: Reward, ink: Ink, shine: string) => void
const ART: Partial<Record<Kind, Draw>> = {
  // Chevrons: more of them for more.
  xp(g, f, r, ink, shine) {
    const n = (r.amount ?? 0) >= 1000 ? 4 : (r.amount ?? 0) >= 250 ? 3 : 2
    const top = 470 - (n * 165) / 2 + 165
    for (let i = 0; i < n; i++) {
      const y = top + (n - 1 - i) * 165
      g.globalAlpha = 0.45 + (0.55 * (i + 1)) / n
      shape(g, f, fall(g, y - 180, y + 110, ink.art), shine, (c) => chevron(c, CW / 2, y, 322, 96))
      g.globalAlpha = 1
    }
  },
  // The same chevrons, twice over.
  double(g, f, _r, ink, shine) {
    for (const [x, a] of [
      [CW / 2 - 222, 0.5],
      [CW / 2 + 222, 1],
    ])
      for (let i = 0; i < 3; i++) {
        const y = 700 - i * 165
        g.globalAlpha = a
        shape(g, f, fall(g, y - 160, y + 100, ink.art), shine, (c) => chevron(c, x, y, 204, 92))
        g.globalAlpha = 1
      }
  },
  // Columns climbing to the right.
  boost(g, f, r, ink, shine) {
    const n = 6
    const gap = 18
    const w = (CW - 160 - gap * (n - 1)) / n
    const tall = 420 + Math.min(10, r.amount ?? 1) * 32
    for (let i = 0; i < n; i++) {
      const h = 120 + (i / (n - 1)) ** 1.7 * (tall - 120)
      const x = 80 + i * (w + gap)
      const l = fall(g, 880 - h, 880, i === n - 1 ? ['#ffffff', ink.art[0]] : ink.art)
      shape(g, f, l, shine, (c) => c.roundRect(x, 880 - h, w, h, 20))
    }
  },
  // A week of days, and the missed one filled in.
  streak(g, f, _r, ink, shine) {
    const w = 104
    for (let i = 0; i < 7; i++) {
      const saved = i === 4
      const x = 80 + i * (w + 22.6)
      const h = saved ? 560 : 400
      g.globalAlpha = saved ? 1 : 0.5
      shape(g, f, saved ? '#ffffff' : fall(g, 320, 720, ink.art), shine, (c) => c.roundRect(x, 520 - h / 2, w, h, w / 2))
      g.globalAlpha = 1
    }
  },
  // The site's own pointer, in chrome.
  cursor(g, f, _r, ink, shine) {
    const l = g.createLinearGradient(236, 110, 760, 940)
    for (const [at, c] of [[0, '#ffffff'], [0.3, '#8fc4ff'], [0.46, '#123a78'], [0.54, '#eaf5ff'], [0.8, ink.art[1]], [1, '#0b2c63']] as const) l.addColorStop(at, c)
    const arrow = (c: Ctx) => {
      const p = [[236, 110], [860, 616], [564, 652], [424, 942]] as const
      c.moveTo((p[3][0] + p[0][0]) / 2, (p[3][1] + p[0][1]) / 2)
      p.forEach((q, i) => {
        const to = p[(i + 1) % 4]
        c.arcTo(q[0], q[1], to[0], to[1], i === 2 ? 14 : 40)
      })
      c.closePath()
    }
    shape(g, f, l, shine, arrow)
  },
  propr(g, f, _r, ink, shine) {
    const k = 760 / 14.7
    for (const [c, fill] of [
      [g, fall(g, 8.6, 23.4, ['#ffffff', ink.art[1]])],
      [f, shine],
    ] as const) {
      c.save()
      c.translate(CW / 2 - 16 * k, 490 - 16 * k)
      c.scale(k, k)
      c.fillStyle = fill
      c.fill(new Path2D(PROPR))
      c.restore()
    }
  },
  // Metal that has not set.
  finish(g, f) {
    const bend = (x: number, y: number) => {
      const a = cloud(x * 2.1 + 1.7, y * 2.9)
      const b = cloud(x * 2.1 + a * 2.6 + 5.2, y * 2.9 + a * 2.2 + 1.3)
      return Math.sin((b * 5.4 + y * 1.4 + x * 0.7) * Math.PI * 2) * 0.5 + 0.5
    }
    painted(g, 256, 358, (x, y) => {
      const v = bend(x, y) ** 1.7
      const dark = 1 - 0.92 * Math.min(1, Math.max(0, (y - 0.5) / 0.24))
      return [(0.16 + v * 0.84) * dark + 0.04, (0.05 + v * v * 0.84) * dark + 0.01, (0.34 + v * 0.66) * dark + 0.09]
    })
    painted(f, 128, 179, (x, y) => [0, 0.1 + bend(x, y) * 0.16, y > 0.72 ? 0.2 : 1])
  },
  // Far enough out that it is all dust and starlight.
  backdrop(g, f) {
    painted(g, 320, 447, (x, y) => {
      const a = cloud(x * 2.6, y * 3.4 + 2)
      const d = cloud(x * 3.2 + a * 2.1, y * 4.1 + a * 1.7 + 9)
      const band = Math.exp(-(((y - 0.34 + (x - 0.5) * 0.42) * 3.4) ** 2))
      const gas = Math.max(0, d * 1.9 - 0.5) * band
      const hot = Math.max(0, gas - 0.42) * 2.1
      return [0.05 + gas * 0.72 + hot, 0.015 + gas * 0.2 + hot * 0.72, 0.1 + gas * 0.98 + hot * 0.9]
    })
    for (let i = 0; i < 240; i++) {
      const [x, y, s] = [grain(i, 1) * CW, grain(i, 2) * 960, grain(i, 3) ** 9 * 7 + 1.1]
      g.globalAlpha = 0.35 + grain(i, 4) * 0.65
      shape(g, f, '#ffffff', matt(0.1, 1), (c) => c.arc(x, y, s, 0, 7))
    }
    g.globalAlpha = 1
  },
  // Two of these, please.
  pack(g, f, _r, ink, shine) {
    for (const [x, y, turn, front] of [
      [CW / 2 + 120, 470, 0.16, 0],
      [CW / 2 - 90, 500, -0.1, 1],
    ]) {
      const [w, h] = [440, 704]
      for (const c of [g, f]) {
        c.save()
        c.translate(x, y)
        c.rotate(turn)
      }
      shape(g, f, fall(g, -h / 2, h / 2, front ? ['#6d6884', '#3c394b'] : ['#4b4760', '#292636']), matt(0.3, 1), (c) => c.roundRect(-w / 2, -h / 2, w, h, 16))
      for (const c of [g, f]) {
        c.beginPath()
        c.roundRect(-w / 2, -h / 2, w, h, 16)
        c.clip()
        mark(c, c === g ? fall(g, 0, 19, ink.art) : shine, -w * 0.4, -w * 0.42, w * 0.8)
        c.restore()
      }
    }
  },
}

function picture(src: string) {
  return new Promise<HTMLImageElement>((done, fail) => {
    const i = new Image()
    i.onload = () => done(i)
    i.onerror = fail
    i.src = src
  })
}

// The words, the same on every card: what it is, large, then what it does.
function words(g: Ctx, r: Reward, ink: Ink) {
  const big = r.kind === 'xp' ? `+${(r.amount ?? 0).toLocaleString('en-GB')}` : r.kind === 'boost' ? `+${r.amount}%` : null
  if (big) {
    text(g, big, 70, 1160, big.length > 5 ? 220 : 250, 700, '#fff')
    text(g, r.kind === 'xp' ? 'XP' : 'Season boost', 80, 1262, 62, 600, '#fff')
  } else {
    const [a, b] = r.name.split(/ (?=[^ ]*$)/)
    text(g, a, 74, b ? 1126 : 1236, 128, 700, '#fff')
    if (b) text(g, b, 74, 1252, 128, 700, '#fff')
  }
  text(g, r.note, 80, 1346, 48, 500, ink.small)
}

export async function rewardPrint(r: Reward): Promise<Print> {
  if (r.kind === 'card') return chompPrint()
  const ink = INKS[r.rarity]
  const face = r.kind === 'pet' ? await picture('/os/chomp-face.webp') : null
  return card((g, f) => {
    wash(g, ink.field)
    ART[r.kind]?.(g, f, r, ink, SHINE[r.rarity])
    if (face) {
      // He is made of squares, and stays that way.
      g.imageSmoothingEnabled = false
      g.drawImage(face, CW / 2 - 400, 110, 800, 800)
    }
    words(g, r, ink)
  })
}

// The stand in for a real collectible: a Chomp trading card.
async function chompPrint(): Promise<Print> {
  const img = await picture(hero)
  return card((g, f) => {
    g.fillStyle = '#1d1a33'
    g.fillRect(0, 0, CW, CH)
    f.fillStyle = matt(0.34, 0.35)
    f.fillRect(0, 0, CW, CH)
    const m = 52
    const w = CW - m * 2
    g.save()
    g.beginPath()
    g.roundRect(m, m, w, w, 34)
    g.clip()
    // The file has rounded corners: carry its own sky into them first.
    const probe = sheet(256, 256)
    probe.drawImage(img, 0, 0)
    const pick = (x: number, y: number) => `rgb(${probe.getImageData(x, y, 1, 1).data.slice(0, 3).join(',')})`
    const sky = g.createLinearGradient(0, m, 0, m + w)
    sky.addColorStop(0, pick(60, 18))
    sky.addColorStop(1, pick(230, 200))
    g.fillStyle = sky
    g.fillRect(m, m, w, w)
    g.imageSmoothingEnabled = false
    g.drawImage(img, 14, 14, 228, 228, m, m, w, w)
    g.restore()
    f.fillStyle = matt(0.3, 0.3)
    f.beginPath()
    f.roundRect(m, m, w, w, 34)
    f.fill()
    text(g, 'Chomp', m + 14, 1142, 150, 700, '#ffc24a')
    text(g, 'Guards the desktop.', m + 20, 1232, 54, 500, '#e8e4ff')
    text(g, 'Has eaten two cursors.', m + 20, 1300, 54, 500, '#e8e4ff')
    text(g, 'Sample card', CW - m - 16, 1378, 40, 500, '#a59fd0', 'right')
    text(g, '001', m + 20, 1378, 40, 500, '#a59fd0')
  })
}

// The label in the top of a clear case. Its corner is the tier's colour.
export function labelPrint(r: Reward, season: number) {
  const g = sheet(1024, 236)
  g.fillStyle = '#f6f5fb'
  g.beginPath()
  g.roundRect(0, 0, 1024, 236, 26)
  g.fill()
  text(g, r.name, 50, 108, 72, 700, INK)
  text(g, `Season ${season}, ${tier(r.rarity).name}. Sample`, 50, 176, 46, 600, '#2d2b3d')
  g.fillStyle = tier(r.rarity).glow
  g.beginPath()
  g.roundRect(822, 32, 170, 172, 22)
  g.fill()
  mark(g, INK, 857, 66, 100)
  return texture(g, true)
}
