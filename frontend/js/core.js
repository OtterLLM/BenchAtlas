import { D, end, stamp, dedup, rows } from './api.js'
import { t, tr } from './i18n.js'
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s))
const icons = {
  coast: '<path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16"/>',
  mountain: '<path d="m2 19 7-14 4 8 3-5 6 11H2Z"/><path d="m6 11 2 1 2-2 2 1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.1-1.5 2.3M12 16h.01"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  prev: '<path d="m14 6-6 6 6 6"/>',
  next: '<path d="m10 6 6 6-6 6"/>',

  orbit:
    '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="12" ry="4" transform="rotate(-38 12 12)"/>',
  chart: '<path d="M3 18l6-7 4 3 8-10M3 21h18"/>',
  list: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M9 9v11"/>',
  book: '<path d="M12 6C9 4 5 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-3-1-7-1-10 1v14"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  fit: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  expand: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4"/>',
  collapse: '<path d="M4 8h4V4m12 4h-4V4M4 16h4v4m12-4h-4v4"/>',
  filter:
    '<path d="M3 7h6m4 0h8M3 17h10m4 0h4"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
  text: '<path d="M4 8V5h16v3M12 5v14M8 19h8"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  play: '<path stroke="none" fill="currentColor" d="M7 4a1 1 0 0 1 1.5-.85l13 8a1 1 0 0 1 0 1.7l-13 8A1 1 0 0 1 7 20Z"/>',
  pause: '<path stroke="none" fill="currentColor" d="M5 4h5v16H5zM14 4h5v16h-5z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  database:
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
}
function icon(name, n = 18) {
  return (
    '<svg width="' +
    n +
    '" height="' +
    n +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[name] +
    '</svg>'
  )
}
$$('[data-icon]').forEach(
  (el) => (el.innerHTML = icon(el.dataset.icon, el.closest('.selectWrap,.source') ? 15 : 18)),
)
const pigment = [
  '#683971',
  '#2c608e',
  '#965823',
  '#007565',
  '#984351',
  '#7a552b',
  '#485f27',
  '#5c4c89',
  '#135f58',
  '#894617',
  '#835771',
  '#205b72',
  '#8b351b',
  '#50615e',
  '#326132',
]
D.forEach((d, i) => (d[1] = pigment[i % pigment.length]))
const domainName = (i) => tr(D[i][0])
const fmt = (n) => n.toLocaleString('en-US'),
  pct = (n, d) => (d ? (100 * n) / d : 0).toFixed(1) + '%',
  esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;')
const day = (n) => String(n).replace(/^(....)(..)(..)$/, '$1-$2-$3')
const dot = (i) => '<b class="dot" style="--tint:' + D[i][1] + '"></b>'
const repoURL = (r) =>
  'https://huggingface.co/datasets/' + r.id.split('/').map(encodeURIComponent).join('/')
const countOwners = (a) => new Set(a.map((r) => r.owner.toLowerCase())).size
const state = {
  view: 'ocean',
  year: end,
  mode: 'all',
  dist: 'n',
  scope: 'all',
  dom: -1,
  topic: -1,
  q: '',
  page: 0,
  sort: 'likes',
  aligned: true,
  metric: 'n',
  group: 'domain',
  table: 'year',
}
let noticeTimer
$('#stamp').textContent = stamp.replaceAll('-', '.')
function note(text) {
  $('#toast').textContent = text
  $('#toast').hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('#toast').hidden = true), 2400)
}
function pressed(selector, attr, val) {
  $$(selector).forEach((el) => {
    let yes = el.dataset[attr] === val
    el.classList.toggle('active', yes)
    el.setAttribute('aria-pressed', yes)
  })
}

const bus = new EventTarget()
function emit(name, detail) {
  bus.dispatchEvent(new CustomEvent(name, { detail }))
}
function listen(name, fn) {
  bus.addEventListener(name, (e) => fn(e.detail))
}
function dataError(error) {
  console.error(error)
  note(t('仓库数据加载失败，请重试。'))
}
function scopeRows(s) {
  if (s === 'uniq') return dedup
  return rows.filter(
    (r) =>
      s === 'all' ||
      (s === 'marked' && r.e <= 2) ||
      (s === 'registered' && r.e <= 1) ||
      (s === 'official' && r.e === 0),
  )
}

export {
  domainName,
  state,
  scopeRows,
  $,
  pressed,
  fmt,
  countOwners,
  dot,
  icon,
  pct,
  dataError,
  day,
  repoURL,
  note,
  listen,
  emit,
  esc,
  $$,
}
