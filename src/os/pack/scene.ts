import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  NearestFilter,
  TextureLoader,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Raycaster,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  type BufferGeometry,
  type IUniform,
  type Material,
  type Texture,
} from 'three'
import { CARD, PACK, backPrint, foldNormals, labelPrint, loadFonts, packPrint, rewardPrint, type Print } from './art'
import { KEEP, plan, tier, topOf, type Reward } from './rewards'

// Opening a season pack, in one scene. `tear` is a foil pack you rip along the
// top, `heat` a case you hold until it splits, `quiet` the foil pack opening by
// itself inside a window. After that all three are the same: the wrapper leaves,
// three cards spread out and turn over, rarest last, you choose what to keep,
// and a clear case shuts on it. All the light is the colour of the rarest card
// inside. Every beat is a function of time, so skipping is a jump.

export type Mode = 'tear' | 'heat' | 'quiet' | 'chomp' | 'pull' | 'burn'
// How the foil comes apart, for the shader.
const KIND: Record<Mode, number> = { tear: 0, quiet: 0, heat: 0, chomp: 1, pull: 2, burn: 3 }
export type Stage = 'loading' | 'ready' | 'opening' | 'choose' | 'keeping' | 'done'

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const outCubic = (x: number) => 1 - (1 - x) ** 3
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x))
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
const smooth = (x: number) => x * x * (3 - 2 * x)
const seeded = (n: number) => {
  const s = Math.sin(n * 91.7 + 13.1) * 43758.5453
  return s - Math.floor(s)
}

const TEAR_Y = PACK.h / 2 - 0.5
const SLAB = { w: 2.42, h: 3.72, up: 0.3 }

// The cards slide apart this long after the pack opens.
const SPREAD = 0.7

function studio() {
  const s = new Scene()
  const room = new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: 0x08080c, side: BackSide }))
  s.add(room)
  const lamp = (colour: string, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power), side: DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  lamp('#ffffff', 9, 7, 2.2, 0, 8, 4)
  lamp('#ffffff', 13, 0.9, 9, -8, 1, 3)
  lamp('#a99bff', 9, 2.4, 9, 8, 0, 2)
  lamp('#ffffff', 1.15, 16, 7, 0, 3.4, 9)
  lamp('#d9d3ff', 0.5, 16, 8, 0, -4, 9)
  lamp('#ffffff', 5, 0.5, 7, 5.5, 2, 7)
  lamp('#cfc8ff', 2.4, 9, 1.2, 0, -8, 5)
  return s
}

function roundRect(w: number, h: number, r: number) {
  const s = new Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x + w, y + h - r)
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false)
  s.lineTo(x + r, y + h)
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(x, y + r)
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

// Lay the print flat over a shape, whatever the geometry made of its own uvs.
function flatUv(g: BufferGeometry, w: number, h: number, cx = 0, cy = 0) {
  const p = g.attributes.position
  const uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + cx) / w + 0.5, (p.getY(i) + cy) / h + 0.5)
  return g
}

