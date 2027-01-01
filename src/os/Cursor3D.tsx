import { useEffect, useRef, useState } from 'react'
import {
  ACESFilmicToneMapping,
  Color,
  Group,
  LinearSRGBColorSpace,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// The floating glass cursor. The model and its camera come straight from
// Cursor.blend (exported to /os/cursor.glb), so the framing matches the
// Figma render. It replaces the system pointer on devices with a fine pointer,
// and steps aside for touch screens, reduced motion and browsers without WebGL.

const SIZE = 80 // CSS px of the square canvas (the arrow itself is about 60px)
// The model points at 9 o'clock. A pointer points up and to the left, so it is
// turned to 10:30 or so: degrees from pointing right, counter clockwise on screen.
const POINTS_AT = 130
// Where the tip sits in the canvas once turned, leaving room for the body.
const TIP = { x: SIZE * 0.27, y: SIZE * 0.2 }
const INTERACTIVE = 'a, button, input, textarea, select, label, [role="button"], [role="option"], [data-cursor="hover"]'
const TEXT = 'input[type="text"], input:not([type]), textarea'

function canUse3dCursor() {
  if (typeof window === 'undefined') return false
  if (!window.matchMedia('(pointer: fine)').matches) return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if (new URLSearchParams(window.location.search).get('cursor') === 'off') return false
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

// Red hot for a Prometheus holder.
const heat = (ember: boolean) => (ember ? new Color().setRGB(0.95, 0.12, 0.008, LinearSRGBColorSpace) : new Color().setRGB(0.03, 0.05, 0.871, LinearSRGBColorSpace))

export default function Cursor3D({ ember }: { ember?: boolean }) {
  const [enabled] = useState(canUse3dCursor)
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const materialRef = useRef<MeshPhysicalMaterial | null>(null)
  const emberRef = useRef(Boolean(ember))

  useEffect(() => {
    if (!enabled) return
    const wrap = wrapRef.current!
    const canvas = canvasRef.current!
    document.documentElement.classList.add('has-3d-cursor')

    // Up to 3x so the cursor stays sharp on 3x screens.
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true })
    renderer.setPixelRatio(dpr)
    renderer.setSize(SIZE, SIZE, false)
    renderer.outputColorSpace = SRGBColorSpace
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.9

    const scene = new Scene()
    const pmrem = new PMREMGenerator(renderer)
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.03).texture
    scene.environment = envTex

    let camera = new PerspectiveCamera(30, 1, 0.1, 100)
    let pivot: Object3D | null = null
    // Where the tip of the arrow sits in the canvas, in CSS px. The canvas is
    // placed so this point is exactly under the real pointer.
    const hotspot = { x: SIZE * 0.14, y: SIZE * 0.45 }
    let disposed = false

    const material = (materialRef.current = new MeshPhysicalMaterial({
      // Base colour of the Blender "Caustics Glass" shader (linear values).
      color: heat(emberRef.current),
      metalness: 0,
      roughness: 0.05,
      ior: 1.45,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      iridescence: 0.2,
      iridescenceIOR: 1.3,
      specularIntensity: 1,
      envMapIntensity: 0.85,
    }))

    new GLTFLoader().load('/os/cursor.glb', (gltf) => {
      if (disposed) return
      const glCam = gltf.cameras[0] as PerspectiveCamera | undefined
      gltf.scene.traverse((node) => {
        if ((node as Mesh).isMesh) (node as Mesh).material = material
      })
      scene.add(gltf.scene)
      gltf.scene.updateMatrixWorld(true)
      if (glCam) {
        camera = glCam
        camera.aspect = 1
        // Leave room around the arrow so the tilt never clips at the canvas edge.
        camera.zoom = 0.76
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld(true)
      }

      const mesh = gltf.scene.getObjectByProperty('isMesh', true) as Mesh

      // The tip is the vertex furthest left on screen. The canvas is placed so
      // the tip sits exactly under the real pointer.
      const attr = mesh.geometry.attributes.position
      const v = new Vector3()
      const tip = new Vector3()
      let best = Infinity
      for (let i = 0; i < attr.count; i++) {
        v.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld)
        const projected = v.clone().project(camera)
        if (projected.x < best) {
          best = projected.x
          tip.copy(v)
          hotspot.x = ((projected.x + 1) / 2) * SIZE
          hotspot.y = ((1 - projected.y) / 2) * SIZE
        }
      }

      // Tilt around the tip, so the point never drifts off the pointer.
      const group = new Group()
      group.position.copy(tip)
      scene.add(group)
      group.updateMatrixWorld(true)
      group.attach(mesh)
      group.updateMatrixWorld(true)
      pivot = group

      // Turn it flat, around the normal of its own face (its thinnest side), so
      // it is still seen from the same height with its edge along the bottom.
      mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox!
      const size = box.getSize(new Vector3())
      const thin = Math.min(size.x, size.y, size.z)
      const normal = new Vector3(Number(size.x === thin), Number(size.x !== thin && size.y === thin), Number(size.x !== thin && size.y !== thin))
      normal.transformDirection(mesh.matrixWorld)
      const body = box.getCenter(new Vector3()).applyMatrix4(mesh.matrixWorld).sub(tip)
      const onScreen = (p: Vector3) => {
        const q = p.clone().project(camera)
        return { x: ((q.x + 1) / 2) * SIZE, y: ((1 - q.y) / 2) * SIZE }
      }
      const at = onScreen(tip)
      const turn = new Quaternion()
      let off = Infinity
      for (let deg = 0; deg < 360; deg++) {
        const q = new Quaternion().setFromAxisAngle(normal, (deg * Math.PI) / 180)
        const c = onScreen(body.clone().applyQuaternion(q).add(tip))
        const points = (Math.atan2(c.y - at.y, at.x - c.x) * 180) / Math.PI
        const miss = Math.abs(((points - POINTS_AT + 540) % 360) - 180)
        if (miss < off) {
          off = miss
          turn.copy(q)
        }
      }
      mesh.position.applyQuaternion(turn)
      mesh.quaternion.premultiply(turn)
      group.updateMatrixWorld(true)

      // The tip is rounded: the pointer is its outermost point, up and left.
      const ux = Math.cos((POINTS_AT * Math.PI) / 180)
      const uy = -Math.sin((POINTS_AT * Math.PI) / 180)
      let far = -Infinity
      for (let i = 0; i < attr.count; i++) {
        const p = onScreen(v.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld))
        const reach = p.x * ux + p.y * uy
        if (reach > far) {
          far = reach
          hotspot.x = p.x
          hotspot.y = p.y
        }
      }
      // Slide the picture, not the model, so the perspective stays the same.
      camera.setViewOffset(SIZE, SIZE, hotspot.x - TIP.x, hotspot.y - TIP.y, SIZE, SIZE)
      hotspot.x = TIP.x
      hotspot.y = TIP.y
    })

    const baseRotation = { x: 0, y: 0, z: 0 }
    const target = { x: -200, y: -200 }
    const pos = { x: -200, y: -200 }
    const vel = { x: 0, y: 0 }
    let scale = 1
    let scaleTarget = 1
    let visible = false
    let pressed = false
    let hovering = false
    let overText = false

    let lastFrameMsg = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      target.x = e.clientX
      target.y = e.clientY
      if (!visible) {
        pos.x = target.x
        pos.y = target.y
        visible = true
      }
      const el = e.target instanceof Element ? e.target : null
      // Entering an iframe (the Stake window): the page stops getting pointer
      // events. Hide the glass cursor unless the framed page reports the
      // pointer itself (see onFrame); its own cursor shows in the meantime.
      if (el instanceof HTMLIFrameElement) {
        if (performance.now() - lastFrameMsg > 250) visible = false
        return
      }
      hovering = Boolean(el?.closest(INTERACTIVE))
      overText = Boolean(el?.closest(TEXT))
    }
    // xborg.com/earn?embed=1 posts its pointer to the desktop, so the 3D
    // cursor keeps flying over the Stake window.
    const onFrame = (e: MessageEvent) => {
      const data = e.data as { type?: string; kind?: string; x?: number; y?: number; down?: boolean; interactive?: boolean; text?: boolean }
      if (!data || data.type !== 'xborg-os:pointer' || typeof data.x !== 'number' || typeof data.y !== 'number') return
      const frame = Array.from(document.querySelectorAll('iframe')).find((f) => f.contentWindow === e.source)
      if (!frame) return
      lastFrameMsg = performance.now()
      if (data.kind === 'leave') return
      const rect = frame.getBoundingClientRect()
      target.x = rect.left + data.x
      target.y = rect.top + data.y
      if (!visible) {
        pos.x = target.x
        pos.y = target.y
        visible = true
      }
      pressed = Boolean(data.down)
      hovering = Boolean(data.interactive)
      overText = !hovering && Boolean(data.text)
    }
    const onLeave = () => {
      visible = false
    }
    // The pointer moves from the page into an iframe: no more pointer events
    // reach us, so hide the glass cursor unless the frame reports its own.
    const onOut = (e: PointerEvent) => {
      if (e.relatedTarget instanceof HTMLIFrameElement && performance.now() - lastFrameMsg > 250) visible = false
    }
    const onDown = () => {
      pressed = true
    }
    const onUp = () => {
      pressed = false
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('message', onFrame)
    window.addEventListener('pointerout', onOut)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    let raf = 0
    let last = performance.now()
    let opacity = 0
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const t = now / 1000

      // The tip sits exactly on the pointer; only the glass itself floats.
      const px = pos.x
      const py = pos.y
      pos.x = target.x
      pos.y = target.y
      vel.x += ((pos.x - px) / Math.max(dt, 0.001) - vel.x) * 0.2
      vel.y += ((pos.y - py) / Math.max(dt, 0.001) - vel.y) * 0.2

      scaleTarget = pressed ? 0.86 : hovering ? 1.12 : overText ? 0.8 : 1
      scale += (scaleTarget - scale) * (1 - Math.exp(-dt * 18))
      opacity += ((visible ? 1 : 0) - opacity) * (1 - Math.exp(-dt * 14))

      const bob = Math.sin(t * 2.2) * 2.5
      const lift = 22 + bob
      wrap.style.opacity = opacity.toFixed(3)
      wrap.style.transform = `translate3d(${pos.x - hotspot.x}px, ${pos.y - hotspot.y}px, 0)`
      canvas.style.transform = `scale(${scale.toFixed(3)})`
      canvas.style.transformOrigin = `${hotspot.x}px ${hotspot.y}px`
      wrap.style.filter = `drop-shadow(0px ${lift.toFixed(1)}px 9px rgba(0, 0, 0, 0.25))`

      if (pivot) {
        const tiltY = Math.max(-0.2, Math.min(0.2, vel.x / 6000))
        const tiltX = Math.max(-0.2, Math.min(0.2, vel.y / 6000))
        pivot.rotation.set(
          baseRotation.x + tiltX + Math.sin(t * 1.3) * 0.025,
          baseRotation.y + tiltY + Math.cos(t * 1.1) * 0.03,
          baseRotation.z,
        )
      }
      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('message', onFrame)
      window.removeEventListener('pointerout', onOut)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      document.documentElement.classList.remove('has-3d-cursor')
      envTex.dispose()
      pmrem.dispose()
      material.dispose()
      renderer.dispose()
    }
  }, [enabled])

  // Recoloured in place, so the cursor never blinks out as the fire comes and goes.
  useEffect(() => {
    emberRef.current = Boolean(ember)
    materialRef.current?.color.copy(heat(Boolean(ember)))
  }, [ember])

  if (!enabled) return null
  return (
    <div className="os-cursor" ref={wrapRef} aria-hidden="true">
      <canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ width: SIZE, height: SIZE }} />
    </div>
  )
}
