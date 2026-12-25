import { useEffect, useRef } from 'react'

// The wallpaper redrawn in WebGL so a click ripples it like water. Moving the
// pointer does nothing to it. The CSS wallpaper underneath stays as the
// fallback (no WebGL, touch screens, reduced motion) and shows until the image
// is on the GPU.

const MAX_PIXELS = 4_200_000 // keeps very wide screens smooth
// A click drops a splash: a wide ring of a few crests.
const MAX_SPLASHES = 4
const SPLASH_LIFE = 1.4 // seconds

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

const FRAG = `
precision highp float;
uniform sampler2D u_tex;
uniform vec2 u_css;
uniform vec2 u_img;
uniform float u_opacity;
uniform float u_time;
uniform vec4 u_c[${MAX_SPLASHES}];
varying vec2 v_uv;

void main() {
  vec2 frag = v_uv * u_css;
  vec2 disp = vec2(0.0);
  for (int i = 0; i < ${MAX_SPLASHES}; i++) {
    vec4 c = u_c[i];
    if (c.w <= 0.0) continue;
    float age = u_time - c.z;
    if (age < 0.0 || age > ${SPLASH_LIFE.toFixed(1)}) continue;
    vec2 d = frag - c.xy;
    float dist = length(d);
    float radius = age * 520.0;
    float k = (dist - radius) / 55.0;
    float band = exp(-k * k);
    float wave = sin((dist - radius) * 0.075) * band * exp(-age * 2.2) * c.w;
    if (dist > 0.001) disp += (d / dist) * wave * 60.0;
    // The drop itself: a quick dip right under the pointer.
    disp += d * 0.35 * exp(-dot(d, d) / (2.0 * 60.0 * 60.0)) * exp(-age * 8.0) * c.w;
  }

  vec2 uv = (frag + disp) / u_css;
  float ra = u_css.x / u_css.y;
  float ia = u_img.x / u_img.y;
  vec2 s = ra > ia ? vec2(1.0, ia / ra) : vec2(ra / ia, 1.0);
  vec2 tuv = (uv - 0.5) * s + 0.5;
  tuv.y = 1.0 - tuv.y;
  vec3 c = texture2D(u_tex, clamp(tuv, 0.0, 1.0)).rgb;
  gl_FragColor = vec4(c * u_opacity, 1.0);
}`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader')
  return sh
}

export default function WallpaperWave({ src, small, opacity }: { src: string; small: string; opacity: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const props = useRef({ src, small, opacity })
  props.current = { src, small, opacity }
  const api = useRef<{ load: () => void } | null>(null)

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const gl = el.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false })
    if (!gl) return

    let prog: WebGLProgram
    try {
      prog = gl.createProgram()!
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT))
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG))
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    } catch {
      return
    }
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const u = (name: string) => gl.getUniformLocation(prog, name)
    const uCss = u('u_css')
    const uImg = u('u_img')
    const uOpacity = u('u_opacity')
    const uTime = u('u_time')
    const uC = u('u_c')

    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

    const splashes = new Float32Array(MAX_SPLASHES * 4)
    let nextSplash = 0
    let lastClick = -10
    let img = { w: 16, h: 9 }
    let ready = false
    let css = { w: 1, h: 1 }
    let raf = 0
    const t0 = performance.now()
    const now = () => (performance.now() - t0) / 1000

    function size() {
      css = { w: el!.clientWidth || window.innerWidth, h: el!.clientHeight || window.innerHeight }
      let scale = Math.min(window.devicePixelRatio || 1, 3)
      if (css.w * css.h * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (css.w * css.h))
      el!.width = Math.round(css.w * scale)
      el!.height = Math.round(css.h * scale)
      gl!.viewport(0, 0, el!.width, el!.height)
      wake()
    }

    let loadId = 0
    function load() {
      const id = ++loadId
      const wide = window.innerWidth * (window.devicePixelRatio || 1) > 2200
      const image = new Image()
      image.decoding = 'async'
      image.src = wide ? props.current.src : props.current.small
      image
        .decode()
        .then(() => {
          if (id !== loadId) return
          gl!.bindTexture(gl!.TEXTURE_2D, tex)
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGB, gl!.RGB, gl!.UNSIGNED_BYTE, image)
          img = { w: image.naturalWidth, h: image.naturalHeight }
          ready = true
          el!.classList.add('is-ready')
          wake()
        })
        .catch(() => {})
    }
    api.current = { load }

    function draw() {
      const t = now()
      gl!.uniform2f(uCss, css.w, css.h)
      gl!.uniform2f(uImg, img.w, img.h)
      gl!.uniform1f(uOpacity, props.current.opacity)
      gl!.uniform1f(uTime, t)
      gl!.uniform4fv(uC, splashes)
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
      raf = t - lastClick < SPLASH_LIFE ? requestAnimationFrame(draw) : 0
    }
    function wake() {
      if (ready && !raf) raf = requestAnimationFrame(draw)
    }

    function onDown(e: PointerEvent) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      lastClick = now()
      splashes.set([e.clientX, css.h - e.clientY, lastClick, 1], nextSplash * 4)
      nextSplash = (nextSplash + 1) % MAX_SPLASHES
      wake()
    }
    size()
    load()
    window.addEventListener('resize', size)
    window.addEventListener('pointerdown', onDown, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      api.current = null
      window.removeEventListener('resize', size)
      window.removeEventListener('pointerdown', onDown)
      // Free the GPU objects but keep the context: React's dev mode mounts
      // twice, and a lost context could not be brought back on this canvas.
      gl.deleteTexture(tex)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      el.classList.remove('is-ready')
    }
  }, [])

  // A new wallpaper from Preferences: upload the new image.
  useEffect(() => {
    api.current?.load()
  }, [src, small])

  return <canvas ref={canvas} className="os-wallpaper-gl" aria-hidden="true" />
}