const NOISE = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vn(p); p = p*2.03+7.1; a *= .5; } return s; }
`

// ---------- The foil pack ----------

function foilGeometry() {
  const g = new PlaneGeometry(PACK.w, PACK.h, 110, 170)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (PACK.w / 2)
    const y = p.getY(i)
    const d = PACK.h / 2 - 0.28 - Math.abs(y)
    const ends = smooth(clamp01(d / 0.75))
    const sides = Math.sqrt(Math.max(0, 1 - Math.abs(x) ** 3.4))
    const pleat = Math.sin(x * 21 + Math.sin(y * 3) * 1.3) * 0.02 * Math.exp(-Math.max(0, d) * 3.4) * smooth(clamp01(d / 0.3))
    const dent = (Math.sin(x * 3.1 + y * 2.3) + Math.sin(x * 5.3 - y * 3.7 + 2)) * 0.008
    p.setZ(i, 0.012 + 0.19 * ends * sides + (pleat + dent * ends) * sides)
  }
  g.computeVertexNormals()
  return g
}

type Foil = { mesh: Group; u: Record<'uBurn' | 'uTear' | 'uDir' | 'uOpen' | 'uGlow' | 'uHint' | 'uSweep', IUniform<number>>; strip: Group; body: Group }

function foilPack(print: Print, folds: Texture, kind: number, glow: Color): Foil {
  const u = { uTear: { value: -9 }, uDir: { value: 1 }, uOpen: { value: 0 }, uGlow: { value: 0 }, uHint: { value: 1 }, uSweep: { value: -2 }, uBurn: { value: 0 }, uKind: { value: kind }, uLight: { value: glow.clone().lerp(new Color('#ffffff'), 0.3) } }
  const geometry = foilGeometry()
  const make = (part: 0 | 1, back: boolean) => {
    const m = new MeshPhysicalMaterial({
      map: print.map,
      metalnessMap: print.foil,
      roughnessMap: print.foil,
      metalness: 1,
      roughness: 1,
      normalMap: folds,
      normalScale: new Vector2(0.85, 0.85),
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
      envMapIntensity: 1.25,
      side: DoubleSide,
    })
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u, { uPart: { value: part }, uFlip: { value: back ? -1 : 1 } })
      const shared = `uniform float uTear, uDir, uOpen, uGlow, uHint, uSweep, uPart, uFlip, uBurn, uKind; uniform vec3 uLight; varying vec2 vP;
        float jag(float x){
          if (uKind > 1.5) return 0.;
          // Three bites, with teeth marks.
          if (uKind > .5) return ${(TEAR_Y - 0.12).toFixed(3)} - sqrt(max(0., 1. - pow(fract((x + 1.25) / .834) * 2. - 1., 2.))) * .42 - abs(fract(x * 6.) - .5) * .07;
          return ${TEAR_Y.toFixed(3)} + sin(x*9.)*.016 + sin(x*23.+1.)*.012 + (abs(fract(x*7.3)-.5)-.25)*.05; }`
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${shared}`)
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          // The back of the pack is the same sheet turned round, so its x runs the other way.
          vP = vec2(position.x * uFlip, position.y);
          vec3 bent = position;
          float along = uDir * uFlip;
          if (uPart > .5 && uKind < .5) {
            float X = along * position.x, d = uTear - X;
            if (d > 0.) {
              float R = .34, most = 2.0, a = min(d / R, most), extra = max(0., d - most * R);
              float z = position.z * 1.;
              float cx = uTear - sin(a) * R - cos(a) * extra, cz = (1. - cos(a)) * R + sin(a) * extra;
              // The peel comes towards the viewer on both sheets.
              float side = uFlip;
              vec2 nrm = vec2(sin(a) * side, cos(a));
              bent.x = along * (cx + z * nrm.x);
              bent.z = cz * side + z * nrm.y;
              bent.y += d * .10;
              float nx = objectNormal.x * along, nz = objectNormal.z;
              objectNormal.x = along * (nx * cos(a) + nz * sin(a) * side);
              objectNormal.z = -nx * sin(a) * side + nz * cos(a);
            }
          } else if (uKind < 1.5) {
            float near = smoothstep(${(TEAR_Y - 1.5).toFixed(3)}, ${TEAR_Y.toFixed(3)}, position.y);
            float mid = 1. - pow(abs(position.x) / ${(PACK.w / 2).toFixed(3)}, 2.);
            float here = smoothstep(0., .9, uTear - along * position.x);
            bent.z += near * near * mid * uOpen * here * .2;
          }`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = bent;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${shared}`)
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          float teeth = abs(fract(vP.x * 9.) - .5) * .075;
          if (abs(vP.y) > ${(PACK.h / 2 - 0.004).toFixed(3)} - teeth) discard;
          float line = jag(vP.x), torn = uKind > 1.5 ? step(.001, uTear) : step(uDir * vP.x, uTear), off = vP.y - line;
          float ash = 9.;
          if (uKind > 2.5) {
            // Burns up from the bottom edge, unevenly.
            vec2 q = vP * 2.4;
            float w = sin(q.x * 1.9 + sin(q.y * 1.7) * 1.6) * .5 + sin(q.x * 4.3 - q.y * 3.1) * .28 + sin(q.x * 11. + q.y * 7.) * .1;
            ash = (vP.y + 2.) / 4. + w * .16 - (uBurn * 1.6 - .3);
            if (ash < 0. || uPart > .5) discard;
            torn = 0.; off = -9.;
          }
          if (uKind > .5 && uKind < 1.5 && uPart > .5 && torn > .5) discard;
          if (uKind < 2.5 && (uPart > .5 ? off < 0. : (off > 0. && torn > .5))) discard;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float lip = torn * (1. - smoothstep(.004, .022, abs(off)));
          if (!gl_FrontFacing) diffuseColor.rgb = vec3(.42, .41, .48);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95), lip * .85);
          diffuseColor.rgb *= smoothstep(.0, .22, ash);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 light = uLight;
          totalEmissiveRadiance += light * uHint * 1.6 * exp(-pow((vP.x - uSweep) * 3.2, 2.)) * exp(-pow(off * 26., 2.));
          float deep = smoothstep(-1.3, 0., off);
          if (!gl_FrontFacing) totalEmissiveRadiance += light * uGlow * deep * 1.7;
          else totalEmissiveRadiance += light * uGlow * torn * exp(-abs(off) * 14.) * .5;
          totalEmissiveRadiance += (vec3(2.6, .55, .06) * exp(-ash * 26.) + vec3(2., 1.6, .9) * exp(-ash * 90.)) * step(.001, uBurn);`,
        )
    }
    m.customProgramCacheKey = () => 'foil'
    const mesh = new Mesh(geometry, m)
    if (back) mesh.rotation.y = Math.PI
    return mesh
  }
  const body = new Group()
  body.add(make(0, false), make(0, true))
  const strip = new Group()
  strip.add(make(1, false), make(1, true))
  const mesh = new Group()
  mesh.add(body, strip)
  return { mesh, u, strip, body }
}

// ---------- The case that splits ----------

type Pt = [number, number]
type Plate = { mesh: Mesh; x: number; y: number; dir: [number, number, number]; spin: [number, number, number]; r: number }

// Cut a convex outline down to the side of the line nearer to `a` than `b`.
function nearer(poly: Pt[], a: Pt, b: Pt, gap: number): Pt[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1])
  const nx = (b[0] - a[0]) / l
  const ny = (b[1] - a[1]) / l
  const c = ((a[0] + b[0]) / 2) * nx + ((a[1] + b[1]) / 2) * ny - gap
  const side = (p: Pt) => p[0] * nx + p[1] * ny - c
  const out: Pt[] = []
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]
    const sp = side(p)
    const sq = side(q)
    if (sp <= 0) out.push(p)
    if (sp * sq < 0) {
      const k = sp / (sp - sq)
      out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])
    }
  })
  return out
}

function plateCase(print: Print, glow: Color) {
  const W = 2.46
  const H = 3.6
  const outline = roundRect(W, H, 0.2).getPoints(10).map((p) => [p.x, p.y] as Pt)
  const seeds: Pt[] = []
  const cols = 4
  const rows = 6
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const n = r * cols + c
      seeds.push([((c + 0.5 + (seeded(n) - 0.5) * 0.86) / cols - 0.5) * W, ((r + 0.5 + (seeded(n + 50) - 0.5) * 0.86) / rows - 0.5) * H])
    }
  const material = new MeshPhysicalMaterial({
    map: print.map,
    metalnessMap: print.foil,
    roughnessMap: print.foil,
    metalness: 1,
    roughness: 1,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
    envMapIntensity: 1.15,
    emissive: glow,
    emissiveIntensity: 0,
    transparent: true,
  })
  const group = new Group()
  const plates: Plate[] = seeds.map((s, n) => {
    let poly = outline
    seeds.forEach((o, i) => {
      if (i !== n) poly = nearer(poly, s, o, 0.03)
    })
    const x = poly.reduce((a, p) => a + p[0], 0) / poly.length
    const y = poly.reduce((a, p) => a + p[1], 0) / poly.length
    const shape = new Shape(poly.map((p) => new Vector2(p[0] - x, p[1] - y)))
    const g = new ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.026, bevelSegments: 3, steps: 1 })
    flatUv(g, PACK.w, PACK.h, x, y)
    const mesh = new Mesh(g, material)
    const l = Math.hypot(x, y) || 1
    group.add(mesh)
    return { mesh, x, y, r: seeded(n + 7), dir: [x / l, y / l, 0.5 + seeded(n + 21) * 1.1], spin: [seeded(n + 3) - 0.5, seeded(n + 11) - 0.5, seeded(n + 17) - 0.5] }
  })
  const core = new ShaderMaterial({
    uniforms: { uHeat: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 }, uGlow: { value: glow } },
    transparent: true,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE} varying vec2 vUv; uniform float uHeat, uTime, uFade; uniform vec3 uGlow;
      void main(){ vec2 p = (vUv - .5) * vec2(2.46, 3.6);
        float n = fbm(p * 2.1 + vec2(0., -uTime * .5) + fbm(p * 1.6 + uTime * .2) * 1.4);
        // Embers at rest, white by the end. It spreads out from the middle.
        float heat = clamp(.16 + uHeat * 1.25 - length(p) * .2 * (1. - uHeat), 0., 1.4) * (.55 + n * .9);
        vec3 c = mix(uGlow * .1 + .01, uGlow * 1.1 + .04, smoothstep(.05, .55, heat));
        c = mix(c, vec3(1.), smoothstep(.62, 1.15, heat));
        gl_FragColor = vec4(c * (1. + uHeat), uFade); }`,
  })
  const embers = new Mesh(flatUv(new ShapeGeometry(roundRect(W - 0.06, H - 0.06, 0.18), 10), W, H), core)
  embers.position.z = 0.01
  group.add(embers)
  return { group, plates, material, core }
}

