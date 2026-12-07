import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, EdgesGeometry, Line,
  LineBasicMaterial, LineSegments, NormalBlending, PerspectiveCamera,
  Points, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three';
import { fitCapGateCamera, OVERFLOW_SPREAD, OVERFLOW_TRAVEL, positionCamera } from './capGateFraming';

interface CapGateElements {
  canvas: HTMLCanvasElement;
  slot: HTMLElement;
  labels: HTMLElement[];
  score: HTMLElement;
  readiness: HTMLElement;
  explanation: HTMLElement;
  phase: HTMLElement;
  load: HTMLElement;
}
export interface CapGateController { setPaused: (paused: boolean) => void; dispose: () => void }

const PARTICLE_VERTEX = `
  attribute vec4 aSeed;
  attribute vec2 aLane;
  uniform float uTime, uLoad, uScale;
  uniform vec3 uRequest, uAccent, uOverflow;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float streamLength = 18.0;
    float speed = (.8 + aSeed.y * .5) * (1.0 + uLoad * 1.4);
    float x = mod(aSeed.x * streamLength + uTime * speed * 2.0, streamLength) - 9.0;
    float enabled = step(aSeed.z, .07 + uLoad * .93);
    float allowed = 1.0 - smoothstep(.35, 1.0, uLoad) * .42;
    float rejected = step(allowed, aSeed.w) * enabled;
    vec3 p = vec3(x, aLane);
    vec3 color = mix(uRequest, uAccent, exp(-x*x*6.0));
    float alpha = enabled;
    if (rejected > .5 && x > -.15) {
      vec2 direction = normalize(vec2(sin(aSeed.w * 91.0), cos(aSeed.w * 57.0)));
      p.yz += direction * max(x, 0.0) * mix(.2, ${OVERFLOW_SPREAD}, aSeed.y);
      p.x = x * .35;
      color = uOverflow;
      alpha *= 1.0 - smoothstep(0.0, ${OVERFLOW_TRAVEL}, x);
    }
    alpha *= smoothstep(-9.0, -8.0, x) * (1.0 - smoothstep(7.0, 8.4, x));
    vColor = color;
    vAlpha = alpha;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp((.9 + aSeed.y * .8) * uScale / -view.z, 1.0, 3.0);
    gl_Position = projectionMatrix * view;
  }
`;
const PARTICLE_FRAGMENT = `
  varying vec3 vColor;
  varying float vAlpha;
  float bayer2(vec2 p) { p = mod(floor(p), 2.0); return mod(2.0*p.x + 3.0*p.y, 4.0); }
  void main() {
    float threshold = (4.0*bayer2(gl_FragCoord.xy) + bayer2(floor(gl_FragCoord.xy/2.0)) + .5)/16.0;
    if (vAlpha < threshold) discard;
    gl_FragColor = vec4(vColor, .9);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCapGateRenderer(elements: CapGateElements): CapGateController {
  const { canvas, slot, labels, score, readiness, explanation, phase, load } = elements;
  const hero = canvas.closest<HTMLElement>('.home-hero')!;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, .1, 2048);
  const geometry = new BufferGeometry();
  const count = 9000;
  const seeds = new Float32Array(count * 4);
  const lanes = new Float32Array(count * 2);
  let randomState = 6203;
  const random = () => { randomState = Math.imul(randomState, 1664525) + 1013904223 | 0; return (randomState >>> 0) / 4294967296; };
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 4; j++) seeds[i * 4 + j] = random();
    let y: number, z: number;
    do { y = Math.round((random() * 2 - 1) * 1.9 / .32) * .32; z = Math.round((random() * 2 - 1) * 1.9 / .32) * .32; } while (y*y + z*z > 3.4);
    lanes[i * 2] = y; lanes[i * 2 + 1] = z;
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 4));
  geometry.setAttribute('aLane', new BufferAttribute(lanes, 2));
  const particlesMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { uTime: { value: 0 }, uLoad: { value: 0 }, uScale: { value: 100 }, uRequest: { value: new Color() }, uAccent: { value: new Color() }, uOverflow: { value: new Color() } },
    vertexShader: PARTICLE_VERTEX, fragmentShader: PARTICLE_FRAGMENT,
  });
  const particles = new Points(geometry, particlesMaterial);
  particles.frustumCulled = false;
  scene.add(particles);

  const accentMaterial = new LineBasicMaterial({ transparent: true, opacity: .95, depthTest: false });
  const tickMaterial = new LineBasicMaterial({ transparent: true, opacity: .6, depthTest: false });
  const targetMaterial = new LineBasicMaterial({ transparent: true, opacity: .8, depthTest: false });
  const ring: Vector3[] = [], ticks: Vector3[] = [];
  for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2; ring.push(new Vector3(0, Math.cos(a)*2.2, Math.sin(a)*2.2)); }
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2, radius = i % 5 ? 2.36 : 2.55;
    ticks.push(new Vector3(0, Math.cos(a)*2.2, Math.sin(a)*2.2), new Vector3(0, Math.cos(a)*radius, Math.sin(a)*radius));
  }
  const ringGeometry = new BufferGeometry().setFromPoints(ring);
  const tickGeometry = new BufferGeometry().setFromPoints(ticks);
  const gate = new Line(ringGeometry, accentMaterial), gateTicks = new LineSegments(tickGeometry, tickMaterial);
  gate.renderOrder = gateTicks.renderOrder = 2;
  scene.add(gate, gateTicks);
  const boxGeometry = new BoxGeometry(1.9, 1.9, 1.9), innerBoxGeometry = new BoxGeometry(1.1, 1.1, 1.1);
  const edges = new EdgesGeometry(boxGeometry), innerEdges = new EdgesGeometry(innerBoxGeometry);
  boxGeometry.dispose(); innerBoxGeometry.dispose();
  const target = new LineSegments(edges, targetMaterial), core = new LineSegments(innerEdges, tickMaterial);
  target.position.x = core.position.x = 7.3;
  target.renderOrder = core.renderOrder = 2;
  scene.add(target, core);

  const anchors = [new Vector3(-6.5, 2.8, 0), new Vector3(0, 3.3, 0), new Vector3(7.3, 2.6, 0), new Vector3(0, -3.3, 0)];
  const projected = new Vector3();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let width = 1, height = 1, distance = 32;
  let windowX = 0, windowY = 0, windowWidth = 1, windowHeight = 1;
  let time = 0, last = 0, frame = 0, lastUi = -1;
  let visible = false, paused = false, lost = false, disposed = false;
  const draw = () => {
    const level = reduced.matches ? .12 : .5 - .5 * Math.cos(time * Math.PI * 2 / 18);
    particlesMaterial.uniforms.uTime.value = reduced.matches ? 2 : time;
    particlesMaterial.uniforms.uLoad.value = level;
    positionCamera(camera, distance, .78 + level * .12);
    target.rotation.x = time * .18; core.rotation.y = time * -.22;
    renderer.render(scene, camera);
    canvas.dataset.rendered = 'true';
    anchors.forEach((anchor, i) => {
      projected.copy(anchor).project(camera);
      const labelRail = windowWidth < 600;
      const x = labelRail ? windowX + windowWidth * (i % 2 ? .75 : .25) : (projected.x + 1) * width / 2;
      const y = labelRail ? windowY + (i < 2 ? 24 : windowHeight - 24) : (1 - projected.y) * height / 2;
      labels[i].style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    });
    if (time - lastUi < .16 && lastUi !== -1) return;
    lastUi = time;
    const error = .2 + 16 * Math.pow(Math.max(0, level - .55), 1.3);
    const capped = error > 5;
    const value = Math.min(capped ? 49 : 100, Math.round(98 - 40 * Math.pow(level, 1.4) - 3 * level));
    const [label, tone] = value >= 90 ? ['Ready', 'ok'] : value >= 75 ? ['Conditionally ready', 'warn'] : value >= 50 ? ['Needs investigation', 'investigate'] : ['Not ready', 'bad'];
    score.textContent = String(value);
    readiness.textContent = label; readiness.style.color = `var(--${tone})`;
    explanation.textContent = capped ? 'Error rate above 5% → score capped at 49.' : level < .3 ? 'Light load. Requests pass through the gate.' : 'Load increases. The gate enforces the limit.';
    phase.textContent = capped ? 'OVER CAP' : level < .3 ? 'LIGHT LOAD' : 'RAMPING LOAD';
    load.style.transform = `scaleX(${level})`;
    labels[0].querySelector('b')!.textContent = `${Math.round(300 + level * 4700).toLocaleString('en-US')}/s`;
    labels[1].querySelector('b')!.textContent = `${Math.round(80 + 420 * level * level * level)} ms`;
    labels[2].querySelector('b')!.textContent = `${error.toFixed(1)}%`;
  };
  const loop = (now: number) => {
    if (disposed || lost || !visible || document.hidden || paused || reduced.matches) { frame = 0; return; }
    if (now - last >= 1000 / 30) {
      time += Math.min((now - last) / 1000, .1); last = now; draw();
    }
    frame = requestAnimationFrame(loop);
  };
  const sync = () => {
    cancelAnimationFrame(frame); frame = 0;
    if (!disposed && !lost && visible && !document.hidden) {
      lastUi = -1; draw();
      if (!paused && !reduced.matches) { last = performance.now(); frame = requestAnimationFrame(loop); }
    }
  };
  const resize = () => {
    if (disposed || lost) return;
    const heroRect = hero.getBoundingClientRect(), slotRect = slot.getBoundingClientRect();
    width = Math.max(1, heroRect.width); height = Math.max(1, heroRect.height);
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr); renderer.setSize(width, height, false);
    geometry.setDrawRange(0, width < 760 ? 4500 : count);
    particlesMaterial.uniforms.uScale.value = height * dpr * .08;
    windowX = slotRect.left - heroRect.left; windowY = slotRect.top - heroRect.top;
    windowWidth = slotRect.width; windowHeight = slotRect.height;
    distance = fitCapGateCamera(camera, width, height, { x: windowX, y: windowY, width: windowWidth, height: windowHeight });
    sync();
  };
  const theme = () => {
    const light = document.documentElement.dataset.theme === 'light';
    const accent = new Color(light ? '#007c94' : '#22d3ee');
    particlesMaterial.uniforms.uRequest.value.set(light ? '#314e67' : '#dbeafe');
    particlesMaterial.uniforms.uAccent.value.copy(accent);
    particlesMaterial.uniforms.uOverflow.value.set(light ? '#52647b' : '#95a8c8');
    accentMaterial.color.copy(accent); tickMaterial.color.copy(accent);
    targetMaterial.color.set(light ? '#314e67' : '#dbeafe');
    sync();
  };
  const contextLost = (event: Event) => { event.preventDefault(); lost = true; canvas.dataset.rendered = 'false'; cancelAnimationFrame(frame); };
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  const resizer = new ResizeObserver(resize);
  const themes = new MutationObserver(theme);
  resize(); theme();
  intersection.observe(hero); resizer.observe(hero); resizer.observe(slot);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.fonts.ready.then(() => { if (!disposed) resize(); });
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', contextLost);
  return {
    setPaused: value => { paused = value; sync(); },
    dispose: () => {
      disposed = true; cancelAnimationFrame(frame);
      intersection.disconnect(); resizer.disconnect(); themes.disconnect();
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      canvas.removeEventListener('webglcontextlost', contextLost);
      [geometry, ringGeometry, tickGeometry, edges, innerEdges].forEach(item => item.dispose());
      [particlesMaterial, accentMaterial, tickMaterial, targetMaterial].forEach(item => item.dispose());
      renderer.dispose(); canvas.dataset.rendered = 'false';
    },
  };
}
