import {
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
} from './core.js'
import { D, T, start, Y, end, ready, loadCatalog, rows, E, stamp } from './api.js'
import { inWindow, drawTrends, drawList, showDetail, showMethod } from './views.js'
import { coast } from './ocean.js'
import { stopR, renderR } from './front.js'
import {
  saveAtlasRoute,
  L,
  selectLayer,
  exportLayer,
  renderLayers,
  scaleGuide,
  routeAtlas,
} from './layers.js'
import { modal } from './dialog.js'
import { t as _, tr, en, switchLanguage } from './i18n.js'
let base = [],
  filtered = [],
  visible = [],
  domains = [],
  ticker = null
function yearMatches(r) {
  return state.mode === 'all' ? r.y <= state.year : r.y === state.year
}
function splitDomains(a) {
  const result = D.map(([name, color], i) => ({ i, name, color, n: 0 }))
  for (const r of a) result[r.i].n++
  return result.sort((a, b) => b.n - a.n || a.i - b.i)
}
function applyFilters() {
  const terms = state.q.toLowerCase().trim().split(/\s+/).filter(Boolean)
  base = scopeRows(state.scope).filter(
    (r) => (state.topic < 0 || r.t.includes(state.topic)) && terms.every((q) => r.search.includes(q)),
  )
  const timed = base.filter(state.view === 'trends' ? inWindow : yearMatches)
  domains = splitDomains(timed)
  filtered = state.dom === -1 ? base : base.filter((r) => r.i === state.dom)
  visible = state.dom === -1 ? timed : timed.filter((r) => r.i === state.dom)
}
function render(keepScroll = false) {
  applyFilters()
  $('#app').dataset.view = state.view
  pressed('nav button', 'view', state.view)
  pressed('#mode button', 'mode', state.mode)
  $('#scope').value = state.scope
  $('#total').textContent = fmt(visible.length)
  $('#owners').textContent = fmt(countOwners(visible))
  $('#metrics span').textContent = _(state.scope === 'uniq' ? '同名合并后' : '评测仓库')
  $('#clearQuery').hidden = !state.q
  $('.search kbd').hidden = !!state.q
  $('#export').disabled = !visible.length
  const info = {
    list: ['评测目录', '查阅仓库的入选依据、议题与 Hugging Face 原始页面。'],
    trends: ['趋势分析', '按仓库创建年份比较各领域新增评测与发布者。'],
  }[state.view]
  $('#heading h1').textContent = _(info[0])
  $('#subhead').textContent = _(info[1])
  let chips = ''
  if (state.dom >= 0)
    chips +=
      '<button class="chip" data-clear="dom">' +
      dot(state.dom) +
      tr(D[state.dom][0]) +
      icon('close', 14) +
      '</button>'
  if (state.topic >= 0)
    chips +=
      '<button class="chip" data-clear="topic">' + tr(T[state.topic]) + icon('close', 14) + '</button>'
  $('#activeFilters').innerHTML = chips
  $('#readout').hidden = false
  if (state.view !== 'trends') drawTime()
  drawRanks()
  if (!keepScroll) $('#readout').scrollTop = 0
  state.view === 'trends' ? drawTrends(visible) : drawList(visible)
}
function drawRanks() {
  pressed('#distMode button', 'dist', state.dist)
  const total = domains.reduce((sum, d) => sum + d.n, 0),
    max = domains[0].n || 1
  $('#ranks').innerHTML = domains
    .map(({ i, n, color, name }) => {
      const label = tr(name)
      return (
        `<button class="rank ${state.dom === i ? 'active' : ''}" aria-pressed="${state.dom === i}" data-domain="${i}" style="--tint:${color}" title="${label} · ${_('{n} 个，占 {p}', { n: fmt(n), p: pct(n, total) })}">` +
        `<b class="dot"></b><span class="name">${label}</span><span class="bar"><b style="width:${(100 * n) / max}%"></b></span><span class="num">${state.dist === 'n' ? fmt(n) : pct(n, total)}</span></button>`
      )
    })
    .join('')
}
function drawTime() {
  $('#period').textContent =
    state.mode === 'one' || state.year === start ? _('{y} 年', { y: state.year }) : start + ' – ' + state.year
  const m = Y.map(() => Array(12).fill(0))
  for (let r of filtered) m[r.y - start][r.month - 1]++
  const max = Math.max(1, ...m.flat())
  $('#years').innerHTML = m
    .map((ms, i) => {
      const y = Y[i],
        on = yearMatches({ y }),
        current = state.year === y,
        said = _('{y} 年新增 {n} 个', { y, n: fmt(ms.reduce((a, b) => a + b, 0)) })
      const bars = ms
        .map(
          (n, j) =>
            `<b title="${_('{y} 年 {m} 月新增 {n} 个', { y, m: j + 1, n: fmt(n) })}" style="height:${(100 * n) / max}%;${n ? '' : 'opacity:.08;'}"></b>`,
        )
        .join('')
      return `<button data-year="${y}" class="year ${current ? 'current ' : ''}${on ? 'on' : ''}" aria-pressed="${current}" aria-label="${said}" title="${said}"><span class="hist">${bars}</span><span class="tick">${y}</span></button>`
    })
    .join('')
}
function setYear(y) {
  state.year = y
  state.page = 0
  render()
}
function stop() {
  clearInterval(ticker)
  ticker = null
  $('#play').innerHTML = icon('play')
  $('#play').title = _('播放年度变化')
  $('#play').setAttribute('aria-label', $('#play').title)
}
$('#play').onclick = () => {
  if (ticker) {
    stop()
    return
  }
  if (state.year === end) setYear(start)
  $('#play').innerHTML = icon('pause')
  $('#play').title = _('暂停')
  $('#play').setAttribute('aria-label', $('#play').title)
  ticker = setInterval(() => {
    setYear(state.year + 1)
    if (state.year >= end) stop()
  }, 1650)
}
let scrubbing = false
function scrub(e) {
  const box = $('#years').getBoundingClientRect()
  const year =
    Y[Math.min(Y.length - 1, Math.max(0, Math.floor(((e.clientX - box.x) * Y.length) / box.width)))]
  if (year !== state.year) setYear(year)
}
$('#years').onpointerdown = (e) => {
  stop()
  scrubbing = true
  $('#years').setPointerCapture(e.pointerId)
  scrub(e)
}
$('#years').onpointermove = (e) => {
  if (scrubbing) scrub(e)
}
$('#years').onlostpointercapture = () => (scrubbing = false)
$('#years').onclick = (e) => {
  const b = e.target.closest('[data-year]')
  if (b) {
    stop()
    setYear(+b.dataset.year)
  }
}
$('#mode').onclick = (e) => {
  let b = e.target.closest('[data-mode]')
  if (b) {
    stop()
    state.mode = b.dataset.mode
    setYear(state.year)
  }
}
$('#distMode').onclick = (e) => {
  if (e.target.dataset.dist) {
    state.dist = e.target.dataset.dist
    drawRanks()
  }
}
function chooseDomain(i) {
  state.dom = state.dom === i ? -1 : i
  state.page = 0
  render()
}
$('#ranks').onclick = (e) => {
  const b = e.target.closest('.rank')
  if (b) chooseDomain(+b.dataset.domain)
}
$('#activeFilters').onclick = (e) => {
  const b = e.target.closest('button')
  if (b) {
    state[b.dataset.clear] = -1
    state.page = 0
    render()
  }
}
let navigation = 0
async function view(v) {
  const token = ++navigation
  if ((v === 'trends' || v === 'list') && !ready) {
    try {
      await loadCatalog()
    } catch (err) {
      dataError(err)
      return
    }
    if (token !== navigation) return
  }

  coast.stop()
  $('#ocean').hidden = v !== 'ocean'
  if (v === 'ocean') {
    stopR()
    stop()
    $('#app').hidden = true
    $('#ridge').hidden = true
    $('#suggestions').hidden = true
    state.view = v
    pressed('nav button', 'view', v)
    $('#export').disabled = false
    window.scrollTo(0, 0)
    coast.show()
    return
  }
  stopR()
  stop()
  $('#app').hidden = v === 'front'
  $('#ridge').hidden = v !== 'front'
  $('#suggestions').hidden = true
  if (v === 'front') {
    state.view = 'front'
    pressed('nav button', 'view', 'ocean')
    $('#export').disabled = false
    window.scrollTo(0, 0)
    renderR()
    return
  }
  state.view = v
  state.page = 0
  $('#app').classList.remove('wide')
  $('#suggestions').hidden = true
  render()
  window.scrollTo(0, 0)
}
$('nav').onclick = async (e) => {
  const b = e.target.closest('button')
  if (b) {
    const v = b.dataset.view
    await view(v)
    saveAtlasRoute()
  }
}
$('#scope').onchange = (e) => {
  state.scope = e.target.value
  state.page = 0
  render()
}
const query = $('#query'),
  suggest = $('#suggestions')
