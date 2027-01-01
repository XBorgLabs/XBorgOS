import { useEffect, useRef } from 'react'

// Event horizon: a Schwarzschild black hole, ray traced live in a fragment
// shader (own work). Every pixel sends a light ray back from the camera and
// bends it the way a non-spinning black hole bends light:
//
//   x'' = -1.5 h² x / r⁵      (units of the Schwarzschild radius r_s = 1,
//                              h = |x × v|, conserved along the ray)
//
// which is exact for null geodesics in Schwarzschild written in Cartesian
// form. From that one line come the shadow (radius √27/2 ≈ 2.6 r_s), the thin
// photon ring at its edge, and the far side of the disk lensed into an arc
// over the top of the shadow and another under it.
//
// The disk is thin and starts at the innermost stable orbit (3 r_s). Its
// temperature follows the Novikov and Thorne profile, T ∝ r^-¾ (1 - √(3/r))^¼,
// and each point orbits at the Keplerian speed v = √(M / (r - 2M)), so the
// side turning towards you is Doppler boosted, brighter and bluer, while the
// side turning away is dimmer and redder. Light is also redshifted climbing
// out of the well. Colour is the blackbody colour of the temperature you
// would see; brightness goes as g⁴ times T⁴. The disk's texture shears as it
// turns, inner orbits faster than outer ones; old streaks fade into new ones
// before they wind up into plain rings. A hot spot, like the flares seen
// round Sagittarius A*, orbits near the inner edge, and its light bends over
// the shadow as it passes behind. The camera drifts, and leans with the
// pointer over the card, so the bent light moves with it.
//
// The hottest gas sits around 7,800 K: boosted towards you it reads blue
// white, the colour a blackbody that hot really is, and turning away it
// cools to orange. On finishes other than Obsidian the
// light is tinted towards the finish's own. Drawn at one pixel per CSS pixel,
// at most 30 frames a second, only while on screen; with reduced motion it
// draws one still frame.

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uCentre;
uniform float uTime;
uniform vec3 uTint;
uniform float uTintK;
uniform vec2 uCam;           // camera height over the disk plane, and roll, radians
out vec4 o;

const float ISCO = 3.0;
const float DISK_OUT = 12.5;
const float T_PEAK = 7800.0;
const float DIST = 26.0;
const float WIND = 56.0;     // how long a set of streaks lasts, in disk time
const float SPOT_R = 4.4;
const float FOV = 1.0;
const vec3 INK = vec3(0.0018, 0.0018, 0.0025);

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; }
  return s;
}

// The colour of a blackbody at t kelvin (a fit to the Planck locus in sRGB),
// as linear light with its brightest channel at 1.
vec3 blackbody(float t) {
  t = clamp(t, 1000.0, 40000.0) / 100.0;
  float r = t <= 66.0 ? 1.0 : clamp(1.29293618606 * pow(t - 60.0, -0.1332047592), 0.0, 1.0);
  float g = t <= 66.0 ? clamp(0.39008157876 * log(t) - 0.63184144378, 0.0, 1.0) : clamp(1.12989086089 * pow(t - 60.0, -0.0755148492), 0.0, 1.0);
  float b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.54320678911 * log(t - 10.0) - 1.19625408914, 0.0, 1.0));
  vec3 c = pow(vec3(r, g, b), vec3(2.2));
  return c / max(max(c.r, c.g), c.b);
}

// One set of streaks, sheared by the orbits since it formed.
float streaks(float phi, float r, float omega, float age, float seed) {
  float a = phi - omega * age;
  return fbm(vec3(cos(a) * 2.4 + seed, sin(a) * 2.4, r * 1.7));
}

