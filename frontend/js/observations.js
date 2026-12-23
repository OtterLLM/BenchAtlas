// Yearly change lists. All counts are precomputed by the pipeline; nothing here scans rows.
import { F, Y, start, end, rows } from './api.js'
import { tasks, at } from './front.js'
import { tr } from './i18n.js'
// The evidence switch decides which repositories count: all charted ones, or those with rows read.
let measure = 'repos'
const annual = (t, y) => at(t, y, 'one'),
  active = (t, y) => y >= start && y <= end && annual(t, y)[measure] > 0
const last = (t, y) => Y.filter((z) => z <= y && active(t, z)).at(-1)
const category = (t, y) => (active(t, y) ? (t.first === y ? 0 : 1) : active(t, y - 1) ? 3 : 4)
const data = new Map()
const crossings = F.crossings.map(([year, a, b, j, cfg, split, rev, row, field, text, count, checked]) => ({
  id: a + ',' + b,
  a: tasks[a],
  b: tasks[b],
  year,
  count,
  checked: !!checked,
  rows: [{ repo: rows[j], cfg, split, rev, row, field, text: text && tr(text) }],
}))
function index(basis = 'all') {
  measure = basis === 'read' ? 'read' : 'repos'
  data.clear()
  for (const t of tasks) t.first = Y.find((y) => active(t, y)) || t.born
  for (const y of Y) {
    const joined = crossings
      .filter((p) => p.year === y)
      .sort((a, b) => Number(b.checked) - Number(a.checked) || b.count - a.count)
    const groups = [[], [], joined, []]
    for (const t of tasks)
      if (t.first <= y) {
        const k = category(t, y)
        if (k !== 4) groups[k].push(t)
      }
    for (const k of [0, 1, 3])
      groups[k].sort((u, v) => {
        const rank = (t) => {
          const z = last(t, y)
          return (t.examples.some((e) => e.repo.y === z) ? 1e5 : 0) + annual(t, z)[measure]
        }
        return rank(v) - rank(u)
      })
    const s = F.survey.years[y]
    const bench = measure === 'read' ? s.charted - s.cards : s.charted
    data.set(y, { groups, n: s.rows, bench, total: tasks.filter((t) => last(t, y)).length })
  }
}
// One crater per notable repository. The mountain itself is made by every charted repository.
function ventIndex() {
  return F.volcanoes
    .map(({ repo: j, tasks: members, rows: total }) => {
      const repo = rows[j]
      return {
        repo,
        x: repo.x,
        y: repo.v,
        t: tasks[repo.anchor],
        members: members.map(([k]) => tasks[k]),
        counts: new Map(members.map(([k, n]) => [tasks[k], n])),
        total,
        width: 11 + 1.9 * Math.log1p(total),
        size: 3.2 + 1.7 * Math.log1p(total),
      }
    })
    .sort((a, b) => a.repo.d - b.repo.d || a.repo.j - b.repo.j)
}
const byDate = (v, y, m) => (m === 'all' ? v.repo.y <= y : v.repo.y === y)
export { index, data, annual, active, last, category, ventIndex, byDate }
