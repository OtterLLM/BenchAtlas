import { F, Y, db, start } from './api.js'
import { R, disk, halo, turn, shade, stroke, stopR, renderR } from './front.js'
import { fmt, esc, icon, $, state, pressed, $$, emit, note } from './core.js'
import { ratio, xURL, world, showDiscipline } from './extent.js'
import { showDialog, modal } from './dialog.js'
import { dataNotes, humanNotes } from './notes.js'
import { en, t as _, list } from './i18n.js'
// The view is nested. Only the Bench geometry has a quantitative radius.
// Dataset islands are independent, overlapping keyword samples. Human points are invitations to explore.
const signals = F.signals
const levels = ['bench', 'dataset', 'human']
const L = { level: 0, selected: 'emg', human: 'motor', filter: 'all', wheel: 0, last: 0, gate: 0 }
const lensYears = (y = R.y) => (R.mode === 'one' ? [y] : Y.filter((k) => k <= y))
const maxSignal = Math.max(
  ...Object.values(signals).map((l) => Object.values(l.years).reduce((n, v) => n + v[0], 0)),
)
const allData = (y) => lensYears(y).reduce((total, k) => total + db.annual[k], 0)
function signalCounts(id, y = R.y) {
  const years = lensYears(y),
    v = signals[id].years
  return [0, 1, 2].map((i) => years.reduce((s, k) => s + v[k][i], 0))
}
function signalPanel(id) {
  const [label, question, copy, measure, hid] = dataNotes[id]
  const [n, b, m] = signalCounts(id)
  const entries = lensYears().flatMap((y) =>
    signals[id].years[y]
      .slice(3)
      .flatMap((a, k) =>
        a.map(([likes, downloads, repo, term]) => ({ likes, downloads, repo, term, y, k })),
      ),
  )
  const top = (k) =>
    entries.filter((t) => t.k === k).sort((a, b) => b.likes - a.likes || b.downloads - a.downloads)[0]
  const sources = [top(0), top(1)].filter(Boolean)
  const period = R.mode === 'all' ? _('截至 {y} 年', { y: R.y }) : _('{y} 年新建', { y: R.y })
  const counts = [
    [n, _('匹配仓库')],
    [b, _('评测候选')],
    [m, _('明确标记')],
  ]
  return (
    `<div class="scopeBrow">${_('数据集')} · ${period}</div><h2>${label}</h2>` +
    `<div class="rCounts">${counts.map(([v, name]) => `<div><strong>${fmt(v)}</strong><span>${name}</span></div>`).join('')}</div>` +
    (n
      ? `<div class="meter"><b style="width:${(100 * b) / n}%"></b></div><p class="measure">${_('评测候选占 {p} · 仓库数不等于观测覆盖率', { p: ratio(b, n) })}</p>`
      : `<p class="measure">${_('这段时间没有匹配到仓库，无法计算比例。')}</p>`) +
    `<div class="story"><h3>${question}</h3><p>${copy}</p><p>${measure}</p></div>` +
    `<button class="nextScale" data-human="${hid}"><span>${_('人类经验')}</span>${humanNotes[hid].name}</button>` +
    (sources.length
      ? `<h3 class="sourceHead">${_('仓库样例')}</h3>` +
        sources
          .map(
            (g) =>
              `<a class="lensSource" href="https://huggingface.co/datasets/${esc(g.repo)}" target="_blank" rel="noopener"><b>${esc(g.repo)}</b><small>${g.k ? _('评测候选') : _('数据集')} · ${g.y} · ${esc(g.term)}</small></a>`,
          )
          .join('')
      : '') +
    `<details class="lensTerms"><summary>${_('核对匹配词')}</summary><p>${terms(id)}</p></details>` +
    `<button data-table class="outline">${icon('chart', 16)}${_('对照 26 个学科')}</button>`
  )
}
const terms = (id) => list(signals[id].terms.map((q) => esc(q.replaceAll('-', ' '))))
function personPanel(id) {
  const h = humanNotes[id]
  return (
    `<div class="scopeBrow">${_('人类经验')} · ${h.group === 'far' ? _('间接观测') : _('亲身经验')}</div><h2>${h.name}</h2>` +
    `<div class="story lived"><h3>${h.title}</h3><p>${h.question}</p></div>` +
    `<section class="known"><h3>${_('已有的记录')}</h3><p>${h.known}</p></section>` +
    `<section class="gap"><h3>${_('还缺少什么')}</h3><p>${h.gap}</p></section>` +
    (h.ref ? `<div class="paper">${icon('book', 15)}${xURL(...h.ref)}</div>` : '') +
    (h.case
      ? `<button class="caseLink" data-depth="${h.case}">${h.case === 'ocean' ? _('比较测绘与影像覆盖') : _('查看 CO₂ 观测日历')}</button>`
      : '') +
    (h.related.length
      ? `<div class="returnLinks"><h3>${_('相关数据集')}</h3>` +
        h.related
          .map(
            (k) =>
              `<button class="nextScale" data-dataset="${k}"><span>${_('数据集')}</span>${dataNotes[k][0]}</button>`,
          )
          .join('') +
        '</div>'
      : `<p class="measure">${_('本次选取的十个方向没有单列粒子物理。')}</p>`)
  )
}
// Fixed layouts are explanatory, not geographic or measured distances. Pair coordinates for wide and narrow screens.
const positions = [
  {},
  {
    robot: [0.23, 0.21, 0.16, 0.08],
    touch: [0.13, 0.43, 0.17, 0.32],
    motion: [0.2, 0.68, 0.18, 0.55],
    emg: [0.39, 0.8, 0.18, 0.76],
    eeg: [0.42, 0.12, 0.52, 0.06],
    dialogue: [0.64, 0.17, 0.85, 0.08],
    geo: [0.83, 0.2, 0.84, 0.32],
    sea: [0.86, 0.47, 0.84, 0.55],
    climate: [0.69, 0.72, 0.81, 0.77],
    sky: [0.55, 0.87, 0.49, 0.88],
  },
  {
    motor: [0.23, 0.22, 0.21, 0.13],
    touch: [0.13, 0.55, 0.17, 0.36],
    mind: [0.44, 0.13, 0.54, 0.1],
    talk: [0.3, 0.78, 0.17, 0.67],
    sub: [0.84, 0.42, 0.81, 0.38],
    trench: [0.7, 0.75, 0.79, 0.69],
    ice: [0.52, 0.86, 0.42, 0.86],
    planet: [0.73, 0.16, 0.82, 0.16],
    time: [0.88, 0.66, 0.77, 0.89],
  },
]
const planes = [null, $('#dataPlane'), $('#humanPlane')]
const inSight = (i, k) => i === 1 || L.filter === 'all' || humanNotes[k].group === L.filter
function markerPosition(i, k, w, h) {
  const q = positions[i][k],
    j = w < 600 ? 2 : 0
  const padX = w < 600 ? Math.max(10, (405 - w) * 0.2) : Math.max(18, w * 0.02)
  const padY = w < 600 ? 22 : 16
  return [padX + (w - 2 * padX) * q[j], padY + (h - 2 * padY - 20) * q[j + 1]]
}
function randFor(seed) {
  let v = seed
  return () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0
    return v / 4294967296
  }
}
function drawIslands(i) {
  const el = planes[i],
    w = disk.clientWidth,
    h = disk.clientHeight
  if (!w || !h) return
  const canvas = el.querySelector('canvas'),
    ctx = canvas.getContext('2d'),
    ratio = Math.max(1.5, Math.min(2.5, devicePixelRatio || 1))
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  ctx.scale(ratio, ratio)
  const small = w < 600
  const nodes = el.querySelector('.nodes')
  const keys = Object.keys(positions[i]),
    now = i === 1 ? L.selected : L.human
  if (!nodes.childElementCount)
    nodes.innerHTML = keys
      .map((k) => '<button data-node="' + k + '"><i></i><b></b><small></small></button>')
      .join('')
  keys.forEach((k, num) => {
    const button = nodes.children[num],
      shown = inSight(i, k)
    button.hidden = !shown
    if (!shown) return
    const [x, y] = markerPosition(i, k, w, h),
      selected = now === k
    button.style.left = x + 'px'
    button.style.top = y + 'px'
    button.setAttribute('aria-pressed', String(selected))
    button.querySelector('b').textContent = i === 1 ? dataNotes[k][0] : humanNotes[k].name
    button.querySelector('small').textContent = i === 1 ? _('{n} 个仓库', { n: fmt(signalCounts(k)[0]) }) : ''
    const rnd = randFor((num + 1) * 95339),
      scale = Math.min(1.16, w / 910, h / 540)
    if (i === 1) {
      const [n, b] = signalCounts(k),
        intensity = Math.log1p(n) / Math.log1p(maxSignal)
      const rad = (26 + intensity * 55) * scale
      // A log-compressed sample of lights, clipped to a soft irregular patch.
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate((rnd() - 0.5) * 1.22)
      if (n) {
        halo(ctx, 0, 0, rad * 1.1, '#256658', 0.12)
        const dots = Math.round(16 + Math.log1p(n) * 30)
        for (let j = 0; j < dots; j++) {
          const ang = rnd() * turn,
            dist = Math.pow(rnd(), 0.7) * rad * (0.67 + 0.27 * Math.sin(ang * 3 + num) + rnd() * 0.43)
          const dx = dist * Math.cos(ang),
            dy = 0.58 * dist * Math.sin(ang)
          const lit = rnd() < b / n
          const sz = (0.38 + rnd() ** 4 * 1.16) * (small ? 0.78 : 1)
          const col = lit ? '#9e391c' : '#175847'
          ctx.fillStyle = shade(col, 0.26 + rnd() * 0.68)
          ctx.beginPath()
          ctx.arc(dx, dy, sz, 0, turn)
          ctx.fill()
          if (sz > 1.3) halo(ctx, dx, dy, sz * 4, col, 0.35)
        }
      }
      ctx.restore()
      button.classList.toggle('noMatches', n === 0)
    } else {
      const col = humanNotes[k].group === 'lived' ? '#693b61' : '#285577'
      button.style.setProperty('--pt', col)
      if (selected) halo(ctx, x, y, small ? 31 : 55, col, 0.14)
      for (let j = 0; j < 4; j++) {
        const a = rnd() * turn,
          d = (15 + 14 * j) * scale
        ctx.beginPath()
        ctx.arc(x, y, d, a, a + rnd() * 1.95 + 0.54)
        stroke(ctx, shade(col, selected ? 0.25 - j * 0.035 : 0.1 - j * 0.018), 0.85)
      }
    }
  })
}
function paintLayers() {
  if (state.view !== 'front') return
  if (L.level > 0) drawIslands(1)
  if (L.level === 2) drawIslands(2)
}
function renderLayers() {
  const i = L.level,
    t = levels[i],
    host = $('#ridge')
  host.dataset.level = t
  for (const j of [1, 2]) planes[j].inert = j !== i
  pressed('#scalePicker button', 'level', t)
  $('#humanLegend').hidden = i !== 2
  $('.rTimeline').hidden = $('#rimMode').hidden = i === 2
  $('#outerInfo').hidden = $('#innerLink').hidden = $('#layerKey').hidden = i === 0
  $('#scaleSource').textContent = i === 2 ? _('经验与观测示例') : 'Hugging Face'
  $('#rStamp').hidden = i === 2
  $('.intro p').textContent = [_('按年份查看任务'), _('十个方向 · 时间轴为全库数'), _('记录之外的经验与探索')][i]
  $('#export').title = [_('导出当前时段的任务样本'), _('导出十个方向的仓库统计'), _('导出人类经验与观测案例')][i]
  $('#zoomOut').disabled = i === 2
  $('#zoomOut').title = [_('缩远到数据集'), _('缩远到人类经验'), _('已在最外层')][i]
  $('#zoomIn').title = [_('放大地图'), _('回到评测'), _('回到数据集')][i]
  for (const el of [$('#zoomIn'), $('#zoomOut')]) el.setAttribute('aria-label', el.title)
  if (i === 0) return
  const core = $('#innerLink')
  const candidates = fmt(lensYears().reduce((n, y) => n + (world.years[y]?.[0][0][3] || 0), 0))
  core.innerHTML =
    i === 1
      ? `<b>${_('评测')}</b><small>${_('{n} 个评测候选', { n: candidates })}</small>`
      : `<b>${_('数据集')}</b><small>${_('点此放大')}</small>`
  core.setAttribute('aria-label', i === 1 ? _('放大查看评测地图') : _('放大查看数据集'))
  $('#layerKey').innerHTML =
    i === 1
      ? `<span><i></i>${_('匹配仓库')}</span><span><i></i>${_('评测候选')}</span><small>${_('点云示意')}</small>`
      : `<span><i></i>${_('亲身经验')}</span><span><i></i>${_('间接观测')}</span>`
  if (i === 1) {
    $$('#rYears button').forEach((b, j) => (b.querySelector('small').textContent = fmt(allData(Y[j]))))
  } else pressed('#humanFilters button', 'hfilter', L.filter)
  $('#outerInfo').innerHTML = i === 1 ? signalPanel(L.selected) : personPanel(L.human)
  paintLayers()
}
function saveAtlasRoute() {
  const target =
    state.view === 'front'
      ? levels[L.level]
      : state.view === 'ocean' && $('#ocean').dataset.side === '3d'
        ? 'volcano'
        : state.view
  try {
    history.replaceState(null, '', '#' + target)
  } catch {}
}
function selectLayer(next, save = true) {
  const i = typeof next === 'number' ? next : levels.indexOf(next)
  if (i < 0 || i > 2) return
  stopR()
  if (!i) {
    const year = R.y
    emit('view', 'ocean')
    emit('returnYear', year)
    return
  }
  L.level = i
  L.wheel = 0
  $('#outerInfo').scrollTop = 0
  renderR()
  if (save) saveAtlasRoute()
}
function zoomSteps(direction, x, y) {
  selectLayer(Math.min(2, Math.max(0, L.level - direction)))
}
$('#scalePicker').onclick = (e) => {
  const b = e.target.closest('button')
  if (b) selectLayer(b.dataset.level)
}
$('#zoomIn').onclick = () => zoomSteps(1)
$('#zoomOut').onclick = () => zoomSteps(-1)
$('#recenter').onclick = () => selectLayer(0)
$('#innerLink').onclick = () => selectLayer(L.level - 1)
$('#humanFilters').onclick = (e) => {
  const key = e.target.dataset.hfilter
  if (!key) return
  L.filter = key
  if (!inSight(2, L.human)) L.human = Object.keys(humanNotes).find((k) => inSight(2, k))
  $('#outerInfo').scrollTop = 0
  renderLayers()
}
function toRelated(type, id) {
  if (type === 1) L.selected = id
  else {
    L.human = id
    L.filter = 'all'
  }
  selectLayer(type)
  if (innerWidth <= 900) $('.terrain').scrollIntoView({ behavior: 'smooth', block: 'start' })
}
$('#outerInfo').onclick = (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.dataset) toRelated(1, b.dataset.dataset)
  if (b.dataset.human) toRelated(2, b.dataset.human)
  if ('table' in b.dataset) showDiscipline()
}
for (const i of [1, 2]) {
  planes[i].onclick = (e) => {
    const b = e.target.closest('[data-node]')
    if (!b || i !== L.level) return
    if (i === 1) L.selected = b.dataset.node
    else L.human = b.dataset.node
    $('#outerInfo').scrollTop = 0
    renderLayers()
    if (innerWidth <= 900) $('#inspector').scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}
$('.land').addEventListener(
  'wheel',
  (e) => {
    if (e.deltaY === 0 || (innerWidth <= 900 && !e.ctrlKey && matchMedia('(pointer:coarse)').matches))
      return
    if (e.target.closest('#scalePicker,#rimMode') || e.altKey || e.shiftKey) return
    e.preventDefault()
    const now = performance.now(),
      delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 150 : 1)
    if (now < L.gate) {
      L.last = now
      return
    }
    if (now - L.last > 190 || Math.sign(delta) !== Math.sign(L.wheel)) L.wheel = 0
    L.last = now
    L.wheel += delta
    if (Math.abs(L.wheel) < (e.ctrlKey ? 6 : 35)) return
    L.gate = now + 590
    zoomSteps(delta < 0 ? 1 : -1)
  },
  { passive: false },
)
// Two fingers change the semantic scale.
let pinch = 0
const pinchDistance = (e) =>
  Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