// What a ray sees where it crosses the disk plane: premultiplied colour and
// coverage. dir is the ray's direction; the light itself travels the other way.
vec4 disk(vec3 p, vec3 dir) {
  float r = length(p.xz);
  if (r < ISCO || r > DISK_OUT) return vec4(0.0);
  float x = ISCO / r;
  float temp = pow(x, 0.75) * pow(max(1.0 - sqrt(x), 0.0), 0.25) / 0.4880;
  float v = sqrt(0.5 / (r - 1.0));
  vec3 along = normalize(vec3(-p.z, 0.0, p.x));
  float gamma = inversesqrt(1.0 - v * v);
  float g = sqrt(1.0 - 1.0 / r) / (gamma * (1.0 - v * dot(along, -dir)));
  float omega = sqrt(0.5 / (r * r * r));
  float phi = atan(p.z, p.x);
  // Two sets, half a life apart; each is swapped while it is faded out.
  float c0 = uTime / WIND;
  float c1 = c0 + 0.5;
  float w1 = abs(2.0 * fract(c0) - 1.0);
  float n0 = streaks(phi, r, omega, fract(c0) * WIND, mod(floor(c0), 16.0) * 7.3);
  float n1 = streaks(phi, r, omega, fract(c1) * WIND, mod(floor(c1), 16.0) * 7.3 + 3.1);
  // Keep the contrast of a single set through the blend.
  float n = 0.47 + (mix(n0, n1, w1) - 0.47) / sqrt(w1 * w1 + (1.0 - w1) * (1.0 - w1));
  float rings = 0.75 + 0.25 * sin(r * 9.0 + n * 6.0);
  float edge = smoothstep(ISCO, ISCO + 0.35, r) * (1.0 - smoothstep(DISK_OUT - 4.5, DISK_OUT, r));
  float dens = edge * clamp(0.08 + 1.3 * n * rings, 0.0, 1.0);
  float bright = pow(temp, 4.0) * pow(g, 4.0);
  // The hot spot: a gaussian blob on its own orbit, trailing a little.
  float ds = phi - sqrt(0.5 / (SPOT_R * SPOT_R * SPOT_R)) * uTime;
  ds = atan(sin(ds), cos(ds));
  float dr = (r - SPOT_R) / 0.55;
  float spot = exp(-dr * dr - ds * ds * (ds > 0.0 ? 22.0 : 3.5));
  dens = min(1.0, dens + 0.7 * spot);
  bright *= 1.0 + 2.2 * spot;
  vec3 c = blackbody(T_PEAK * temp * g) * bright * 1.25;
  float a = clamp(dens * 1.15, 0.0, 0.97);
  return vec4(c * a, a);
}