// ---------- Light ----------

function halo(w: number, h: number, glow: Color) {
  const m = new ShaderMaterial({
    uniforms: { uColor: { value: glow }, uPower: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    premultipliedAlpha: true,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE} varying vec2 vUv; uniform vec3 uColor; uniform float uPower;
      void main(){ float d = length((vUv - .5) * 2.); float a = pow(max(0., 1. - d), 3.2) * uPower;
        gl_FragColor = vec4(uColor * a, 0.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h21(gl_FragCoord.xy) - .5) / 255. * step(d, 1.); }`,
  })
  const mesh = new Mesh(new PlaneGeometry(w, h), m)
  mesh.renderOrder = -1
  return { mesh, u: m.uniforms as { uColor: IUniform<Color>; uPower: IUniform<number> } }
}

function beam(glow: Color) {
  const m = new ShaderMaterial({
    uniforms: { uPower: { value: 0 }, uTime: { value: 0 }, uTear: { value: -9 }, uDir: { value: 1 }, uGlow: { value: glow } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    premultipliedAlpha: true,
    side: DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec3 p = position; p.x *= 1. + uv.y * .55; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: `${NOISE} varying vec2 vUv; uniform float uPower, uTime, uTear, uDir; uniform vec3 uGlow;
      void main(){ float x = (vUv.x - .5) * ${PACK.w.toFixed(2)};
        float open = smoothstep(0., .5, uTear - uDir * x);
        float rays = .55 + .7 * vn(vec2(vUv.x * 7. + uTime * .12, uTime * .25)) * vn(vec2(vUv.x * 17. - uTime * .2, 3.));
        float a = pow(1. - vUv.y, 2.6) * smoothstep(0., .22, vUv.x) * smoothstep(1., .78, vUv.x) * open * rays * uPower;
        gl_FragColor = vec4(mix(uGlow * .9 + .06, vec3(1.), pow(1. - vUv.y, 5.)) * a, 0.);
        gl_FragColor.rgb += (h21(gl_FragCoord.xy) - .5) / 255. * step(.002, a); }`,
  })
  const mesh = new Mesh(new PlaneGeometry(PACK.w * 0.94, 2.6), m)
  mesh.position.set(0, TEAR_Y + 1.27, 0)
  return { mesh, u: m.uniforms as Record<'uPower' | 'uTime' | 'uTear' | 'uDir', IUniform<number>> }
}

// What an Epic or a Legendary turns over in front of: shafts of its own light,
// slow, and one soft wave out as it lands.
function flare(glow: Color) {
  const m = new ShaderMaterial({
    uniforms: { uColor: { value: glow }, uPower: { value: 0 }, uWave: { value: 0 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    premultipliedAlpha: true,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE} varying vec2 vUv; uniform vec3 uColor; uniform float uPower, uWave, uTime;
      void main(){ vec2 p = (vUv - .5) * 2.; float r = length(p); vec2 d = p / max(r, .001);
        float a = vn(d * 5.2 + uTime * .06 + 4.) * .5 + vn(d * 13. - uTime * .05 + 9.) * .32 + vn(d * 29. + uTime * .03) * .18;
        float shaft = (smoothstep(.3, .9, a) + .12) * pow(max(0., 1. - r), 2.9) * smoothstep(.02, .3, r);
        float wave = exp(-pow((r - uWave * .95) * 7.5, 2.)) * pow(1. - uWave, 2.) * step(.001, uWave);
        float v = (shaft * 2.1 * uPower + wave * .4) * smoothstep(1., .7, r);
        gl_FragColor = vec4(mix(uColor, vec3(1.), v * .28) * v, 0.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (h21(gl_FragCoord.xy) - .5) / 255. * step(.002, v); }`,
  })
  const mesh = new Mesh(new PlaneGeometry(9, 9), m)
  mesh.renderOrder = -2
  return { mesh, u: m.uniforms as Record<'uPower' | 'uWave' | 'uTime', IUniform<number>> }
}

// ---------- Cards ----------

// How much a face lights itself.
const FACE = 0.5

