// Turns graph.json (the content) into nodes with 3D positions. Nothing here needs editing
// when the content changes: positions follow from the number of sections and items.
import data from '../graph.json'

const polar = (angle, r) => [Math.cos(angle) * r, Math.sin(angle) * r]
const RAD = Math.PI / 180

/** id -> { ...content, pos, level: 0 me | 1 section | 2 item, section: id | null, view: camera target } */
export const NODES = {}
/** [id, id, kind] where kind is 'section', 'item' or 'extra'. */
export const EDGES = []

function addNode(entry, extra) {
  if (NODES[entry.id]) throw new Error(`graph.json: the id "${entry.id}" is used twice`)
  NODES[entry.id] = { ...entry, ...extra }
}

addNode(data.me, { pos: [0, 0, 0], level: 0, section: null, view: [0, 0, 0] })
data.sections.forEach((section, i) => {
  const out = (120 - (i * 360) / data.sections.length) * RAD
  const [cos, sin] = polar(out, 1)
  const pos = [cos * 1.5, sin * 1.2, i % 2 ? -0.3 : 0.3]
  const view = [pos[0] + cos * 0.3, pos[1] + sin * 0.3, pos[2]]
  addNode(section, { pos, level: 1, section: section.id, view })
  EDGES.push([data.me.id, section.id, 'section'])

  // Items fan out on the far side of their section, at alternating distances so labels stagger.
  const items = section.items || []
  const step = Math.min(50, 230 / Math.max(1, items.length - 1)) * RAD
  items.forEach((item, j) => {
    const [x, y] = polar(out + ((items.length - 1) / 2 - j) * step, j % 2 ? 0.78 : 0.6)
    addNode(item, { pos: [pos[0] + x, pos[1] + y, pos[2] + (j % 2 ? 0.15 : -0.1)], level: 2, section: section.id, view })
    EDGES.push([section.id, item.id, 'item'])
  })
})
for (const [a, b] of data.links || []) {
  if (NODES[a] && NODES[b]) EDGES.push([a, b, 'extra'])
  else console.warn(`graph.json: skipped the link ${a} - ${b}, because one of those ids does not exist`)
}

// The same facts appear in the first three pictures. at[0]: loose among the dots, at[1]: a table
// row (or a table's header, for a section), at[2]: its place in the graph.
const facts = Object.values(NODES)
// Every point takes its section's color.
for (const node of facts) node.color = NODES[node.section]?.color || '#13294b'
facts.forEach((node, i) => {
  const r = Math.sqrt((i + 0.5) / facts.length), a = i * 2.4 // evenly scattered, in no order
  node.at = [[Math.cos(a) * r * 1.9, Math.sin(a) * r * 1.65, Math.sin(i * 5) * 0.5], null, node.pos]
})

export const TABLE = { width: 1.95, text: 1.18 }
/** One entry per table: { section, x, y, pitch, rows } for the first four sections. */
export const TABLES = []
const chosen = data.sections.slice(0, 4)
const columns = [chosen.filter((_, i) => i < 2), chosen.filter((_, i) => i >= 2)]
const lengthOf = (column) => column.reduce((sum, s) => sum + s.items.length + 2, -1)
const pitch = Math.min(0.3, 3.5 / Math.max(...columns.map(lengthOf)))
columns.forEach((column, c) => {
  const x = c ? 0.15 : -2.1
  let y = (lengthOf(column) / 2 - 0.5) * pitch
  for (const s of column) {
    TABLES.push({ section: s.id, x, y, pitch, rows: s.items.map((item) => item.id) })
    ;[s, ...s.items].forEach((entry) => { NODES[entry.id].at[1] = [x, y, 0]; y -= pitch })
    y -= pitch
  }
})

const linked = new Set(EDGES.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))
export const isLinked = (a, b) => linked.has(`${a}|${b}`)
