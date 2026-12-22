// Answers questions about me using only graph.json. It matches words, so it runs in the page,
// sends nothing anywhere, and can only say what the graph says.
import data from '../graph.json'
import { NODES } from './graph.js'

const STOP = new Set(('a an the is are was were be been do does did have has had can could would will i you your yours me my we it its this that '
  + 'she he they her his their them negin khalifat of in on at to for from with and or by as about tell show give say know knows use used uses using '
  + 'what whats which who whom when where why how any some kind kinds type types much many ever more most thing things like good please done yourself ai there anything something').split(' '))
const stem = (w) => (w.length > 4 ? w.replace(/(ings?|ed|es|s|e)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w)
const words = (s) => (s || '').toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
const stems = (s) => words(s).filter((w) => !STOP.has(w)).map(stem)

// Everyday words that point at a section or an item, by id.
const HINTS = {
  work: 'work works job career position role experience employer company amii employed',
  education: 'study studied education degree school university college graduate master bachelor msc bsc student',
  research: 'research paper academic',
  projects: 'project build built building made make create created portfolio product ship',
  teaching: 'teach teaching taught mentor course lab',
  skills: 'skill tool technology tech stack',
  software: 'language framework programming',
  'agent-evaluation': 'safe safety reliable reliability trust trustworthy evaluate evaluating evaluation fail failure',
  me: 'based live located location city',
  interests: 'interest hobby hobbies fun free spare weekend enjoy outside',
}
// Written answers to the suggested questions.
const WRITTEN = new Map((data.answers || []).map((a) => [words(a.question).join(' '), a]))
const hintFor = {}
for (const id in HINTS) if (NODES[id]) for (const w of HINTS[id].split(' ')) hintFor[stem(w)] = id

const items = Object.values(NODES).filter((n) => n.level === 2).map((n) => ({
  node: n, name: stems(`${n.label} ${n.title}`), keywords: stems((n.keywords || []).join(' ') + (n.section === 'skills' ? n.text : '')) /* a skill's text is a list of terms */, text: stems(`${n.text || ''} ${n.meta || ''}`),
}))
const scoreOf = (item, term) => (item.name.includes(term) ? 4 : item.keywords.includes(term) ? 3 : item.text.includes(term) ? 1 : 0)

const list = (names) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
const say = (n) => n.text || `${n.title} is one of my ${NODES[n.section].label.toLowerCase()}.`

/** question -> { title, text, sources: node ids, kind: 'given' | 'blocked' | 'unknown' } */
export function answer(question) {
  const written = WRITTEN.get(words(question).join(' '))
  if (written) return { kind: 'given', text: written.text, sources: written.sources.filter((id) => NODES[id]) }
  const q = question.toLowerCase()
  if (/\b(clients?|customers?|confidential|nda)\b/.test(q)) return { kind: 'blocked', text: 'Client details are confidential, so this isn’t in the graph.', sources: [] }
  if (/\b(phone|address|salary|age|old|birthday|married|password)\b/.test(q)) return { kind: 'blocked', text: 'That’s personal, so this isn’t in the graph.', sources: [] }
  if (/\b(contact|reach you|e-?mail|linkedin|your github|hire|message you)\b/.test(q)) return { kind: 'given', text: 'You can message me on LinkedIn. The link is at the bottom of this page.', sources: [] }

  const asked = words(question).filter((w) => !STOP.has(w))
  // A hint at one item says more than a hint at a whole section, so it wins.
  const hints = asked.map((w) => NODES[hintFor[stem(w)]]).filter(Boolean)
  const hint = hints.find((n) => n.level !== 1) || hints[0]
  const section = hint?.level === 1 ? hint.id : null
  // Words that only point somewhere are not searched for.
  const terms = asked.filter((w) => !hintFor[stem(w)])
  const rank = (pool) => pool.map((item) => ({ item, hits: terms.map((w) => scoreOf(item, stem(w))) }))
    .map(({ item, hits }) => ({ node: item.node, found: hits.filter(Boolean).length, score: hits.reduce((a, b) => a + b, 0) }))
    .filter((r) => r.score).sort((a, b) => b.found - a.found || b.score - a.score)
  let found = section ? rank(items.filter((i) => i.node.section === section)) : []
  // "Have you worked at X?" must not be answered with a project that merely mentions X.
  const strict = /\b(work(ed|ing)? (at|for)|employed|stud(y|ied) at)\b/.test(q)
  if (!found.length && !strict) found = rank(items)
  // Keep the best matches only: as many of the asked words as the top one, and close in score.
  found = found.filter((r) => r.found === found[0].found && r.score >= found[0].score * 0.6).slice(0, 3).map((r) => r.node)
  if (!found.length && hint && !section) found = [hint]

  if (found.length) {
    return { kind: 'given', title: found[0].title, text: say(found[0]), sources: found.map((n) => n.id) }
  }
  if (section) {
    const inside = items.filter((i) => i.node.section === section).map((i) => i.node.label)
    const missing = terms.length ? `I don’t see “${terms.join(' ')}” here. What is here: ` : ''
    return { kind: missing ? 'unknown' : 'given', title: hint.title, text: `${missing}${list(inside)}. ${missing ? '' : hint.text}`.trim(), sources: [section] }
  }
  if (!terms.length && words(question).length) return { kind: 'given', title: NODES.me.title, text: NODES.me.text, sources: ['me'] }
  return { kind: 'unknown', text: 'That isn’t in the graph, so I won’t guess. Try asking about my work, research, projects or skills.', sources: [] }
}
