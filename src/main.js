import { createScene } from './scene.js'
import { EDGES, NODES, TABLE, TABLES } from './graph.js'
import { answer } from './ask.js'
import { BOUNDARY } from './shapes.js'

const $ = (q) => document.querySelector(q)
const stages = [...document.querySelectorAll('.stage')]
const copies = [...document.querySelectorAll('.copy')]
const storyCopies = stages.map((el) => el.querySelector('.copy'))
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
let scene = null, selected = null

// Which step of the story the scroll position is on. Always a whole number, so wherever the
// visitor stops they see one text and one finished shape.
function getStage() {
  for (let i = stages.length - 1; i >= 0; i--) {
    const r = stages[i].getBoundingClientRect()
    if (r.top <= 1) return Math.min(stages.length - 1, Math.round(i + -r.top / r.height))
  }
  return 0
}

// The story's text is pinned beside the scene, one step at a time. The last step unpins and
// scrolls away with the page.
const portrait = matchMedia('(max-width: 800px) and (orientation: portrait)')
const MARGIN = 48, PHONE_HEADER = 60, PHONE_MARGIN = 24, BAR = 64
const short = matchMedia('(max-height: 520px)'), HEADER = short.matches ? 90 : 104
const steps = [...document.querySelectorAll('#steps li a')], menuLinks = [...document.querySelectorAll('#links a')]
const sections = [...document.querySelectorAll('main > section')]
const band = { top: PHONE_HEADER, bottom: 300 } // free space above the text on a phone
let hiddenAt = Infinity
const GRAPH = 2 // the step that shows the knowledge graph
let active = 0
function placeText() {
  active = getStage()
  document.documentElement.classList.toggle('intro', active === 0) // the headline is the name, so the header does not repeat it
  // Leave room for the step bar at the bottom. The first screen has its own button instead.
  stages.forEach((section, i) => {
    const copy = storyCopies[i], h = copy.offsetHeight, bar = i && !short.matches ? BAR : 0
    const y = portrait.matches ? Math.max(PHONE_HEADER, innerHeight - h - Math.max(PHONE_MARGIN, bar + 14)) : Math.max(HEADER, (innerHeight - bar - h) / 2)
    if (i === active) band.bottom = y - (i === GRAPH ? 34 : 10) // the graph's lowest labels hang below it
    copy.style.transform = `translateY(${Math.round(y)}px)`
    copy.classList.toggle('active', i === active)
    if (i < stages.length - 1) return
    copy.classList.toggle('released', section.getBoundingClientRect().top <= 0)
    section.style.minHeight = `max(100svh, ${Math.round(y + h + Math.max(portrait.matches ? PHONE_MARGIN : MARGIN, bar))}px)`
  })
  showPlace()
  // On a phone, the rest of the page is for reading: the picture steps aside once the story ends.
  const reading = portrait.matches && stages.at(-1).getBoundingClientRect().bottom < innerHeight * 0.8
  if (reading !== document.documentElement.classList.contains('reading')) {
    document.documentElement.classList.toggle('reading', reading)
    hiddenAt = reading ? performance.now() + 500 : Infinity
  }
}

