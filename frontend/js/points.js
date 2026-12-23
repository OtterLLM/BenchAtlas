import { rows, ready, D } from './api.js'
import { linksOf, tasks, at } from './front.js'
import { t as _, tr, list, en } from './i18n.js'
import { $, fmt, pressed, esc } from './core.js'
import { descriptions } from './catalogue.js'
import { typeface } from './chart.js'
// Repositories as one field of light. Every allowed repository feeds a soft cloud, weighted by
// how often it is downloaded and liked. Only as many as the view can hold turn into stars, the
// popular ones first; zooming in resolves the rest. Colours follow the bar in the side panel.
const POINT_ZOOM = 4.2,
  CLOUD_ZOOM = 2.9
const W = 1160,
  H = 785,
  MARGIN = 80,
  GRAIN = 2, // world units per cloud cell
  SPACING = 14, // pixels between a star and any brighter one
  REACH = 48 // world units: nothing brighter this close means visible from the start
const INK = [
  [23, 96, 79], // passed the instance-level screen
  [176, 116, 34], // did not pass, placed by name, tags and description
  [124, 108, 82], // not placed
]
const basisOf = (r) => (r.sampled ? 0 : r.links.length ? 1 : 2)
const fame = (r) => Math.log1p(r.dl) + 1.7 * Math.log1p(r.likes)

function glowSprite([r, g, b]) {
  const can = document.createElement('canvas')
  can.width = can.height = 64
  const ctx = can.getContext('2d'),
    wash = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [stop, a] of [[0, 0.62], [0.16, 0.42], [0.38, 0.16], [0.68, 0.045], [1, 0]])
    wash.addColorStop(stop, `rgba(${r},${g},${b},${a})`)
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, 64, 64)
  return can
}