// The sky behind: near black with a few faint stars, lensed with the rest.
vec3 sky(vec3 d) {
  vec3 q = d * 140.0;
  vec3 f = fract(q) - 0.5;
  float h = hash(floor(q));
  float star = h > 0.9965 ? (h - 0.9965) / 0.0035 * smoothstep(0.42, 0.0, length(f)) : 0.0;
  return INK + vec3(0.8, 0.85, 1.0) * star * 0.55;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uCentre) / uRes.y;
  float cr = cos(uCam.y);
  float sr = sin(uCam.y);
  uv = mat2(cr, sr, -sr, cr) * uv;
  vec3 cam = vec3(0.0, sin(uCam.x), -cos(uCam.x)) * DIST;
  vec3 fwd = normalize(-cam);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up = cross(fwd, right);
  vec3 vel = normalize(fwd + (uv.x * right + uv.y * up) * FOV);
  vec3 pos = cam;
  float h2 = dot(cross(pos, vel), cross(pos, vel));

  vec3 col = vec3(0.0);
  float cover = 0.0;
  bool done = false;
  for (int i = 0; i < 260; i++) {
    float r = length(pos);
    float dt = clamp(0.075 * r, 0.025, 1.4);
    vec3 prev = pos;
    vel += -1.5 * h2 * pos / pow(r, 5.0) * dt;
    pos += vel * dt;
    if (prev.y * pos.y < 0.0) {
      vec3 hit = mix(prev, pos, prev.y / (prev.y - pos.y));
      vec4 d = disk(hit, normalize(vel));
      col += (1.0 - cover) * d.rgb;
      cover += (1.0 - cover) * d.a;
      if (cover > 0.985) { done = true; break; }
    }
    if (r < 1.0) { done = true; break; }
    if (r > DIST + 2.0 && dot(pos, vel) > 0.0) break;
  }
  if (!done) col += (1.0 - cover) * sky(normalize(vel));

  // Tone map the brightness only, so the hot side keeps its blue and the far
  // side its orange instead of both washing to white; colour is lifted a
  // little for the screen. Then tint towards the finish's light.
  float l0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col *= (1.0 - exp(-l0 * 1.25)) / max(l0, 1e-4);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = clamp(mix(vec3(lum), col, 1.55), 0.0, 1.0);
  lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, lum * uTint * 1.35, uTintK);
  o = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`

function rgb(hex: string) {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2)
}

// Disk time per second: the innermost orbit takes about six seconds.
const PACE = 8
const INC = 0.16

export default function BlackHole({ tint, tintK, still }: { tint: string; tintK: number; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = ref.current
    const gl = cv?.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false })
    if (!cv || !gl) return
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const u = (name: string) => gl.getUniformLocation(prog, name)
    const uRes = u('uRes')
    const uCentre = u('uCentre')
    const uTime = u('uTime')
    const uTint = u('uTint')
    const uTintK = u('uTintK')
    const uCam = u('uCam')
    // Where the pointer leans the camera, -1 to 1, and the eased value drawn.
    const aim = { x: 0, y: 0 }
    const lean = { x: 0, y: 0 }

    // A moment into the orbit, so the still frame already has its streaks.
    const t0 = 40
    const draw = (t: number) => {
      const w = Math.max(1, Math.round(cv.clientWidth))
      const h = Math.max(1, Math.round(cv.clientHeight))
      if (cv.width !== w || cv.height !== h) {
        cv.width = w
        cv.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.uniform2f(uRes, w, h)
      // The shadow sits behind the card's number, a little above the middle.
      gl.uniform2f(uCentre, w * 0.5, h * 0.53)
      gl.uniform1f(uTime, t)
      const [r, g, b] = rgb(tint)
      gl.uniform3f(uTint, r, g, b)
      gl.uniform1f(uTintK, tintK)
      const s = still ? 0 : (t - t0) / PACE
      gl.uniform2f(uCam, INC + 0.045 * Math.sin(s * 0.42) + 0.1 * lean.y, 0.05 * Math.sin(s * 0.27) + 0.09 * lean.x)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    let handle = 0
    let last = 0
    let seen = true
    const start = performance.now()
    const loop = (now: number) => {
      handle = requestAnimationFrame(loop)
      if (!seen || document.hidden || now - last < 1000 / 30) return
      const k = 1 - Math.exp(-Math.min(100, now - last) / 260)
      last = now
      lean.x += (aim.x - lean.x) * k
      lean.y += (aim.y - lean.y) * k
      draw(t0 + ((now - start) / 1000) * PACE)
    }
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
    })
    io.observe(cv)
    const ro = new ResizeObserver(() => draw(still ? t0 : t0 + ((performance.now() - start) / 1000) * PACE))
    ro.observe(cv)
    draw(t0)
    const host = cv.closest<HTMLElement>('.hc') ?? cv
    const onMove = (e: PointerEvent) => {
      const b = host.getBoundingClientRect()
      aim.x = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width) * 2 - 1))
      aim.y = Math.max(-1, Math.min(1, 1 - ((e.clientY - b.top) / b.height) * 2))
    }
    const onLeave = () => {
      aim.x = 0
      aim.y = 0
    }
    if (!still) {
      host.addEventListener('pointermove', onMove)
      host.addEventListener('pointerleave', onLeave)
      handle = requestAnimationFrame(loop)
    }
    return () => {
      cancelAnimationFrame(handle)
      io.disconnect()
      ro.disconnect()
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
      gl.deleteProgram(prog)
      gl.deleteBuffer(buf)
    }
  }, [still, tint, tintK])

  return <canvas ref={ref} className="bh" />
}