function cardMesh(front: Print, back: Print, shine: number, edging: string) {
  const g = new Group()
  const shape = roundRect(CARD.w, CARD.h, 0.11)
  const edge = new Mesh(
    new ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false, curveSegments: 10 }),
    new MeshPhysicalMaterial({ color: edging, roughness: 0.45 }),
  )
  edge.position.z = -0.011
  const face = flatUv(new ShapeGeometry(shape, 14), CARD.w, CARD.h)
  const skin = (p: Print, glow: number, sheen: number) =>
    new MeshPhysicalMaterial({
      map: p.map,
      emissiveMap: p.map,
      emissive: 0xffffff,
      emissiveIntensity: glow,
      metalnessMap: p.foil,
      roughnessMap: p.foil,
      metalness: 1,
      roughness: 1,
      clearcoat: 0.5,
      clearcoatRoughness: 0.12,
      iridescence: sheen,
      iridescenceIOR: 1.7,
      iridescenceThicknessRange: [180, 520],
    })
  const lit = skin(front, FACE, shine)
  const f = new Mesh(face, lit)
  f.position.z = 0.0125
  const b = new Mesh(face, skin(back, 0.22, 0))
  b.rotation.y = Math.PI
  b.position.z = -0.0125
  g.add(edge, f, b)
  // Turn a card's own light down, all the way to a shape in the dark.
  const skins = [edge.material, lit, b.material].map((m) => ({ m, colour: m.color.clone(), glow: m.emissiveIntensity }))
  let was = 0
  const shade = (k: number) => {
    if (Math.abs(k - was) < 0.002) return
    was = k
    for (const x of skins) {
      x.m.color.copy(x.colour).multiplyScalar(1 - k)
      x.m.emissiveIntensity = x.glow * (1 - k)
      x.m.envMapIntensity = 1 - k
    }
  }
  return { group: g, shade, up: 0, chosen: 0, dim: 0 }
}

function slabCase(label: Texture) {
  // Clear plastic is only what it reflects: light added over whatever is behind.
  const clear = () => {
    const m = new MeshPhysicalMaterial({ color: 0x000000, transparent: true, opacity: 0, roughness: 0.04, metalness: 0, ior: 1.45, clearcoat: 0.5, clearcoatRoughness: 0.02, envMapIntensity: 0.75, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true })
    m.onBeforeCompile = (p) => {
      p.fragmentShader = p.fragmentShader.replace('#include <premultiplied_alpha_fragment>', '#include <premultiplied_alpha_fragment>\n gl_FragColor.a = 0.;')
    }
    return m
  }
  const half = () => {
    const m = new Mesh(new ExtrudeGeometry(roundRect(SLAB.w, SLAB.h, 0.14), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 12 }), clear())
    m.position.y = SLAB.up
    return m
  }
  const front = half()
  const back = half()
  // The frosted tray that holds the card still.
  const ring = roundRect(SLAB.w - 0.06, SLAB.h - 0.06, 0.12)
  const hole = new Path(roundRect(CARD.w + 0.05, CARD.h + 0.05, 0.12).getPoints(10).map((p) => new Vector2(p.x, p.y - SLAB.up)))
  ring.holes.push(hole)
  const tray = new Mesh(new ShapeGeometry(ring, 10), new MeshPhysicalMaterial({ color: 0xdcd8f2, transparent: true, opacity: 0, roughness: 0.6, side: DoubleSide, depthWrite: false }))
  tray.position.y = SLAB.up
  const tag = new Mesh(new PlaneGeometry(2.06, 2.06 * (236 / 1024)), new MeshBasicMaterial({ map: label, transparent: true, opacity: 0, toneMapped: false }))
  tag.position.set(0, SLAB.up + SLAB.h / 2 - 0.35, 0.03)
  const group = new Group()
  group.add(back, tray, tag, front)
  front.renderOrder = 5
  return { group, front, back, tray, tag }
}

// ---------- The scene ----------

export type Pack = {
  open: () => void
  hold: (on: boolean) => void
  skip: () => void
  // The cards picked so far, the one being looked at, and then the final answer.
  choose: (picked: number[]) => void
  look: (i: number) => void
  keep: (picked: number[]) => void
  dispose: () => void
}
type Hooks = {
  onStage: (s: Stage) => void
  onPull?: (k: number, dt: number, side: number) => void
  onRun?: (t: number) => void
  onSkip?: () => void
  onKeep?: (t: number) => void
  // A card was pressed, or is under the pointer.
  onTap?: (i: number) => void
  onLook?: (i: number) => void
  // Where each card's caption goes, in pixels from the top left.
  onPlace?: (at: { x: number; y: number; w: number }[]) => void
}

