import { F, rows, end, Y, start, stamp, ingest, loadTask, loadRow } from './api.js'
import { showDialog, modal, content } from './dialog.js'
import { $, repoURL, esc, fmt, emit, pressed, icon } from './core.js'
import { t as _, tr, list } from './i18n.js'
const survey = F.survey,
  turn = Math.PI * 2
const yearColors = ['#6f4268', '#375178', '#165677', '#185842', '#9d391e', '#7d5a1c', '#4c4f86']
const axisNames = [_('领域'), _('能力'), _('方法')]
const papers = F.papers
const placed = F.repos.map(ingest)
void placed

// Yearly numbers come precomputed. Sources and row numbers arrive with the task shard.
const unpack = ([authors, repos, n, read]) => ({ authors, repos, n, read })
const tasks = F.tasks.map((row) => {
  const { id, title, section, capability, method, continent, region, stats, words } = row
  const examples = F.examples
    .filter((e) => e[0] === id)
    .map(([, j, cfg, split, rev, pos, field, text]) => ({
      repo: rows[j],
      cfg,
      split,
      rev,
      row: pos,
      field,
      text: tr(text),
    }))
  const coords = [tr(F.sections[section]), tr(capability), tr(method)]
  const name = tr(title)
  return {
    id,
    title: name,
    source: title,
    area: section,
    x: row.x,
    y: row.y,
    coords,
    continent: tr(continent),
    region: tr(region),
    mined: row.mined,
    named: row.named,
    words: words || [],
    examples,
    detail: null,
    views: { one: stats.one.map(unpack), all: stats.all.map(unpack) },
    born: Y[stats.one.findIndex((s) => s[1] > 0)],
    first: 0, // set by observations.js for the current kind of evidence
    search: [
      name,
      title,
      ...coords,
      ...(words || []),
      continent === 'AI for Science' ? 'ai4science ai4s 科学发现 科研 科学推理 科学研究' : '',
      ...examples.flatMap((e) => [e.repo.id, e.cfg, e.text]),
      ...F.volcanoes.filter((v) => v.tasks.some(([k]) => k === id)).map((v) => rows[v.repo].id),
    ]
      .join(' ')
      .toLowerCase(),
  }
})
const R = { y: end, mode: 'all', play: null }
const at = (t, y = R.y, mode = R.mode) => t.views[mode][y - start],
  rc = (y) => yearColors[(y - start) % yearColors.length]
const taskCount = (y = R.y, m = R.mode) => tasks.filter((t) => at(t, y, m).repos).length
const disk = $('.disk')

async function openTask(t) {
  if (t.detail) return t.detail
  const shard = await loadTask(t.id)
  const members = shard.repos.map(([repo, grade, n]) => ({ repo: ingest(repo), grade, n }))
  const groups = shard.sources.map(([k, cfg, split, rev, field, values]) => ({
    repo: members[k].repo,
    cfg,
    split,
    rev,
    field,
    values,
  }))
  t.detail = { members, groups }
  return t.detail
}
const during = (repo, y, mode) => (mode === 'one' ? repo.y === y : repo.y <= y)
const membersOf = (t, y = R.y, mode = R.mode) =>
  t.detail ? t.detail.members.filter((m) => during(m.repo, y, mode)) : []

const radURL = (ref, row) => {
  const { repo, cfg, split, rev } = ref
  if (cfg === 'meta/tasks.jsonl')
    return repoURL(repo) + '/blob/' + encodeURIComponent(rev || 'main') + '/meta/tasks.jsonl#L' + (row + 1)
  return (
    repoURL(repo) + '/viewer/' + encodeURIComponent(cfg) + '/' + encodeURIComponent(split) + '?row=' + row
  )
}
const rowLabel = (s, pos) =>
  s.cfg === 'meta/tasks.jsonl'
    ? esc(s.cfg) + ' · ' + _('文件第 {n} 行', { n: pos + 1 })
    : esc(s.cfg) + ' / ' + esc(s.split) + ' · ' + _('第 {n} 行', { n: pos })
const matchLabel = (field) =>
  field === '@config' ? _('配置名') : field === '@near' ? _('语义相近') : field