function pointLayer() {
  const cloud = document.createElement('canvas')
  let hits = [],
    order = null,
    sprites = null,
    selectedRepo = null,
    filter = 'all',
    fieldKey = '',
    planned = null,
    lastLegend = '',
    field = null
  const cell = (i, j) => i + 1024 * j
  function select(r) {
    selectedRepo = r
  }
  function reset() {
    selectedRepo = null
    filter = 'all'
  }
  function filterBy(key) {
    filter = key
    selectedRepo = null
  }

  /** Stars and cloud for one choice of period and filters. Panning and zooming reuse it. */
  function prepare(view) {
    const job = plan(view)
    while (job && !job.next().done);
    return field
  }
  /** The same in idle moments, a slice at a time. Whatever is left when the layer opens is done then. */
  function warm(view, idle) {
    const job = ready && plan(view)
    while (job && idle.timeRemaining() > 3) if (job.next().done) return true
    return !job
  }
  function plan({ yr, mode, basis, chosen }) {
    const task = chosen.a || chosen,
      domain = +$('#repoDomain').value,
      scope = $('#repoScope').value,
      key = [yr, mode, basis, filter, filter === 'task' ? task.id : '', domain, scope].join('/')
    if (key === fieldKey) return null
    if (key !== planned?.key) planned = { key, work: sift(key, { yr, mode, basis, task, domain, scope }) }
    return planned.work
  }
  function* sift(key, { yr, mode, basis, task, domain, scope }) {
    if (!order) {
      order = [...rows].map((r) => ((r.fame = fame(r)), r)).sort((a, b) => b.fame - a.fame || a.j - b.j)
      sprites = INK.map(glowSprite)
      yield
    }
    const threshold = { official: 0, registered: 1, marked: 2, all: Infinity }[scope]
    const allowed = order.filter(
      (r) =>
        (mode === 'one' ? r.y === yr : r.y <= yr) &&
        (domain < 0 || r.i === domain) &&
        r.e <= threshold &&
        (basis === 'all' || r.sampled) &&
        (filter === 'all' || r.links.some(([id]) => id === task.id)),
    )
    // The room around a star is its distance to the nearest brighter one. A star shows once
    // that room is wide enough on screen, so the field keeps one density at every zoom.
    const grid = new Map(),
      stars = new Map()
    let done = 0
    for (const r of allowed) {
      if (++done % 500 === 0) yield
      const i = Math.floor(r.x / 8),
        j = Math.floor(r.v / 8)
      let room = REACH
      for (let ring = 0; ring * 8 - 8 < room; ring++)
        for (let v = -ring; v <= ring; v++)
          for (let u = -ring; u <= ring; u += Math.abs(v) === ring ? 1 : 2 * ring || 1) {
            const near = grid.get(cell(i + u, j + v))
            if (near) for (const o of near) room = Math.min(room, Math.hypot(o.x - r.x, o.v - r.v))
          }
      const at = cell(i, j)
      if (!grid.has(at)) grid.set(at, [])
      grid.get(at).push(r)
      const block = cell(Math.floor(r.x / 40), Math.floor(r.v / 40))
      if (!stars.has(block)) stars.set(block, [])
      stars.get(block).push([r, room])
    }
    yield
    yield* paintCloud(allowed)
    fieldKey = key
    field = { stars, total: allowed.length }
  }

  function* paintCloud(allowed) {
    const w = W / GRAIN,
      h = Math.ceil(H / GRAIN),
      layers = [new Float32Array(w * h), new Float32Array(w * h)]
    for (const r of allowed) {
      const i = Math.round((r.x + MARGIN) / GRAIN),
        j = Math.round((r.v + MARGIN) / GRAIN),
        b = basisOf(r)
      if (i < 0 || j < 0 || i >= w || j >= h) continue
      layers[b ? 1 : 0][j * w + i] += (0.1 + (r.fame / 11) ** 3) * (b === 2 ? 0.4 : 1)
    }
    const spare = new Float32Array(w * h)
    const blur = (from, to, n, step, lines, stride, radius) => {
      for (let l = 0; l < lines; l++) {
        const o = l * stride
        let sum = 0
        for (let k = 0; k < radius; k++) sum += from[o + k * step]
        for (let k = 0; k < n; k++) {
          if (k + radius < n) sum += from[o + (k + radius) * step]
          if (k - radius - 1 >= 0) sum -= from[o + (k - radius - 1) * step]
          to[o + k * step] = sum / (2 * radius + 1)
        }
      }
    }
    for (const layer of layers)
      for (const radius of [1, 1, 2]) {
        blur(layer, spare, w, 1, h, w, radius)
        blur(spare, layer, h, w, w, 1, radius)
        yield
      }
    cloud.width = w
    cloud.height = h
    const ctx = cloud.getContext('2d'),
      img = ctx.createImageData(w, h),
      [a, b] = layers
    for (let k = 0; k < a.length; k++) {
      const light = a[k] + b[k]
      if (light < 0.004) continue
      const mix = b[k] / light
      for (let c = 0; c < 3; c++) img.data[4 * k + c] = INK[0][c] * (1 - mix) + INK[1][c] * mix
      img.data[4 * k + 3] = 205 * (1 - Math.exp(-light * 1.15))
    }
    ctx.putImageData(img, 0, 0)
  }

  /** The cloud alone. It fades in under the task names before the repository layer opens. */
  function veil(ctx, { scale, lay, width, height }, strength) {
    ctx.save()
    ctx.globalAlpha = 0.84 * strength
    ctx.fillStyle = '#f5e8c7'
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = strength * Math.max(0.35, Math.min(1, 8 / scale))
    ctx.imageSmoothingQuality = 'high'
    lay(ctx)
    ctx.drawImage(cloud, -MARGIN, -MARGIN, W, cloud.height * GRAIN)
    ctx.restore()
  }
  function mist(ctx, view, strength) {
    if (!ready || strength <= 0) return
    prepare(view)
    veil(ctx, view, strength)
  }

  function draw(ctx, view) {
    const { width, height, scale, screen, ground, rose, chosen, pin, hover } = view
    hits = []
    const legend = $('#pointCount')
    if (!ready) {
      ctx.save()
      ctx.globalAlpha = 0.84
      ctx.fillStyle = '#f5e8c7'
      ctx.fillRect(0, 0, width, height)
      ctx.restore()
      legend.textContent = _('正在取数…')
      return
    }
    const { stars, total } = prepare(view),
      target = pin?.repo || selectedRepo,
      top = width < 641 ? 160 : 139,
      bottom = height - 62
    veil(ctx, view, 1)
    const inside = (x, y) => x > 6 && x < width - 6 && y > top && y < bottom
    // Task names lie under the stars, like region names under towns.
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    const captions = []
    ctx.font = `600 ${width < 641 ? 15 : 19}px ` + typeface
    if ('letterSpacing' in ctx) ctx.letterSpacing = width < 641 || en ? '1px' : '3px'
    for (const t of tasks
      .filter((t) => at(t, view.yr, view.mode)[view.basis === 'read' ? 'read' : 'repos'])
      .map((t) => {
        const [x, y] = screen(t)
        return { t, x, y, n: at(t, view.yr, view.mode).repos }
      })
      .filter(({ x, y }) => inside(x, y))
      .sort((a, b) => b.n - a.n)) {
      const w = ctx.measureText(t.t.title).width
      const x = Math.max(w / 2 + 14, Math.min(width - w / 2 - 14, t.x))
      if ([...captions, ...rose].some((o) => Math.abs(o.y - t.y) < 30 && Math.abs(o.x - x) < (w + o.w) / 2 + 18)) continue
      ctx.fillStyle = t.t === (chosen.a || chosen) ? '#86351fc4' : '#5a3d1f96'
      ctx.fillText(t.t.title, x, t.y)
      captions.push({ x, y: t.y, w, size: 15 })
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'

    const grow = 1 + 0.3 * Math.max(0, Math.log2(scale / 4))
    // The part of the map in view, which may lie at an angle.
    const corners = [[0, top], [width, top], [0, bottom], [width, bottom]].map(([x, y]) => ground(x, y)),
      block = (k, pick) => Math.floor(pick(...corners.map((p) => p[k])) / 40)
    let count = 0
    for (let j = block(1, Math.min); j <= block(1, Math.max); j++)
      for (let i = block(0, Math.min); i <= block(0, Math.max); i++)
        for (const [r, room] of stars.get(cell(i, j)) || []) {
          const [x, y] = screen({ x: r.x, y: r.v })
          if (!inside(x, y)) continue
          count++
          const clear = r === target ? 1 : Math.min(1, (room * scale - SPACING) / (SPACING * 0.4))
          if (clear <= 0) continue
          const size = (0.55 + 3 * Math.min(1, r.fame / 24) ** 1.9) * grow
          hits.push({ repository: r, x, y, rad: size, clear })
        }
    hits.sort((a, b) => a.repository.fame - b.repository.fame)
    for (const { repository: r, x, y, rad, clear } of hits) {
      const b = basisOf(r),
        glow = 2.5 + rad * (r.fame > 9 ? 7 : 4)
      ctx.globalAlpha = clear * (b === 2 ? 0.5 : 0.9)
      ctx.drawImage(sprites[b], x - glow, y - glow, 2 * glow, 2 * glow)
      ctx.globalAlpha = clear * (b === 2 ? 0.6 : 1)
      ctx.fillStyle = r.fame > 13 ? '#2c2012' : `rgb(${INK[b]})`
      ctx.beginPath()
      ctx.arc(x, y, rad, 0, 7)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    for (const h of hits)
      if (h.repository === target || h.repository === hover?.repository) {
        ctx.strokeStyle = '#8c2f14'
        ctx.lineWidth = 1.7
        ctx.beginPath()
        ctx.arc(h.x, h.y, h.rad + 5, 0, 7)
        ctx.stroke()
      }

    // Names go to the most used repositories first, as many as fit without touching.
    const boxes = [...captions, ...rose],
      room = boxes.length + Math.round((width * (bottom - top)) / 21000)
    const first = (h) => (h.repository === target ? 2 : h.repository === hover?.repository ? 1 : 0)
    for (const h of [...hits].reverse().sort((a, b) => first(b) - first(a))) {
      if (boxes.length >= room) break
      const r = h.repository,
        fixed = first(h) > 0
      if (!fixed && h.clear < 0.6) continue
      const size = Math.round(12 + 4 * Math.min(1, Math.max(0, r.fame - 8) / 14))
      ctx.font = `600 ${size}px ` + typeface
      const label = r.name.length > 28 ? r.name.slice(0, 27) + '…' : r.name,
        w = ctx.measureText(label).width + 6,
        gap = h.rad + size * 0.62 + 2
      for (const [ax, ay] of [[h.x, h.y - gap], [h.x, h.y + gap], [h.x + w / 2 + h.rad + 3, h.y], [h.x - w / 2 - h.rad - 3, h.y]]) {
        if (ax - w / 2 < 14 || ax + w / 2 > width - 14 || ay < top + 8 || ay > bottom - 4) continue
        if (boxes.some((o) => Math.abs(o.y - ay) < (size + o.size) * 0.62 && Math.abs(o.x - ax) < (w + o.w) / 2 + 5))
          continue
        ctx.strokeStyle = '#f7ebcbe6'
        ctx.lineWidth = 3.6
        ctx.strokeText(label, ax, ay)
        ctx.fillStyle = fixed ? '#86301a' : '#33260f'
        ctx.fillText(label, ax, ay)
        h.label = { x: ax, y: ay, w, size }
        boxes.push(h.label)
        break
      }
    }
    if (!count) {
      ctx.font = '15px ' + typeface
      ctx.fillStyle = '#593b21'
      ctx.fillText(_('当前视野没有仓库，拖动或缩小地图'), width / 2, height / 2)
    }
    ctx.restore()
    const key = [fieldKey, count, hits.length].join('/')
    if (key !== lastLegend) {
      lastLegend = key
      legend.textContent =
        width < 641
          ? _('视野内 {n} 个', { n: fmt(count) })
          : hits.length < count
          ? _('视野内 {n} 个，标出较热门的 {m} 个', { n: fmt(count), m: fmt(hits.length) })
          : _('视野内 {n} 个，已全部标出', { n: fmt(count) })
      legend.title = _('符合条件的仓库共 {n} 个。热门程度按下载量和点赞量计算，放大后显示更多。', { n: fmt(total) })
      pressed('#repoBar button', 'points', filter)
    }
  }
  function hit(x, y) {
    let nearest = null,
      best = Infinity
    for (const p of hits) {
      const d = Math.hypot(p.x - x, p.y - y) - p.rad
      if (d < 7 && d < best) {
        best = d
        nearest = p
      }
    }
    return (
      nearest ||
      hits.find(({ label: l }) => l && Math.abs(x - l.x) < l.w / 2 && Math.abs(y - l.y) < l.size * 0.7)
    )
  }
  function tooltip({ repository: r }) {
    const links = linksOf(r),
      where = [_('通过题目级筛查'), _('未通过题目级筛查'), _('未归类')][basisOf(r)]
    return (
      `<small>${r.y} · ${where}</small><b>${esc(r.id)}</b><p>${esc(descriptions[r.id]?.[0] || tr(D[r.i][0]))}</p><em>` +
      (links.length
        ? _('归入 {n} 项任务', { n: links.length }) +
          ' · ' +
          list(links.slice(0, 2).map(({ t }) => esc(t.title)))
        : _('信息不足，不参与地形')) +
      '<br>' +
      _('下载 {d} · 点赞 {l}', { d: fmt(r.dl), l: fmt(r.likes) }) +
      '</em>'
    )
  }
  return {
    draw,
    mist,
    warm,
    hit,
    tooltip,
    select,
    reset,
    filterBy,
    get selected() {
      return selectedRepo
    },
    get filter() {
      return filter
    },
  }
}

export { pointLayer, POINT_ZOOM, CLOUD_ZOOM }