// Tell the visitor where they are: the current step, what Next leads to, and the current menu entry.
let place = '', freeUntil = 0
// A link to a section after the story must not be caught by the steps it passes on the way.
addEventListener('click', (e) => {
  const link = e.target.closest?.('a[href^="#"]')
  if (!link || stages.includes($(link.hash))) return
  freeUntil = performance.now() + 1500
  document.documentElement.classList.remove('story')
})
function showPlace() {
  const past = stages.at(-1).getBoundingClientRect().top < -60
  // The last section may be too short to reach the top, so the end of the page counts as being there.
  const atEnd = scrollY + innerHeight > document.documentElement.scrollHeight - 4
  // Sections that are not in the menu leave it unmarked.
  const section = sections.findLast((el) => el.getBoundingClientRect().top < innerHeight * 0.4)
  const here = atEnd ? menuLinks.at(-1) : menuLinks.find((a) => a.hash === `#${section?.id}`)
  // Steps hold the scroll one at a time; the rest of the page scrolls freely.
  document.documentElement.classList.toggle('story', performance.now() > freeUntil && stages.at(-1).getBoundingClientRect().top > -innerHeight * 0.5)
  const now = `${active} ${past} ${here?.hash}`
  if (now === place) return
  place = now
  $('#steps').hidden = !active || past
  steps.forEach((a, i) => { if (i + 1 === active) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current') })
  const following = steps[active] // steps[0] is step 1, so this is the one after the current step
  $('#next').href = following ? following.hash : '#practice'
  $('#next').setAttribute('aria-label', following ? `Next step: ${following.textContent}` : 'Next: what makes an AI system reliable')
  for (const a of menuLinks) { if (a === here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current') }
}
steps[1].onclick = () => select(null) // back to the whole graph if a section is open

function openMenu(open) {
  $('#links').classList.toggle('open', open)
  $('#menu').setAttribute('aria-expanded', open)
  $('#menu').textContent = open ? 'Close' : 'Menu'
}
$('#menu').onclick = () => openMenu(!$('#links').classList.contains('open'))
$('#links').onclick = () => openMenu(false)
addEventListener('pointerdown', (e) => { if (!e.target.closest('header')) openMenu(false) })
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('#links').classList.contains('open')) return
  openMenu(false)
  $('#menu').focus()
})

// One labelled button per point in the graph, in reading order: each section, then its items.
const buttons = Object.values(NODES).map((node) => {
  const li = document.createElement('li'), b = document.createElement('button')
  b.type = 'button'
  b.textContent = node.label
  b.dataset.node = node.id
  b.style.setProperty('--tone', node.color)
  if (node.level === 2) b.className = 'item'
  b.onclick = () => (active === GRAPH || !scene ? select(selected === node.id ? null : node.id) : openInGraph(node.id))
  b.onpointerenter = (e) => { if (e.pointerType === 'mouse') scene?.hover(node.id) } // a finger only taps
  b.onfocus = () => { if (b.matches(':focus-visible')) scene?.hover(node.id) }
  b.onpointerleave = b.onblur = () => scene?.hover(null)
  li.append(b)
  $('#nodes').append(li)
  return { node, li, b }
})
const buttonFor = (id) => buttons.find((x) => x.node.id === id).b

for (const node of Object.values(NODES)) if (node.level === 1) document.documentElement.style.setProperty(`--${node.id}`, node.color)

function element(tag, props) { return Object.assign(document.createElement(tag), props) }

function textOf(entry) {
  const text = element('p', { textContent: entry.text || '', hidden: !entry.text })
  if (/^(#|https:\/\/)/.test(entry.link?.href)) text.append(' ', element('a', { href: entry.link.href, textContent: entry.link.text }))
  const parts = [text]
  if (entry.meta) parts.unshift(element('p', { className: 'meta', textContent: entry.meta }))
  if (entry.keywords) {
    const list = element('p', { className: 'keywords' })
    for (const word of entry.keywords) list.append(element('span', { textContent: word }), ' ')
    parts.push(list)
  }
  if (entry.photo) {
    // Hidden until it loads, so a photo that has not been added yet leaves no broken image.
    const img = element('img', { alt: entry.photoAlt || '', hidden: true })
    img.onload = () => { img.hidden = false }
    img.src = import.meta.env.BASE_URL + entry.photo
    parts.push(img)
  }
  return parts
}

// A section's page lists everything in it. Choosing one item opens the same page at that item.
let page = null
function showDetail(node) {
  const detail = $('#detail'), top = NODES[node.section] || node
  if (page !== top.id) {
    page = top.id
    detail.style.setProperty('--tone', top.color)
    const items = Object.values(NODES).filter((x) => x.level === 2 && x.section === top.id).map((item) => {
      const li = element('li')
      li.dataset.item = item.id
      li.append(element('h3', { textContent: item.title || item.label }), ...textOf(item))
      li.onpointerenter = () => scene?.hover(item.id)
      li.onpointerleave = () => scene?.hover(null)
      return li
    })
    const list = element('ul')
    list.append(...items)
    detail.replaceChildren(element('h2', { textContent: top.title || top.label }), ...textOf(top), ...(items.length ? [list] : []))
    detail.scrollTop = 0
    // On a phone, scrolling the list lights up the point being read, with its name.
    detail.onscroll = () => {
      if (!portrait.matches || !scene) return
      const reading = detail.scrollTop > 20 && items.findLast((li) => li.offsetTop <= detail.scrollTop + detail.clientHeight * 0.4)
      scene.hover(reading ? reading.dataset.item : null)
    }
  }
  for (const li of detail.querySelectorAll('[data-item]')) {
    const current = li.dataset.item === node.id
    li.classList.toggle('current', current)
    if (!current) continue
    // Scroll only if the item is out of sight, so the section's heading stays put when it can.
    const above = li.offsetTop < detail.scrollTop, below = li.offsetTop + li.offsetHeight > detail.scrollTop + detail.clientHeight - 40
    if (above || below) detail.scrollTo({ top: li.offsetTop - 24, behavior: reducedMotion ? 'auto' : 'smooth' })
  }
}

function select(id) {
  selected = id
  scene?.focus(id)
  scene?.hover(null)
  const node = id && NODES[id]
  $('#overview').hidden = !!id
  $('#detail').hidden = $('#back').hidden = !id
  if (node) showDetail(node)
  for (const { node: other, li, b } of buttons) {
    b.setAttribute('aria-pressed', other.id === id)
    // Without the 3D scene the labels are a plain list: show a section's items once it is open.
    if (!scene) li.hidden = other.level === 2 && other.section !== node?.section
  }
}

// From the first two pictures: go to the graph, then open the point there.
let pending = null
function openInGraph(id) {
  pending = id
  goTo(GRAPH)
}

// This button vanishes on click, so hand keyboard focus to the section it came from.
$('#reset').onclick = () => {
  const last = NODES[selected]
  select(null)
  buttonFor(last.section || last.id).focus({ preventScroll: true })
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && selected) select(null) })

const isShown = (el) => !storyCopies.includes(el) || el.classList.contains('active')

function goTo(i) {
  scrollTo({ top: stages[i].getBoundingClientRect().top + scrollY + 2, behavior: reducedMotion ? 'auto' : 'smooth' })
}
// One scroll moves one step, however fast it is: wheel, trackpad, keys or finger.
// Past the story, the page scrolls normally.
const practice = $('#practice'), last = stages.length - 1
// Where a scroll in this direction leads: a step, the section after the story, or null to scroll normally.
function stepFrom(direction) {
  if (!scene) return null
  const after = practice.getBoundingClientRect().top, end = stages[last].getBoundingClientRect()
  if (after < 60 || (direction > 0 && after < 70)) return null // reading the rest of the page
  if (active < last || (direction < 0 && end.top > -8)) return active + direction < 0 ? null : active + direction
  if (direction < 0) return last
  return end.bottom > innerHeight + 8 && end.top > -8 ? null : last + 1 // taller than the window: read it first
}
function stepBy(direction) {
  const to = stepFrom(direction)
  if (to === null) return false
  if (to > last) practice.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' })
  else goTo(to)
  return true
}

const canScroll = (el) => el && el.scrollHeight > el.clientHeight + 1
const wheel = { until: 0, last: 0, peak: 0, low: 0, way: 0 }
addEventListener('wheel', (e) => {
  if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return // zooming, or sideways
  if (canScroll(e.target.closest?.('#detail, #answer'))) return
  const now = performance.now(), way = Math.sign(e.deltaY), size = Math.abs(e.deltaY) * (e.deltaMode ? 30 : 1)
  const paused = now - wheel.last > 160
  wheel.last = now
  if (now < wheel.until) {
    // Still gliding to a step: swallow the rest of this scroll.
    wheel.peak = Math.max(wheel.peak, size)
    wheel.low = size
    return e.preventDefault()
  }
  // A trackpad keeps sending ever smaller movements after the fingers lift. Only a pause, a change of
  // direction, or a movement that picks up again counts as a new scroll.
  const fresh = paused || way !== wheel.way || size >= wheel.peak * 0.8 || (size > 12 && size > wheel.low * 1.8)
  wheel.low = Math.min(wheel.low, size)
  if (!fresh) { if (practice.getBoundingClientRect().top >= 60) e.preventDefault(); return }
  if (!stepBy(way)) { wheel.peak = 0; return }
  e.preventDefault()
  Object.assign(wheel, { until: now + 750, peak: size, low: size, way })
}, { passive: false })

// Scroll snapping alone lets a hard swipe fly past a step, so a swipe is counted here instead.
let swipe = null
addEventListener('touchstart', (e) => {
  const { clientX: x, clientY: y } = e.touches[0]
  swipe = e.touches.length > 1 || e.target.closest('input') || canScroll(e.target.closest('#detail, #answer')) ? null : { x, y, steps: null, done: false }
}, { passive: true })
addEventListener('touchmove', (e) => {
  if (!swipe || e.touches.length > 1) return
  const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y, way = dy < 0 ? 1 : -1
  swipe.steps ??= Math.abs(dy) > Math.abs(dx) && stepFrom(way) !== null // sideways turns the scene
  if (!swipe.steps) return
  if (e.cancelable) e.preventDefault()
  if (swipe.done || Math.abs(dy) < 30 || performance.now() < wheel.until) return
  swipe.done = true
  if (stepBy(way)) wheel.until = performance.now() + 500
}, { passive: false })

addEventListener('keydown', (e) => {
  const way = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, ' ': e.shiftKey ? -1 : 1 }[e.key]
  if (!way || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, #detail, #answer')) return
  if (e.key === ' ' && e.target.closest('button, a, summary')) return
  if (performance.now() < wheel.until) return e.preventDefault()
  if (!stepBy(way)) return
  e.preventDefault()
  wheel.until = performance.now() + 500
})

// Pinned text cannot scroll itself into view, so bring its step up when the keyboard reaches it.
storyCopies.forEach((copy, i) => copy.addEventListener('focusin', () => { if (scene && i !== active) goTo(i) }))

// Step 3: answers come from the graph (ask.js), with buttons that open the facts they came from.
const examples = [...document.querySelectorAll('#learning .ask button')]
let asked = 0
async function askGraph(question) {
  const turn = ++asked, out = $('#answer')
  examples.forEach((b) => b.setAttribute('aria-pressed', b.textContent === question))
  out.className = 'answer'
  out.textContent = 'Searching the graph…'
  await scene?.ask('signal')
  if (turn !== asked) return // a newer question replaced this one
  const { title, text, sources, kind } = answer(question)
  out.classList.add(kind)
  const said = element('p', { textContent: text })
  if (title) said.prepend(element('strong', { textContent: title }))
  out.replaceChildren(said)
  if (sources.length) {
    const from = element('p', { className: 'sources', textContent: sources.length > 1 ? 'Found in: ' : 'Open in the graph: ' })
    for (const id of sources) {
      const open = element('button', { type: 'button', textContent: NODES[id].label, onclick: () => (scene ? openInGraph(id) : select(id)) })
      open.style.setProperty('--tone', NODES[id].color)
      from.append(open, ' ')
    }
    out.append(from)
  }
  out.scrollTop = 0
}
$('#question').onsubmit = (e) => {
  e.preventDefault()
  const question = $('#q').value.trim()
  if (!question) return $('#q').focus()
  if (matchMedia('(hover: none)').matches) $('#q').blur() // close the phone keyboard so the answer shows
  askGraph(question)
}
for (const b of examples) b.onclick = () => { $('#q').value = b.textContent; askGraph(b.textContent) }

// Step 4: example requests. Their answers are written in index.html.
for (const group of document.querySelectorAll('#safety .ask')) {
  const out = group.nextElementSibling, all = [...group.querySelectorAll('button')]
  let latest = null
  for (const b of all) b.onclick = async () => {
    latest = b
    const { kind } = b.dataset
    all.forEach((other) => other.setAttribute('aria-pressed', other === b))
    out.className = 'answer'
    out.textContent = 'Checking at the boundary…'
    await scene?.ask(kind)
    if (latest !== b) return
    out.textContent = b.dataset.answer
    out.classList.add(kind === 'block' ? 'blocked' : 'given')
  }
}

// Research: the same small database, asked about with one SQL feature at a time. The text is in index.html.
const features = [...document.querySelectorAll('.sql .ask button')]
for (const b of features) b.onclick = () => {
  features.forEach((other) => other.setAttribute('aria-pressed', other === b))
  $('#example p').textContent = b.dataset.question
  $('#example code').textContent = b.dataset.sql
}

// Without WebGL, a still drawing of the graph stands in for the 3D one. The buttons below it open the facts.
function drawStill() {
  const svg = (tag, props) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const k in props) el.setAttribute(k, props[k])
    return el
  }
  const still = svg('svg', { viewBox: '-2.6 -2.3 5.2 4.6', class: 'still', 'aria-hidden': 'true' })
  for (const [a, b] of EDGES) {
    const [p, q] = [NODES[a].pos, NODES[b].pos]
    still.append(svg('line', { x1: p[0], y1: -p[1], x2: q[0], y2: -q[1] }))
  }
  for (const { pos, level, color, label } of Object.values(NODES)) {
    still.append(svg('circle', { cx: pos[0], cy: -pos[1], r: [0.2, 0.15, 0.06][level], fill: color }))
    if (level === 2) continue
    const text = svg('text', { x: pos[0], y: -pos[1] + 0.36 })
    text.textContent = label
    still.append(text)
  }
  $('#nodes').before(still)
}

