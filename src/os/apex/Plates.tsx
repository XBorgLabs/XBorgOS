import { useEffect, useRef, type RefObject } from 'react'
import { setup, still } from './gl'

// The Chestplate: black armour with the heat still in its seams, after the NFT.
// The plates are cut from one sheet by a few mirrored lines, so they always meet.
// They close over the heat when the card appears, and what still shows beats slowly.
// `forged` leaves the seams open, for a fire drawn behind them. `molten` is the
// heat alone, for the mark cut into the back.

const FRAG = `uniform vec2 r, m; uniform float t, k, o, f;
float e; vec2 en;
// Which side of a line, keeping the nearest cut and which way it faces.
bool S(vec2 p, vec2 a, vec2 n){ n=normalize(n); float d=dot(p-a,n); if(abs(d)<e){e=abs(d);en=d>0.?-n:n;} return d>0.; }
void main(){
  vec2 q=(gl_FragCoord.xy*2.-r)/r.x; float sx=q.x<0.?-1.:1.; vec2 p=vec2(abs(q.x),q.y);
  // The heat under everything. It beats, outwards from the heart.
  float away=length((q-vec2(0.,.06))*vec2(1.,.8));
  float beat=exp(-pow((fract(t*.16)*2.6-away)*3.2,2.));
  float flow=F(q*2.4+vec2(0.,-t*.12));
  float hot=(.3+.95*flow)*(1.-.22*away)+beat*.45;
  if(f>.5){
    float deep=F(q*3.1+vec2(flow*1.4,-t*.16));
    vec3 c=mix(vec3(.2,.004,.05),vec3(.96,.05,.13),smoothstep(.25,.72,deep))+vec3(1.,.42,.2)*pow(clamp(deep*1.45+beat*.4-.62,0.,1.),1.4)*1.25;
    gl_FragColor=vec4(c*(.62+.5*beat),1.); return;
  }
  e=9.; en=vec2(0,1); float id=0.;
  // The breastplate, a long hexagon behind the numbers, then what is bolted round it.
  vec2 c=vec2(p.x,abs(p.y-.04)), w=normalize(vec2(.6,.8));
  float a=c.x-.87, b=dot(c-vec2(.87,.3),w);
  vec2 slope=vec2(w.x,w.y*sign(p.y-.04));
  if(max(a,b)<0.){ e=-max(a,b); en=a>b?vec2(1,0):slope; id=S(p,vec2(0.,-.62),vec2(-.42,1.))?1.:12.; }
  else {
    e=max(a,b); en=a>b?vec2(-1,0):-slope;
    if(S(p,vec2(.87,.06),vec2(-.3,1.))){
      if(S(p,vec2(.34,1.04),vec2(-.5,1.))) id=2.;
      else if(S(p,vec2(.62,.86),vec2(1.,.45))) id=S(p,vec2(.9,.66),vec2(.3,1.))?3.:4.;
      else id=5.;
    } else if(S(p,vec2(.44,-1.),vec2(-.52,1.))) id=S(p,vec2(.7,-.72),vec2(1.,-.5))?7.:8.;
    else { id=S(p,vec2(.36,-1.22),vec2(1.,.3))?9.:10.; if(id>9.5) S(p,vec2(0.,-1.1),vec2(1.,0.)); }
  }
  en.x*=sx;
  // Closing: the outer plates arrive last.
  float shut=1.-pow(1.-clamp(k*1.7-.41*length(q),0.,1.),3.);
  float gap=mix(.3,.011+o*.021,shut), px=1.6/r.x;
  float on=smoothstep(gap-px,gap+px,e);
  // Polished metal: each plate faces its own way, so one light breaks across them.
  float h1=H(vec2(id,id*1.7))-.5, h2=H(vec2(id*3.1,4.))-.5;
  vec2 n=vec2(h1*.9*sx*smoothstep(0.,.5,p.x)+q.x*.42,h2*.8+q.y*.3);
  vec2 l=vec2(-.5+m.x*.7,.62-m.y*.7);
  float s=dot(n,vec2(.55,.83))-.12+dot(m,vec2(.3,-.3));
  float sheen=exp(-pow(s*4.2,2.))+.35*exp(-pow((s+.42)*9.,2.));
  float grit=.88+.24*N(q*vec2(9.,130.))*step(300.,r.x);
  vec3 col=vec3(.02,.017,.027)+vec3(.05,.042,.066)*(.5+dot(n,l))+vec3(.175,.15,.22)*sheen*grit;
  // Magenta sky from below, as in the picture.
  col+=vec3(.15,.015,.11)*pow(clamp(.35-q.y*.62,0.,1.),2.)*(.5+.8*sheen);
  // The machined edge: catches the light above, falls away below.
  float lip=(1.-smoothstep(gap+.006,gap+.03,e))*on, face=dot(en,normalize(l));
  col+=vec3(.62,.55,.72)*lip*pow(max(face,0.),1.6)*.75; col*=1.-.7*lip*max(-face,0.);
  // Heat shows only along some of the seams. The rest are plain black joints.
  float vein=smoothstep(.36,.62,F(p*1.9+vec2(3.7,1.3)))*(1.-.35*smoothstep(.9,1.5,away));
  vein=max(vein,smoothstep(1.,.25,length((q-vec2(0.,-.66))*vec2(1.15,1.9))));
  vein=max(max(vein,1.-shut),o);
  float g=hot*vein+(1.-shut)*.5;
  vec3 heat=mix(vec3(.9,.02,.09),vec3(1.,.4,.24),clamp(g-.6,0.,1.))*g*1.35+vec3(1.,.8,.7)*pow(clamp(g-.75,0.,1.),2.);
  heat=mix(heat,vec3(1.,.4,.09)*g,o);
  col+=heat*exp(-(e-gap)*mix(26.,15.,o))*on*(.3+.35*beat);
  // Lit slots in the shoulders and low on the ribs.
  vec2 a1=p-vec2(.8,.93), a2=p-vec2(.8,-.86); a1.x-=a1.y*.6; a2.x+=a2.y*.6;
  float slot=min(max(abs(a1.x)-.09,abs(a1.y)-.02),max(abs(a2.x)-.07,abs(a2.y)-.016));
  vec3 lamp=mix(vec3(1.,.13,.17),vec3(1.,.5,.16),o)*(.95+.5*beat);
  col=mix(col,lamp,(1.-smoothstep(-px,px,slot))*shut)+lamp*exp(-max(slot,0.)*24.)*.2*shut;
  // Forged: the seams stay open for the fire behind them.
  col=mix(mix(heat+vec3(.004,.002,.005),vec3(0.),o),col,on);
  gl_FragColor=vec4(col,mix(1.,on,o));
}`

