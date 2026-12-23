import { showDialog, modal, content } from './dialog.js'
import { getConfig, rows, E, D, T, stamp, db, dedup, Y, end } from './api.js'
import {
  dataError,
  dot,
  esc,
  day,
  fmt,
  repoURL,
  state,
  scopeRows,
  countOwners,
  pct,
  $,
  emit,
  domainName,
} from './core.js'
import { purpose } from './catalogue.js'
import { repoTasks, survey } from './front.js'
import { en, t as _, tr } from './i18n.js'
let detailRequest = 0
async function showDetail(r) {
  const token = ++detailRequest
  showDialog(_('评测仓库详情'), `<div class="oText">${_('正在读取仓库配置…')}</div>`)
  let config
  try {
    config = await getConfig(r.j)
  } catch (e) {
    dataError(e)
  }

  if (token !== detailRequest || !modal.open || !content.querySelector('.oText:only-child')) return

  const main = r.links?.[0]?.[0]
  const peers = rows
    .filter((x) => x.j !== r.j && main !== undefined && x.links?.[0]?.[0] === main)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 4)
  const ev = [tr(E[r.e])]
  if (r.e !== 1 && r.yaml) ev.push(_('eval.yaml 标记'))
  if (r.e < 2 && r.tag) ev.push(_('Benchmark 标签'))
  const cards = [
    [_('创建日期'), day(r.d)],
    [_('下载量'), fmt(r.dl)],
    [_('点赞数'), fmt(r.likes)],
  ]
  const topics = r.t.map((k) => `<button class="chip" data-topic="${k}">${tr(T[k])}</button>`).join(' ')
  const spoken = esc(r.lang.split(',').filter(Boolean).join(' · '))
  showDialog(
    _('评测仓库详情'),
    `<div class="repoTitle">${dot(r.i)} ${_('元数据推断')} · ${domainName(r.i)}</div><h3 class="repoName">${esc(r.id)}</h3>${purpose(r)}` +
      `<div class="cards">${cards.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>` +
      `<dl><dt>${_('入选依据')}</dt><dd>${ev.join(' · ')}</dd><dt>${_('数据访问')}</dt><dd>${r.g ? _('需申请或接受条件') : _('未标记访问门槛')}</dd>` +
      (spoken ? `<dt>${_('语言标签')}</dt><dd>${spoken}</dd>` : '') +
      `<dt>${_('元数据议题')}</dt><dd>${topics || _('未匹配具体议题')}</dd></dl>` +
      `<a class="primary" href="${repoURL(r)}" target="_blank" rel="noopener noreferrer">${_('在 Hugging Face 查看原始仓库')}</a>` +
      `<button class="goRepo" data-locate="${r.j}">${_('在前沿地图定位仓库')}</button>` +
      repoTasks(r, config) +
      (peers.length
        ? `<h3>${_('同一任务下的其他仓库')}</h3>` +
          peers
            .map(
              (p) =>
                `<button class="related soft" data-detail="${p.j}">${dot(p.i)}<span class="ellip">${esc(p.id)}</span><span>${p.y}</span></button>`,
            )
            .join('')
        : '') +
      `<p class="foot">${_('领域和议题由名称、标签及简介推断，可能分错。下载量为采集时的 Hub 指标。')}</p>`,
  )
}
const cutoff = new Date(Date.parse(stamp + 'T00:00:00Z') - 86400000),
  lastDay = 100 * (cutoff.getUTCMonth() + 1) + cutoff.getUTCDate()
