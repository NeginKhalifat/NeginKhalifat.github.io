import {
  BufferAttribute, BufferGeometry, Color, Group, LineSegments, PerspectiveCamera,
  Points, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three'
import { isLinked, NODES, TABLE, TABLES } from './graph.js'
import { BOUNDARY, chaos, cluster, database, graph, network, system } from './shapes.js'

const INK = new Color('#13294b'), SAFE = new Color('#007a4d'), CAUTION = new Color('#e8a200')
const DUST = new Color('#7d90a6') // loose dots, before the facts are sorted

// Same condition as the stacked layout in style.css.
const stacked = matchMedia('(max-width: 800px) and (orientation: portrait)')
// A request comes in from START and meets the boundary at HIT.
const START = new Vector3(2.9, 1.5, 1.4), HIT = START.clone().setLength(BOUNDARY), AWAY = new Vector3(2.6, 2.9, 1.2)
const CENTRE = new Vector3()
// Half width and half height of each picture, used to fit it into the free space on a phone.
const FIT = [[2.1, 1.7], [2.22, 1.85], [2.25, 2.1], [2.25, 1.65], [2.25, 2.2]], FIT_FOCUS = [1.35, 1.1]
const COPIES = document.querySelectorAll('.copy').length

// Fade whatever passes behind a text block. uCopy holds each block as centre.xy, half-size.xy.
const mask = /* glsl */ `
  uniform vec4 uCopy[${COPIES}];
  uniform float uShown[${COPIES}];
  float keepClear(vec4 clip) {
    vec2 p = clip.xy / clip.w;
    float open = 1.;
    for (int i = 0; i < ${COPIES}; i++) {
      vec2 d = abs(p - uCopy[i].xy) - uCopy[i].zw;
      open *= mix(1., smoothstep(-.02, i == 0 ? .22 : .08, max(d.x, d.y)), uShown[i]);
    }
    return mix(.06, 1., open);
  }`

// Shared by dots and lines. uLit: per graph node, 2 hovered, 1 linked to it, 0 neither.
// uWave: how far a question has travelled through the network, left to right.
const effects = /* glsl */ `
  uniform float uHover, uWave, uWaveOn, uLit[${Object.keys(NODES).length}];
  uniform vec3 uTint[${Object.keys(NODES).length}]; // each graph node's section color
  float wave(float x) { float d = (x - uWave) / .38; return exp(-d * d) * uWaveOn; }`

const pointVertex = /* glsl */ `${mask}
  attribute vec3 aP1, aP2, aP3, aP4;
  attribute float aSeed, aStray;
  attribute vec2 aOwner;
  attribute float aRow;
  uniform float uStage, uTime, uSize, uDist, uTouch;
${effects}
  uniform vec3 uImpact; uniform float uRipple, uRippleOn, uRippleBad, uGlow;
  uniform vec2 uPointer;
  uniform vec3 uInk, uSafe, uCaution, uDust;
  varying vec3 vColor;
  varying float vAlpha;
  // Each particle leaves at its own moment, so shapes assemble instead of cross-fading.
  float leg(float i) { return smoothstep(0.0, 1.0, clamp((uStage - i) * 1.6 - aSeed * 0.6, 0.0, 1.0)); }
  void main() {
    float a = leg(0.0), b = leg(1.0), c = leg(2.0), d = leg(3.0);
    vec3 drift = vec3(sin(uTime * .31 + aSeed * 40.), cos(uTime * .27 + aSeed * 71.), sin(uTime * .23 + aSeed * 97.));
    vec3 p4 = aP4;
    // Strays approach the boundary and bounce off it.
    if (aStray > .5) p4 += normalize(aP4) * abs(sin(uTime * (.35 + aSeed * .4) + aSeed * 60.)) * (.5 + aSeed * 1.1);
    vec3 p = mix(mix(mix(mix(position + drift * .22, aP1, a), aP2, b), aP3, c), p4, d);
    // A small swirl mid-flight.
    float air = 4. * (a * (1. - a) + b * (1. - b) + c * (1. - c) + d * (1. - d));
    p += drift * air * .3;

    // Yellow means one thing only: a request that has not passed the boundary yet.
    float unchecked = aStray * d;
    float onBoundary = smoothstep(1.98, 2.0, length(aP4)) * (1. - aStray) * d;
    // Loose facts are a quiet grey-blue. Sorting gives them their section's color, until the graph becomes a network.
    vec3 fact = mix(uDust, mix(uTint[int(aRow + .5)], uTint[int(aOwner.y + .5)], b), a);
    vColor = mix(mix(mix(fact, uInk, c), uSafe, onBoundary), uCaution, unchecked);

    // Hovering a node keeps it and its links bright, and quiets the rest of the graph.
    float la = uLit[int(aOwner.x + .5)], lb = uLit[int(aOwner.y + .5)];
    float isHub = 1. - step(.5, abs(aOwner.x - aOwner.y));
    float lit = mix(step(1.5, max(la, lb)), step(1.5, la), isHub);
    float shown = max(lit, isHub * step(.5, la));
    // In the tables, the same rule applies to rows.
    float row = uLit[int(aRow + .5)], inTables = a * (1. - b);
    lit = mix(lit, step(1.5, row), inTables);
    shown = mix(shown, step(.5, row), inTables);
    float hover = uHover * max(inTables, b * (1. - c));

    // A question crossing the network, a request meeting the boundary, the model answering.
    float inNetwork = c * (1. - d) * wave(p.x);
    float ringAt = (length(aP4 - uImpact) - uRipple) / .22;
    float ring = exp(-ringAt * ringAt) * uRippleOn * onBoundary;
    float core = step(length(aP4), .5) * d * uGlow;
    vColor = mix(vColor, uSafe, max(inNetwork, core));
    vColor = mix(vColor, mix(uSafe, uCaution, uRippleBad), ring);
    float excite = max(max(inNetwork, core * .5), ring * 1.6);

    vec4 mv = modelViewMatrix * vec4(p, 1.);
    // Particles move aside for the cursor, at whatever depth they sit.
    vec2 at = -mv.z * (uPointer + vec2(projectionMatrix[2][0], projectionMatrix[2][1])) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    vec2 away = mv.xy - at;
    float gap = length(away) / uDist;
    // Loose particles scatter widely; finished shapes only ripple, so they stay readable.
    float reach = mix(.15, .075, a);
    float push = uTouch * pow(max(0., 1. - gap / reach), 2.);
    mv.xy += away / max(length(away), .001) * push * uDist * reach * mix(.9, .5, a);
    mv.z += push * .5 * a;
    gl_Position = projectionMatrix * mv;
    vAlpha = clamp(1.5 - (-mv.z - uDist + 3.) * .24, .22, .95) * keepClear(gl_Position) * mix(1., mix(.18, 1., shown), hover);
    gl_PointSize = uSize * (.65 + fract(aSeed * 13.) * .8 + unchecked * .7 + push * .6 + lit * hover * .3 + excite) / -mv.z;
  }`
const pointFragment = /* glsl */ `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - .5);
    gl_FragColor = vec4(vColor, vAlpha * (1. - smoothstep(.38, .5, r)));
    #include <colorspace_fragment>
  }`
const lineVertex = /* glsl */ `${mask}${effects}
  attribute vec2 aEnds; varying float vBright;
  attribute float aT, aPhase; varying float vT, vPhase, vClear;
  uniform vec3 uSafe; varying vec3 vTint;
  void main() { vTint = aEnds.y < 0. ? uSafe : uTint[int(aEnds.y + .5)]; vT = aT; vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); vClear = keepClear(gl_Position);
    float lit = aEnds.x < 0. ? 0. : step(1.5, max(uLit[int(aEnds.x + .5)], uLit[int(aEnds.y + .5)])) * uHover;
    vBright = max(lit, wave(position.x)); }`
const lineFragment = /* glsl */ `
  uniform vec3 uColor; varying vec3 vTint; uniform float uOpacity, uTime, uPulse; varying float vT, vPhase, vClear, vBright;
  void main() {
    float d = abs(fract(uTime * .22 + vPhase) * 1.4 - .2 - vT);
    float alpha = max(.2 + uPulse * .8 * (1. - smoothstep(0., .12, d)), vBright);
    gl_FragColor = vec4(mix(uColor, vTint, vBright), vClear * uOpacity * alpha);
    #include <colorspace_fragment>
  }`

// The visitor's request in the last picture: a small cluster that flies at the boundary.
const requestVertex = /* glsl */ `
  uniform float uSize, uShow; uniform vec3 uColor; varying vec3 vColor; varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * 1.5 / -mv.z; vColor = uColor; vAlpha = uShow;
  }`

function makeLines({ edges, ends }, pulse, shared) {
  const pos = [], t = [], phase = [], own = []
  edges.forEach(([a, b], i) => { pos.push(...a, ...b); t.push(0, 1); const p = (i * 0.618) % 1; phase.push(p, p); const e = ends?.[i] || [-1, -1]; own.push(...e, ...e) })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aT', new BufferAttribute(new Float32Array(t), 1))
  g.setAttribute('aEnds', new BufferAttribute(new Float32Array(own), 2))
  g.setAttribute('aPhase', new BufferAttribute(new Float32Array(phase), 1))
  const m = new ShaderMaterial({
    vertexShader: lineVertex, fragmentShader: lineFragment, transparent: true, depthWrite: false,
    uniforms: { ...shared, uColor: { value: INK }, uSafe: { value: SAFE }, uOpacity: { value: 0 }, uTime: { value: 0 }, uPulse: { value: pulse } },
  })
  return new LineSegments(g, m)
}

/**
 * getStage(): the shape to form, 0..4. getCopyRects(): { rect, shown } per text block, to stay clear of.
 * getBand(): { top, bottom } of the free space above the text on a phone. isHidden(): skip drawing.
 * onFrame(project, stage, hovered): after each render. onPick(id | null): a click on the canvas.
 */
export function createScene(canvas, { getStage, getCopyRects, getBand, isHidden, onFrame, onPick, reducedMotion }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new Scene(), world = new Group()
  const camera = new PerspectiveCamera(40, 1, 0.1, 50)
  scene.add(world)

  const ids = Object.keys(NODES)
  const n = innerWidth < 800 ? 5000 : 10000
  const seed = new Float32Array(n), stray = new Float32Array(n)
  for (let i = 0; i < n; i++) { seed[i] = (i * 0.61803398875) % 1; stray[i] = i % 67 === 0 ? 1 : 0 }
  const shared = { uCopy: { value: Array.from({ length: COPIES }, () => new Vector4(9, 9, 0, 0)) }, uShown: { value: Array(COPIES).fill(0) }, uHover: { value: 0 }, uLit: { value: ids.map(() => 0) }, uTint: { value: ids.map((id) => new Color(NODES[id].color)) }, uWave: { value: -9 }, uWaveOn: { value: 0 } }
  const g1 = database(n), g2 = graph(n), g3 = network(n), g4 = system(n, stray)
  const geo = new BufferGeometry()
  const sets = { position: chaos(n), aP1: g1.points, aP2: g2.points, aP3: g3.points, aP4: g4.points }
  for (const k in sets) geo.setAttribute(k, new BufferAttribute(sets[k], 3))
  geo.setAttribute('aSeed', new BufferAttribute(seed, 1))
  geo.setAttribute('aStray', new BufferAttribute(stray, 1))
  geo.setAttribute('aRow', new BufferAttribute(g1.owners, 1))
  geo.setAttribute('aOwner', new BufferAttribute(g2.owners, 2))
  const mat = new ShaderMaterial({
    vertexShader: pointVertex, fragmentShader: pointFragment, transparent: true, depthWrite: false,
    uniforms: { ...shared, uPointer: { value: new Vector2(9, 9) }, uTouch: { value: 0 }, uImpact: { value: HIT }, uRipple: { value: 0 }, uRippleOn: { value: 0 }, uRippleBad: { value: 0 }, uGlow: { value: 0 }, uDist: { value: 8 }, uStage: { value: 0 }, uTime: { value: 0 }, uSize: { value: 1 }, uInk: { value: INK }, uSafe: { value: SAFE }, uCaution: { value: CAUTION }, uDust: { value: DUST } },
  })
  const points = new Points(geo, mat)
  points.frustumCulled = false
  const lines = [g1, g2, g3, g4].map((g, i) => [i + 1, makeLines(g, 1, shared)])
  const cloud = new BufferGeometry()
  cloud.setAttribute('position', new BufferAttribute(cluster(110, 0.12), 3))
  const request = new Points(cloud, new ShaderMaterial({
    vertexShader: requestVertex, fragmentShader: pointFragment, transparent: true, depthWrite: false,
    uniforms: { uSize: { value: 1 }, uShow: { value: 0 }, uColor: { value: CAUTION.clone() } },
  }))
  request.visible = false
  world.add(points, request, ...lines.map((l) => l[1]))

  let w = 1, h = 1, distance = 8, dist = 0, started = false
  function resize() {
    // clientWidth excludes the scrollbar, matching the fixed-position labels.
    // A zero size (hidden or not laid out yet) would turn the camera maths into NaN for good.
    if (!canvas.clientWidth || !canvas.clientHeight) return
    w = canvas.clientWidth; h = canvas.clientHeight
    const narrow = stacked.matches
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // Move the subject off-centre to leave room for the copy.
    if (!narrow) camera.setViewOffset(w, h, -w * 0.21, 0, w, h)
    camera.updateProjectionMatrix()
    distance = Math.max(8, 13.5 / camera.aspect)
    mat.uniforms.uSize.value = h * renderer.getPixelRatio() * (narrow ? 0.034 : 0.031)
    // Resizing clears the canvas; redraw now so it does not flash.
    if (started) renderer.render(scene, camera)
  }
  new ResizeObserver(resize).observe(canvas)
  resize()

  const u = mat.uniforms
  const pointer = { x: 0, y: 0, px: -999, py: -999, over: false, canvas: false }
  const drag = { on: false, moved: 0, x: 0, y: 0, yaw: 0, pitch: 0, vy: 0, vp: 0, at: 0 }

  function track(e) {
    if (!started) return // no canvas size yet, so positions would be meaningless
    pointer.px = e.clientX; pointer.py = e.clientY
    pointer.over = true
    pointer.canvas = e.target === canvas
    u.uPointer.value.set((e.clientX / w) * 2 - 1, 1 - (e.clientY / h) * 2)
    if (e.pointerType === 'mouse') { pointer.x = e.clientX / w - 0.5; pointer.y = e.clientY / h - 0.5 }
  }
  addEventListener('pointermove', (e) => {
    track(e)
    if (!drag.on) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    drag.x = e.clientX; drag.y = e.clientY
    drag.moved += Math.abs(dx) + Math.abs(dy)
    drag.at = e.timeStamp
    drag.vy = dx * 0.006
    drag.vp = dy * 0.004
    drag.yaw += drag.vy
    drag.pitch = Math.max(-0.8, Math.min(0.8, drag.pitch + drag.vp))
  })
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return
    track(e)
    canvas.setPointerCapture(e.pointerId)
    Object.assign(drag, { on: true, moved: 0, x: e.clientX, y: e.clientY, vy: 0, vp: 0 })
  })
  canvas.addEventListener('pointerup', (e) => {
    if (drag.on && drag.moved < 6) onPick(nodeAt(e.clientX, e.clientY))
    release(e)
  })
  canvas.addEventListener('pointercancel', release) // the browser took over to scroll
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') pointer.over = false })
  document.documentElement.addEventListener('pointerleave', () => { pointer.over = false })
  function release(e) {
    drag.on = false
    if (e.timeStamp - drag.at > 80) drag.vy = drag.vp = 0 // held still before letting go: no coasting
    if (e.pointerType !== 'mouse') pointer.over = false
  }

  function rowAt(x, y) {
    for (const t of TABLES) for (const id of [t.section, ...t.rows]) {
      const [cx, cy] = NODES[id].at[1]
      const [left, top] = project([cx - 0.05, cy + t.pitch / 2, 0]), [right, bottom] = project([cx + TABLE.width, cy - t.pitch / 2, 0])
      if (x > left && x < right && y > top && y < bottom) return id
    }
    return null
  }

  function nodeAt(x, y) {
    const step = Math.round(stage)
    if (step > 2 || Math.abs(stage - step) > 0.12) return null
    if (step === 1) return rowAt(x, y)
    let best = null, least = 1
    for (const id of ids) {
      if (!step && NODES[id].level < 2) continue
      const [nx, ny] = project(NODES[id].at[step])
      const d = Math.hypot(nx - x, ny - y) / (!step ? 36 : NODES[id].level === 2 ? 24 : 44)
      if (d < least) { least = d; best = id }
    }
    return best
  }

  let focus = null, labelHover = null, stage = getStage(), last = performance.now(), time = 0
  let bandY = null // on a phone: where the middle of the picture sits, in pixels from the top
  const look = new Vector3(), lookTo = new Vector3(), v = new Vector3()
  const project = (p) => {
    v.set(...p).applyMatrix4(world.matrixWorld).project(camera)
    return [(v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h]
  }

  // Plays one question or request, then tells the page so it can show the answer.
  let act = null
  function ask(kind) {
    act?.done()
    if (reducedMotion) return Promise.resolve()
    return new Promise((resolve) => { act = { kind, t: 0, done: resolve, answered: false } })
  }
  function play(dt) {
    const r = request.material.uniforms
    shared.uWaveOn.value = act?.kind === 'signal' ? 1 : 0
    u.uGlow.value *= Math.exp(-dt * 1.2)
    u.uRippleOn.value *= Math.exp(-dt * 1.6)
    u.uRipple.value += dt * 1.9
    request.visible = !!act && act.kind !== 'signal'
    if (act && Math.abs(stage - (act.kind === 'signal' ? 3 : 4)) > 0.4) { act.done(); act = null; request.visible = false } // scrolled away
    if (!act) return
    const before = act.t
    act.t += dt
    const answer = () => { if (!act.answered) { act.answered = true; act.done() } }
    if (act.kind === 'signal') {
      shared.uWave.value = -2.7 + act.t * 3.4
      if (act.t > 1.45) answer()
      if (act.t > 1.7) act = null
      return
    }
    const reach = 0.9, blocked = act.kind === 'block'
    r.uSize.value = u.uSize.value
    r.uShow.value = Math.min(1, act.t * 5) * (blocked ? 1 - Math.max(0, act.t - 1.3) / 0.6 : 1)
    if (act.t < reach) request.position.lerpVectors(START, HIT, act.t / reach)
    else if (blocked) request.position.lerpVectors(HIT, AWAY, 1 - (1 - Math.min(1, act.t - reach)) ** 2)
    else request.position.lerpVectors(HIT, CENTRE, Math.min(1, (act.t - reach) / 0.9))
    if (before < reach && act.t >= reach) {
      u.uRipple.value = 0
      u.uRippleOn.value = 1
      u.uRippleBad.value = blocked ? 1 : 0
      r.uColor.value.copy(blocked ? CAUTION : SAFE)
      if (blocked) answer()
    }
    if (before === 0) r.uColor.value.copy(CAUTION)
    if (!blocked && act.t > reach + 0.9) { u.uGlow.value = 1; answer(); act = null } else if (blocked && act.t > 1.9) act = null
  }

  renderer.setAnimationLoop((now) => {
    if (w === 1) return
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now
    if (!reducedMotion) time += dt
    const ease = (rate) => (reducedMotion ? 1 : 1 - Math.exp(-dt * rate))
    const target = getStage()
    stage += (target - stage) * ease(5)
    if (!drag.on) {
      // Coast after a flick, then turn back to face front once the next shape starts forming.
      const settle = Math.abs(target - stage) > 0.05 ? 1 - ease(4) : 1
      const coast = reducedMotion ? 0 : Math.exp(-dt * 3)
      drag.yaw = (drag.yaw + (drag.vy *= coast) * dt * 60) * settle
      drag.pitch = Math.max(-0.8, Math.min(0.8, drag.pitch + (drag.vp *= coast) * dt * 60)) * settle
    }
    mat.uniforms.uStage.value = stage
    mat.uniforms.uTime.value = time
    for (const [at, line] of lines) {
      const o = Math.max(0, 1 - Math.abs(stage - at) * 2.5)
      line.visible = o > 0
      line.material.uniforms.uOpacity.value = o
      line.material.uniforms.uTime.value = time
    }
    // Tables face the visitor so their text reads straight; everything else sits at an angle.
    const flat = Math.max(0, 1 - Math.abs(stage - 1))
    const sway = Math.sin(time * 0.25) * 0.16 * (1 - flat * 0.8)
    world.rotation.y += (-0.35 + flat * 0.3 + sway + pointer.x * 0.25 * (1 - flat * 0.7) + drag.yaw - world.rotation.y) * ease(drag.on ? 18 : 5)
    world.rotation.x += (0.16 - flat * 0.14 + pointer.y * 0.15 * (1 - flat * 0.7) + drag.pitch - world.rotation.x) * ease(drag.on ? 18 : 5)
    world.updateMatrixWorld()

    if (focus) lookTo.set(...NODES[focus].view).applyMatrix4(world.matrixWorld)
    else lookTo.set(0, 0, 0)
    look.lerp(lookTo, ease(3))
    let wanted = focus ? distance * 0.5 : distance
    if (stacked.matches) {
      // Phones: fit the picture between the header and the text, so they never overlap.
      const { top, bottom } = getBand(), [halfW, halfH] = focus ? FIT_FOCUS : FIT[target]
      const scale = Math.min(w / (2 * halfW), Math.max(60, bottom - top) / (2 * halfH)) // pixels per unit
      wanted = h / (2 * Math.tan((camera.fov * Math.PI) / 360) * scale)
      const middle = (top + bottom) / 2
      bandY = bandY === null ? middle : bandY + (middle - bandY) * ease(5)
      camera.setViewOffset(w, h, 0, h / 2 - bandY, w, h)
    }
    dist ||= wanted
    dist += (wanted - dist) * ease(stacked.matches ? 5 : 3)
    u.uDist.value = dist
    camera.position.set(look.x, look.y, look.z + dist)
    camera.lookAt(look)
    camera.updateMatrixWorld()

    getCopyRects().forEach(({ rect: r, shown }, i) => {
      shared.uCopy.value[i].set((r.left + r.right) / w - 1, 1 - (r.top + r.bottom) / h, r.width / w, r.height / h)
      shared.uShown.value[i] += ((shown ? 1 : 0) - shared.uShown.value[i]) * ease(8)
    })
    const hovered = labelHover || (pointer.over && pointer.canvas && !drag.on ? nodeAt(pointer.px, pointer.py) : null)
    const lit = hovered || focus
    if (lit) ids.forEach((id, i) => {
      u.uLit.value[i] = id === lit ? 2 : isLinked(id, lit) || (focus && NODES[focus].section && NODES[id].section === NODES[focus].section) ? 1 : 0
    })
    u.uHover.value += ((lit ? 1 : 0) - u.uHover.value) * ease(8)
    // Reduced motion keeps dragging and hover, which the visitor controls, but not the scatter.
    u.uTouch.value += ((pointer.over && !lit && flat < 0.5 && !reducedMotion ? 1 : 0) - u.uTouch.value) * ease(6)
    canvas.style.cursor = drag.on ? 'grabbing' : hovered ? 'pointer' : 'grab'

    play(dt)
    if (!isHidden()) renderer.render(scene, camera)
    started = true
    onFrame(project, stage, hovered)
  })

  return {
    ask,
    requestAt: () => (act && act.kind !== 'signal' ? request.position.toArray() : null),
    focus: (id) => { focus = id }, hover: (id) => { labelHover = id },
  }
}
