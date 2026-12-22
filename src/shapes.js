import { EDGES, NODES, TABLE, TABLES } from './graph.js'

// Each builder returns { points: Float32Array(n*3), edges?: [[a,b],...] in world space }.
// Seeded so the layout is identical on every visit.
let s = 7
const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const range = (a, b) => a + rnd() * (b - a)

function onSphere(r) {
  const z = range(-1, 1), a = range(0, Math.PI * 2), k = Math.sqrt(1 - z * z)
  return [r * k * Math.cos(a), r * z, r * k * Math.sin(a)]
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

function fill(n, fn) {
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) out.set(fn(i), i * 3)
  return out
}

export function chaos(n) {
  return fill(n, () => {
    const p = onSphere(range(0.5, 4.6))
    return [p[0] * 1.25, p[1] * 0.8, p[2] * 0.8]
  })
}

// The tables from graph.js. Labels are page text; dots draw the header bars, row lines and values.
export function database(n) {
  // On a phone the words need the whole row, so the dots only draw the headers and lines.
  const wordsOnly = matchMedia('(max-width: 800px) and (orientation: portrait)').matches
  const ids = Object.keys(NODES), owners = new Float32Array(n), bars = []
  for (const t of TABLES) {
    const own = ids.indexOf(t.section), h = t.pitch
    const header = { own, x: t.x - 0.05, w: TABLE.width + 0.05, y: t.y, h: h * 0.72 }
    bars.push(header, header, header, header, header, header)
    t.rows.forEach((id, r) => {
      const y = t.y - (r + 1) * h, row = ids.indexOf(id)
      if (!wordsOnly) bars.push({ own: row, x: t.x + TABLE.text, w: range(0.35, 0.72), y, h: h * 0.3 })
      bars.push({ own: row, x: t.x - 0.05, w: TABLE.width + 0.05, y: y - h / 2, h: 0.008 })
    })
  }
  const points = fill(n, (i) => {
    const b = bars[i % bars.length]
    owners[i] = b.own
    return [b.x + rnd() * b.w, b.y + range(-0.5, 0.5) * b.h, range(-0.02, 0.02)]
  })
  // Rows that are linked in graph.json, drawn from table edge to table edge.
  const linked = EDGES.filter(([a, b, kind]) => kind === 'extra' && NODES[a].at[1] && NODES[b].at[1])
  const edges = linked.map(([a, b]) => {
    const p = NODES[a].at[1], q = NODES[b].at[1], right = TABLE.width
    if (p[0] === q[0]) return [[p[0] + right, p[1], 0], [q[0] + right, q[1], 0]]
    return p[0] < q[0] ? [[p[0] + right, p[1], 0], [q[0] - 0.05, q[1], 0]] : [[p[0] - 0.05, p[1], 0], [q[0] + right, q[1], 0]]
  })
  return { points, owners, edges, ends: linked.map(([a, b]) => [ids.indexOf(a), ids.indexOf(b)]) }
}

export function graph(n) {
  // owners: the node(s) each particle belongs to, so hovering a node can light up its links.
  const nodes = Object.values(NODES), ids = Object.keys(NODES), owners = new Float32Array(n * 2)
  const big = nodes.filter((d) => d.level < 2), small = nodes.filter((d) => d.level === 2)
  const lines = EDGES.map(([a, b, kind]) => ({ a, b, kind, ends: [NODES[a].pos, NODES[b].pos] }))
  // Section links carry more particles than item links; extra links stay as thin lines.
  const drawn = lines.flatMap((l) => (l.kind === 'section' ? [l, l, l] : l.kind === 'item' ? [l] : []))
  const points = fill(n, (i) => {
    const k = i % 20
    if (k < 15) {
      const group = k < 8 || !small.length ? big : small
      const d = group[Math.floor(rnd() * group.length)], own = ids.indexOf(d.id)
      owners.set([own, own], i * 2)
      return add(d.pos, onSphere([0.23, 0.18, 0.075][d.level]))
    }
    const l = drawn[Math.floor(rnd() * drawn.length)]
    owners.set([ids.indexOf(l.a), ids.indexOf(l.b)], i * 2)
    return add(mix(l.ends[0], l.ends[1], rnd()), onSphere(0.01))
  })
  return { points, owners, edges: lines.map((l) => l.ends), ends: lines.map((l) => [ids.indexOf(l.a), ids.indexOf(l.b)]) }
}

export function network(n) {
  const layers = [5, 8, 9, 7, 3].map((count, l) =>
    Array.from({ length: count }, (_, j) => {
      const a = (j / count) * Math.PI * 2 + l * 0.4
      const r = 0.45 + count * 0.13
      return [-2 + l, Math.sin(a) * r, Math.cos(a) * r * 0.75]
    }))
  const all = layers.flat()
  const edges = []
  for (let l = 0; l < 4; l++) layers[l].forEach((a, i) => layers[l + 1].forEach((b, j) => {
    // The modulo terms guarantee every node at least one link on each side.
    if (rnd() < 0.42 || j === i % layers[l + 1].length || i === j % layers[l].length) edges.push([a, b])
  }))
  const points = fill(n, (i) => {
    if (i % 5) return add(all[i % all.length], onSphere(0.095))
    const e = edges[Math.floor(rnd() * edges.length)]
    return mix(e[0], e[1], rnd())
  })
  return { points, edges }
}

export const cluster = (n, r) => fill(n, () => onSphere(r * Math.cbrt(rnd())))

export const BOUNDARY = 2.05
// Core + working parts, enclosed by a lattice boundary. Strays stay outside (handled in the shader).
export function system(n, strays) {
  const parts = Array.from({ length: 16 }, () => onSphere(range(0.95, 1.4)))
  const edges = parts.flatMap((p, i) => [[[0, 0, 0], p], [p, parts[(i + 5) % parts.length]]])
  const points = fill(n, (i) => {
    if (strays[i]) return onSphere(BOUNDARY + 0.06)
    const k = i % 10
    if (k < 2) return onSphere(0.42)
    if (k < 5) return add(parts[Math.floor(rnd() * parts.length)], onSphere(0.1))
    // Boundary: points snapped to meridians or parallels.
    let u = rnd() * Math.PI * 2, v = Math.acos(range(-1, 1))
    if (k % 2) u = Math.round((u / (Math.PI * 2)) * 16) / 16 * Math.PI * 2
    else v = Math.round((v / Math.PI) * 10) / 10 * Math.PI
    return [BOUNDARY * Math.sin(v) * Math.cos(u), BOUNDARY * Math.cos(v), BOUNDARY * Math.sin(v) * Math.sin(u)]
  })
  return { points, edges }
}