// Names for the parts of the last two pictures: [step, text, position, below the point?].
const tags = [
  [3, 'Question in', [-2, -1.25, 0], true], [3, 'Answer out', [2, -1.05, 0], true],
  [4, 'Boundary', [0, BOUNDARY, 0], false], [4, 'Model', [0, -0.45, 0], true],
].map(([step, textContent, at, below]) => {
  const el = element('span', { textContent })
  $('#tags').append(el)
  return { step, at, below, el }
})
const requestTag = element('span', { className: 'request' })
$('#tags').append(requestTag)

function put(el, x, y) { el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)` }

function placeTags(project, stage, blocks) {
  const place = (el, at, below) => {
    const [x, y] = project(at), half = el.offsetWidth / 2, tall = el.offsetHeight
    const left = Math.max(8, Math.min(document.documentElement.clientWidth - 2 * half - 8, x - half))
    const top = below ? y + 8 : y - tall - 8
    const covered = top < 56 || blocks.some((r) => left + 2 * half > r.left && left < r.right && top + tall > r.top && top < r.bottom)
    el.style.visibility = covered ? 'hidden' : 'visible'
    put(el, left, top)
  }
  for (const { step, at, below, el } of tags) {
    if (active === step && Math.abs(stage - step) < 0.12) place(el, at, below)
    else el.style.visibility = 'hidden'
  }
  const at = scene?.requestAt()
  if (!at) return void (requestTag.style.visibility = 'hidden')
  requestTag.textContent = $('#safety .ask [aria-pressed=true]')?.textContent || ''
  place(requestTag, at, false)
}

// Rows and headers sit on their table; the text size follows the row height.
const inTable = new Set(TABLES.flatMap((t) => [t.section, ...t.rows]))
function placeRows(project, hovered) {
  for (const t of TABLES) for (const id of [t.section, ...t.rows]) {
    const { li, b, node } = buttons.find((x) => x.node.id === id)
    // A header is a solid bar over its dots, so it reaches a little past them on both sides.
    const [cx, cy] = node.at[1], over = node.level === 1 ? 0.07 : 0
    const [x, y] = project([cx - over, cy, 0]), [right] = project([cx + TABLE.width + over, cy, 0])
    const [, next] = project([cx, cy - t.pitch, 0]), row = next - y
    const phone = portrait.matches
    b.style.fontSize = `${Math.min(16, row * 0.52, (right - x) * (phone ? 0.088 : 0.066))}px`
    b.style.height = `${row}px`
    b.style.width = `${(right - x) * (node.level === 1 || phone ? 1 : TABLE.text / TABLE.width)}px`
    b.classList.toggle('hot', hovered === id)
    li.style.visibility = 'visible'
    put(li, x, y - row / 2)
  }
}

let mode = null
function onFrame(project, stage, hovered) {
  placeText()
  const blocks = copies.filter(isShown).map((el) => el.getBoundingClientRect())
  if (pending && active === GRAPH) { select(pending); pending = null }
  if (selected && active !== GRAPH) select(null)
  placeTags(project, stage, blocks)

  // Labels show once a picture has formed: some loose facts, then the table rows, then the graph.
  const step = active <= GRAPH && Math.abs(stage - active) < 0.12 ? active : null
  if (step !== mode) {
    mode = step
    $('#nodes').className = step === 0 ? 'loose' : step === 1 ? 'rows' : ''
    for (const { b } of buttons) { b.style.fontSize = b.style.height = b.style.width = ''; b.classList.remove('hot') }
  }
  const open = selected && NODES[selected].section
  const wanted = buttons.filter(({ node, li }) => {
    const show = step === 0 ? node.level === 2 : step === 1 ? inTable.has(node.id)
      : step === GRAPH && (node.id === hovered || node.id === selected || (open ? node.section === open && !(portrait.matches && node.level === 2) : node.level < 2))
    if (!show) li.style.visibility = 'hidden'
    return show
  })
  if (step === 1) return placeRows(project, hovered)

  const placed = []
  // Most important first: they keep their spot, later ones shift down if they would overlap.
  const rank = ({ node }) => (node.id === selected ? 0 : node.id === hovered ? 1 : 2 + node.level)
  for (const { node, li, b } of wanted.sort((p, q) => (step ? rank(p) - rank(q) : 0))) {
    const [x, y] = project(node.at[step])
    const half = b.offsetWidth / 2 + 4, tall = b.offsetHeight
    const cx = Math.min(document.documentElement.clientWidth - half, Math.max(half, x))
    let top = step === 0 ? y - tall / 2 : y + (node.level === 2 ? 14 : 22)
    // In the tight space of a phone, labels of points above their section go on top of them.
    if (step && portrait.matches && node.level === 2 && y < project(NODES[node.section].pos)[1]) top = y - tall - 12
    const hit = (r) => cx + half > r.left && cx - half < r.right && top + tall > r.top && top < r.bottom
    for (let tries = 0, r; tries < 6 && (r = placed.find(hit)); tries++) top = r.bottom + 3
    // Like the scene, labels give way to the text and the header, and go when their point is off screen.
    const hide = blocks.some(hit) || (!step && placed.some(hit)) || top < (portrait.matches ? 50 : 64) || Math.abs(cx - x) > half * 0.5
    li.style.visibility = hide ? 'hidden' : 'visible'
    if (hide) continue
    placed.push({ left: cx - half, right: cx + half, top, bottom: top + tall })
    b.classList.toggle('hot', hovered === node.id)
    li.style.zIndex = hovered === node.id ? 3 : 2
    li.style.transform = `translate(${cx}px, ${top}px) translateX(-50%)`
  }
}

try {
  scene = createScene($('#scene'), {
    getStage, onFrame, reducedMotion,
    getBand: () => band,
    isHidden: () => performance.now() > hiddenAt,
    getCopyRects: () => copies.map((el) => ({ rect: el.getBoundingClientRect(), shown: isShown(el) })),
    onPick: (id) => { if (active !== GRAPH) id && openInGraph(id); else if (id || selected) select(id) },
  })
  document.documentElement.classList.add('webgl')
  placeText()
} catch (err) {
  console.warn('3D scene unavailable, showing the text version.', err)
  drawStill()
}
select(null)