export function createPack(canvas: HTMLCanvasElement, o: { mode: Mode; hand: Reward[]; picks: number; season: number; reduce: boolean } & Hooks): Pack {
  const glow = new Color(tier(topOf(o.hand)).glow)
  const time = plan(o.hand)
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  const env = pmrem.fromScene(studio(), 0.015)
  scene.environment = env.texture
  const camera = new PerspectiveCamera(26, 1, 0.1, 60)
  const key = new DirectionalLight(0xffffff, 1.6)
  key.position.set(-2, 4, 6)
  const inside = new PointLight(glow, 0, 7, 1.6)
  inside.position.set(0, TEAR_Y + 0.7, 0.2)
  scene.add(key, inside)
  const root = new Group()
  scene.add(root)

  const inline = o.mode === 'quiet'
  const kind = KIND[o.mode]
  let chomp: Mesh | null = null
  let burn = 0 // Seconds alight.
  let bite = -1 // Seconds since Chomp set off.
  let pulled = 0
  let pullTo = 0
  let grabY = 0
  let gone = false
  let raf = 0
  let foil: Foil | null = null
  let ray: ReturnType<typeof beam> | null = null
  let box: ReturnType<typeof plateCase> | null = null
  type Seat = ReturnType<typeof cardMesh> & { halo: ReturnType<typeof halo>; flare: ReturnType<typeof flare> | null; slab: ReturnType<typeof slabCase> }
  const seats: Seat[] = []
  const big = halo(9, 9, glow.clone())
  big.mesh.position.z = -1.2
  root.add(big.mesh)

  let stage: Stage = 'loading'
  const go = (s: Stage) => {
    if (s === stage) return
    stage = s
    o.onStage(s)
  }

  const EDGE = PACK.w / 2 + 0.12
  let tear = -EDGE
  let tearTo = -EDGE
  let auto = false
  let grabbed = false
  let heat = 0
  let holding = false
  let since = -1 // Seconds since the pack opened, or -1.
  let kept = -1 // Seconds since you said what you are keeping, or -1.
  let picked: number[] = []
  const eye = { x: 0, y: 0, tx: 0, ty: 0 }
  let near = -1

  async function build() {
    await loadFonts()
    const [pack, back] = [packPrint(o.season), backPrint()]
    const faces = await Promise.all(o.hand.map(rewardPrint))
    if (gone) return
    if (o.mode === 'heat') {
      box = plateCase(pack, glow)
      root.add(box.group)
    } else {
      foil = foilPack(pack, foldNormals(), kind, glow)
      ray = beam(glow)
      foil.mesh.add(ray.mesh)
      root.add(foil.mesh)
      if (o.mode === 'chomp') {
        const face = await new TextureLoader().loadAsync('/os/chomp-face.webp')
        face.magFilter = NearestFilter
        face.colorSpace = SRGBColorSpace
        chomp = new Mesh(new PlaneGeometry(1.7, 1.7), new MeshBasicMaterial({ map: face, transparent: true, toneMapped: false }))
        chomp.renderOrder = 6
        root.add(chomp)
        if (gone) return
      }
    }
    faces.forEach((face, i) => {
      const t = tier(o.hand[i].rarity)
      const c = cardMesh(face, back, [0, 0, 0.1, 0.22][['common', 'rare', 'epic', 'legendary'].indexOf(t.id)], t.glow)
      const own = new Color(t.glow)
      const seat: Seat = { ...c, halo: halo(5.2, 6, own), flare: time.turns[i].size ? flare(own) : null, slab: slabCase(labelPrint(o.hand[i], o.season)) }
      seat.slab.group.visible = false
      c.group.add(seat.slab.group)
      seats.push(seat)
      root.add(c.group, seat.halo.mesh)
      if (seat.flare) root.add(seat.flare.mesh)
    })
    size()
    pose(0)
    await renderer.compileAsync(scene, camera).catch(() => {})
    if (gone) return
    last0 = performance.now()
    raf = requestAnimationFrame(frame)
    go('ready')
  }

  // ---------- Framing ----------
  let wide = 1
  function size() {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    wide = w / h
    renderer.setSize(w, h, false)
    camera.aspect = wide
    place()
  }
  const watch = new ResizeObserver(size)
  watch.observe(canvas)
  // On a tall screen the three sit as a triangle, the rarest alone below, so
  // each is big enough to read.
  const TRIO = [[-1.14, 1.74], [1.14, 1.74], [0, -1.74]]
  const tall = () => wide < 0.8
  const home = (i: number) => (tall() ? TRIO[i] : [(i - 1) * 2.34, 0])
  // Where the ones you keep end up, `n` of them in all.
  const seatAt = (k: number, n: number) =>
    n === 3 && tall() ? [TRIO[k][0] * 1.18, TRIO[k][1] * 1.2] : [(k - (n - 1) / 2) * 2.74, 0]
  // What has to fit, as a width, a height and how far up the middle sits: the
  // pack alone, then the three cards, then what you kept.
  type View = [w: number, h: number, up: number]
  const ALONE: View = inline ? [4, 6.9, 1.05] : [4.4, 6.7, 0.56]
  const three = (): View => (tall() ? [4.9, 10.6, 1.2] : inline ? [8, 6.9, 1.05] : [8.4, 6.5, 0.66])
  const yours = (n: number): View => (tall() ? [[4.3, 7.8, 0.75], [5.8, 8.4, 0.75], [5.8, 12.6, 1.3]][n - 1] as View : inline ? [8.9, 7.3, 1.05] : [8.9, 6.8, 0.62])
  const between = (a: View, b: View, k: number) => a.map((v, i) => mix(v, b[i], k)) as View
  const reach = ([w, h]: View) => {
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    return Math.max(h / 2 / tan, w / 2 / (tan * wide))
  }
  function frameUp(k: number, q: number) {
    const view = between(between(ALONE, three(), k), yours(Math.max(1, picked.length)), q)
    camera.position.set(eye.x * 0.25, eye.y * 0.18, reach(view))
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    root.position.y = view[2]
  }
  // The captions are words on the page, so they need to know where the cards are.
  function place() {
    const view = three()
    const h = canvas.clientHeight
    const unit = h / (2 * Math.tan((camera.fov * Math.PI) / 360) * reach(view))
    o.onPlace?.(
      o.hand.map((_, i) => {
        const [x, y] = home(i)
        return { x: canvas.clientWidth / 2 + x * unit, y: h / 2 - (view[2] + y - CARD.h / 2) * unit, w: CARD.w * unit }
      }),
    )
  }

  // ---------- Where everything is, `t` seconds after opening ----------
  function pose(t: number) {
    const now = performance.now() / 1000
    const open = since >= 0
    const idle = open ? 0 : 1

    if (foil && ray) {
      const k = (tear + EDGE) / (EDGE * 2)
      const off = open ? inOut(span(t, 0.12, 1.0)) : 0
      foil.mesh.visible = t < 1.15 || !open
      foil.u.uTear.value = ray.u.uTear.value = tear
      foil.u.uOpen.value = smooth(k)
      const glow = smooth(clamp01(k * 1.4)) * (1 - span(t, 0.35, 1.1))
      foil.u.uGlow.value = glow
      foil.u.uHint.value = open || grabbed || auto || inline ? 0 : 1 - span(k, 0, 0.1)
      foil.u.uSweep.value = ((now * 1.5) % 5.2) - 1.6
      ray.u.uPower.value = glow * 1.15
      ray.u.uTime.value = now
      inside.intensity = glow * 5 * (1 - span(t, 0.05, 0.4))
      foil.mesh.position.set(0, -off * 6.4 + Math.sin(now * 1.1) * 0.03 * idle, 0)
      foil.mesh.rotation.set(-eye.y * 0.16 * (1 - off), eye.x * 0.34 * (1 - off) + Math.sin(now * 0.55) * 0.05 * idle, off * 0.12)
      const s = open && kind === 0 ? t : 0
      foil.strip.position.set(foil.u.uDir.value * s * 2.4, s * 1.5 - s * s * 4.6 + off * 6.4, s * 1.6)
      foil.strip.rotation.z = -foil.u.uDir.value * s * 1.7
      big.u.uPower.value = glow * 0.5 + 0.1 * idle
      if (kind) ray.u.uPower.value = kind === 1 ? glow * 1.15 : 0
      if (kind) foil.u.uHint.value = 0
      if (kind === 1) foil.strip.position.set(0, 0, 0)
      if (kind === 2) {
        // The two halves of the mark come apart, and the light is between them.
        const fly = open ? inOut(span(t, 0, 0.75)) : 0
        const gap = pulled * 0.5 + fly * 6
        foil.u.uTear.value = pulled > 0.01 || open ? 1 : -9
        foil.mesh.position.y = Math.sin(now * 1.1) * 0.03 * idle
        foil.mesh.rotation.z = 0
        foil.strip.position.set(0, gap, 0)
        foil.body.position.set(0, -gap, 0)
        foil.u.uGlow.value = pulled * 1.2
        inside.position.set(0, 0, 0.4)
        inside.intensity = pulled * 4 * (1 - span(t, 0, 0.3))
        big.u.uPower.value = 0.1 * idle + pulled * 0.75 * (1 - span(t, 0.3, 1.2))
      }
      if (kind === 3) {
        const b = open ? 1 : clamp01(burn / 2.1)
        foil.mesh.visible = b < 1
        foil.mesh.position.y = Math.sin(now * 1.1) * 0.03 * idle
        foil.mesh.rotation.z = 0
        foil.u.uBurn.value = b
        foil.u.uGlow.value = 0
        inside.color.set('#ff7a1a')
        inside.position.set(0, -2 + b * 4, 0.9)
        inside.intensity = open ? 0 : Math.sin(Math.PI * b) * 5 * (0.8 + 0.2 * Math.sin(now * 23))
        if (burn > 0) big.u.uColor.value.set('#ff6a14')
        big.u.uPower.value = burn > 0 ? Math.sin(Math.PI * Math.min(0.75, b)) * 0.8 * (1 - span(t, 0, 1)) : 0.1
      }
      if (chomp) {
        // Hops in from the left, takes three bites, chews, and leaves to the right.
        const step = clamp01((bite - 0.55) / 1.35) * 3
        const n = Math.min(2, Math.floor(step))
        const k = step - n
        const lunge = bite > 0.55 && step < 3 ? Math.sin(Math.PI * k) : 0
        const out = span(bite, 1.95, 2.6)
        const inn = outCubic(span(bite, 0, 0.5))
        chomp.visible = bite >= 0 && out < 1
        chomp.position.set(mix(-7, -2.05 + n * 0.82 + smooth(k) * 0.3, inn) + lunge * 0.42 + out * out * 8, TEAR_Y - 0.05 + Math.abs(Math.sin(bite * 11)) * 0.18 * (1 - Math.min(inn, 1 - out)) - lunge * 0.12, 0.7)
        chomp.rotation.z = -lunge * 0.22
        chomp.scale.set(1 + lunge * 0.1, 1 - lunge * 0.08 + (bite > 1.9 ? Math.sin(bite * 30) * 0.04 : 0), 1)
      }
    }

    if (box) {
      const burst = open ? t : 0
      const h = open ? 1 : heat
      const shake = h > 0.02 && !open ? h * h * 0.014 : 0
      box.group.visible = !open || t < 1.5
      box.group.position.set((seeded(now * 60) - 0.5) * shake, Math.sin(now * 1.1) * 0.03 * (1 - h) * idle + (seeded(now * 60 + 9) - 0.5) * shake, 0)
      box.group.rotation.set(-eye.y * 0.16, eye.x * 0.34, 0)
      box.core.uniforms.uHeat.value = h
      box.core.uniforms.uTime.value = now
      box.core.uniforms.uFade.value = 1 - span(burst, 0.02, 0.3)
      box.material.emissiveIntensity = h * h * 0.3 * (1 - span(burst, 0, 0.5))
      box.material.opacity = 1 - smooth(span(burst, 0.45, 1.25))
      const far = 1 - Math.exp(-burst * 2)
      for (const p of box.plates) {
        const swell = smooth(h) * (0.05 + p.r * 0.03)
        const beat = Math.sin(now * 9 + p.r * 20) * 0.006 * h * (open ? 0 : 1)
        const push = far * (2.4 + p.r * 2.2)
        p.mesh.position.set(p.x * (1 + swell) + p.dir[0] * push, p.y * (1 + swell) + p.dir[1] * push - burst * burst * 0.5, 0.02 + h * (0.02 + p.r * 0.09) + beat + p.dir[2] * push * 0.75)
        const tip = h * 0.09
        p.mesh.rotation.set(p.spin[0] * (tip + far * 5), p.spin[1] * (tip + far * 5), p.spin[2] * far * 3)
      }
      big.u.uPower.value = 0.12 * idle + h * h * 0.5 + (open ? Math.exp(-burst * 3.4) * 1.5 : 0)
      if (open) big.u.uPower.value *= 1 - span(burst, 0.8, 1.6)
    }

    // The cards wait inside until the wrapper is off them.
    const spread = outExpo(span(t, SPREAD, SPREAD + 1.1))
    const going = kept >= 0
    const after = Math.max(0, kept)
    const q = inOut(span(after, 0, KEEP.gather))
    const shut = outCubic(span(after, KEEP.close, KEEP.shut))
    const closed = after - KEEP.shut // Seconds since the cases shut.
    const knock = closed > 0 ? Math.exp(-closed * 9) * Math.sin(closed * 34) : 0
    const flash = closed > 0 ? Math.exp(-closed * 5) : 0
    const full = picked.length >= o.picks && o.picks < o.hand.length
    seats.forEach((c, i) => {
      const turn = time.turns[i]
      const k = picked.indexOf(i)
      const mine = going && k >= 0
      const lost = going && k < 0
      const away = lost ? span(after, 0, 0.75) : 0
      c.group.visible = (o.mode !== 'heat' || open) && (kind !== 3 || burn > 0 || open) && (kind !== 2 || pulled > 0.01 || open) && away < 1
      const turned = inOut(span(t, turn.from, turn.from + turn.length))
      const f = turned * (1 - (lost ? inOut(span(after, 0, 0.6)) : 0))
      const lift = Math.sin(Math.PI * turned) * [0.6, 0.85, 1.2][turn.size]
      const ready = open && turned > 0.98 && !lost ? 1 : 0
      c.up = mix(c.up, near === i && stage !== 'keeping' ? ready : 0, 0.14)
      c.chosen = mix(c.chosen, k >= 0 && !going ? 1 : 0, 0.16)
      c.dim = mix(c.dim, stage === 'choose' && full && k < 0 ? 0.62 : 0, 0.12)
      // While an Epic or a Legendary turns, the others stand back in the dark.
      const hush = time.turns.reduce((v, n, j) => {
        if (j === i || !n.size || !open) return v
        return Math.max(v, [0, 0.5, 0.75][n.size] * smooth(span(t, n.from - 0.25, n.from + 0.3)) * (1 - smooth(span(t, n.from + n.length + 0.25, n.from + n.length + 0.95))))
      }, 0)
      const dark = Math.max(hush, c.dim * (1 - c.up * 0.6))
      c.shade(Math.max(dark, smooth(span(away, 0.05, 0.85))))

      const [hx, hy] = home(i)
      let x = hx * spread
      let y = open ? hy * spread - 0.1 * (1 - span(t, 0, 0.8)) + c.chosen * 0.16 : foil ? foil.mesh.position.y - 0.12 : 0
      let z = mix((1 - i) * 0.035, 0, spread) + lift + c.chosen * 0.3
      let scale = (o.mode === 'heat' ? mix(0.82, 1, outCubic(span(t, 0, 0.5))) : 1) * (1 + c.chosen * 0.03)
      if (mine) {
        const [sx, sy] = seatAt(k, picked.length)
        x = mix(x, sx, q)
        y = mix(y, sy - SLAB.up, q)
        z += Math.sin(Math.PI * q) * 0.8 + q * 0.3 + knock * 0.05
        scale *= mix(1, picked.length === 1 ? 1.08 : 1, q)
      }
      if (lost) {
        y -= away * away * 1.5
        z -= away * 1.8
        scale *= 1 - away * 0.2
      }
      c.group.position.set(x, y + ready * Math.sin(now * 1.2 + i * 1.7) * 0.022, z + c.up * 0.22)
      const bow = Math.sin(Math.PI * spread) * (i - 1) * -0.05
      const sway = mine && closed > 0 ? Math.sin(closed * 0.9 + k * 0.7) * (picked.length === 1 ? 0.16 : 0.09) * Math.min(1, closed) : 0
      const wrap = foil && !open ? foil.mesh.rotation : null
      c.group.rotation.set((wrap ? wrap.x : -eye.y * 0.1) - c.up * eye.y * 0.2, Math.PI * (1 - f) + (wrap ? wrap.y : eye.x * 0.16) + c.up * eye.x * 0.24 + sway, bow)
      c.group.scale.setScalar(scale)

      // Its light: a flare as the face shows, then a glow it keeps.
      const said = span(turned, 0.45, 0.75)
      const settle = 1 - 0.68 * smooth(span(t, turn.from + 0.6, turn.from + 2))
      const left = open ? said * (1 - dark) * clamp01(1 - away * 3) : 0
      c.halo.mesh.position.set(x, y, z - 0.45)
      c.halo.u.uPower.value = left * (settle * [0.42, 0.48, 0.55][turn.size] + c.chosen * 0.34) + (mine ? flash * 0.5 : 0)
      if (c.flare) {
        const crest = turn.from + turn.length * 0.5
        const rest = [0, 0.2, 0.3][turn.size]
        c.flare.mesh.visible = left > 0
        c.flare.mesh.position.set(x, y + (mine ? q * SLAB.up : 0), z - 0.8)
        c.flare.mesh.scale.setScalar([0, 0.82, 1.15][turn.size])
        c.flare.u.uTime.value = now
        c.flare.u.uPower.value = left * (mix(1.35, rest, smooth(span(t, crest + 0.3, crest + 2))) + c.chosen * 0.2)
        c.flare.u.uWave.value = mine && closed > 0 ? span(closed, 0, 1) : span(t, crest, crest + 1.1)
      }

      const seen = mine ? span(after, KEEP.close, KEEP.close + 0.3) : 0
      c.slab.group.visible = seen > 0
      if (!seen) return
      c.slab.front.position.z = mix(2.4, 0.03, shut)
      c.slab.back.position.z = mix(-2, -0.09, shut)
      ;(c.slab.front.material as Material).opacity = seen * 0.55
      ;(c.slab.back.material as Material).opacity = seen * 0.3
      ;(c.slab.tray.material as Material).opacity = seen * shut * 0.1
      ;(c.slab.tag.material as Material).opacity = smooth(span(after, KEEP.shut - 0.25, KEEP.shut + 0.05))
    })
    key.position.set(-2 + eye.x * 5, 4 + eye.y * 3, 6)
    frameUp(open ? inOut(span(t, 0.35, 1.7)) : 0, going ? q : 0)
  }

  // ---------- The clock ----------
  let last0 = 0
  function frame(ms: number) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, Math.max(0, (ms - last0) / 1000))
    last0 = ms
    eye.x += (eye.tx - eye.x) * Math.min(1, dt * 6)
    eye.y += (eye.ty - eye.y) * Math.min(1, dt * 6)
    if (since < 0 && stage !== 'loading') {
      if (o.mode === 'heat') {
        heat = clamp01(heat + (holding ? dt / 1.5 : -dt / 0.9))
        if (heat >= 1) opened()
      } else if (kind === 1) {
        if (bite >= 0) {
          bite += dt
          tear = -EDGE + (Math.floor(clamp01((bite - 0.55) / 1.35) * 3 + 0.5) / 3) * EDGE * 2
          if (bite > 2.15) opened()
        }
      } else if (kind === 2) {
        if (auto) pullTo = Math.min(1, pullTo + dt * 1.9)
        else if (grabbed && pullTo > 0.7) auto = true
        else if (!grabbed) pullTo = Math.max(0, pullTo - dt * 3)
        pulled += (pullTo - pulled) * Math.min(1, dt * 14)
        if (auto && pulled > 0.97) opened()
      } else if (kind === 3) {
        if (burn > 0) burn += dt
        if (burn > 2.1) opened()
      } else {
        if (auto) tearTo = Math.min(EDGE, tearTo + dt * EDGE * (inline ? 2.6 : 3.2))
        // Past most of the way it finishes itself: paper does.
        if (!auto && tearTo > EDGE * 0.62) auto = true
        tear += (tearTo - tear) * Math.min(1, dt * 16)
        if (auto && tear > EDGE - 0.03) opened()
      }
    } else if (since >= 0) {
      since += dt
      o.onRun?.(since)
      if (bite >= 0) bite += dt
      if (stage === 'opening' && since >= time.choose) go('choose')
      if (kept >= 0) {
        kept += dt
        o.onKeep?.(kept)
        if (kept >= KEEP.done) go('done')
      }
    }
    if (since < 0 && stage === 'ready') o.onPull?.(o.mode === 'heat' ? heat : (tear + EDGE) / (EDGE * 2), dt, foil?.u.uDir.value ?? 1)
    pose(Math.max(0, since))
    renderer.render(scene, camera)
  }
  function opened() {
    tear = EDGE
    pulled = 1
    holding = false
    since = 0
    o.onRun?.(0)
    go('opening')
  }

  // ---------- Hands ----------
  const rays = new Raycaster()
  const at = new Vector2()
  function point(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    at.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    if (!o.reduce) {
      eye.tx = at.x
      eye.ty = at.y
    }
    // Where the pointer is on the pack's own plane.
    const tan = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z
    return { x: at.x * tan * wide - root.position.x, y: at.y * tan - root.position.y }
  }
  function down(e: PointerEvent) {
    const p = point(e)
    if (stage === 'choose') {
      find()
      if (near >= 0) o.onTap?.(near)
      return
    }
    if (stage !== 'ready' || since >= 0) return
    if (Math.abs(p.x) > PACK.w * 0.75 || Math.abs(p.y) > PACK.h * 0.6) return
    canvas.setPointerCapture(e.pointerId)
    if (o.mode === 'heat') holding = true
    if (kind === 1 && bite < 0) bite = 0
    if (kind === 3 && !burn) burn = 0.01
    if (kind === 2) {
      grabbed = true
      grabY = p.y
    }
    if (o.mode === 'tear' && !auto && foil && ray) {
      // Torn from whichever end is nearer, until it has started.
      if (tearTo <= -EDGE + 0.01) foil.u.uDir.value = ray.u.uDir.value = p.x > 0 ? -1 : 1
      grabbed = true
      move(e)
    }
  }
  function move(e: PointerEvent) {
    const p = point(e)
    if (grabbed && kind === 2) pullTo = Math.max(pullTo, Math.min(1, Math.abs(p.y - grabY) / 1.3))
    else if (grabbed && foil) tearTo = Math.max(tearTo, Math.min(EDGE, foil.u.uDir.value * p.x))
    if (since >= 0) find()
  }
  function look(i: number) {
    if (i === near) return
    near = i
    canvas.style.cursor = i >= 0 && stage === 'choose' ? 'pointer' : ''
    o.onLook?.(i)
  }
  function find() {
    rays.setFromCamera(at, camera)
    const hit = rays.intersectObjects(seats.map((c) => c.group), true)[0]?.object
    look(hit ? seats.findIndex((c) => c.group === hit.parent || c.group === hit.parent?.parent) : -1)
  }
  const up = () => {
    grabbed = false
    holding = false
  }
  const leave = () => {
    eye.tx = eye.ty = 0
    look(-1)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', leave)

  void build()

  const skip = () => {
    if (stage === 'loading') return
    if (kept >= 0) {
      kept = KEEP.done
      return go('done')
    }
    if (stage === 'choose') return
    tear = EDGE
    since = Math.max(since, time.choose)
    o.onSkip?.()
    go('choose')
  }
  return {
    open: () => {
      if (stage !== 'ready' || since >= 0) return
      if (o.reduce) return skip()
      if (o.mode === 'heat') holding = true
      else if (kind === 1) bite = Math.max(0, bite)
      else if (kind === 3) burn = Math.max(0.01, burn)
      else auto = true
    },
    hold: (on) => {
      if (stage === 'ready') holding = on
    },
    skip,
    choose: (next) => {
      if (kept < 0) picked = next
    },
    look,
    keep: (next) => {
      if (stage !== 'choose') return
      picked = next
      look(-1)
      kept = o.reduce ? KEEP.done : 0
      o.onKeep?.(kept)
      go(o.reduce ? 'done' : 'keeping')
    },
    dispose: () => {
      gone = true
      cancelAnimationFrame(raf)
      watch.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      scene.traverse((n) => {
        const m = n as Mesh
        if (!m.isMesh) return
        m.geometry.dispose()
        for (const mat of [m.material].flat() as Material[]) {
          for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture) (v as Texture).dispose()
          mat.dispose()
        }
      })
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}