query.oninput = () => {
  state.q = query.value.trim()
  state.page = 0
  render()
}

$('#clearQuery').onclick = () => {
  query.value = ''
  query.oninput()
  query.focus()
}
// Links and topics come with the catalogue pages, so fetch them before opening a repository.
function openDetail(id) {
  loadCatalog()
    .then(() => showDetail(rows[id]))
    .catch(dataError)
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.searchbox')) suggest.hidden = true
  const target = e.target.closest('[data-locate]')
  if (target) {
    modal.close()
    if (state.view !== 'ocean') view('ocean')
    coast.findRepo(rows[+target.dataset.locate])
    return
  }
  const detail = e.target.closest('[data-detail]')
  if (detail) {
    suggest.hidden = true
    openDetail(+detail.dataset.detail)
  }
  if (e.target.closest('[data-open-list]')) view('list')
  if (e.target.closest('.reset')) {
    Object.assign(state, { scope: 'all', topic: -1, dom: -1, q: '', year: end, mode: 'all', page: 0 })
    query.value = ''
    render()
  }
})
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  if (e.key === 'Escape') {
    suggest.hidden = true
    query.blur()
  }
  if (e.key === 'Enter' && e.target === query) {
    query.blur()
    view('list')
  }
  if (e.key === '/' && e.target !== query) {
    e.preventDefault()
    if (state.view === 'ocean') {
      coast.search()
      return
    }
    if (state.view === 'front') {
      if (L.level) selectLayer('bench')
      coast.search()
    } else query.focus()
  }
})
$('#export').onclick = () => {
  if (state.view === 'ocean') {
    coast.csv()
    return
  }
  if (state.view === 'front') {
    exportLayer()
    return
  }
  const quote = (v) => {
    let s = String(v)
    return '"' + (/^[=+@\-\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  }
  const sheetRows = [
    [
      '仓库',
      '创建日期',
      '主领域',
      '入选依据',
      '发布者',
      '点赞',
      '下载',
      '需申请或同意',
      '相关议题',
      '语言标签',
      'benchmark',
      'benchmark:official',
      'benchmark:eval-yaml',
      'Hub 链接',
      '快照日期',
    ].map((h) => _(h)),
    ...visible.map((r) => [
      r.id,
      day(r.d),
      tr(D[r.i][0]),
      tr(E[r.e]),
      r.owner,
      r.likes,
      r.dl,
      _(r.g ? '是' : '否'),
      r.t.map((j) => tr(T[j])).join(' / '),
      r.lang,
      r.tag,
      +(r.e === 0),
      r.yaml,
      repoURL(r),
      stamp,
    ]),
  ]
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob(['\ufeff', sheetRows.map((line) => line.map(quote).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  link.download = 'BenchAtlas-' + state.scope + '-' + visible.length + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  note(_('已导出 {n} 条记录', { n: fmt(visible.length) }))
}

listen('pause', () => {
  coast.stop()
  stopR()
  stop()
})
listen('view', (v) => view(v))
listen('task', (t) => {
  if (state.view !== 'ocean') view('ocean')
  coast.locate(t)
})
listen('layers', () => renderLayers())
listen('returnYear', (y) => coast.fromLayer(y))
listen('refresh', (scroll) => render(scroll))
listen('guide', () => scaleGuide())
$('#mapStamp').textContent = _('快照') + ' ' + stamp.replaceAll('-', '.')
for (const [key, on] of [['Zh', !en], ['En', en]])
  $(`[data-lang-${key.toLowerCase()}]`).classList.toggle('on', on)
$('#language').title = en ? '切换为中文' : 'Switch to English'
$('#language').setAttribute('aria-label', $('#language').title)
$('#language').lang = en ? 'zh' : 'en'
$('#language').onclick = switchLanguage
$('#method').onclick = () =>
  state.view === 'ocean' ? coast.guide() : state.view === 'front' ? scaleGuide() : showMethod()
export async function startAtlas() {
  const legacy = location.hash === '#map'
  await routeAtlas()
  if (legacy) coast.openPoints()
}