function howMatched(field) {
  if (field === '@config') return _('按配置名归类')
  if (field === '@near') return _('按题意相近归类')
  return _('规则匹配字段 {field}', { field: esc(field) })
}
function sourceLink(g, pos) {
  return (
    `<a class="sampleSource" title="${_('查看 Hugging Face 中的原始行')}" href="${radURL(g, pos)}" target="_blank" rel="noopener noreferrer">` +
    `<b>${esc(g.repo.id)}</b><small>${rowLabel(g, pos)}</small>` +
    `<small>${g.repo.y} · ${howMatched(g.field)}</small></a>`
  )
}
function yearlySamples(t, y) {
  const items = t.examples.filter((e) => e.repo.y === y)
  const seen = new Set(items.map((e) => [e.repo.j, e.cfg, e.split, e.row].join('/')))
  for (const g of t.detail?.groups || [])
    if (g.repo.y === y)
      for (const [row, , options] of g.values)
        if (!seen.has([g.repo.j, g.cfg, g.split, row].join('/'))) items.push({ ...g, row, options })
  return items
}
function closestYear(t, y) {
  return Y.filter((k) => at(t, k, 'one').repos).sort(
    (u, v) => Math.abs(u - y) - Math.abs(v - y) || v - u,
  )[0]
}

// Original wording, fetched by the reader's browser from the source on request.
const TEXT =
  'question query problem question_text instruction user_task task_prompt task_inst instruction_preview user_prompt instruct_prompt goal prompt task_text problem_statement statement utterance input_text input messages turns conversations chat conversation task title description text sentence1 sentence content claim premise source caption transcription'.split(
    ' ',
  )
function plain(v) {
  if (typeof v === 'string') return v
  if (Array.isArray(v)) {
    if (v[0] && typeof v[0] === 'object') {
      const u = v.find((m) => ['human', 'user'].includes(m?.from || m?.role)) || v[0]
      return plain(u?.content ?? u?.value ?? u?.text)
    }
    return plain(v[0])
  }
  return ''
}
function wording(row) {
  const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]))
  for (const key of TEXT) {
    const text = plain(lower[key]).replace(/\s+/g, ' ').trim()
    if (text.length >= 3 && !/^(data:|https?:\/\/)/.test(text)) return text
  }
  return Object.values(row)
    .map((v) => plain(v).replace(/\s+/g, ' ').trim())
    .filter((v) => v.length > 12 && !/^(data:|https?:\/\/)/.test(v))
    .sort((a, b) => b.length - a.length)[0]
}
async function showOriginal(host, sample) {
  host.innerHTML = `<p class="liveNote">${_('正在向 Hugging Face 读取原题…')}</p>`
  let html
  try {
    const text = wording(await loadRow(sample.repo.id, sample.cfg, sample.split, sample.row))
    if (!text) throw Error('no text')
    html =
      `<blockquote>${esc(text.length > 420 ? text.slice(0, 420) + '…' : text)}</blockquote>` +
      `<p class="liveNote">${_('原题由浏览器实时读自源仓库，本站不存储。')}</p>`
  } catch {
    html = `<p class="liveNote">${_('源站暂时没有返回可读文本，可点击下方来源查看。')}</p>`
  }
  if (host.isConnected) host.innerHTML = html
}

function paperCards(words = []) {
  const items = papers.filter((p) =>
    words.every((w) =>
      ['AI for Science 科学发现 科学假说生成 假设生成 科研 论文 hypothesis generation paper', ...p, ...p.map(tr)]
        .join(' ')
        .toLowerCase()
        .includes(w),
    ),
  )
  if (!items.length) return ''
  const cards = items.map(([name, id, date, cap, summary, task, method]) => {
    const near = tasks.find((t) => t.source === task)
    return (
      `<section class="paper"><div class="between"><a href="https://arxiv.org/abs/${id}" target="_blank" rel="noopener">${name}</a><small>${date}</small></div>` +
      `<small>AI for Science · ${tr(cap)} · ${tr(method)}</small><p>${tr(summary)}</p>` +
      `<div class="between"><a href="https://arxiv.org/abs/${id}" target="_blank" rel="noopener">arXiv ${id}</a>` +
      (near ? `<button data-open-task="${near.id}">${_('相近任务')} · ${near.title}</button>` : '') +
      '</div></section>'
    )
  })
  return (
    `<div class="paperNote">${_('论文线索 · {n} 篇精选研究，按预印本首发时间排列。仅作补充，不计入地图或仓库统计。', { n: items.length })}</div>` +
    cards.join('')
  )
}
function showPapers() {
  showDialog('AI for Science · ' + _('论文线索'), paperCards())
}

