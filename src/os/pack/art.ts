import { CanvasTexture, SRGBColorSpace } from 'three'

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

// A season boost: columns climbing to the right.
export const boostPrint = (percent: number, season: number) =>
  card((g, f) => {
    wash(g, ['#4a37c9', '#2a1f78', '#130f33'])
    const n = 6
    const gap = 18
    const w = (CW - 160 - gap * (n - 1)) / n
    for (let i = 0; i < n; i++) {
      const h = 130 + (i / (n - 1)) ** 1.7 * 560
      const x = 80 + i * (w + gap)
      const y = 870 - h
      const l = g.createLinearGradient(0, y, 0, 870)
      l.addColorStop(0, i === n - 1 ? '#ffffff' : '#b9adff')
      l.addColorStop(1, '#6c57f5')
      g.fillStyle = l
      g.beginPath()
      g.roundRect(x, y, w, h, 20)
      g.fill()
      f.fillStyle = matt(0.16, 1)
      f.beginPath()
      f.roundRect(x, y, w, h, 20)
      f.fill()
    }
    text(g, `+${percent}%`, 70, 1160, 250, 700, '#fff')
    text(g, 'Season boost', 80, 1262, 62, 600, '#fff')
    text(g, `Added to your Season ${season} share`, 80, 1340, 48, 500, '#c9c0ff')
  })

export const proprPrint = () =>
  card((g, f) => {
    wash(g, ['#1f9d55', '#0d5a35', '#062418'])
    const k = 800 / 14.7
    for (const [c, fill] of [
      [g, '#7dffb0'],
      [f, matt(0.15, 1)],
    ] as const) {
      c.save()
      c.translate(CW / 2 - 16 * k, 490 - 16 * k)
      c.scale(k, k)
      c.fillStyle = fill
      c.fill(new Path2D(PROPR))
      c.restore()
    }
    text(g, 'Propr', 70, 1160, 200, 700, '#fff')
    text(g, 'One free challenge', 80, 1262, 62, 600, '#fff')
    text(g, 'Trade a funded account', 80, 1340, 48, 500, '#a8f5c8')
  })

export const xpPrint = (xp: number) =>
  card((g, f) => {
    wash(g, ['#4b4a57', '#2a2932', '#131217'])
    for (let i = 0; i < 4; i++) {
      const y = 780 - i * 165
      for (const [c, fill] of [
        [g, ['#77748c', '#9c98b5', '#cbc7e0', '#ffffff'][i]],
        [f, matt(0.16, 1)],
      ] as const) {
        c.fillStyle = fill
        c.beginPath()
        c.moveTo(CW / 2, y - 190)
        c.lineTo(CW - 190, y)
        c.lineTo(CW - 190, y + 96)
        c.lineTo(CW / 2, y - 94)
        c.lineTo(190, y + 96)
        c.lineTo(190, y)
        c.closePath()
        c.fill()
      }
    }
    text(g, `+${xp}`, 70, 1160, 250, 700, '#fff')
    text(g, 'XP', 80, 1262, 62, 600, '#fff')
    text(g, 'Straight to your level', 80, 1340, 48, 500, '#c8c6d6')
  })

function picture(src: string) {
  return new Promise<HTMLImageElement>((done, fail) => {
    const i = new Image()
    i.onload = () => done(i)
    i.onerror = fail
    i.src = src
  })
}

// The stand in for a real collectible: a Chomp trading card.
export async function chompPrint(): Promise<Print> {
  // By path, not imported: an import would copy the picture into the real build.
  const img = await picture('/src/os/pack/chomp.png')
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

export function labelPrint() {
  const g = sheet(1024, 236)
  g.fillStyle = '#f6f5fb'
  g.beginPath()
  g.roundRect(0, 0, 1024, 236, 26)
  g.fill()
  mark(g, INK, 44, 60, 112)
  text(g, 'Chomp 001', 200, 108, 68, 700, INK)
  text(g, 'Sample, not a real card', 200, 172, 46, 600, '#2d2b3d')
  g.fillStyle = VIOLET
  g.beginPath()
  g.roundRect(822, 32, 170, 172, 22)
  g.fill()
  text(g, '10', 907, 150, 104, 700, '#fff', 'center')
  return texture(g, true)
}
