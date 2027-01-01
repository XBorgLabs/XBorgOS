import { useEffect, useRef, type MutableRefObject } from 'react'
import { setup, still } from './gl'

// A wall of fire with sparks coming off it, drawn on the graphics card. Height
// is how far up the box it reaches, 1 being the top. Half resolution: fire is
// soft, and this runs behind everything.

const FRAG = `uniform vec2 r; uniform float t, h;
void main(){
  float y=gl_FragCoord.y/r.y, x=gl_FragCoord.x/r.y;
  float w=F(vec2(x*2.2,y*1.6-t*.5));
  float n=F(vec2(x*3.+w*1.3,y*2.1-t*1.05+w*.5));
  float k=clamp((h-y)*1.5/(.3+h)+(n-.5)*1.9*smoothstep(-.1,.25,h),0.,3.);
  // Runs hot at the core without burning out to white.
  k=k<.8?k:.8+.26*(1.-exp(-(k-.8)*1.6));
  vec3 c=vec3(min(1.,k*1.75),pow(k,2.2)*.72,pow(k,6.)*.3);
  float a=smoothstep(.03,.6,k);
  float s=0.;
  for(int i=0;i<3;i++){
    float q=float(i);
    vec2 e=vec2(x*(9.+q*6.)+sin(t*.6+y*5.+q)*.35,y*(7.+q*4.)-t*(.8+q*.45));
    vec2 id=floor(e);float z=H(id+q*17.);
    vec2 d=fract(e)-vec2(.2+.6*H(id+3.1),.2+.6*H(id+7.7));
    s+=step(.9,z)*smoothstep(.09,.0,length(d))*(.55+.45*sin(t*9.+z*90.));
  }
  s*=smoothstep(h+.75,h*.3,y)*smoothstep(0.,.1,h);
  c=c*a+vec3(1.,.5,.14)*s; gl_FragColor=vec4(c,clamp(a+s,0.,1.));
}`

export default function Fire({ height, className, calm }: { height: number | MutableRefObject<number>; className?: string; calm?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const level = useRef(height)
  level.current = height
  useEffect(() => {
    const el = ref.current
    const made = setup(el, FRAG)
    if (!el || !made) return
    const { gl, at } = made
    const [r, t, h] = ['r', 't', 'h'].map(at)
    const draw = (time: number) => {
      const w = Math.max(1, Math.round(el.clientWidth / 2))
      const v = Math.max(1, Math.round(el.clientHeight / 2))
      if (el.width !== w || el.height !== v) {
        el.width = w
        el.height = v
        gl.viewport(0, 0, w, v)
      }
      gl.uniform2f(r, w, v)
      gl.uniform1f(t, time)
      gl.uniform1f(h, typeof level.current === 'number' ? level.current : level.current.current)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    let raf = 0
    let last = 0
    const gap = calm ? 32 : 0
    const loop = (now: number) => {
      if (now - last >= gap) {
        last = now
        draw(20 + (now / 1000) * (calm ? 0.6 : 1))
      }
      raf = requestAnimationFrame(loop)
    }
    if (still()) draw(24)
    else raf = requestAnimationFrame(loop)
    // The context goes with the canvas; losing it by hand would break a remount.
    return () => cancelAnimationFrame(raf)
  }, [calm])
  return <canvas ref={ref} className={className} aria-hidden="true" />
}
