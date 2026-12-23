import { guidebook } from './guide.js'
import { index, data, annual, active, last, category, ventIndex, byDate } from './observations.js'
import { D, E, T, F, start, end, Y, ready, loadCatalog, rows, db } from './api.js'
import { coastline } from './terrain.js'
import { $, icon, fmt, pressed, esc, repoURL, note, dataError, state, emit, $$ } from './core.js'
import {
  at,
  tasks,
  yearlySamples,
  R,
  closestYear,
  sourceLink,
  listMatches,
  paperCards,
  radURL,
  turn,
  axisNames,
  halo,
  survey,
  openTask,
  membersOf,
  linksOf,
  gradeMark,
  gradeName,
  showOriginal,
} from './front.js'
import { modal, showDialog, content } from './dialog.js'
import { placeFor, parchment, openWater, typeface } from './chart.js'
import { purpose, descriptions } from './catalogue.js'
import { L, levels, selectLayer, randFor } from './layers.js'
import { volcanicScene } from './volcano.js'
import { whenIdle, cancelIdle } from './idle.js'
import { pointLayer, POINT_ZOOM, CLOUD_ZOOM } from './points.js'
import { seaSection } from './sea.js'
import { cosmosLayer } from './cosmos.js'
import { t as _, tr, list, en } from './i18n.js'
const share = (n, d) => (d ? ((100 * n) / d).toFixed(n / d < 0.1 ? 1 : 0) : 0) + '%'
const coast = (() => {
  const world = coastline(),
    relief = F.relief
  const frame = $('#voyage'),
    water = $('#water'),
    ink = water.getContext('2d'),
    under = $('#graticule'),
    sea = under.getContext('2d'),
    toponyms = $('#toponyms'),
    pen = toponyms.getContext('2d')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const names = [_('首见'), _('延续'), _('交汇'), _('淡出')],
    colors = ['#a23717', '#166255', '#774266', '#665d4f']
  const definitions = [
    _('当年的样本里第一次遇见这个问题。'),
    _('当年新建的仓库又测了往年出现的任务。'),
    _('两个往年已有的任务，首次在同一条样本里同时匹配。'),
    _('上年有匹配，当年新仓库中暂未匹配。'),
  ]
  const paths = [
    '<path d="M9 0L11.3 6.7 18 9l-6.7 2.3L9 18l-2.3-6.7L0 9l6.7-2.3Z" fill="currentColor"/>',
    '<circle cx="9" cy="9" r="5" fill="currentColor"/>',
    '<g stroke="currentColor" fill="none" stroke-width="1.7"><circle cx="6" cy="9" r="4.6"/><circle cx="12" cy="9" r="4.6"/></g>',
    '<circle cx="9" cy="9" r="5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="5 2"/>',
  ]
  const mark = (k) => '<svg viewBox="0 0 18 18" aria-hidden="true">' + paths[k] + '</svg>'
  const title = (h) => (h.a ? h.a.title + ' × ' + h.b.title : h.title)
  const listMembers = (h) => (h.a ? [h.a, h.b] : [h])
  // A language switch reloads the page. The reader's place on the map survives it.
  const kept = (() => {
    try {
      const v = JSON.parse(sessionStorage.getItem('benchatlas-place'))
      sessionStorage.removeItem('benchatlas-place')
      return v
    } catch {
      return null
    }
  })()
  let indexed = false,
    yr = Y.includes(kept?.yr) ? kept.yr : end,
    mode = kept?.mode === 'one' ? 'one' : 'all',
    basis = kept?.basis === 'read' ? 'read' : 'all',
    cursorYear = false,
    chosen = tasks[kept?.task] || null,
    focus = -1,
    cursor = 0,
    timer = 0,
    animate = null,
    raf = 0,
    hover = null,
    grip = kept?.grip === 'turn' ? 'turn' : 'pan' // what a plain drag does
  let width = 1,
    height = 1,
    dpr = 1,
    zoom = kept?.zoom || 1,
    unit = 1, // pixels per world unit at zoom 1
    scale = 1, // and now
    dx = kept?.dx || 0,
    dy = kept?.dy || 0,
    cx = 0, // the middle of the land on screen
    cy = 0,
    points = [],
    labels = [],
    linkHits = [],
    bgKey = ''
  addEventListener('benchatlas:leave', () => {
    if (state.view !== 'ocean') return
    try {
      sessionStorage.setItem(
        'benchatlas-place',
        JSON.stringify({ yr, mode, basis, task: chosen?.id, zoom, dx, dy, grip, yaw: cam.yaw, pitch: cam.pitch }),
      )
    } catch {}
  })
  // Height follows publishers and repositories on one logarithmic scale for every year.
  // The scale is fitted once per layout so that land keeps a readable share of the sheet.
  function radius(f) {
    const n = basis === 'read' ? f.read : f.repos
    if (!n) return 0
    const authors = basis === 'read' ? Math.max(1, (f.authors * f.read) / f.repos) : f.authors
    return relief.base + relief.authors * Math.log1p(authors) + relief.repos * Math.log1p(n)
  }
  const present = (f) => (basis === 'read' ? f.read : f.repos) > 0
  function sites(y = yr) {
    return tasks.map((t) => {
      const f = at(t, y, mode)
      return { t, x: t.x, y: t.y, radius: radius(f), kind: Math.min(category(t, y), 2) }
    })
  }
  const iconStyle = (k) => 'style="--oColor:' + colors[k] + '"'
  const taskTag = (k, txt) =>
    '<span class="oMark" ' + iconStyle(k) + '>' + mark(k) + (txt || names[k]) + '</span>'
  const inView = (t) => present(at(t, yr, mode))
  const kindOf = (h) => (h.a ? 2 : Math.min(category(h, yr), 3))
  const listOf = (k) => data.get(yr).groups[k]
  const periodOf = (h) => (h.a ? h.year : last(h, yr))
  const rowSet = (h) =>
    h.a
      ? h.rows
      : !periodOf(h)
        ? []
        : pin && h === chosen
          ? yearlySamples(h, pin.repo.y).filter((o) => o.repo === pin.repo)
          : yearlySamples(h, periodOf(h))
  // Open on a task that has a checked paraphrase, so the first card explains itself.
  const bestTask = (y) => {
    const told = (t) => t.examples.some((e) => e.repo.y === y)
    const groups = data.get(y).groups
    return groups[0].find(told) || groups[1].find(told) || groups[0][0] || groups[1][0] || tasks[0]
  }
  function stop() {
    clearInterval(timer)
    timer = 0
    const b = $('#sPlay')
    b.innerHTML = icon('play', 20)
    b.setAttribute('aria-label', _('从最早一年开始播放'))
    b.title = _('播放疆域演变')
  }
  function show() {
    if (location.hash === '#volcano') side = true
    else if (location.hash === '#plan') side = false
    if (!indexed) {
      index(basis)
      indexed = true
      allVents = ventIndex()
    }
    if (!chosen) chosen = bestTask(yr)
    setCamera(side ? '3d' : '2d', true)
    $('#export').title = _('导出当前地图的任务与仓库对应关系')
    update(false)
    rehearse()
  }
  /** In idle moments, get the side view ready so that the first tilt of the plan runs smoothly. */
  function rehearse() {
    if (side || !window.requestIdleCallback) return
    const chores = [0.4, 0.73].map((k) => () => world.render([], k, null, [], true))
    for (const y of Y.filter((y) => y < yr))
      chores.push(() => historySea.remember(basis + '/' + mode, y, historicalField))
    const next = (idle) => {
      if (!chores.length) return cosmos.prepare(idle)
      chores.shift()()
      requestIdleCallback(next)
    }
    requestIdleCallback(next, { timeout: 4000 })
  }
  // The repository layer needs the whole catalogue, 1.7 MB. It loads once the map is up, and its
  // stars are laid out in idle moments, so that the layer opens at once. Readers who save data
  // or have a slow line fetch it when they reach for the layer.
  let stocking = 0
  function stockUp() {
    cancelIdle(stocking)
    const line = navigator.connection
    if (!ready && (line?.saveData || /2g|3g/.test(line?.effectiveType))) return
    const lay = (idle) => {
      if (!markers.warm({ yr, mode, basis, chosen }, idle)) stocking = whenIdle(lay)
    }
    stocking = whenIdle(() => loadCatalog(true).then(() => (stocking = whenIdle(lay)), () => {}), 4000)
  }
  // The badge stays on top of the panel: every number below it describes a sample.
  function badge() {
    const s = mode === 'all' ? survey.until[yr] : survey.years[yr]
    const read = s.charted - s.cards
    const used = basis === 'read' ? read : s.charted
    $('#sampleBadge').innerHTML =
      `<div class="seal" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M32 3l5 5 7-3 3 7 7 0 1 7 7 3-3 7 4 6-5 5 1 7-7 2-2 7-7-1-4 6-7-3-7 3-4-6-7 1-2-7-7-2 1-7-5-5 4-6-3-7 7-3 1-7 7 0 3-7 7 3z"/><circle cx="32" cy="32" r="19"/><text x="32" y="${en ? 35.5 : 37}">${_('抽样')}</text></svg></div>` +
      `<div class="sampleText"><strong>${_('本栏为抽样结果')}</strong>` +
      `<p>${mode === 'all' ? _('截至 {y} 年', { y: yr }) : _('{y} 年新建', { y: yr })} · ${_('{n} / {all} 个候选仓库参与地形', { n: '<b>' + fmt(used) + '</b>', all: fmt(s.candidates) })}</p>` +
      `<div class="sampleBar" role="img" aria-label="${_('通过题目级筛查 {a}，未通过 {b}，未归类 {c}', { a: share(read, s.candidates), b: share(s.cards, s.candidates), c: share(s.candidates - s.charted, s.candidates) })}"><i style="width:${(100 * read) / s.candidates}%"></i><i class="${basis === 'read' ? 'off' : ''}" style="width:${(100 * s.cards) / s.candidates}%"></i></div>` +
      `<div class="sampleKey"><span title="${_('抽样读过仓库里的具体题目，内容对得上某项任务')}"><i></i>${_('通过题目级筛查')} ${share(read, s.candidates)}</span><span title="${_('没有可读的题目，或题目对不上任何任务，只能按名称、标签和简介归类')}" class="${basis === 'read' ? 'off' : ''}"><i></i>${_('未通过')} ${share(s.cards, s.candidates)}</span><span title="${_('信息不足，不参与地形')}"><i></i>${_('未归类')} ${share(s.candidates - s.charted, s.candidates)}</span><button id="sampleScope">${_('抽样说明')}</button></div></div>`
    $('#sampleScope').onclick = scope
  }
  function update(morph) {
    leave()
    const before = points,
      vents = currentHeat
    R.y = yr
    R.mode = mode
    currentHeat = allVents.filter((v) => byDate(v, yr, mode))
    points = sites()
    animate =
      morph && before.length === points.length && !calm.matches
        ? { vents, from: before, time: performance.now() }
        : null
    const count = tasks.filter(inView).length
    $('#charted').innerHTML =
      mode === 'all'
        ? _('截至 {y} 年 · 累计 {n} 项任务', { y: `<b>${yr}</b>`, n: `<b>${count}</b>` })
        : _('{y} 年 · 当年 {n} 项任务', { y: `<b>${yr}</b>`, n: `<b>${count}</b>` })
    $('#ventList').textContent = _('{n} 座火山', { n: currentHeat.length })
    $('#sHeading').innerHTML = `<strong>${_('{y} 年的变化', { y: yr })}</strong><small>${_('样本内统计')}</small>`
    badge()
    $('#oldCoast').disabled = yr === start
    $('#oldCoast').setAttribute('aria-pressed', String(overlay && yr > start))
    pressed('#sModes button', 'oMode', mode)
    const screened = $('#screened')
    screened.setAttribute('aria-pressed', String(basis === 'read'))
    screened.title =
      basis === 'read'
        ? _('正在筛查。点击取消，恢复全部已归类的仓库')
        : _('点击筛查：只留下具体题目（instance-level）对得上任务的仓库')
    $('#sYears').innerHTML = Y.map(
      (y) =>
        `<button data-oy="${y}" class="${y <= yr ? 'lit ' : ''}${y === yr ? 'now' : ''}" aria-pressed="${yr === y}">` +
        `<strong>${y}</strong><i></i><small>${_('新增 {n}', { n: data.get(y).groups[0].length })}</small></button>`,
    ).join('')
    panel()
    draw()
    stockUp()
  }
  function change(y, keep = false, run = false) {
    if (!run) stop()
    markers.select(null)
    yr = y
    cursor = 0
    focus = -1
    pin = null
    cursorYear = false
    if (!(isRepository() && markers.filter === 'task') && (!keep || chosen.a || !inView(chosen)))
      chosen = bestTask(yr)
    if (isRepository() && markers.filter === 'task' && !inView(chosen)) cursorYear = true

    $('#logScroll').scrollTop = 0
    update(true)
  }
  function pick(h, opts = {}) {
    stop()
    leave()
    if (modal.open) modal.close()
    if (!h) return
    if (!opts.pin) markers.select(null)
    const prior = yr,
      before = mode
    if (opts.y) yr = opts.y
    if (!h.a && yr < h.first) yr = h.first
    if (opts.pin && opts.pin.repo.y > yr) yr = opts.pin.repo.y
    if (!h.a && (!active(h, yr) || (opts.pin && opts.pin.repo.y !== yr))) mode = 'all'
    focus = opts.group ?? -1
    cursorYear = false
    cursor = 0
    chosen = h
    pin = opts.pin || null
    if (opts.fit && !side) {
      if (h.a) {
        dx = dy = 0
        zoom = 1
      } else {
        zoom = Math.max(zoom, 2.6)
        rect()
        aim(h)
      }
    }
    $('#logScroll').scrollTop = 0
    if (before !== mode || prior !== yr) update(true)
    else {
      panel()
      request()
    }
    if (opts.reveal && innerWidth <= 900)
      $('#mapLog').scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  function showList(k) {
    const a = listOf(k)
    if (!a.length) return
    stop()
    const lines = a
      .map((h, i) => {
        const z = h.a ? yr : last(h, yr)
        const s = h.a ? null : annual(h, z)
        return (
          `<button data-oset="${k}" data-oi="${i}"><span>${esc(title(h))}<small>` +
          (h.a
            ? esc(h.rows[0].repo.id) + ' · ' + (h.checked ? _('已核对题意') : _('自动识别'))
            : z + ' · ' + _('{a} 个发布者', { a: fmt(s.authors) })) +
          `</small></span><b>${h.a ? _('{n} 行', { n: fmt(h.count) }) : _('{n} 个仓库', { n: fmt(s.repos) })}</b></button>`
        )
      })
      .join('')
    showDialog(
      `${yr} · ${names[k]} ${a.length}`,
      `<p class="oText">${definitions[k]}${k === 2 ? ' ' + _('至少两个发布者的样本支持，或经逐题核对，才列入。每对展示一条代表样本。') : ''}</p>` +
        `<div class="oList" ${iconStyle(k)}>${lines}</div>`,
    )
  }
  function story(h, e) {
    if (e?.text) return esc(e.text)
    if (h.a) return _('这行同时匹配了「{a}」与「{b}」。', { a: h.a.title, b: h.b.title })
    if (e?.field === '@near') return _('这道题与「{t}」的题意相近，由语义模型归入。', { t: esc(h.title) })
    if (e?.field === '@config') return _('配置名「{c}」指向这项任务。', { c: esc(e.cfg) })
    return _('题目中的「{f}」字段匹配了这项任务的规则。', { f: esc(e?.field || '') })
  }
  function strip(h, count, k) {
    const mx = Math.max(1, ...Y.map(count))
    return (
      `<div class="oStrip" ${iconStyle(k)}>` +
      Y.map(
        (y) =>
          `<button data-time="${y}" class="${yr === y ? 'here ' : ''}${count(y) ? '' : 'void'}" title="${y} · ${h.a ? _('{n} 行', { n: count(y) }) : _('{n} 个仓库', { n: fmt(count(y)) })}" aria-pressed="${yr === y}"><div><i style="--h:${Math.max(2, Math.ceil((count(y) * 26) / mx))}px"></i></div>${y}</button>`,
      ).join('') +
      '</div>'
    )
  }
  function repositoryCard(r) {
    const links = linksOf(r)
    $('#oFocus').innerHTML =
      `<div class="oSub"><b>${links.length ? gradeName[Math.min(...links.map((l) => l.grade))] : _('未归类')} · ${r.y}</b><button data-detail="${r.j}">${_('仓库详情')}</button></div>` +
      `<h2 class="oTitle repoLabel">${esc(r.id)}</h2><p class="oText">${esc(tr(D[r.i][0]))} · ${esc(tr(E[r.e]))}</p>` +
      `<p class="oText">${r.t.map((k) => esc(tr(T[k]))).join(' · ') || _('暂无细分议题')}</p>` +
      (links.length
        ? `<div class="nearby"><h3>${_('归入的任务')}</h3>${links
            .map(
              ({ t, n, grade }) =>
                `<button class="relatedO" data-ot="${t.id}">${gradeMark(grade)}${esc(t.title)}<small>${n ? _('{n} 行', { n }) : _('未通过题目级筛查')}</small></button>`,
            )
            .join('')}</div>`
        : `<section class="oCard"><strong>${_('未归类')}</strong><p>${_('没有读到可归类的题目，简介也不够明确。位置参考相近仓库，此点不参与地形和年度统计。')}</p></section>`) +
      `<p class="oFoot">${_('下载 {d} · 点赞 {l}', { d: fmt(r.dl), l: fmt(r.likes) })}</p>` +
      `<div class="oLinks"><a target="_blank" rel="noopener" href="${repoURL(r)}">Hugging Face</a><button data-unselect>${_('返回任务')}</button></div>`
    $('#logScroll').scrollTop = 0
  }
  let shown = 0
  function panel() {
    const token = ++shown
    const d = data.get(yr),
      h = chosen,
      k = kindOf(h)
    $('#sCounters').innerHTML = d.groups
      .map(
        (arr, i) =>
          `<button ${iconStyle(i)} data-oc="${i}" aria-pressed="${i === focus}" class="${i === focus ? 'on' : ''}" ${arr.length ? '' : 'disabled'} title="${definitions[i]}">${mark(i)}${names[i]}<strong>${arr.length}</strong></button>`,
      )
      .join('')
    $('#scopeLine').innerHTML = side
      ? _('拖动平移，滚轮缩放，拖罗盘旋转或翻到俯视。点山体查任务，点火山口查仓库，点水下山脊回看那一年。')
      : isRepository()
        ? `<span class="starKey"><i></i>${_('通过题目级筛查')}<i></i>${_('未通过')}<i></i>${_('未归类')}</span>${_('每个光点是一个仓库，越大越热门（下载与点赞）。继续放大，会亮起更多仓库。')}`
        : _('拖动平移，滚轮缩放，拖罗盘旋转或翻到侧视。点地名下钻，点测点看题目。各年按仓库创建时间统计。')
    const r = markers.selected
    if (isRepository() && r?.links && !pin) {
      repositoryCard(r)
      return
    }
    const count = (n) => (h.a ? (n === h.year ? h.count : 0) : annual(h, n).repos)
    if (!h.a && cursorYear && !active(h, yr)) {
      const next = closestYear(h, yr)
      $('#oFocus').innerHTML =
        `<div class="oSub">${_('当前年份未匹配')}</div><h2 class="oTitle">${esc(h.title)}</h2>${strip(h, count, 3)}` +
        `<section class="oCard"><p>${_('{y} 年新建的仓库中未匹配到这个任务。样本首见于 {first} 年。', { y: yr, first: h.first })}</p>` +
        `<div class="oLinks"><button data-time="${next}">${_('查看 {y} 年', { y: next })}</button></div></section>`
      return
    }
    // Row numbers live in the task shard. Totals show at once, samples follow.
    if (!h.a && !h.detail)
      openTask(h)
        .then(() => token === shown && panel())
        .catch(dataError)
    const items = listOf(k),
      idx = items.indexOf(h),
      year = pin?.repo.y ?? periodOf(h),
      rowsFor = rowSet(h),
      e = rowsFor[cursor % rowsFor.length]
    let sub,
      subTitle = names[k]
    if (h.a) {
      subTitle = names[2] + ' · ' + (h.checked ? _('已核对题意') : _('自动识别'))
      sub = _('两项任务分别首见于 {a} 和 {b} 年，{y} 年首次在同一条样本中匹配。', {
        a: h.a.first,
        b: h.b.first,
        y: h.year,
      })
    } else if (k === 3) {
      if (year < yr - 1) subTitle = _('历史记录')
      sub = _('{y} 年新仓库中未匹配。最近记录在 {z} 年，以下展示那一年的样本。', { y: yr, z: year })
    } else {
      const n = annual(h, yr)
      sub =
        (k === 0
          ? yr === start
            ? _('首批样本')
            : _('样本首见')
          : _('初见于 {y} 年', { y: h.first })) +
        ' · ' +
        _('当年 {n} 个新仓库', { n: fmt(n.repos) })
    }
    const f = h.a ? null : at(h, yr, mode)
    const contributors = f
      ? `<button id="contributors" data-contributors>${placeFor(h).map(esc).join(' / ')} · ${_('{a} 个发布者', { a: fmt(f.authors) })} · ${_('{n} 个仓库', { n: fmt(f.repos) })}</button>` +
        `<p class="gradeLine">${gradeMark(1)}${_('通过题目级筛查')} ${fmt(f.read)}　${gradeMark(3)}${_('未通过')} ${fmt(f.repos - f.read)}</p>`
      : ''
    const flip =
      rowsFor.length > 1
        ? `<div class="flip"><button data-skip="-1" aria-label="${_('上一条样本')}">${icon('prev', 15)}</button><span>${cursor + 1} / ${fmt(rowsFor.length)}</span><button data-skip="1" aria-label="${_('下一条样本')}">${icon('next', 15)}</button></div>`
        : ''
    const card = e
      ? `<section class="oCard"><div class="oSub"><strong>${_('{y} 年样本', { y: year })}${h.a ? ' · ' + _('同一行') : ''}</strong>${flip}</div>` +
        `<p>${story(h, e)}</p><div class="original"></div>${sourceLink(e, e.row)}` +
        `<div class="cardFoot"><button data-original>${_('读取原题')}</button>${pin ? '' : `<button data-detail="${e.repo.j}">${_('评测目标与抽样')}</button>`}</div></section>`
      : `<section class="oCard quiet"><p>${h.detail || h.a ? _('这一年的仓库都未通过题目级筛查，没有可展示的题目行。') : _('正在取样本索引…')}</p></section>`
    const related = h.a ? [h.a, h.b] : d.groups[2].filter((p) => p.a === h || p.b === h).slice(0, 3)
    const nearby = pin
      ? `<div class="nearby"><h3>${_('抽样命中的任务')}</h3>` +
        pin.members
          .map(
            (t) =>
              `<button class="relatedO" data-pinmember="${t.id}">${esc(t.title)}<small>${_('{n} 行', { n: pin.counts.get(t) })}</small></button>`,
          )
          .join('') +
        '</div>'
      : related.length
        ? `<div class="nearby"><h3>${h.a ? _('交汇的任务') : _('与它首次交汇')}</h3>` +
          related
            .map((t) =>
              t.a
                ? `<button data-show-pair="${t.id}" class="relatedO">${esc((t.a === h ? t.b : t.a).title)}<small>${_('{n} 行', { n: t.count })}</small></button>`
                : `<button class="relatedO" data-ot="${t.id}">${esc(t.title)}<small>${_('{y} 年首见', { y: t.first })}</small></button>`,
            )
            .join('') +
          '</div>'
        : ''
    const buttons = [
      pin
        ? `<button data-detail="${pin.repo.j}">${_('仓库详情')}</button><button data-ot="${h.id}">${_('全部来源')}</button>`
        : h.a
          ? ''
          : `<button data-oallrows>${_('当年样本')}</button><button data-total>${_('累计来源')}</button><button data-see-points>${_('在地图查看关联仓库')}</button>`,
      items.length > 1 && !pin
        ? `<button data-another="${k}">${k === 2 ? _('下一对') : _('下一项')}${icon('next', 15)}</button>`
        : '',
    ].join('')
    const tags = h.a
      ? ''
      : `<p class="oFoot">${h.coords.map(esc).join(' · ')}${h.mined ? ' · ' + (h.named ? _('自动发现，已命名') : _('自动发现，待命名')) : ''}</p>`
    $('#oFocus').innerHTML = pin
      ? `<div class="oSub"><b>${_('评测仓库')}</b><button data-detail="${pin.repo.j}">${_('仓库详情')}</button></div>` +
        `<h2 class="oTitle repoLabel">${esc(pin.repo.id)}</h2>${purpose(pin.repo)}` +
        `<p class="oText">${_('{y} 年 · {m} 项任务 · {n} 行匹配样本。位置取决于匹配行最多的任务。', { y: pin.repo.y, m: pin.members.length, n: pin.total })}</p>${nearby}` +
        `<h3 class="sampleTag">${_('样本任务')} · ${esc(h.title)}</h3>${card}<div class="oLinks">${buttons}</div>${tags}`
      : `<div class="oSub">${taskTag(k, subTitle)}<button data-oall="${k}">${idx >= 0 ? idx + 1 + ' / ' + items.length + ' · ' : ''}${_('查看列表')} ${icon('list', 15)}</button></div>` +
        `<h2 class="oTitle">${esc(title(h))}</h2><p class="oText">${sub}</p>${contributors}${strip(h, count, k)}${card}<div class="oLinks">${buttons}</div>${tags}${nearby}`
  }
  $('#sCounters').onclick = (e) => {
    const b = e.target.closest('[data-oc]')
    if (!b) return
    const k = +b.dataset.oc
    if (focus === k) {
      focus = -1
      panel()
      request()
      return
    }

    const item = listOf(k)[0]
    pick(item, { group: k, fit: true })
  }
  $('#oFocus').onclick = async (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const a = b.dataset,
      h = chosen
    stop()
    if (a.original !== undefined) {
      const set = rowSet(h)
      b.hidden = true
      showOriginal($('#oFocus .original'), set[cursor % set.length])
      return
    }
    if (a.pinmember !== undefined) {
      pick(tasks[+a.pinmember], { pin })
      return
    }
    if (a.oall !== undefined) {
      showList(+a.oall)
      return
    }
    if (a.another !== undefined) {
      const k = +a.another,
        g = listOf(k)
      pick(g[(g.indexOf(h) + 1) % g.length], { fit: true, group: focus })
      return
    }
    if (a.skip) {
      const n = rowSet(h).length
      cursor = (cursor + +a.skip + n) % n
      panel()
      return
    }
    if (a.unselect !== undefined) {
      markers.select(null)
      panel()
      request()
      return
    }
    if (a.seePoints !== undefined) {
      await repositoryView()
      openPoints('task')
      $('#repoBar [data-points="task"]').click()
      if (innerWidth <= 900) frame.scrollIntoView({ block: 'center' })
      return
    }
    if (a.contributors !== undefined) {
      await openTask(h).catch(dataError)
      if (!h.detail) return
      const members = membersOf(h, yr, mode).sort(
        (u, v) => u.grade - v.grade || v.n - u.n || v.repo.likes - u.repo.likes,
      )
      const f = at(h, yr, mode)
      showDialog(
        h.title + ' · ' + _('山体来源'),
        `<article><p>${mode === 'all' ? _('截至 {y} 年', { y: yr }) : _('{y} 年新建', { y: yr })}：${_('{a} 个发布者的 {n} 个仓库归入这项任务。山体随发布者和仓库数的对数增长。', { a: fmt(f.authors), n: fmt(f.repos) })}</p><div class="oList">` +
          members
            .slice(0, 200)
            .map(
              ({ repo, grade, n }) =>
                `<button data-detail="${repo.j}"><span>${gradeMark(grade)}${esc(repo.id)}<small>${repo.y} · ${gradeName[grade]}</small></span><b>${n ? _('{n} 行', { n }) : ''}</b></button>`,
            )
            .join('') +
          `</div>${members.length > 200 ? `<p class="foot">${_('仅列出前 {n} 个仓库。', { n: 200 })}</p>` : ''}</article>`,
      )
      return
    }
    if (a.total !== undefined) {
      const m = R.mode
      R.mode = 'all'
      listMatches(h)
      R.mode = m
      return
    }
    if (a.oallrows !== undefined) {
      const old = R.y
      R.y = periodOf(h)
      listMatches(h, undefined, true)
      R.y = old
      return
    }
    if (a.time) {
      markers.select(null)
      const year = +a.time
      if (h.a) {
        if (year !== h.year) {
          note(_('{y} 年没有匹配这对任务的共同样本', { y: year }))
          return
        }
      } else if (!active(h, year)) {
        yr = year
        cursorYear = true
        cursor = 0
        pin = null
        focus = -1
        update(true)
        return
      }
      pick(h, { y: year })
      return
    }
    if (a.showPair) pick(listOf(2).find((p) => p.id === a.showPair))
    if (a.ot !== undefined) pick(tasks[+a.ot])
  }
  $('#sModes').onclick = (e) => {
    const b = e.target.closest('[data-o-mode]')
    if (!b || mode === b.dataset.oMode) return
    stop()
    markers.select(null)
    mode = b.dataset.oMode
    focus = -1
    pin = null
    cursor = 0
    cursorYear = false
    if (!chosen.a && !inView(chosen)) chosen = bestTask(yr)
    update(true)
  }
  $('#screened').onclick = () => {
    stop()
    basis = basis === 'read' ? 'all' : 'read'
    index(basis)
    if (!chosen.a && !inView(chosen)) chosen = bestTask(yr)
    update(true)
    const s = mode === 'all' ? survey.until[yr] : survey.years[yr]
    note(
      basis === 'read'
        ? _('已加题目级筛查：留下 {a} 个仓库，移出 {b} 个', { a: fmt(s.charted - s.cards), b: fmt(s.cards) })
        : _('已取消筛查，恢复全部 {n} 个已归类的仓库', { n: fmt(s.charted) }),
    )
  }
  $('#sYears').onclick = (e) => {
    const b = e.target.closest('[data-oy]')
    if (b) change(+b.dataset.oy)
  }
  $('#sPlay').onclick = () => {
    if (timer) {
      stop()
      return
    }
    change(start, false, true)
    const b = $('#sPlay')
    b.title = _('暂停播放')
    b.setAttribute('aria-label', b.title)
    b.innerHTML = icon('pause', 19)
    timer = setInterval(() => {
      change(yr + 1, false, true)
      if (yr === end) stop()
    }, 2800)
  }
  function search() {
    showDialog(
      _('定位任务与样本'),
      `<label class="search">${icon('search')}<input id="sQuery" type="search" placeholder="${_('搜索任务、题意、仓库或论文')}" autocomplete="off"></label><div id="oResults"></div>`,
    )
    const input = $('#sQuery')
    const refresh = () => {
      if (!input.isConnected) return
      const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
      const result = tasks.filter((t) => words.every((w) => t.search.includes(w)))
      result.sort((a, b) => at(b, yr, 'one').repos - at(a, yr, 'one').repos || b.first - a.first)
      const html = result
        .slice(0, 80)
        .map((t) => {
          const told =
            words.length &&
            t.examples.find((g) => words.every((w) => (g.text + ' ' + g.repo.id).toLowerCase().includes(w)))
          const s = at(t, end, 'all')
          return (
            `<button class="fineRow" data-ot="${t.id}" data-year="${told ? told.repo.y : active(t, yr) ? yr : last(t, yr) || t.first}"><span>${esc(t.title)}<small>` +
            `${_('{y} 年首见', { y: t.first })} · ${_('{n} 个仓库', { n: fmt(s.repos) })} · ${t.coords.map(esc).join(' / ')}</small></span>` +
            (told ? `<p>${esc(told.text)}</p>` : '') +
            '</button>'
          )
        })
        .join('')
      const extra = words.length ? paperCards(words) : ''
      const candidates =
        words.length && ready
          ? rows
              .filter((r) =>
                words.every((w) => (r.id + ' ' + (descriptions[r.id] || []).join(' ')).toLowerCase().includes(w)),
              )
              .sort((a, b) => b.likes - a.likes || a.id.length - b.id.length)
              .slice(0, 16)
          : []
      $('#oResults').innerHTML =
        extra +
        (words.length && !ready ? `<p class="oText">${_('正在取全部仓库名…')}</p>` : '') +
        (candidates.length
          ? `<div class="fineMeta">${_('在地图定位仓库')}</div>` +
            candidates
              .map(
                (r) =>
                  `<button class="fineRow" data-locate="${r.j}"><span>${esc(r.id)}<small>${r.y} · ${esc(descriptions[r.id]?.[0] || list(linksOf(r).slice(0, 2).map(({ t }) => t.title)) || _('未归类'))}</small></span></button>`,
              )
              .join('')
          : '') +
        `<div class="fineMeta">${_('{n} 个任务 · 全部年份', { n: result.length })}</div>${html}` +
        (!html && !extra && !candidates.length && ready
          ? `<p class="oText">${_('没有找到。可尝试更短的关键词，或切换到仓库层。')}</p>`
          : '')
    }
    refresh()
    if (!ready) loadCatalog().then(refresh, dataError)
    input.oninput = refresh
    input.focus()
    input.onkeydown = (e) => {
      if (e.key === 'Enter') $('#oResults .fineRow')?.click()
    }
  }
  content.addEventListener(
    'click',
    (e) => {
      if (state.view !== 'ocean') return
      const b = e.target.closest('[data-ot],[data-oset],[data-dive],[data-open-task]')
      if (!b) return
      const a = b.dataset
      if (a.ot !== undefined) {
        pick(tasks[+a.ot], { fit: true, y: +a.year || undefined })
        return
      }
      if (a.oset) {
        pick(listOf(+a.oset)[+a.oi], { fit: true, group: +a.oset })
        return
      }
      if (a.openTask !== undefined) {
        e.stopImmediatePropagation()
        pick(tasks[+a.openTask], { fit: true })
        return
      }
      if (a.dive) {
        modal.close()
        if (a.sig) L.selected = a.sig
        if (a.dive === 'bench') return
        R.y = yr
        R.mode = 'one'
        L.level = levels.indexOf(a.dive)
        emit('view', 'front')
        selectLayer(a.dive)
      }
    },
    true,
  )
  async function csv() {
    try {
      await loadCatalog()
    } catch (err) {
      dataError(err)
      return
    }
    const out = [
      ['地图年', '统计口径', '大洲', '分区', '领域', '能力', '方法', '任务', '样本首见', '当年状态', '仓库', '仓库创建年', '题目级筛查', '匹配行数', '仓库链接', '评测目标（经核对）', '目标来源'].map((s) => _(s)),
    ]
    const visible = new Set(tasks.filter(inView))
    for (const r of rows) {
      if (mode === 'one' ? r.y !== yr : r.y > yr) continue
      for (const { t, n, grade } of linksOf(r)) {
        if (!visible.has(t) || (basis === 'read' && grade === 3)) continue
        out.push([
          yr,
          mode === 'all' ? _('累计') : _('当年'),
          ...placeFor(t),
          ...t.coords,
          t.title,
          t.first,
          names[category(t, yr)] || _('历史记录'),
          r.id,
          r.y,
          gradeName[grade],
          n,
          repoURL(r),
          descriptions[r.id]?.[0] || '',
          descriptions[r.id] ? 'https://arxiv.org/abs/' + descriptions[r.id][2] : '',
        ])
      }
    }
    const cell = (v) =>
      '"' +
      String(v)
        .replace(/^[=+@\-\t\r]/, "'$&")
        .replaceAll('"', '""') +
      '"'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(['\ufeff', out.map((r) => r.map(cell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    )
    a.download = 'BenchAtlas-frontier-' + yr + '-' + mode + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    note(_('已导出 {n} 条仓库与任务对应记录', { n: fmt(out.length - 1) }))
  }
  const { scope, depth, guide } = guidebook(() => yr, names, definitions, taskTag)
  $('#seek').onclick = search
  $('#seaGuide').onclick = guide
  $('#seaDepth').onclick = depth
  let fitted = false,
    view = { c: 1, b: 0 }
  /** One camera for both views. The plan is the same land seen from straight above. */
  function lens(z = zoom) {
    const pitch = side ? cam.pitch : 90,
      a = (pitch * Math.PI) / 180,
      c = Math.cos(cam.yaw),
      b = Math.sin(cam.yaw),
      s = Math.sin(a),
      e = Math.cos(a) * 2.86, // heights are drawn 2.86 times larger than distances
      small = width < 641,
      over = Math.max(0, (pitch - 66) / 24)
    // At the first zoom level the whole land stays in the frame however it is turned.
    const wide = Math.abs(c) * 500 + Math.abs(b) * 312,
      deep = (Math.abs(b) * 500 + Math.abs(c) * 312) * s,
      room = Math.min(1, (width - 34) / 2 / unit / wide, (height - (small ? 168 : 159)) / 2 / unit / deep),
      size = unit * z * room ** Math.max(0, Math.min(1, 2 - z))
    // The side view stands higher, to leave room for the water below it.
    const profile = Math.min(1, Math.max(0, (66 - pitch) / 23)),
      level = height / 2 + (small ? 32 + 6 * over : 17) - profile * height * (small ? 0.082 : 0.128)
    return { c, b, s, e, size, level, rise: size * e * 9 }
  }
  function rect() {
    width = frame.clientWidth
    height = frame.clientHeight
    if (!width || !height) return
    dpr = Math.min(2, Math.max(1.35, devicePixelRatio || 1))
    for (const can of side ? [eruption, toponyms, under] : [water, under])
      if (can.width !== Math.round(width * dpr) || can.height !== Math.round(height * dpr)) {
        can.width = Math.round(width * dpr)
        can.height = Math.round(height * dpr)
        bgKey = ''
      }
    const small = width < 620,
      before = unit
    unit = Math.max(
      0.18,
      Math.min((width - (small ? 15 : 34)) / 1105, (height - (small ? 168 : 159)) / 691),
    )
    if (fitted) {
      dx *= unit / before
      dy *= unit / before
    }
    fitted = true
    view = lens()
    const { c, b, size, level, rise } = view
    scale = size
    // Keep some land in sight, however far the reader drags.
    const farX = (500 * Math.abs(c) + 312 * Math.abs(b)) * scale + width * 0.18,
      farY = (312 * Math.abs(c) + 500 * Math.abs(b)) * scale + height * 0.12
    dx = Math.max(-farX, Math.min(farX, dx))
    dy = Math.max(-farY, Math.min(farY, dy))
    cx = width / 2 + dx
    cy = level + rise + dy
    ink.setTransform(dpr, 0, 0, dpr, 0, 0)
    sea.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  function background() {
    const overview = zoom < 1.35 && !side && Math.abs(Math.sin(cam.yaw / 2)) < 0.01,
      key = [width, height, yr, mode, overview].join('-')
    if (key === bgKey) return
    bgKey = key
    const count = Math.round(
      Y.filter((y) => (mode === 'all' ? y <= yr : y === yr)).reduce((n, y) => n + db.annual[y], 0) / 500,
    )
    const dial = compassBox(true)
    let spots = []
    if (overview) {
      const box = frame.getBoundingClientRect(),
        controls = ['.chartTitle', '#perspective', '#sModes', '#plotTools', '#seaGuide', '#seaDepth', '#oldCoast', '#compass', '.toolset']
          .map((q) => frame.querySelector(q)?.getBoundingClientRect())
          .filter((b) => b?.width)
          .map((b) => [b.left - box.left - 5, b.top - box.top - 5, b.right - box.left + 5, b.bottom - box.top + 5]),
        coast = Math.max(12, 25 * scale)
      spots = openWater(
        tasks.map((t) => [...screen(t), coast]),
        width,
        height,
        controls,
        width < 620 ? [44, 34] : [80, 58],
      )
    }
    parchment(sea, width, height, count, randFor(331), dial, spots)
  }
  function screen(t) {
    const { c, b } = view,
      u = (t.x - 500) * scale,
      v = (t.y - 312.5) * scale
    return [cx + c * u + b * v, cy + c * v - b * u]
  }
  /** The place on the map under a point of the plan. */
  function ground(x, y) {
    const { c, b } = view,
      u = (x - cx) / scale,
      v = (y - cy) / scale
    return [500 + c * u - b * v, 312.5 + b * u + c * v]
  }
  /** Draw in map units from here on. */
  function lay(ctx) {
    const { c, b } = view
    ctx.transform(c * scale, -b * scale, b * scale, c * scale, cx, cy)
    ctx.translate(-500, -312.5)
  }
  /** Move the plan so that a place lies in the middle. */
  function aim(t) {
    const { c, b } = view,
      u = (t.x - 500) * scale,
      v = (t.y - 312.5) * scale
    dx = -(c * u + b * v)
    dy = -(c * v - b * u)
  }
  /** Where the compass stands: its middle, or as boxes that labels stay clear of. */
  function compassBox(middle) {
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = $('#compass')
    if (middle) return [x + w / 2, y + w / 2]
    const boxes = []
    for (let v = 10; w && v < h + 10; v += 22) boxes.push({ x: x + w / 2, y: y + v, w: w + 6, size: 16 })
    return boxes
  }
  function arc(p, bold) {
    const [x, y] = screen(p.a),
      [u, v] = screen(p.b)
    const len = Math.hypot(x - u, y - v),
      d = Math.min(48, len * 0.32)
    if (!len) return
    const a = (x + u) / 2 + ((v - y) / len) * d,
      b = (y + v) / 2 - ((u - x) / len) * d
    ink.beginPath()
    ink.moveTo(x, y)
    ink.quadraticCurveTo(a, b, u, v)
    ink.lineWidth = bold ? 2.4 : 1.35
    ink.strokeStyle = bold ? '#712452' : '#87486bee'
    ink.shadowColor = '#fff6db'
    ink.shadowBlur = bold ? 4 : 2
    ink.stroke()
    ink.shadowBlur = 0
    const mx = (x + 2 * a + u) / 4,
      my = (y + 2 * b + v) / 4
    ink.fillStyle = bold ? '#511440' : '#803565'
    ink.beginPath()
    ink.arc(mx, my, bold ? 4.4 : 2.8, 0, turn)
    ink.fill()
    linkHits.push({ x: mx, y: my, p })
  }
  function renderLinks() {
    linkHits = []
    const distance = (p) => Math.hypot(p.a.x - p.b.x, p.a.y - p.b.y)
    const sorted = listOf(2)
    const pinned = hover || chosen
    const draw = new Set()
    if (focus === 2) {
      for (const l of sorted) draw.add(l)
    } else if (focus === -1) {
      for (const l of sorted) if (distance(l) < 205 && draw.size < 5) draw.add(l)
      if (pinned && !pinned.a)
        for (const l of sorted.filter((o) => o.a === pinned || o.b === pinned).slice(0, 4)) draw.add(l)
    }
    for (const l of draw) if (l !== pinned) arc(l, false)
    if (pinned?.a) arc(pinned, true)
  }
  const eruption = $('#eruption'),
    mountains = volcanicScene(eruption, world),
    cam = mountains.camera
  let side = location.hash === '#volcano',
    paused = calm.matches
  cam.yaw = kept?.yaw || 0
  cam.pitch = kept?.pitch || (side ? 19 : 90)
  let allVents = [],
    pin = null,
    currentHeat = [],
    buffer = [],
    frameTime = 0,
    low = false,
    endMove
  const markers = pointLayer()
  const cosmos = cosmosLayer(
    $('#cosmos'),
    () => side && !paused && !modal.open && !document.hidden && state.view === 'ocean' && onScreen,
  )
  let onScreen = true
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting
    if (onScreen) request()
  }).observe(frame)
  // This year's best-known repositories, well apart, become the volcanoes that erupt.
  let coneKey = '',
    coneSet = new Set()
  function withCones(vents) {
    const key = [mode, yr].join('/')
    if (key !== coneKey) {
      coneKey = key
      const chosen = []
      for (const v of currentHeat.filter((v) => v.repo.y === yr).sort((a, b) => b.repo.likes - a.repo.likes))
        if (chosen.length < 13 && chosen.every((o) => Math.hypot(o.x - v.x, (o.y - v.y) * 0.8) > 82)) chosen.push(v)
      coneSet = new Set(chosen.map((v) => v.repo))
    }
    return vents.map((v) =>
      coneSet.has(v.repo) ? { ...v, major: true, mouth: 0.25, width: v.width * 1.15 + 9, size: v.size * 1.25 + 9 } : v,
    )
  }
  const domainControl = $('#repoDomain')
  domainControl.innerHTML =
    `<option value="-1">${_('所有领域')}</option>` +
    D.map(([n], i) => `<option value="${i}">${esc(tr(n))}</option>`).join('')
  domainControl.onchange = () => {
    markers.select(null)
    panel()
    request()
  }
  $('#repoScope').onchange = domainControl.onchange
  const isRepository = () => !side && zoom >= POINT_ZOOM
  const level = () => (isRepository() ? 3 : zoom >= 2.45 ? 2 : zoom >= 1.45 ? 1 : 0)
  let waiting = false
  function centerOn(point, amount) {
    zoom = amount
    rect()
    aim(point)
    leave()
    request()
  }
  async function repositoryView() {
    if (ready || waiting) return waiting
    waiting = loadCatalog()
      .then(request, dataError)
      .finally(() => (waiting = false))
    return waiting
  }
  function openPoints(filter = 'all') {
    if (side) setCamera('2d')
    repositoryView()
    markers.filterBy(filter)
    panel()
    domainControl.value = '-1'
    $('#repoScope').value = 'all'
    const task = chosen.a || chosen
    const point = pin || task
    centerOn(point, 5.4)
  }
  async function findRepo(r) {
    if (!r) return
    await repositoryView()
    if (modal.open) modal.close()
    stop()
    domainControl.value = '-1'
    $('#repoScope').value = 'all'
    if (side) setCamera('2d')
    if (r.y > yr || (mode === 'one' && r.y !== yr)) change(r.y)
    if (basis === 'read' && !r.sampled) {
      basis = 'all'
      index()
      update(false)
    }
    markers.reset()
    markers.select(r)
    const vent = allVents.find((v) => v.repo === r)
    if (vent) pick(vent.t, { pin: vent })
    else {
      pin = null
      panel()
    }
    rect()
    centerOn({ x: r.x, y: r.v }, Math.max(8, 14 / unit))
    if (!vent) panel()
  }
  $('#repoBar').onclick = (e) => {
    const b = e.target.closest('[data-points]')
    if (!b) return
    const next = b.dataset.points
    markers.filterBy(next)
    panel()
    if (next === 'task') {
      domainControl.value = '-1'
      $('#repoScope').value = 'all'
      const h = chosen.a || chosen
      if (!at(h, yr, mode).repos) {
        note(_('该时段没有这项任务的仓库'))
        markers.filterBy('all')
      } else centerOn(h, Math.max(5, zoom))
    }
    request()
  }

  function namesOnMap(ctx, items, taken = []) {
    const k = level(),
      narrow = width < 610,
      bar = $('#plotTools'),
      ceiling = bar.offsetTop + bar.offsetHeight + 15,
      grouped = new Map()
    pressed('#nomenclature button', 'grain', String(k))
    labels = [...taken]
    const list = []
    if (k === 2) list.push(...items)
    else {
      for (const o of items) {
        const name = placeFor(o.item)[k]
        if (!grouped.has(name)) grouped.set(name, [])
        grouped.get(name).push(o)
      }
      for (const [name, arr] of grouped) {
        const members = tasks.filter((t) => inView(t) && placeFor(t)[k] === name)
        const rank = (p) =>
          arr.reduce((score, o) => score + Math.min(170, Math.hypot(o.x - p.x, o.y - p.y)), 0)
        const anchor = arr.sort((a, b) => rank(a) - rank(b))[0]
        const item = { region: true, title: name, level: k, members, anchor: anchor.item }
        list.push({ item, name, x: anchor.x, y: anchor.y, priority: arr.length })
        if (!k && !narrow && !side) {
          // Remote pairs of tasks should not be left unnamed by the continent anchor.
          const distant = arr.filter((o) => Math.hypot(o.x - anchor.x, o.y - anchor.y) > 180 * scale)
          for (const o of distant) {
            const sub = placeFor(o.item)[1]
            const near = distant.filter(
              (p) => placeFor(p.item)[1] === sub && Math.hypot(p.x - o.x, p.y - o.y) < 100 * scale,
            )
            if (near.length < 2 || near[0] !== o || list.some((l) => l.name === sub)) continue
            list.push({
              item: {
                region: true,
                title: sub,
                level: 1,
                members: members.filter((t) => placeFor(t)[1] === sub),
                anchor: o.item,
              },
              name: sub,
              x: o.x,
              y: o.y,
              priority: 0,
              satellite: true,
            })
          }
        }
      }
    }
    const font = narrow
      ? [width < 390 ? 13 : 14, 14, 14][k]
      : [Math.min(23, Math.max(17, Math.round(width / 52))), 16, 14][k]
    ctx.font = (k === 2 ? 500 : 700) + ' ' + font + 'px ' + typeface
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    for (const o of list.sort((a, b) => b.priority - a.priority)) {
      const { x, y, item, name } = o
      if (x < 0 || x > width || y < 0 || y > height) continue
      const w = ctx.measureText(name).width + 10
      const d = side ? 32 : k === 2 ? 17 : 24
      const offsets = [
        [0, -d],
        [0, d],
        [-w * 0.45, -d],
        [w * 0.45, d],
        [w * 0.45, -d],
        [-w * 0.45, d],
        [0, -d * 2],
        [0, d * 2],
        [-w * 0.66, 0],
        [w * 0.66, 0],
        ...(k === 0
          ? [
              [0, -d * 3],
              [0, d * 3],
              [w * 0.8, d],
              [-w * 0.8, d],
              [w * 0.8, -d],
              [-w * 0.8, -d],
            ]
          : []),
      ]
      if (narrow && k === 0) {
        const extra = []
        for (let r = -12; r <= 12; r++)
          for (let c = -6; c <= 6; c++) if (r || c) extra.push([c * 15.5, r * 10.5])
        offsets.push(...extra.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)))
      }
      for (const [u, v] of offsets) {
        const ax = Math.max(14 + w / 2, Math.min(width - 14 - w / 2, x + u)),
          ay = y + v
        if (
          ay < ceiling ||
          ay > (side && cam.pitch < 52 ? historySea.section().front - 14 : height - 66) ||
          labels.some(
            (l) =>
              Math.abs(l.x - ax) < (l.w + w) / 2 + (narrow ? 2 : 5) &&
              Math.abs(l.y - ay) < font + (narrow ? 6 : 10),
          )
        )
          continue
        if (k === 2 && items.some((p) => Math.abs(p.x - ax) < w / 2 && Math.abs(p.y - ay) < 10)) continue
        if (Math.abs(ax - x) > 10 || side || Math.abs(v) > 26 || k === 0) {
          ctx.strokeStyle = '#51351ebe'
          ctx.lineWidth = 0.9
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(ax, ay)
          ctx.stroke()
        }
        ctx.save()
        if (o.satellite) ctx.font = '600 15px ' + typeface
        ctx.lineWidth = k === 0 ? 5 : 4
        ctx.strokeStyle = '#f7e9c6'
        ctx.strokeText(name, ax, ay)
        ctx.fillStyle = o.c || '#392518'
        ctx.fillText(name, ax, ay)
        ctx.restore()
        labels.push({ x: ax, y: ay, w, item })
        break
      }
    }
  }
  function regionFocus(region) {
    stop()
    if (!side) {
      zoom = region.level ? 2.85 : 1.78
      rect()
      aim(region.anchor)
      request()
    }
    directory(region)
  }
  function directory(region) {
    const group = region?.members || tasks
    const facet = (name, i) =>
      `<label>${name}<select data-facet="${i}"><option value="">${_('全部')}</option>` +
      [...new Set(group.map((t) => t.coords[i]))]
        .sort((a, b) => a.localeCompare(b, en ? 'en' : 'zh'))
        .map((n) => `<option>${esc(n)}</option>`)
        .join('') +
      '</select></label>'
    showDialog(
      (region ? region.title : _('任务分类')) + ' · ' + yr,
      `<div class="facets">${axisNames.map(facet).join('')}</div><div id="dList"></div>`,
    )
    const drawList = () => {
      const include = group.filter(
        (t) =>
          inView(t) &&
          $$('[data-facet]').every((el) => !el.value || t.coords[el.dataset.facet] === el.value),
      )
      const html = include
        .sort((a, b) => at(b, yr, mode).repos - at(a, yr, mode).repos)
        .map((t) => {
          const f = at(t, yr, mode)
          return (
            `<button class="fineRow" data-ot="${t.id}"><span>${esc(t.title)}<small>${t.coords.map(esc).join(' / ')}</small>` +
            `<small>${_('{y} 年首见', { y: t.first })} · ${_('{a} 个发布者', { a: fmt(f.authors) })} · ${_('{n} 个仓库', { n: fmt(f.repos) })}</small></span></button>`
          )
        })
        .join('')
      $('#dList').innerHTML =
        `<p class="fineMeta">${mode === 'all' ? _('累计') : _('当年')} · ${_('{n} 项任务', { n: include.length })}` +
        (region ? `　<button data-back>${_('全部分类')}</button>` : '') +
        '</p>' +
        html
    }
    drawList()
    $('.facets').onchange = drawList
    $('#dList').onclick = (e) => {
      if (e.target.closest('[data-back]')) directory()
    }
  }
  $('#byFacet').onclick = () => directory()
  let overlay = false,
    edgeKey = '',
    outline
  function tracePrevious() {
    const tag = [basis, yr, mode].join('|')
    if (tag !== edgeKey) {
      const previous = yr - 1
      const { z, w, h, k } = world.render(
        sites(previous),
        0.5,
        null,
        allVents.filter((v) => byDate(v, previous, mode)),
        true,
      )
      const edge = new Path2D()
      // Locate zero crossings on a compact grid and connect them within each cell.
      for (let y = 0; y < h - 1; y++)
        for (let x = 0; x < w - 1; x++) {
          const i = y * w + x,
            a = z[i],
            b = z[i + 1],
            c = z[i + w + 1],
            d = z[i + w]
          if (Math.max(a, b, c, d) < 0 || Math.min(a, b, c, d) >= 0) continue
          const marks = []
          if (a < 0 !== b < 0) marks.push([x + a / (a - b), y])
          if (b < 0 !== c < 0) marks.push([x + 1, y + b / (b - c)])
          if (c < 0 !== d < 0) marks.push([x + 1 - c / (c - d), y + 1])
          if (d < 0 !== a < 0) marks.push([x, y + 1 - d / (d - a)])
          for (let j = 0; j < marks.length; j += 2) {
            edge.moveTo(marks[j][0] / k - 80, marks[j][1] / k - 80)
            edge.lineTo(marks[j + 1][0] / k - 80, marks[j + 1][1] / k - 80)
          }
        }
      edgeKey = tag
      outline = edge
    }
    ink.save()
    lay(ink)
    ink.lineWidth = 1.3 / scale
    ink.strokeStyle = '#9e3120'
    ink.stroke(outline)
    ink.restore()
  }
  $('#oldCoast').onclick = () => {
    overlay = !overlay
    $('#oldCoast').setAttribute('aria-pressed', String(overlay))
    request()
  }
  function flat(points2, sheet) {
    background()
    ink.clearRect(0, 0, width, height)
    ink.save()
    lay(ink)
    ink.drawImage(sheet, -world.margin, -world.margin, world.W, world.H)
    ink.restore()
    const rose = compassBox(),
      place = { width, height, scale, screen, lay, ground, rose, yr, mode, basis, chosen, pin, hover }
    if (isRepository()) {
      labels = []
      linkHits = []
      markers.draw(ink, place)
      return
    }
    if (zoom > CLOUD_ZOOM) {
      repositoryView()
      markers.mist(ink, place, (zoom - CLOUD_ZOOM) / (POINT_ZOOM - CLOUD_ZOOM))
    }
    const selected = new Set(hover?.region === true ? hover.members : listMembers(hover || chosen))
    const highlighted = new Set(focus === -1 ? [] : listOf(focus).flatMap(listMembers))
    if (focus !== -1) {
      ink.fillStyle = '#f7e8bd9c'
      ink.fillRect(0, 0, width, height)
    }
    if (overlay && yr > start) tracePrevious()
    renderLinks()
    const candidates = []
    for (const p of points2) {
      if (p.radius < 1 || !inView(p.t)) continue
      const t = p.t,
        [x, y] = screen(t),
        s = selected.has(t),
        c = colors[kindOf(t)],
        bright = focus < 0 || highlighted.has(t)
      if (x < 0 || x > width || y < 0 || y > height) continue
      const radius = width < 520 ? 2.3 : 3.2
      ink.globalAlpha = bright || s ? 1 : 0.28
      if (p.kind === 0 || s || highlighted.has(t)) halo(ink, x, y, s ? 18 : 10, '#fff6d2', 0.84)
      ink.strokeStyle = '#fff4cc'
      ink.lineWidth = 1.15
      ink.fillStyle = s ? '#842408' : c
      ink.beginPath()
      if (p.kind === 0) {
        for (let j = 0; j < 8; j++) {
          let a = (j * turn) / 8,
            r = j % 2 ? 2.6 : 7
          ink.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
        }
        ink.closePath()
      } else ink.arc(x, y, s ? 4 : radius, 0, turn)
      if (p.kind === 2 && !s) {
        ink.fillStyle = '#efddb1'
        ink.strokeStyle = c
        if (category(t, yr) === 4) ink.globalAlpha *= 0.42
      }
      ink.fill()
      ink.stroke()
      if (s) {
        ink.beginPath()
        ink.arc(x, y, 10, 0, turn)
        ink.strokeStyle = c
        ink.lineWidth = 1.8
        ink.stroke()
      }
      ink.globalAlpha = 1
      if (bright || s)
        candidates.push({
          x,
          y,
          item: t,
          c: s ? '#8d2816' : '#2c2419',
          name: t.title,
          priority:
            (s ? 100 : 0) +
            (p.kind === 0 ? 9 : p.kind === 1 ? 3 : 0) +
            Math.log1p(at(t, yr, mode).authors),
        })
    }
    // Keep names off the compass.
    namesOnMap(ink, candidates, rose)
  }
  const historySea = seaSection(world)
  let strataEnabled = true
  $('#strata').onclick = () => {
    strataEnabled = !strataEnabled
    $('#strata').setAttribute('aria-pressed', String(strataEnabled))
    request()
  }
  function historicalField(year) {
    return { points: sites(year), vents: allVents.filter((v) => byDate(v, year, mode)) }
  }
  /** From data to frontier: the four stages, read upwards along the right edge. */
  function stages(ctx, { front, bottom, factor }) {
    if (width < 820 || zoom > 1.3 || factor < 0.95) return []
    const x = width - 27,
      top = Math.max(200, front - 318),
      steps = [
        [bottom + 13, _('数据在海中生灭'), '#245a5c', '#f6e8c6e6'],
        [front - 38, _('汇成火山喷发'), '#964a2c', '#f6e8c6e6'],
        [front - 80, _('沉积为评测大陆'), '#1f5a45', '#f6e8c6e6'],
        [top, _('勾勒认知的前沿'), '#7a4a12', '#f6e8c6e6'],
      ]
    ctx.save()
    ctx.strokeStyle = '#7b4c26b0'
    ctx.lineWidth = 1
    ctx.setLineDash([2, 4])
    ctx.beginPath()
    ctx.moveTo(x, bottom + 13)
    ctx.lineTo(x, top + 6)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(x - 4, top + 11)
    ctx.lineTo(x, top + 4)
    ctx.lineTo(x + 4, top + 11)
    ctx.stroke()
    ctx.font = '600 13px ' + typeface
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    const boxes = steps.map(([y, text, ink, plate], i) => {
      const w = ctx.measureText(text).width + 14
      ctx.fillStyle = plate
      ctx.strokeStyle = '#7b4c2699'
      ctx.fillRect(x - 9 - w, y - 11, w, 22)
      ctx.strokeRect(x - 9 - w + 0.5, y - 10.5, w - 1, 21)
      ctx.fillStyle = ink
      ctx.fillText(text, x - 16, y + 0.5)
      if (i < 3) {
        ctx.beginPath()
        ctx.arc(x, y, 3, 0, turn)
        ctx.fill()
        ctx.strokeStyle = '#f6e8c6'
        ctx.stroke()
      }
      return { x: x - 9 - w / 2, y, w: w + 14 }
    })
    ctx.restore()
    return boxes
  }
  /** The reader's flag, planted on the selected mountain or crater. */
  function pennant(ctx, x, y) {
    ctx.save()
    ctx.translate(Math.round(x) + 0.5, y)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (const [stroke, w] of [['#fdf3d6', 4], ['#4a2a17', 1.6]]) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(0, 1)
      ctx.lineTo(0, -29)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(0.8, -29)
    ctx.quadraticCurveTo(9, -31, 21, -25)
    ctx.lineTo(15.5, -22.5)
    ctx.lineTo(21, -18.5)
    ctx.quadraticCurveTo(9, -20, 0.8, -16.5)
    ctx.closePath()
    ctx.fillStyle = '#b23a20'
    ctx.strokeStyle = '#fdf3d6'
    ctx.lineWidth = 1.2
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  function sideView(ground, vents, key, fast, moving) {
    background()
    $('#strata').disabled = yr === start || cam.pitch >= 59
    const render = mountains.draw({
      sea: historySea,
      history: { mode, signature: basis, enabled: strataEnabled, makeField: historicalField },
      sites: ground,
      vents: withCones(vents),
      key,
      fast,
      moving,
      width,
      height,
      dpr,
      year: yr,
      S: scale,
      X: cx,
      Y: cy,
      transition: !!animate,
      pointed: hover || (!pin ? chosen : null),
    })
    const { pins, nodes } = render
    buffer = pins
    const section = historySea.section(),
      { front, factor } = section,
      live = pins.filter((o) => o.repo.y === yr && o.major && o.sx > -40 && o.sx < width + 40),
      seen = Y.filter((y) => (mode === 'all' ? y <= yr : y === yr)).reduce((n, y) => n + db.annual[y], 0)
    cosmos.scene({
      ...render,
      ...section,
      width,
      height,
      ridge: historySea.ridge,
      unit: Math.max(0.42, Math.min(1.6, render.S / 0.92)), // plumes keep their size against the land
      // Motes follow the square root of the datasets in view: early seas are thin, never empty.
      fill: Math.sqrt(seen / Y.reduce((n, y) => n + db.annual[y], 0)),
      cones: live.map((o) => ({
        id: o.repo.j,
        x: o.sx,
        y: o.sy,
        mouth: Math.max(4, o.width * o.mouth * render.S * 1.6),
        power: Math.min(1.3, Math.max(0.6, 0.45 + 0.1 * Math.log1p(o.repo.likes))),
      })),
    })
    pen.setTransform(dpr, 0, 0, dpr, 0, 0)
    pen.clearRect(0, 0, width, height)
    const candidates = []
    for (const m of nodes) {
      if (!ground[m.t.id].radius || !m.visible || !inView(m.t)) continue
      candidates.push({
        item: m.t,
        x: m.sx,
        y: m.sy,
        name: m.t.title,
        priority: Math.log1p(at(m.t, yr, mode).authors) + (m.t === chosen ? 100 : 0),
      })
    }
    if (hover?.region === true)
      for (const m of nodes)
        if (m.visible && hover.members.includes(m.t)) {
          pen.fillStyle = '#e9a63a'
          pen.strokeStyle = '#fff4d2'
          pen.lineWidth = 1.4
          pen.beginPath()
          for (const [u, v] of [[0, -6], [4.6, 0], [0, 6], [-4.6, 0]]) pen.lineTo(m.sx + u, m.sy + v)
          pen.closePath()
          pen.fill()
          pen.stroke()
        }
    const selected = pin
      ? pins.find((o) => o.repo === pin.repo)
      : nodes.find((n) => n.t === chosen && inView(n.t) && n.visible)
    const taken = [...historySea.captions(pen), ...stages(pen, section)]
    $('#still').hidden = !cosmos.able()
    taken.push(...compassBox())
    if (selected) taken.push({ x: selected.sx + 9, y: selected.sy - 18, w: 30 })
    namesOnMap(pen, candidates, taken)
    if (selected) pennant(pen, selected.sx, selected.sy)
  }
  function draw(ts = performance.now()) {
    if (document.hidden || state.view !== 'ocean' || !frame.clientWidth) return
    rect()
    const deep = isRepository()
    if (deep !== $('#ocean').classList.contains('repoView')) panel()
    $('#repoBar').hidden = !deep
    $('#ocean').classList.toggle('repoView', deep)
    if (deep) {
      repositoryView()
      pressed('#nomenclature button', 'grain', '3')
    }
    const prog = animate ? Math.max(0, Math.min(1, (ts - animate.time) / 1220)) : 1
    const amount = 0.5 - 0.5 * Math.cos(prog * Math.PI)
    const current = animate
      ? points.map((p, i) => ({
          ...p,
          radius: animate.from[i].radius * (1 - amount) + p.radius * amount,
        }))
      : points
    const key = [basis, mode, yr].join(':')
    let vents = currentHeat
    if (animate) {
      const to = new Set(currentHeat),
        all = new Set([...animate.vents, ...currentHeat]),
        old = new Set(animate.vents)
      vents = [...all].map((v) => ({
        ...v,
        size: v.size * ((to.has(v) ? amount : 0) + (old.has(v) ? 1 - amount : 0)),
      }))
    }
    if (prog === 1) animate = null
    $('#dial').style.transform = `rotateX(${side ? ((90 - cam.pitch) * 0.6).toFixed(1) : 0}deg)`
    $('#rose').style.transform = `rotateZ(${(-cam.yaw).toFixed(3)}rad)`
    $('#zoomRate').textContent = zoom.toFixed(zoom < 9.95 ? 1 : 0) + '×'
    if (side) sideView(current, vents, key, !!animate, low)
    else flat(current, world.render(current, animate ? 0.5 : 1.25, animate ? null : key, vents))
    frameTime = ts
    if (animate) request()
    if (side) cosmos.run()
  }
  function request() {
    if (raf || document.hidden || state.view !== 'ocean') return
    raf = requestAnimationFrame((t) => {
      raf = 0
      if (animate && t - frameTime < 98) {
        request()
        return
      }
      draw(t)
    })
  }
  function leave() {
    hover = null
    $('#sTip').hidden = true
    water.style.cursor = eruption.style.cursor = 'grab'
  }
  function hit(x, y) {
    if (isRepository()) return markers.hit(x, y)
    if (side && strataEnabled) {
      const past = historySea.hit(x, y)
      if (past) return past
    }

    const b = labels.find((l) => Math.abs(l.x - x) < l.w / 2 && Math.abs(l.y - y) < 11)
    if (b) return b.item
    let gap = side ? 6.8 : 12,
      result = null
    if (!side) {
      for (const p of linkHits) if (Math.hypot(x - p.x, y - p.y) < 6) return p.p
      for (const m of points)
        if (m.radius) {
          const [a, b] = screen(m.t),
            d = Math.hypot(x - a, y - b)
          if (d < gap) {
            gap = d
            result = m.t
          }
        }
    } else
      for (const v of buffer) {
        if (!byDate(v, yr, mode)) continue
        const d = Math.hypot(v.sx - x, v.sy - y) * (v.major ? 0.5 : 1)
        if (d < gap) {
          gap = d
          result = v
        }
      }
    if (result) return result
    if (side) {
      const t = mountains.hit(x, y)
      return t && inView(t) ? t : null
    }
    const [u, v] = ground(x, y)
    let level = -0.2
    for (const m of points)
      if (m.radius) {
        const f = m.radius - 8.6 - Math.hypot(m.x - u, m.y - v)
        if (f > level) {
          level = f
          result = m.t
        }
      }
    return result
  }
  function peek(e) {
    if (e.pointerType !== 'mouse') return
    const x = e.offsetX,
      y = e.offsetY,
      v = hit(x, y)
    if (!v) {
      if (hover) {
        leave()
        request()
      }
      return
    }
    const tip = $('#sTip')
    if (hover !== v) {
      hover = v
      request()
      if (v.repository) {
        tip.style.setProperty('--oColor', '#146055')
        tip.innerHTML = markers.tooltip(v)
      } else if (v.past) {
        const h = v.task,
          f = at(h, v.past, mode)
        tip.style.setProperty('--oColor', '#165f68')
        tip.innerHTML =
          `<small>${_('水下剖面')} · ${mode === 'all' ? _('截至 {y} 年', { y: v.past }) : _('{y} 年新建', { y: v.past })}</small><b>${esc(h.title)}</b>` +
          `<p>${_('{n} 个仓库', { n: fmt(f.repos) })} · ${_('{a} 个发布者', { a: fmt(f.authors) })}</p><em>${_('点击回到 {y} 年', { y: v.past })}</em>`
      } else if (v.region === true) {
        tip.style.setProperty('--oColor', '#914529')
        tip.innerHTML =
          `<small>${[_('大洲'), _('分区')][v.level]} · ${yr} · ${_('{n} 项任务', { n: v.members.length })}</small><b>${esc(v.title)}</b>` +
          `<p>${list(v.members.slice(0, 4).map((t) => esc(t.title)))}${v.members.length > 4 ? '…' : ''}</p><em>${_('点击查看该区域并放大')}</em>`
      } else if (v.repo) {
        tip.style.setProperty('--oColor', colors[kindOf(v.t)])
        tip.innerHTML =
          `<small>${_('评测仓库')} · ${v.repo.y}</small><b>${esc(v.repo.id)}</b>` +
          `<p>${esc(descriptions[v.repo.id]?.[0] || list(v.members.slice(0, 3).map((t) => t.title)))}</p>` +
          `<em>${_('抽样命中 {m} 项任务 · {n} 行', { m: v.members.length, n: v.total })}</em>`
      } else {
        const h = v,
          k = kindOf(h)
        if (!periodOf(h)) return
        const f = at(h.a || h, yr, mode)
        const told = h.a ? h.rows[0].text : h.examples.find((x) => x.repo.y === periodOf(h))?.text
        const state = k === 2 ? _('首次交汇') : category(h, yr) === 4 ? _('历史记录') : names[k]
        tip.style.setProperty('--oColor', colors[k])
        tip.innerHTML =
          `<small>${periodOf(h)} · ${state}</small><b>${esc(title(h))}</b>` +
          `<p>${esc(told || (h.a ? '' : h.coords.join(' · ')))}</p><em>` +
          (h.a
            ? esc(h.rows[0].repo.id)
            : `${_('{n} 个仓库', { n: fmt(f.repos) })} · ${_('{a} 个发布者', { a: fmt(f.authors) })}<br>${_('其中 {n} 个通过题目级筛查', { n: fmt(f.read) })}`) +
          '</em>'
      }
      tip.hidden = false
      water.style.cursor = eruption.style.cursor = 'pointer'
    }
    tip.style.left =
      Math.max(
        5,
        Math.min(
          width - tip.offsetWidth - 6,
          x + tip.offsetWidth + 20 > width ? x - tip.offsetWidth - 15 : x + 15,
        ),
      ) + 'px'
    tip.style.top =
      Math.max(
        4,
        Math.min(
          height - tip.offsetHeight - 6,
          y - tip.offsetHeight - 14 < 4 ? y + 16 : y - tip.offsetHeight - 14,
        ),
      ) + 'px'
  }
  function ventList() {
    const lines = [...currentHeat]
      .sort((a, b) => b.repo.likes - a.repo.likes)
      .map(
        (v) =>
          `<button data-mount="${v.repo.j}"><span>${esc(v.repo.id)}<small>${v.repo.y} · ${esc(descriptions[v.repo.id]?.[0] || list(v.members.slice(0, 2).map((t) => t.title)))}</small></span><b>${_('{n} 行', { n: v.total })}</b></button>`,
      )
      .join('')
    showDialog(
      _('评测火山 · {n} 个仓库', { n: currentHeat.length }),
      `<p class="oText">${_('每年取点赞最多的入图仓库各立一座火山口，位置在匹配行数最多的任务旁。其余仓库只贡献山体。')}</p><div class="oList">${lines}</div>`,
    )
  }
  $('#ventList').onclick = ventList
  content.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mount]')
    if (!b) return
    const v = allVents.find((v) => v.repo.j === +b.dataset.mount)
    if (v) {
      if (!side) findRepo(v.repo)
      else activate(v)
    }
  })
  function activate(v) {
    if (!v) return
    if (v.past) {
      pick(v.task, { y: v.past, reveal: true })
      return
    }
    if (v.repository) {
      const r = v.repository
      markers.select(r)
      const vent = allVents.find((t) => t.repo === r)
      if (vent)
        pick(markers.filter === 'task' && vent.members.includes(chosen) ? chosen : vent.t, {
          pin: vent,
          reveal: true,
        })
      else {
        stop()
        pin = null
        panel()
        request()
        if (innerWidth <= 900) $('#mapLog').scrollIntoView({ behavior: 'smooth' })
      }
      return
    }
    if (v.region === true) {
      regionFocus(v)
      return
    }
    if (v.repo) {
      pick(v.t, { pin: v, reveal: true })
      return
    }
    pick(v, { reveal: true })
  }
  /** Show the plan or the side view. The camera itself is turned by orbit(). */
  function setCamera(which, instant) {
    const before = side
    side = which === '3d'
    if (!side) cam.pitch = 90
    else if (cam.pitch > 89) cam.pitch = 19
    if (side && zoom > 6) {
      dx *= 6 / zoom
      dy *= 6 / zoom
      zoom = 6
    }
    $('#strata').hidden = !side
    leave()
    if (instant || before !== side) {
      stop()
      animate = null
      mountains.invalidate()
    }
    pressed('#perspective button', 'cam', which)
    swap(instant || before === side || calm.matches)
    for (const q of ['#still', '#ventList']) $(q).hidden = !side
    setGrip(grip)
    $('#oldCoast').hidden = side
    $('#ocean').dataset.side = which
    cameraButton()
    panel()
    request()
    if (state.view === 'ocean')
      try {
        history.replaceState(null, '', side ? '#volcano' : '#ocean')
      } catch {}
  }
  /** One view fades into the other. They share their geometry, so nothing jumps. */
  const relief3 = [eruption, $('#cosmos'), toponyms]
  function swap(instant) {
    for (const el of relief3) for (const a of el.getAnimations()) a.cancel()
    water.hidden = side && instant
    for (const el of relief3) el.hidden = !side && instant
    if (instant) return
    const steps = side ? [0, 1] : [1, 0]
    for (const el of relief3) {
      const a = el.animate({ opacity: steps }, { duration: 260, easing: 'ease-out', fill: 'forwards' })
      a.onfinish = () => {
        a.cancel()
        el.hidden = !side
        water.hidden = side
      }
    }
  }
  function cameraButton() {
    $('#still').innerHTML = icon(paused ? 'play' : 'pause', 16) + _(paused ? '播放动画' : '暂停动画')
    $('#still').setAttribute('aria-label', _(paused ? '播放动画' : '暂停动画'))
  }
  function lightMode() {
    low = side
    clearTimeout(endMove)
    endMove = setTimeout(() => {
      if (glideRaf || zoomRaf) return lightMode() // still under way on a slow machine
      low = false
      request()
    }, 125)
  }
  function zoomBy(ratio, x = width / 2, y) {
    leave()
    lightMode()
    const z = Math.min(side ? 6 : 62, Math.max(0.66, zoom * ratio)),
      { size, level } = lens(),
      k = lens(z).size / size,
      v = (y ?? level) - level
    dx = x - width / 2 - (x - width / 2 - dx) * k
    dy = v - (v - dy) * k
    zoom = z
    request()
  }
  /** Turn and tilt the camera about the middle of the view, or about a point on screen. */
  function orbit(yaw, pitch, x, y) {
    const a = lens(),
      u = (x === undefined ? 0 : x - width / 2) - dx,
      v = (y === undefined ? 0 : y - a.level - a.rise) - dy,
      east = u / a.size,
      south = v / (a.size * a.s),
      px = a.c * east - a.b * south,
      py = a.b * east + a.c * south
    cam.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
    cam.pitch = Math.max(10, Math.min(90, pitch))
    // A little slack between the two views, so that a trembling hand does not flicker.
    if (side ? cam.pitch >= 89 : cam.pitch < 88) {
      const tilt = cam.pitch
      setCamera(side ? '2d' : '3d')
      if (side) cam.pitch = tilt
      if (side && zoom > 3.2) glideZoom(Math.log(3 / zoom))
    }
    const b = lens()
    dx = (x === undefined ? 0 : x - width / 2) - b.size * (b.c * px + b.b * py)
    dy = (y === undefined ? 0 : y - b.level - b.rise) - b.size * b.s * (b.c * py - b.b * px)
    lightMode()
    request()
  }
  /** Swing to another direction of view, the short way round. */
  function swing(yaw, pitch, ms = 700) {
    settle()
    const from = cam.yaw,
      by = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from)),
      tilt = cam.pitch
    let last = performance.now(),
      f = 0
    const run = (t) => {
      // A stalled frame delays the swing instead of skipping it.
      f = calm.matches ? 1 : Math.min(1, f + Math.min(50, Math.max(0, t - last)) / ms)
      last = t
      const go = f < 0.5 ? 4 * f ** 3 : 1 - (2 - 2 * f) ** 3 / 2
      orbit(from + by * go, tilt + (pitch - tilt) * go)
      glideRaf = f < 1 ? requestAnimationFrame(run) : 0
    }
    glideRaf = requestAnimationFrame(run)
  }
  for (const reach of ['pointerover', 'focusin'])
    $('#nomenclature').addEventListener(reach, (e) => {
      if (e.target.closest('[data-grain="3"]')) loadCatalog(true).catch(() => {})
    })
  $('#nomenclature').onclick = (e) => {
    const b = e.target.closest('[data-grain]')
    if (!b) return
    if (b.dataset.grain === '3') {
      openPoints()
      return
    }
    if (b.dataset.grain === '0') {
      centerOn({ x: 500, y: 312.5 }, 1)
      return
    }
    const target = [1, 1.8, 3][+b.dataset.grain]
    zoomBy(target / zoom)
  }
  $('#perspective').onclick = (e) => {
    const b = e.target.closest('[data-cam]')
    if (b && side !== (b.dataset.cam === '3d')) swing(cam.yaw, side ? 90 : 19)
  }
  $('#seafit').onclick = () => {
    settle()
    markers.reset()
    pin = null
    cursor = 0
    cam.yaw = 0
    cam.pitch = side ? 19 : 90
    dx = dy = 0
    zoom = 1
    leave()
    panel()
    // The next hit must use the refitted positions, even in the very same frame.
    cancelAnimationFrame(raf)
    raf = 0
    draw()
  }
  $('#seazp').onclick = () => glideZoom(0.3)
  $('#seazm').onclick = () => glideZoom(-0.3)
  $('#still').onclick = () => {
    paused = !paused
    cameraButton()
    request()
  }
  // Three things work at any time in both views: drag to pan, wheel or pinch to zoom, and the
  // compass to turn and tilt, which also leads from one view to the other. The switch swaps what
  // a plain drag does; the right button or Shift does the other one for a moment. Two fingers
  // pan, zoom and turn together.
  const touches = new Map()
  let down = null,
    dragged = false,
    turning = false,
    speed = [0, 0, 0],
    glideRaf = 0
  function pan(a, b) {
    dx += a
    dy += b
    lightMode()
    request()
  }
  /** Turn so that the near shore follows the hand, and tilt. */
  let lift = null
  function hold() {
    // Seen from above, a pull either up or down tips the map over, once it is clearly meant.
    lift = { way: side ? 1 : 0, slack: 0 }
  }
  function spin(a, b = 0) {
    if (lift && !lift.way) {
      lift.slack += b
      if (Math.abs(lift.slack) > 5) lift.way = lift.slack > 0 ? -1 : 1
      b = 0
    }
    orbit(cam.yaw + a, cam.pitch + b * (lift ? lift.way : 1))
  }
  /** Let go: almost upright means upright. */
  function release() {
    lift = null
    if (side && cam.pitch > 82) swing(cam.yaw, 90, 260)
    else if (!side) cam.pitch = 90
  }
  function settle() {
    cancelAnimationFrame(glideRaf)
    cancelAnimationFrame(zoomRaf)
    glideRaf = zoomRaf = zoomLeft = 0
  }
  function setGrip(way) {
    grip = way
    pressed('#grip button', 'grip', way)
  }
  $('#grip').onclick = (e) => {
    const b = e.target.closest('[data-grip]')
    if (b) setGrip(b.dataset.grip)
  }
  /** Zoom by e^amount in a few eased steps, so that a mouse wheel does not jump. */
  let zoomRaf = 0,
    zoomLeft = 0,
    zoomAt = []
  function glideZoom(amount, x, y) {
    if (calm.matches) {
      zoomBy(Math.exp(amount), x, y)
      return
    }
    zoomLeft += amount
    zoomAt = [x, y]
    let last = performance.now()
    const step = (t) => {
      // Eased by the clock, not by the frame, so that a slow machine is not kept waiting.
      const share = 1 - Math.exp(-Math.max(8, t - last) / 48),
        part = Math.abs(zoomLeft) < 0.012 ? zoomLeft : zoomLeft * share,
        before = zoom
      last = t
      zoomLeft -= part
      zoomBy(Math.exp(part), ...zoomAt)
      if (zoom === before) zoomLeft = 0
      zoomRaf = zoomLeft ? requestAnimationFrame(step) : 0
    }
    if (!zoomRaf) zoomRaf = requestAnimationFrame(step)
  }
  /** Let a quick drag run out instead of stopping dead. */
  function glide() {
    let [u, v] = speed,
      last = performance.now()
    if (calm.matches || last - speed[2] > 60 || Math.hypot(u, v) < 0.12) return
    const run = (t) => {
      const dt = Math.min(40, t - last)
      last = t
      pan(u * dt, v * dt)
      const keep = Math.exp(-dt / 190)
      u *= keep
      v *= keep
      glideRaf = Math.hypot(u, v) > 0.02 ? requestAnimationFrame(run) : 0
    }
    glideRaf = requestAnimationFrame(run)
  }
  /** Back to north, and in the side view to its usual height. */
  const home = () => swing(0, side ? 19 : 90, 420)
  const compass = $('#compass')
  let held = null
  compass.onpointerdown = (e) => {
    if (e.button) return
    settle()
    compass.setPointerCapture(e.pointerId)
    held = { x: e.clientX, y: e.clientY, moved: false }
    hold()
  }
  compass.onpointermove = (e) => {
    if (!held) return
    const a = e.clientX - held.x,
      b = e.clientY - held.y
    if (!held.moved && Math.hypot(a, b) < 3) return
    held = { x: e.clientX, y: e.clientY, moved: true }
    spin(a * 0.012, b * 0.4)
  }
  compass.onpointerup = compass.onpointercancel = (e) => {
    if (!held) return
    if (!held.moved && e.type === 'pointerup') home()
    else release()
    held = null
  }
  compass.onkeydown = (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (way) spin(way[0] * 0.12, way[1] * 4)
    else if (e.key === 'Enter' || e.key === ' ') home()
    else return
    e.preventDefault()
  }
  // Measured from the frame: a gesture may begin on one canvas and end on the other.
  const spotOf = (e) => {
    const b = frame.getBoundingClientRect()
    return [e.clientX - b.left - frame.clientLeft, e.clientY - b.top - frame.clientTop]
  }
  let twisted = 0
  for (const can of [water, eruption]) {
    can.oncontextmenu = (e) => e.preventDefault()
    can.onwheel = (e) => {
      e.preventDefault()
      cancelAnimationFrame(glideRaf)
      const unit = e.deltaMode ? 32 : 1
      // A clearly sideways swipe on a trackpad moves the map, everything else zooms.
      if (!e.ctrlKey && Math.abs(e.deltaX) > 1.6 * Math.abs(e.deltaY)) {
        leave()
        pan(-e.deltaX * unit, 0)
      } else {
        const amount = Math.max(-60, Math.min(60, e.deltaY * unit * (e.ctrlKey ? 4 : 1)))
        glideZoom(-amount * 0.0034, ...spotOf(e))
      }
    }
    can.onpointerdown = (e) => {
      if (e.button !== 0 && e.button !== 2) return
      settle()
      can.setPointerCapture(e.pointerId)
      const [x, y] = spotOf(e)
      touches.set(e.pointerId, [x, y])
      down = { x, y }
      twisted = 0
      dragged = touches.size > 1
      turning = (grip === 'turn') !== (e.button === 2 || e.shiftKey || e.ctrlKey)
      hold()
      speed = [0, 0, 0]
      can.style.cursor = turning ? 'ew-resize' : 'grabbing'
    }
    can.onpointermove = (e) => {
      if (!touches.has(e.pointerId)) {
        if (!touches.size) peek(e)
        return
      }
      const [x, y] = touches.get(e.pointerId),
        [nx, ny] = spotOf(e),
        a = nx - x,
        b = ny - y
      if (!dragged && Math.hypot(nx - down.x, ny - down.y) < 4) return
      if (!can.hasPointerCapture(e.pointerId)) can.setPointerCapture(e.pointerId)
      touches.set(e.pointerId, [nx, ny])
      if (!dragged) leave()
      dragged = true
      can.style.cursor = turning ? 'ew-resize' : 'grabbing'
      if (touches.size > 1) {
        const [u, v] = [...touches].find(([key]) => key !== e.pointerId)[1]
        zoomBy(
          Math.hypot(nx - u, ny - v) / Math.max(1, Math.hypot(x - u, y - v)),
          (x + u) / 2,
          (y + v) / 2,
        )
        let twist = Math.atan2(ny - v, nx - u) - Math.atan2(y - v, x - u)
        if (twist > Math.PI) twist -= turn
        if (twist < -Math.PI) twist += turn
        // Fingers always turn a little while they pinch. Only a clear twist turns the map.
        twisted += twist
        if (Math.abs(twisted) > 0.16) orbit(cam.yaw - twist, cam.pitch, (x + u) / 2, (y + v) / 2)
        pan(a * 0.5, b * 0.5)
      } else if (turning) spin(a * 0.006, b * 0.28)
      else {
        pan(a, b)
        const t = performance.now(),
          dt = Math.max(4, t - speed[2])
        speed = dt > 90 ? [0, 0, t] : [speed[0] * 0.6 + (a / dt) * 0.4, speed[1] * 0.6 + (b / dt) * 0.4, t]
      }
    }
    can.onpointerup = (e) => {
      if (!touches.delete(e.pointerId)) return
      if (!dragged && e.button === 0) activate(hit(...spotOf(e)))
      else if (turning && dragged) release()
      else if (!turning && !touches.size) glide()
      lift = null
      turning = false
      leave()
      request()
    }
    can.ondblclick = (e) => {
      const at = spotOf(e)
      if (!hit(...at)) glideZoom(0.53, ...at)
    }
    can.onpointerleave = () => {
      if (touches.size) return
      leave()
      request()
    }
    can.onpointercancel = () => {
      touches.clear()
      dragged = true
      turning = false
      lift = null
      leave()
      request()
    }
    can.onkeydown = (e) => {
      const way = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (way && (grip === 'turn') !== e.shiftKey) spin(way[0] * -0.12, way[1] * -4)
      else if (way) pan(way[0] * 60, way[1] * 60)
      else if (e.key === '+' || e.key === '=') glideZoom(0.3)
      else if (e.key === '-') glideZoom(-0.3)
      else return
      e.preventDefault()
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop()
      animate = null
    } else request()
  })
  modal.addEventListener('close', request)
  new ResizeObserver(() => {
    if (state.view === 'ocean') {
      leave()
      request()
    }
  }).observe(frame)
  return {
    stop,
    guide,
    search,
    show,
    csv,
    findRepo,
    openPoints,
    isSide: () => side,
    fromLayer: (y) => {
      if (yr !== y) change(y)
    },
    locate: (t) => pick(t, { fit: true }),
  }
})()

export { coast }
