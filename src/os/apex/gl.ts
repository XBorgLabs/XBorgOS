// What the fire and the burning name share: the noise, and one triangle that
// fills the canvas.

export const NOISE = `precision highp float;
float H(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float N(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(H(i),H(i+vec2(1,0)),f.x),mix(H(i+vec2(0,1)),H(i+1.),f.x),f.y);}
float F(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*N(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
`

// Null when the graphics card will not play.
export function setup(el: HTMLCanvasElement | null, frag: string) {
  const gl = el?.getContext('webgl', { premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const prog = gl.createProgram()!
  gl.attachShader(prog, make(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}'))
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, NOISE + frag))
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  return { gl, at: (name: string) => gl.getUniformLocation(prog, name) }
}

export const still = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
