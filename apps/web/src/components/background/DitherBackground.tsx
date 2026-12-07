import { useEffect,useRef } from 'react';

const VERTEX = `attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }`;
const FRAGMENT = `precision mediump float;
uniform vec2 u_resolution;
uniform vec2 u_pointer;
uniform float u_time;
uniform float u_dpr;
float bayer2(vec2 p) { p = mod(floor(p), 2.0); return mod(2.0 * p.x + 3.0 * p.y, 4.0); }
float bayer4(vec2 p) { return (4.0 * bayer2(p) + bayer2(floor(p / 2.0)) + .5) / 16.0; }
void main() {
  vec2 cell = floor(gl_FragCoord.xy / (2.5 * u_dpr));
  vec2 uv = (cell * 2.5 * u_dpr) / u_resolution;
  vec2 p = uv;
  vec2 delta = uv - u_pointer;
  float influence = exp(-dot(delta, delta) * 32.0);
  p += vec2(-delta.y, delta.x) * influence * .14;
  float flow = sin(p.x * 6.2 + p.y * 3.8 + u_time * .18) * .22;
  flow += cos(p.y * 9.0 - p.x * 3.0 + u_time * .13) * .14;
  float ridge = exp(-pow((p.y - .36 - sin(p.x * 4.8 + u_time * .08) * .22) * 4.0, 2.0));
  float value = clamp((flow + ridge * .7 + p.x * .22) * .95 + influence * .14, 0.0, .999);
  float scaled = value * 3.0;
  float tone = floor(scaled) + step(bayer4(cell), fract(scaled));
  vec3 color = vec3(.025,.035,.075);
  if (tone > .5) color = vec3(.04,.10,.28);
  if (tone > 1.5) color = vec3(.15,.27,.78);
  if (tone > 2.5) color = vec3(.78,.91,1.0);
  gl_FragColor = vec4(color, 1.0);
}`;

/** A single quad; no React state updates in the render loop. CSS remains if WebGL fails. */
export function DitherBackground({ page = false }: { page?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return;
    const shaders: WebGLShader[] = [];
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      shaders.push(shader);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) { shaders.forEach(s => gl.deleteShader(s)); if(program) gl.deleteProgram(program); return; }
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { shaders.forEach(s => gl.deleteShader(s)); gl.deleteProgram(program); return; }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const resolution = gl.getUniformLocation(program, 'u_resolution');
    const time = gl.getUniformLocation(program, 'u_time');
    const pointer = gl.getUniformLocation(program, 'u_pointer');
    const ratio = gl.getUniformLocation(program, 'u_dpr');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false, frame = 0, last = 0, elapsed = 0, lost = false;
    let pointerX = -2, pointerY = -2;
    const draw = () => {
      if (lost) return;
      gl.uniform2f(resolution, canvas.width, canvas.height);
      gl.uniform2f(pointer, pointerX, pointerY);
      gl.uniform1f(time, elapsed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.dataset.rendered = 'true';
    };
    const loop = (now: number) => {
      if (!visible || document.hidden || reduced.matches || lost) { frame = 0; return; }
      if (now - last >= 1000 / 30) {
        elapsed += Math.min((now - last) / 1000, .1);
        last = now; draw();
      }
      frame = requestAnimationFrame(loop);
    };
    const sync = () => {
      cancelAnimationFrame(frame); frame = 0;
      if (visible && !document.hidden && !lost) {
        draw();
        if (!reduced.matches) { last = performance.now(); frame = requestAnimationFrame(loop); }
      }
    };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform1f(ratio, dpr);
      if (visible) draw();
    };
    const move = (event: PointerEvent) => {
      if (!visible || reduced.matches || event.pointerType !== 'mouse') return;
      pointerX = event.clientX / window.innerWidth;
      pointerY = 1 - event.clientY / window.innerHeight;
    };
    const contextLost = (event: Event) => { event.preventDefault(); lost = true; cancelAnimationFrame(frame); canvas.dataset.rendered = 'false'; };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    const resizer = new ResizeObserver(resize);
    resize(); observer.observe(canvas); resizer.observe(canvas);
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    canvas.addEventListener('webglcontextlost', contextLost);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); resizer.disconnect();
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
      canvas.removeEventListener('webglcontextlost', contextLost);
      gl.deleteBuffer(buffer); gl.deleteProgram(program); shaders.forEach(s => gl.deleteShader(s));
    };
  }, []);
  return <div className={`dither-background ${page ? 'dither-page' : ''}`} aria-hidden="true"><canvas ref={ref} /><div className="dither-scrim" /></div>;
}