const gradeName = [
  '',
  _('通过题目级筛查：规则命中'),
  _('通过题目级筛查：题意相近'),
  _('未通过题目级筛查，按简介归类'),
]
const gradeMark = (g) => `<i class="grade g${g}" title="${gradeName[g]}"></i>`
const linksOf = (r) => (r.links || []).map(([id, n, grade]) => ({ t: tasks[id], n, grade }))
function repoTasks(r, meta) {
  const links = linksOf(r)
  if (!links.length && !meta)
    return `<p class="foot">${_('这份快照没有可展示的子配置或任务匹配。')}</p>`
  const chips = links
    .map(
      ({ t, n, grade }) =>
        `<button class="chip" data-sample-repo="${r.j}" data-sample-task="${t.id}">${gradeMark(grade)}${t.title}${n ? ' · ' + fmt(n) : ''}</button>`,
    )
    .join('')
  const configs = !meta
    ? ''
    : `<details class="rawConfigs"><summary>${_('仓库配置与切分')} · ${fmt(meta[0])}</summary><div>` +
      meta[1]
        .map(
          ([cfg, s]) =>
            `<p><b>${esc(cfg)}</b><small>` +
            s
              .map(([name, n]) => esc(name) + (Number.isInteger(n) && n >= 0 ? ' × ' + fmt(n) : ''))
              .join(' · ') +
            '</small></p>',
        )
        .join('') +
      '</div>' +
      (meta[0] > 128 ? `<small>${_('仅列出前 128 组，其余见原仓库。')}</small>` : '') +
      '</details>'
  return (
    (links.length ? `<h3>${_('归入的任务')}</h3><div class="repoLinks">${chips}</div>` : '') + configs
  )
}
function chooseTask(id) {
  if (modal.open) modal.close()
  emit('task', tasks[id])
}

// Landmarks that no hand-written rule covered: found by clustering, then named or left as keywords.
function minedDialog() {
  const mined = tasks.filter((t) => t.mined).sort((a, b) => at(b, end, 'all').repos - at(a, end, 'all').repos)
  showDialog(
    _('自动发现的地标'),
    `<p class="paperNote">${_('手写规则没有覆盖的题目会自动聚类。至少 {k} 个互不相同的发布者支持的簇才成为地标。已命名的由编辑核对过代表仓库；其余先显示关键词，等待命名。', { k: survey.publishers })}</p>` +
      `<p class="paperNote">${_('仍有 {n} 个候选仓库信息不足，未归类，也不参与地形。', { n: fmt(survey.unplaced) })}</p><div class="extras">` +
      mined
        .map((t) => {
          const s = at(t, end, 'all')
          return (
            `<div class="extraItem"><div><b>${esc(t.title)}</b><small>` +
            _('{first} 年首见 · {a} 个发布者 · {n} 个仓库', { first: t.first, a: fmt(s.authors), n: fmt(s.repos) }) +
            `</small><small>${_('关键词')} · ${esc(t.words.slice(0, 5).join(' / '))}</small></div>` +
            `<button data-open-task="${t.id}">${_('定位山峰')}</button></div>`
          )
        })
        .join('') +
      '</div>',
  )
}