disk.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2) {
      pinch = pinchDistance(e)
    }
  },
  { passive: true },
)
disk.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length < 2) return
    if (e.cancelable) e.preventDefault()
    if (!pinch || e.touches.length !== 2) return
    const f = pinchDistance(e) / pinch
    if (f < 0.77 || f > 1.28) {
      zoomSteps(f > 1 ? 1 : -1)
      pinch = 0
    }
  },
  { passive: false },
)
disk.addEventListener(
  'touchend',
  () => {
    pinch = 0
  },
  { passive: true },
)
new ResizeObserver(paintLayers).observe(disk)
function scaleGuide() {
  const words = Object.keys(signals)
    .map((k) => `<li>${dataNotes[k][0]} · ${terms(k)}</li>`)
    .join('')
  const table = `<p><button class="outline" id="inTable">${_('查看独立的 26 学科统计')}</button></p>`
  const lexicon = `<details class="lensTerms"><summary>${_('十组匹配词')}</summary><ul>${words}</ul></details>`
  const body = en
    ? `<h3>One chart, three ranges</h3><p>Zoom out or in to change layers, or click a range name above. The centre leads back inward. Sizes and distances of the three layers are only illustrative and empty space measures nothing.</p>
<h3>Datasets</h3><p>Years follow the creation date of the repository; numbers under the timeline count every visible dataset repository. The number in the middle counts all evaluation candidates. The ten surrounding directions were chosen by hand to look at things that are recorded yet hard to measure. They may overlap and do not cover every repository.</p>
<p>One word list is searched in repository names, tags without a colon and the first 360 characters of the description. Examples are among the most-liked accessible matches. The number of dots grows with the logarithm of the repositories and their colour hints at the share of candidates; exact numbers are on the right. Keywords miss synonyms and catch repositories that merely mention a term. A repository count does not tell how much was observed.</p>${lexicon}${table}
<h3>Human experience and exploration</h3><p>Hollow points are examples worth asking about: things people live through but cannot fully express, and objects seen only in part or indirectly. All have been studied to some degree. Position, number and size say nothing about the share of human knowledge. There is no credible total here, and repository years do not apply.</p>`
    : `<h3>同一张图，三种范围</h3><p>缩小或放大可逐层切换，也可以直接点上方的范围名称。点中心回到内层。三层的大小和距离只是示意，留白不参与计量。</p>
<h3>数据集</h3><p>年份按 HF 仓库创建时间筛选，时间轴下方数字为全部可见数据集仓库。中间的评测数量包含所有候选。散布在周围的十个方向经过人工选择，用于观察有记录却仍难测量的问题。它们可以重叠，也不覆盖全部仓库。</p>
<p>用相同词表扫描仓库名、无冒号标签和简介的前 360 个字符。样例取各类中可直接访问、点赞最多的匹配仓库之一。每个点簇的点数按仓库数对数缩放，颜色示意候选占比。精确数请查右侧。关键词会漏掉别称或误收只提到术语的仓库，仓库个数无法反推真实观测量。</p>${lexicon}${table}
<h3>人类经验与探索</h3><p>空心点是可以追问的例子，包括人们能体验却很难完整表达的过程，以及目前只能局部或间接观测的对象。它们已有不同程度的研究与记录。点的位置、数量和大小都不表示人类认知的比例。这里没有可信的总量分母，也不按仓库年份切分。</p>`
  showDialog(_('从评测缩远到人类经验'), `<article>${body}</article>`)
  $('#inTable').onclick = () => {
    modal.close()
    showDiscipline()
  }
}
function exportLayer() {
  const table =
    L.level === 1
      ? [
          [_('时段'), _('方向'), _('匹配的 HF 数据集仓库'), _('评测候选'), _('明确标记'), _('关键词')],
          ...Object.keys(signals).map((k) => [
            R.mode === 'one' ? R.y : start + '–' + R.y,
            dataNotes[k][0],
            ...signalCounts(k),
            signals[k].terms.join(' / '),
          ]),
        ]
      : [
          [_('场景'), _('类别'), _('问题'), _('已有记录'), _('记录的局限'), _('资料'), _('相关方向')],
          ...Object.entries(humanNotes)
            .filter(([id]) => inSight(2, id))
            .map(([id, h]) => [
              h.name,
              h.group === 'far' ? _('间接观测') : _('亲身经验'),
              h.question,
              h.known,
              h.gap,
              h.ref?.[0] || '',
              h.related.map((k) => dataNotes[k][0]).join(' / '),
            ]),
        ]
  const file = new Blob(
    [
      '\ufeff',
      table.map((r) => r.map((c) => '"' + String(c).replaceAll('"', '""') + '"').join(',')).join('\r\n'),
    ],
    { type: 'text/csv;charset=utf-8' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = 'BenchAtlas-' + levels[L.level] + '-' + (L.level === 1 ? R.mode + R.y : L.filter) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  note(_('已导出 {n} 条记录', { n: table.length - 1 }))
}
function routeAtlas() {
  const h = location.hash.slice(1),
    v = ['trends', 'list'].includes(h)
      ? h
      : ['coverage', 'human', 'dataset'].includes(h)
        ? 'front'
        : 'ocean'
  if (v === 'front') {
    L.level = h === 'coverage' || h === 'dataset' ? 1 : h === 'human' ? 2 : 0
  }
  emit('view', v)
}
window.addEventListener('hashchange', routeAtlas)

export {
  saveAtlasRoute,
  L,
  selectLayer,
  exportLayer,
  renderLayers,
  scaleGuide,
  routeAtlas,
  levels,
  signals,
  dataNotes,
  randFor,
}