const cutoffText = cutoff.toLocaleDateString(en ? 'en-GB' : 'zh-CN', {
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
})
function inWindow(r) {
  return !state.aligned || r.d % 10000 <= lastDay
}
function showMethod() {
  const v = {
    all: fmt(Object.values(db.annual).reduce((a, b) => a + b, 0)),
    marked: fmt(scopeRows('marked').length),
    registered: fmt(scopeRows('registered').length),
    official: fmt(db.groups['benchmark:official']),
    tagged: fmt(db.groups.benchmark),
    raw: fmt(db.raw),
    total: fmt(rows.length),
    merged: fmt(dedup.length),
    first: day(rows[0].d),
    charted: fmt(survey.charted),
    readable: fmt(survey.readable),
  }
  const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`
  const hub = 'https://huggingface.co/datasets/cfahlgren1/hub-stats/tree/' + db.sha,
    api = 'https://huggingface.co/docs/hub/api',
    evals = 'https://huggingface.co/docs/hub/en/eval-results'
  const body = en
    ? `<h3>What can these points outline?</h3><p>Think of every public benchmark as a choice. Someone found a failure worth attention, found a way to ask and score it, and published the data on the Hub. Many choices together show which questions are measured again and again.</p>
<p>This is the attention of the public evaluation community. Without scores, model versions and repeated runs it says nothing about the limits of models. Where benchmarks are missing, a task may simply be hard to score, sensitive, or kept inside an institution.</p>
<h3>Collection</h3><p>The base table is the ${link(hub, 'dataset snapshot of cfahlgren1/hub-stats')} (${db.modified.slice(0, 10)}, Apache-2.0) with ${v.raw} rows. Recently created or changed repositories and three benchmark tags are fetched page by page from the ${link(api, 'Hub API')} and laid over it by repository id. After removing private, disabled and duplicate paths, ${v.all} dataset repositories were screened.</p>
<p>Collected on ${stamp} UTC. Candidates are chosen from public metadata alone. The task map also reads public row previews from the Dataset Viewer: ${v.readable} repositories returned rows. Question text is discarded after classification and never republished. Updates between days, deleted data and tests that exist only in papers, model cards or Spaces can be missed.</p>
<h3>What counts as an evaluation?</h3><ul>
<li><b>Official · ${v.official}.</b> Tagged benchmark:official.</li>
<li><b>Registered · ${v.registered}.</b> The tag above or benchmark:eval-yaml. See the ${link(evals, 'HF notes on evaluation')}.</li>
<li><b>Explicitly tagged · ${v.marked}.</b> Adds the author tags benchmark or benchmarks in any case. ${v.tagged} carry exactly the lower-case tag.</li>
<li><b>All candidates · ${v.total}.</b> Adds names containing Bench, classic test names, the MTEB and BEIR families, and descriptions or tags that declare an evaluation set. Obvious training data, run logs, scores and generated outputs are partly removed from the inferred ones. English keywords dominate, so weakly tagged and non-English repositories may be missed or misread.</li>
<li><b>Same names merged · ${v.merged}.</b> Merges the last part of the name across publishers, ignoring case, spaces, dots, hyphens and underscores, and keeps the earliest record. Different tests may be merged, and renamed copies are not detected.</li></ul>
<h3>Repositories and tasks</h3><p>The main domain comes from metadata. Tasks come from sampled questions where a repository passes instance-level screening and from the dataset card otherwise. ${v.charted} repositories take part in the terrain. The map shows which of them passed.</p>
<h3>Time and comparison</h3><p>Repositories are grouped by creation date (UTC); early ones may be old tests moved in together. Records start on ${v.first} and the latest year runs to ${stamp}, whose last day is partial. The thin bars on the timeline are monthly additions. Choose a year to see that year or everything up to it.</p>
<p>Trends compare 1 January to ${cutoffText} of every year by default, so the unfinished day does not matter; all dates are one click away. Per-thousand figures divide by all public dataset repositories of the same period. Domain shares follow the current year, scope and search, and other domains stay visible for reference when one is selected.</p>
<p>The data covers repositories visible now, and old tags may have changed. Compare scopes, merged names and publisher counts before reading much into a change.</p>`
    : `<h3>这些光点能描出什么？</h3><p>把一个公开评测看作一次选择。有人认为某种失败值得关注，找到了出题和判分的方法，并决定把数据发布到 Hub。大量选择叠在一起，能看出哪些问题开始被反复测量。</p>
<p>这里观察到的是公开评测社区的关注。没有分数、模型版本和重复实验，不能据此判断模型能力的极限。缺少评测的地方也可能只是难以判分、数据敏感，或成果留在机构内部。</p>
<h3>采集范围</h3><p>以 ${link(hub, 'cfahlgren1/hub-stats 的数据集快照')}（${db.modified.slice(0, 10)}，Apache-2.0）为底表，读取 ${v.raw} 行。通过 ${link(api, 'Hub API')} 分页补查近期创建、修改的仓库和三类评测标签，按仓库 ID 覆盖，剔除私有、禁用及重名路径后，共筛查 ${v.all} 个数据集仓库。</p>
<p>采集于 ${stamp} UTC。识别候选只用公开元数据。任务地图另外读取 Dataset Viewer 的公开预览，${v.readable} 个仓库返回了题目。题目文本归类后即丢弃，本站不再分发。跨天更新、已删除数据、只出现在论文、模型卡或 Spaces 的测试均可能导致遗漏。</p>
<h3>怎样识别评测？</h3><ul>
<li><b>官方标记 · ${v.official} 个。</b> 含 benchmark:official 标签。</li>
<li><b>注册评测 · ${v.registered} 个。</b> 上述标签或 benchmark:eval-yaml。可查阅 ${link(evals, 'HF 评测说明')}。</li>
<li><b>明确标记 · ${v.marked} 个。</b> 再加入作者标签 benchmark 或 benchmarks，忽略大小写。其中精确带小写 benchmark 的有 ${v.tagged} 个。</li>
<li><b>全部候选 · ${v.total} 个。</b> 还纳入名称含 Bench 的仓库、经典测试名称、MTEB 和 BEIR 系列、简介声明用途或标签支持的评测集。对推断出的记录排除一部分明显的训练数据、运行日志、得分与生成结果。英文关键词偏多，可能误收或漏收，尤其是弱标注和非英语仓库。</li>
<li><b>合并同名 · ${v.merged} 个。</b> 跨发布者规范化末段名称，忽略大小写、空格、点、连字符和下划线，保留最早创建的记录。可能合并不同测试，也无法识别改名的副本。</li></ul>
<h3>仓库与任务的关系</h3><p>仓库按元数据推断主领域。通过题目级筛查的仓库按读到的题目归入任务，未通过的按名称、标签和简介归类。共有 ${v.charted} 个仓库参与地形，地图上标明各自是否通过。</p>
<h3>时间与比较</h3><p>按仓库创建日（UTC）分组，早期仓库可能是集中迁入的老测试。最早记录从 ${v.first} 开始，最近一年截至 ${stamp}，当天为部分数据。时间轴的细柱表示每月新增量，选择年份可显示累计或当年仓库。</p>
<p>趋势分析默认使用各年 1 月 1 日至 ${cutoffText} 的完整日期，避免采集当天不完整。可切换至全部日期。每千库指标以相同时段所有公开数据集仓库作分母。领域分布按当前年份、口径与搜索条件计算，选择某领域时仍保留其他领域作参照。</p>
<p>数据来自目前可见的仓库，历史标签可能更新。建议比较不同口径、同名合并和发布者数量，再决定哪些变化值得深挖。</p>`
  showDialog(_('数据与方法'), `<article>${body}</article>`)
}

function groupButtons(items, selected, key) {
  return (
    '<div class="switch">' +
    items
      .map(
        ([v, name]) =>
          '<button class="' +
          (v === selected ? 'active' : '') +
          '" data-' +
          key +
          '="' +
          v +
          '" aria-pressed="' +
          (v === selected) +
          '">' +
          name +
          '</button>',
      )
      .join('') +
    '</div>'
  )
}
const byYear = (a) => Y.map((y) => a.filter((r) => r.y === y))
function trendValue(a) {
  return state.metric === 'people' ? countOwners(a) : a.length
}
const trFmt = (n, j) =>
  state.metric === 'rate' ? ((1000 * n) / (state.aligned ? db.ytd : db.annual)[Y[j]]).toFixed(2) : fmt(n)
// Compare four denominators using exactly the same year boundaries and user search.
function sensitivity() {
  const topics = state.group === 'topic'
  const names = topics ? T.map(tr) : D.map((d) => tr(d[0]))
  const series = names.map((name, i) => ({
    i,
    name,
    values: [],
    col: D[topics ? db.topicDomains[i] : i][1],
  }))
  const terms = state.q.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const check = (r) =>
    inWindow(r) &&
    r.y >= end - 1 &&
    (state.dom === -1 || r.i === state.dom) &&
    (state.topic === -1 || r.t.includes(state.topic)) &&
    terms.every((term) => r.search.includes(term))
  const full = rows.filter(check),
    marked = full.filter((r) => r.e <= 2),
    merged = dedup.filter(check)
  const labels = [_('全部候选'), _('合并同名'), _('明确标记'), _('发布者')]
  const denominators = []
  for (const [a, byOwner] of [
    [full, false],
    [merged, false],
    [marked, false],
    [full, true],
  ]) {
    const data = [end - 1, end].map((y) => {
      const selected = a.filter((r) => r.y === y)
      const counts = names.map(() => new Set())
      for (let r of selected) {
        const key = byOwner ? r.owner.toLowerCase() : r.j
        if (topics) {
          for (const i of r.t) counts[i].add(key)
        } else counts[r.i].add(key)
      }
      return {
        den: byOwner ? countOwners(selected) : selected.length,
        counts: counts.map((s) => s.size),
      }
    })
    denominators.push(data.map((a) => a.den))
    series.forEach((s, i) => {
      const [prev, now] = data.map((a) => (a.den ? a.counts[i] / a.den : null))
      s.values.push({
        delta: prev === null || now === null ? null : 100 * (now - prev),
        count: data.map((a) => a.counts[i]),
        prev,
        now,
      })
    })
  }
  const ordered = series
    .filter((s) => s.values.some((v) => v.count.some(Boolean)))
    .sort((a, b) => b.values[0].delta - a.values[0].delta)
  const max = Math.max(1, ...ordered.flatMap((s) => s.values.map((v) => Math.abs(v.delta))))
  const table =
    '<div class="tablewrap"><table class="heat compare"><thead><tr><th>' + _('占比变化') + '</th>' +
    labels.map((l) => '<th>' + l + '</th>').join('') +
    '</tr></thead><tbody>' +
    ordered
      .map(
        (s) =>
          '<tr><td><button class="rowTitle" data-pick="' +
          s.i +
          '"><b class="dot" style="--tint:' +
          s.col +
          '"></b>' +
          s.name +
          '</button></td>' +
          s.values
            .map((v, k) => {
              if (v.delta === null) return '<td>—</td>'
              const sign = v.delta >= 0,
                change = (v.delta > 0 ? '+' : '') + v.delta.toFixed(2),
                color = sign ? '73,226,191' : '249,137,113'
              const info = [end - 1, end]
                .map(
                  (y, j) =>
                    `${y}: ${fmt(v.count[j])} / ${fmt(denominators[k][j])} (${pct(v.count[j], denominators[k][j])})`,
                )
                .join(', ')
              return (
                '<td style="background:rgba(' +
                color +
                ',' +
                (0.025 + 0.37 * Math.sqrt(Math.abs(v.delta) / max)) +
                ')" title="' +
                info +
                '">' +
                change +
                '</td>'
              )
            })
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  const span = { a: end - 1, b: end }
  return (
    `<p class="foot">${
      state.aligned
        ? _('{a} 至 {b} 年同期的占比变化，单位为百分点。', span)
        : _('{a} 至 {b} 年（本年截至采集日）的占比变化，单位为百分点。', span)
    } ${_('前三列看仓库，末列看涉及这个方向的发布者占全部候选发布者的比例。四列独立计算，保留搜索和领域筛选。')}</p>` +
    table +
    `<p class="foot">${_('绿色为占比上升，珊瑚色为下降。悬停数值可查看两年分子和分母。同名合并只保留最早记录。一个发布者可涉及多个方向。小样本下占比变化可能很大，需回到具体仓库核对。')}</p>`
  )
}

function drawTrends(visible) {
  const yearly = byYear(visible),
    vals = yearly.map(trendValue)
  const numbers = vals.map((n, j) => (state.metric === 'rate' ? +trFmt(n, j) : n)),
    max = Math.max(...numbers, 1)
  const prev = yearly.at(-2),
    now = yearly.at(-1)

  const focusTopic = state.group === 'topic',
    g = focusTopic ? T.map(tr) : D.map((x) => tr(x[0]))
  const series = g
    .map((name, i) => {
      const rs = yearly.map((a) => a.filter((r) => (focusTopic ? r.t.includes(i) : r.i === i)))
      const counts = rs.map(trendValue),
        delta = rs.at(-1).length / (now.length || 1) - rs.at(-2).length / (prev.length || 1)
      return { name, i, counts, delta, col: D[focusTopic ? db.topicDomains[i] : i][1] }
    })
    .filter((s) => s.counts.some(Boolean))
    .sort((a, b) => b.counts.at(-1) - a.counts.at(-1) || b.counts.at(-2) - a.counts.at(-2))
  const high = Math.max(
    1,
    ...series.flatMap((s) => s.counts.map((n, j) => (state.metric === 'rate' ? +trFmt(n, j) : n))),
  )
  const axis = { n: _('新增仓库'), people: _('当年发布者'), rate: _('每千个 Hub 数据集中的评测仓库') }[
    state.metric
  ]
  const hero =
    '<div class="between sectionhead"><h2>' +
    axis +
    '</h2>' +
    groupButtons(
      [
        ['ytd', _('同期')],
        ['all', _('全部日期')],
      ],
      state.aligned ? 'ytd' : 'all',
      'window',
    ) +
    '</div>' +
    '<div class="between rangeLine"><span>' +
    (state.aligned
      ? _('各年 1 月 1 日至 {d}', { d: cutoffText })
      : _('按自然年，{y} 年截至 {d}', { y: end, d: stamp })) +
    '</span>' +
    groupButtons(
      [
        ['n', _('仓库数')],
        ['people', _('发布者')],
        ['rate', _('每千库')],
      ],
      state.metric,
      'metric',
    ) +
    '</div>' +
    '<div class="yearChart">' +
    Y.map(
      (y, j) =>
        '<div class="column"><div class="tower" style="height:' +
        Math.max(0.4, (numbers[j] / max) * 77) +
        '%"><b>' +
        trFmt(vals[j], j) +
        '</b></div><span>' +
        y +
        '</span></div>',
    ).join('') +
    '</div>'
  const top = series.slice().sort((a, b) => b.delta - a.delta)[0]
  let obs = ''
  if (prev.length && now.length) {
    const compare = (now.length / prev.length).toFixed(2),
      nu = countOwners(now),
      pu = countOwners(prev)
    const v = {
      y: end,
      p: end - 1,
      d: cutoffText,
      x: compare,
      a: fmt(pu),
      b: fmt(nu),
      t: top?.name,
      n: (top?.delta * 100).toFixed(1),
    }
    obs =
      `<div class="insight">${
        state.aligned
          ? _('{y} 年截至 {d}的候选仓库数为 {p} 年同期的 {x} 倍，发布者从 {a} 个变为 {b} 个。', v)
          : _('{y} 年截至采集日的候选仓库数为 {p} 年全年的 {x} 倍，发布者从 {a} 个变为 {b} 个。', v)
      }` +
      (top && top.delta > 0.001
        ? ' ' + _('在当前样本中，{t}的仓库占比上升最多，增加了 {n} 个百分点。', { ...v, t: `<b>${top.name}</b>` })
        : '') +
      '</div>'
  } else obs = `<p class="foot">${_('相邻两年中有一年没有匹配记录，无法比较增幅。')}</p>`
  const unit = { n: _('仓库数'), rate: _('每千库'), people: _('发布者数') }[state.metric]
  const tabs = groupButtons(
    [
      ['year', _('年度分布')],
      ['compare', _('口径对照')],
    ],
    state.table,
    'table',
  )
  const header =
    '<div class="between sectionhead">' +
    tabs +
    groupButtons(
      [
        ['domain', _('主领域')],
        ['topic', _('具体议题')],
      ],
      state.group,
      'group',
    ) +
    '</div>' +
    (state.table === 'compare'
      ? ''
      : `<p class="foot">${_('{u}按年统计，颜色越深表示数值越大。末列为最近两年仓库占比的变化（百分点）。', { u: unit })}` +
        (focusTopic ? ' ' + _('一个仓库可以涉及多个议题。') : '') +
        '</p>')
  const table =
    '<div class="tablewrap"><table class="heat"><thead><tr><th>' +
    (focusTopic ? _('议题') : _('领域')) +
    '</th>' +
    Y.map((y) => '<th>' + y + '</th>').join('') +
    `<th>${_('份额变化')}</th></tr></thead><tbody>` +
    series
      .map(
        (s) =>
          '<tr><td><button class="rowTitle" data-pick="' +
          s.i +
          '"><b class="dot" style="--tint:' +
          s.col +
          '"></b>' +
          s.name +
          '</button></td>' +
          s.counts
            .map((n, j) => {
              const amount = state.metric === 'rate' ? +trFmt(n, j) : n
              return (
                '<td style="background:rgba(54,196,172,' +
                (amount ? 0.06 + 0.38 * Math.sqrt(amount / high) : 0) +
                ')">' +
                trFmt(n, j) +
                '</td>'
              )
            })
            .join('') +
          '<td class="' +
          (s.delta > 0 ? 'positive' : '') +
          '">' +
          (!prev.length || !now.length ? '—' : (s.delta > 0 ? '+' : '') + (s.delta * 100).toFixed(1)) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'
  $('#readout').innerHTML =
    '<div class="trend">' +
    hero +
    obs +
    header +
    (state.table === 'compare'
      ? sensitivity()
      : series.length
        ? table
        : `<button class="outline reset">${_('清除筛选')}</button>`) +
    `<p class="foot">${_('年份以 Hub 仓库创建时间为准。点击领域或议题名称可筛选。2022 年的最早记录在 3 月。')}</p></div>`
}
function drawList(visible) {
  const perPage = 30,
    sorted = visible.slice().sort((a, b) => b[state.sort] - a[state.sort] || b.d - a.d)
  const pages = Math.ceil(sorted.length / perPage)
  state.page = Math.max(0, Math.min(pages - 1, state.page))
  const activeRows = sorted.slice(state.page * perPage, (state.page + 1) * perPage)
  const head =
    '<div class="between listhead"><h2>' +
    _('{n} 个仓库', { n: fmt(visible.length) }) +
    '</h2>' +
    groupButtons(
      [
        ['likes', _('点赞最多')],
        ['dl', _('下载最多')],
        ['d', _('最新创建')],
      ],
      state.sort,
      'sort',
    ) +
    '</div>'
  const table =
    `<div class="tablewrap"><table class="catalog"><thead><tr>${[_('仓库'), _('主领域'), _('创建时间'), _('下载量'), _('点赞')].map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>` +
    activeRows
      .map(
        (r) =>
          '<tr data-detail="' +
          r.j +
          '"><td><button class="repo" data-detail="' +
          r.j +
          '"><b>' +
          esc(r.name) +
          '</b><small>' +
          esc(r.owner) +
          '</small></button></td><td>' +
          dot(r.i) +
          ' ' +
          domainName(r.i) +
          '</td><td>' +
          day(r.d) +
          '</td><td>' +
          fmt(r.dl) +
          '</td><td>' +
          fmt(r.likes) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'
  const pagesHtml =
    '<div class="pager"><button class="outline" data-page="-1" ' +
    (state.page ? '' : 'disabled') +
    '>' +
    _('上一页') +
    '</button><span>' +
    (state.page + 1) +
    ' / ' +
    pages +
    '</span><button class="outline" data-page="1" ' +
    (state.page >= pages - 1 ? 'disabled' : '') +
    '>' +
    _('下一页') +
    '</button></div>'
  $('#readout').innerHTML =
    head + (sorted.length ? table + pagesHtml : `<button class="reset outline">${_('清除筛选')}</button>`)
}
$('#readout').addEventListener('click', (e) => {
  const button = e.target.closest('button')
  if (!button) return
  const ds = button.dataset
  if ('page' in ds) {
    state.page += +ds.page
    emit('refresh', true)
    $('#readout').scrollTop = 0
    return
  }
  if (ds.sort) {
    state.sort = ds.sort
    state.page = 0
    emit('refresh', true)
    return
  }
  if ('pick' in ds) {
    const key = state.group === 'topic' ? 'topic' : 'dom'
    state[key] = state[key] === +ds.pick ? -1 : +ds.pick
    emit('refresh')
    return
  }
  if (ds.window) state.aligned = ds.window === 'ytd'
  else if (ds.metric) state.metric = ds.metric
  else if (ds.group) state.group = ds.group
  else if (ds.table) state.table = ds.table
  else return
  emit('refresh', true)
})
content.addEventListener('click', (e) => {
  const b = e.target.closest('[data-topic]')
  if (!b) return
  modal.close()
  state.topic = +b.dataset.topic
  state.dom = -1
  state.q = ''
  $('#query').value = ''
  state.page = 0
  emit('view', 'list')
})

export { inWindow, drawTrends, drawList, showDetail, showMethod }