export default function Plates({ forged = false, molten = false, className, host }: { forged?: boolean; molten?: boolean; className?: string; host?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const open = useRef(forged)
  open.current = forged
  useEffect(() => {
    const el = ref.current
    const made = setup(el, FRAG)
    if (!el || !made) return
    const { gl, at } = made
    const [r, m, t, k, o, f] = ['r', 'm', 't', 'k', 'o', 'f'].map(at)
    // The light follows the pointer, a little behind it.
    let mx = 0
    let my = 0
    const draw = (time: number, shut: number) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(el.clientWidth * dpr))
      const v = Math.max(1, Math.round(el.clientHeight * dpr))
      if (el.width !== w || el.height !== v) {
        el.width = w
        el.height = v
        gl.viewport(0, 0, w, v)
      }
      const s = host?.current?.style
      mx += (Number(s?.getPropertyValue('--px') || 0) - mx) * 0.12
      my += (Number(s?.getPropertyValue('--py') || 0) - my) * 0.12
      gl.uniform2f(r, w, v)
      gl.uniform2f(m, mx, my)
      gl.uniform1f(t, time)
      gl.uniform1f(k, shut)
      gl.uniform1f(o, open.current ? 1 : 0)
      gl.uniform1f(f, molten ? 1 : 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    let raf = 0
    let last = 0
    let from = 0
    const loop = (now: number) => {
      from ||= now
      if (now - last >= 32 || now - from < 1500) {
        last = now
        draw(3 + (now - from) / 1000, Math.min(1, (now - from) / 1300))
      }
      raf = requestAnimationFrame(loop)
    }
    if (still()) {
      draw(4, 1)
      const again = new ResizeObserver(() => draw(4, 1))
      again.observe(el)
      return () => again.disconnect()
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [host, molten])
  return <canvas ref={ref} className={className} aria-hidden="true" />
}

// On the leaderboard, only beside their own row.
export const PlateMark = () => (
  <svg className="apex-flame" width="14" height="14" viewBox="0 0 24 24" fill="#ff5a6e" role="img" aria-label="Chestplate holder">
    <path d="M2.5 5.2 8 2.5c.7 1.8 2.2 2.8 4 2.8s3.3-1 4-2.8l5.5 2.7-1.4 6.4-2.6.5.3 6.4L12 21.8l-5.8-3.3.3-6.4-2.6-.5Z" />
  </svg>
)
