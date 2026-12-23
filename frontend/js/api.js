import { whenIdle } from './idle.js'
// The only transport boundary. Failed requests can be retried without reloading.
// Shards carry the snapshot version, so a cached page never mixes two snapshots.
const pending = new Map()
let version = ''
function fetchResource(key, priority = 'auto') {
  if (!pending.has(key))
    pending.set(
      key,
      fetch('./api/v1/' + key + '.json' + (version ? '?v=' + version : ''), version ? { priority } : { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw Error('HTTP ' + response.status + ' ' + key)
          return response.json()
        })
        .catch((err) => {
          pending.delete(key)
          throw err
        }),
    )
  return pending.get(key)
}
const F = await fetchResource('frontier')
if (F.api !== 2) throw Error('Unsupported atlas version')
version = F.version
const db = F.atlas,
  D = db.domains,
  T = db.topics,
  E = Object.values(db.evidence)
const Y = Object.keys(db.years).map(Number),
  start = Y[0],
  end = Y.at(-1),
  stamp = db.end.slice(0, 10)
const repoCount = Object.values(db.years).reduce((s, n) => s + n, 0)
const rows = new Array(repoCount),
  dedup = []
// Tuples start with the same fields everywhere. Catalogue pages add position, topics and links.
function ingest([j, id, d, i, e, likes, dl, g, x, y, anchor, c, lang, tag, yaml, topics, links]) {
  const known = rows[j]
  if (known?.t) return known
  const [owner, name] = id.includes('/') ? id.split('/') : [id, id]
  const r = known || {}
  Object.assign(r, { id, j, d, i, e, likes, dl, g, x, v: y, anchor, owner, name })
  r.y = Math.floor(d / 10000)
  r.month = Math.floor(d / 100) % 100
  if (topics) {
    r.t = topics
    r.c = c
    r.lang = lang
    r.tag = tag
    r.yaml = yaml
    r.links = links
    r.sampled = links.some((l) => l[2] < 3)
    r.search = [id, D[i][0], ...topics.map((k) => T[k])].join(' ').toLowerCase()
    r.key = name
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s_.-]/g, '')
  }
  rows[j] = r
  return r
}
let ready = false,
  loading,
  hurry = false
const pause = () => new Promise((go) => whenIdle(go, 200))
/** With `ahead` the catalogue loads behind the map: low priority, unpacked in idle moments.
    An ordinary call, even halfway through, finishes the rest without pauses. */
async function loadCatalog(ahead) {
  if (!ahead) hurry = true
  if (!loading)
    loading = Promise.all(Y.map((y) => fetchResource('catalog/' + y, ahead ? 'low' : 'auto')))
      .then(async (parts) => {
        for (const page of parts)
          for (let k = 0; k < page.length; k++) {
            if (k % 1000 === 0 && !hurry) await pause()
            ingest(page[k])
          }
        const unique = new Set()
        for (const r of rows)
          if (r.key && !unique.has(r.key)) {
            unique.add(r.key)
            dedup.push(r)
          }
        for (const y of Y) pending.delete('catalog/' + y)
        ready = true
      })
      .catch((error) => {
        loading = null
        throw error
      })
  return loading
}
async function getConfig(id) {
  const group = Math.floor(id / 500)
  return (await fetchResource('configs/' + group))[id]
}
const loadTask = (id) => fetchResource('tasks/' + id)

// Question text is never redistributed. The reader's browser asks the source for one row.
const LIVE = 'https://datasets-server.huggingface.co/rows?'
const readable = new Map()
function loadRow(repo, config, split, row) {
  const key = [repo, config, split, row].join('\n')
  if (!readable.has(key)) {
    const query = new URLSearchParams({ dataset: repo, config, split, offset: row, length: 1 })
    readable.set(
      key,
      fetch(LIVE + query, { credentials: 'omit' })
        .then((r) => {
          if (!r.ok) throw Error('HTTP ' + r.status)
          return r.json()
        })
        .then((page) => page.rows[0].row)
        .catch((err) => {
          readable.delete(key)
          throw err
        }),
    )
  }
  return readable.get(key)
}

export { D, T, start, Y, end, ready, loadCatalog, loadTask, loadRow, ingest, rows, E, stamp }
export { F, dedup, db, repoCount, getConfig }