async function listMatches(t, repoIndex, annual = false) {
  const whole = repoIndex !== undefined
  const mode = whole ? 'all' : annual ? 'one' : R.mode,
    y = whole ? end : R.y
  const heading = t.title + ' · ' + (mode === 'one' ? _('{y} 年', { y }) : _('截至 {y} 年', { y }))
  showDialog(heading, `<p class="oText">${_('正在取样本索引…')}</p>`)
  await openTask(t)
  if (!modal.open) return
  const keep = (repo) => during(repo, y, mode) && (!whole || repo.j === repoIndex)
  const groups = t.detail.groups.filter((g) => keep(g.repo)).sort((a, b) => b.repo.d - a.repo.d)
  const members = t.detail.members.filter((m) => keep(m.repo)),
    cards = members.filter((m) => m.grade === 3)
  const near = groups.reduce((n, g) => n + (g.field === '@near' ? g.values.length : 0), 0),
    n = groups.reduce((n, g) => n + g.values.length, 0)
  const shown = groups.slice(0, 120)
  showDialog(
    heading,
    `<div class="between dialogbrief"><span>${_('{n} 行样本 · {r} 个仓库', { n: fmt(n), r: fmt(members.length) })}</span>` +
      `<button class="chip" data-open-task="${t.id}">${_('定位山峰')}</button></div>` +
      t.examples
        .filter((e) => keep(e.repo))
        .map((e) => `<div class="shortStory"><p>${esc(e.text)}</p>${sourceLink(e, e.row)}</div>`)
        .join('') +
      `<p class="foot">${_('规则匹配 {a} 行，按题意相近归类 {b} 行，另有 {c} 个仓库未通过题目级筛查，按简介归类。每个仓库每项任务最多列 8 行，行号从 0 开始。', { a: fmt(n - near), b: fmt(near), c: fmt(cards.length) })}</p>` +
      shown
        .map(
          (g, i) =>
            `<details class="rawConfigs" ${i ? '' : 'open'}><summary>${esc(g.repo.id)} · ${_('{n} 行', { n: fmt(g.values.length) })}</summary>` +
            `<small>${esc(g.cfg)} / ${esc(g.split)} · ${esc(matchLabel(g.field))}</small><div class="instances">` +
            g.values
              .map(
                ([pos, , options]) =>
                  `<a target="_blank" rel="noopener noreferrer" href="${radURL(g, pos)}"><strong>#${pos}</strong><span>${esc(matchLabel(g.field))}</span><small>` +
                  (options ? _('{n} 个选项', { n: options >= 8 ? '8+' : options }) : _('查看原行')) +
                  '</small></a>',
              )
              .join('') +
            '</div></details>',
        )
        .join('') +
      (groups.length > shown.length
        ? `<p class="foot">${_('仅列出最近的 {n} 组，其余可从导出的 CSV 查看。', { n: shown.length })}</p>`
        : '') +
      (cards.length
        ? `<details class="rawConfigs"><summary>${_('未通过题目级筛查 · {n} 个仓库', { n: fmt(cards.length) })}</summary><div class="cardOnly">` +
          cards
            .slice(0, 200)
            .map((m) => `<a target="_blank" rel="noopener" href="${repoURL(m.repo)}">${esc(m.repo.id)}</a>`)
            .join('') +
          '</div></details>'
        : ''),
  )
}
content.addEventListener('click', (e) => {
  const a = e.target.closest('[data-open-task],[data-sample-task]')
  if (!a) return
  if (a.dataset.openTask !== undefined) chooseTask(+a.dataset.openTask)
  else listMatches(tasks[+a.dataset.sampleTask], +a.dataset.sampleRepo)
})
$('#guide').onclick = () => emit('guide')

const shade = (c, a) =>
  c +
  Math.max(0, Math.min(255, Math.round(255 * a)))
    .toString(16)
    .padStart(2, '0')
function stroke(ctx, col, width) {
  ctx.lineJoin = 'round'
  ctx.strokeStyle = col
  ctx.lineWidth = width
  ctx.stroke()
}
function halo(ctx, x, y, r, col, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, shade(col, alpha))
  g.addColorStop(0.4, shade(col, 0.34 * alpha))
  g.addColorStop(1, shade(col, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}
function renderR() {
  $('#rStamp').textContent = stamp.replaceAll('-', '.')
  pressed('#rimMode button', 'rim', R.mode)
  $('#rYears').innerHTML = Y.map(
    (y) =>
      `<button data-yr="${y}" aria-pressed="${y === R.y}" style="--c:${rc(y)}" class="${y === R.y ? 'live' : ''}${R.mode === 'all' && y <= R.y ? ' lit' : ''}">` +
      `<strong>${y}</strong><b></b><small>${_('{n} 项', { n: taskCount(y) })}</small></button>`,
  ).join('')
  emit('layers')
}
function stopR() {
  clearInterval(R.play)
  R.play = null
  const b = $('#rPlay')
  b.innerHTML = icon('play', 20)
  b.title = _('播放年度演变')
  b.setAttribute('aria-label', b.title)
}
function changeYear(y, playing = false, mode = R.mode) {
  if (!playing) stopR()
  R.y = y
  R.mode = mode
  renderR()
}
$('#rYears').onclick = (e) => {
  const b = e.target.closest('[data-yr]')
  if (b) changeYear(+b.dataset.yr)
}
$('#rPlay').onclick = () => {
  if (R.play) {
    stopR()
    return
  }
  if (R.y === end) changeYear(start, true)
  $('#rPlay').innerHTML = icon('pause', 20)
  $('#rPlay').title = _('暂停年度演变')
  $('#rPlay').setAttribute('aria-label', _('暂停年度演变'))
  R.play = setInterval(() => {
    changeYear(R.y + 1, true)
    if (R.y === end) stopR()
  }, 1840)
}
$('#rimMode').onclick = (e) => {
  if (e.target.dataset.rim) changeYear(R.y, false, e.target.dataset.rim)
}
$('#papers').onclick = showPapers
$('#unmapped').onclick = minedDialog

export { stopR, renderR, radURL, turn, R, disk, halo, shade, stroke, at, tasks, yearlySamples }
export { closestYear, sourceLink, listMatches, paperCards, survey, axisNames, repoTasks, openTask }
export { membersOf, linksOf, gradeMark, gradeName, showOriginal, list }
