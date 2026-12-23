import { F, Y, start, end, stamp } from './api.js'
import { esc, fmt, $, pressed, $$, note } from './core.js'
import { showDialog } from './dialog.js'
import { stopR, R } from './front.js'
import { en, t as _, list } from './i18n.js'
// OpenAlex's primary topic and independent keyword matches on Hub metadata.
const world = F.context
const X = { year: 0, field: 19, sort: 3, desc: true, bench: 3, mode: 'n' }
const fieldIDs = Object.keys(world.fields).map(Number)
const domainCN = {
  'Social Sciences': _('社会科学'),
  'Physical Sciences': _('物质科学'),
  'Health Sciences': _('健康科学'),
  'Life Sciences': _('生命科学'),
}
// OpenAlex publishes its own English field names; the Chinese ones are ours.
const fieldName = (id) => world.fields[id][en ? 2 : 0]
const xCols = [_('论文'), _('数据集'), _('全部仓库'), _('评测候选'), _('每千库评测')]
const xYears = () => (X.year ? [X.year] : Y)
const xTime = () => X.year || start + ' – ' + end
const xSum = (id, sub = false) =>
  xYears().reduce(
    (acc, y) => acc.map((v, k) => v + (world.years[y]?.[sub ? 1 : 0][id][k] || 0)),
    Array(sub ? 2 : 5).fill(0),
  )
const xRow = (id) => {
  const v = xSum(id),
    [a, d, h] = v,
    b = v[X.bench]
  return [a, d, h, b, h ? (1000 * b) / h : null]
}
const xURL = (url, title) =>
  '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(title) + '</a>'
const xLink = (s, name) =>
  xURL(
    'https://api.openalex.org/works?filter=publication_year:' +
      (X.year || start + '-' + end) +
      ',type:' +
      s +
      '&group_by=primary_topic.field.id',
    name,
  )
const ratio = (n, d) =>
  d === 0 ? '—' : n && n / d < 0.0001 ? '&lt;0.01%' : ((100 * n) / d).toFixed(2) + '%'
const rateText = (n) => (n == null ? '—' : n.toFixed(1))
const paletteX = ['#769ffc', '#b99beb', '#57dfc5', '#ffb45c', '#ffb45c']
function xTable() {
  const total = xRow(0),
    data = fieldIDs.map((id) => ({ id, v: xRow(id) }))
  const max = total.map((_, i) => Math.max(...data.map((s) => s.v[i] || 0), 1))
  data.sort((a, b) => {
    const v = a.v[X.sort],
      w = b.v[X.sort]
    return (v == null) - (w == null) || (X.desc ? -1 : 1) * (v - w) || a.id - b.id
  })
  function cell(n, i) {
    const width = n ? Math.sqrt(n / max[i]) * 100 : 0
    const tx = i === 4 ? rateText(n) : X.mode === 'pct' ? ratio(n, total[i]) : fmt(n)
    return (
      '<span class="xCell" style="--tint:' +
      paletteX[i] +
      '"><i style="width:' +
      width +
      '%"></i><b>' +
      tx +
      '</b></span>'
    )
  }
  const titles = xCols.slice()
  if (X.bench === 4) titles[3] = _('明确标记')
  $('#xMatrix').innerHTML =
    `<div class="xBands"><span>${_('26 个学科')}</span><b>${_('OpenAlex · 主学科')}</b><b>${_('Hugging Face · 关键词匹配')}</b></div>` +
    `<div class="xLine xHead"><span>${_('学科')}</span>` +
    titles
      .map(
        (label, i) =>
          '<button class="' +
          (X.sort === i ? 'sorted' : '') +
          '" data-short="' +
          _('每千库') +
          '" aria-label="' +
          _('按{c}排序', { c: label }) +
          '" data-sort-x="' +
          i +
          '">' +
          label +
          (X.sort === i ? '<i class="sortSign ' + (X.desc ? '' : 'asc') + '"></i>' : '') +
          '</button>',
      )
      .join('') +
    '</div>' +
    data
      .map(
        ({ id, v }) =>
          '<button class="xLine xValues" data-field="' +
          id +
          '" aria-pressed="' +
          (X.field === id) +
          '"><span>' +
          fieldName(id) +
          '</span>' +
          v.map(cell).join('') +
          '</button>',
      )
      .join('')
  const missing = xRow(1)
  const matched = total[2] - missing[2],
    rate = ratio(matched, total[2])
  $('#xSummary').innerHTML = _('学科词表匹配了 {p} 的 HF 仓库。跨学科可重复，未匹配的仓库另计。', { p: `<b>${rate}</b>` })
  const v = {
    n: fmt(matched),
    p: rate,
    m: fmt(missing[2]),
    b: fmt(missing[3]),
    a: fmt(missing[0]),
    d: fmt(missing[1]),
  }
  $('#xFoot').innerHTML = [
    _('每千库评测 = 本学科 HF 评测仓库数 ÷ 本学科 HF 数据集仓库数 × 1,000。分母为零时显示「—」。'),
    _('所选时段有 {n} 个 HF 仓库匹配至少一个学科，占 {p}。其余 {m} 个未匹配，其中有 {b} 个评测。一个仓库可以匹配多个学科，各行不能相加。', v),
    _('OpenAlex 另有 {a} 篇论文和 {d} 条数据集记录没有主学科。两平台收录范围不同，没有逐条对应关系。', v),
  ]
    .map((line) => `<p>${line}</p>`)
    .join('')
}
function xDetail(scroll = false) {
  const id = X.field,
    all = xRow(0),
    v = xRow(id),
    [cn, keywords, english, domain] = world.fields[id]
  const subs = Object.entries(world.sub)
    .filter(([sid, [p]]) => p === id)
    .map(([sid, [p, label]]) => [sid, label, ...xSum(sid, true)])
    .sort((a, b) => b[3] - a[3] || b[2] - a[2])
  const matches = xYears().flatMap((year) =>
    (world.years[year]?.[0][id] || [])
      .slice(5)
      .flatMap((group, i) =>
        group
          .filter(() => i !== 1 || X.bench === 3)
          .map(([likes, repo, term]) => ({ repo, likes, term, year, i })),
      ),
  )
  const pick = (bench) => matches.filter((g) => !!g.i === bench).sort((a, b) => b.likes - a.likes)[0]
  const examples = [pick(true), pick(false)].filter(Boolean)
  const card = $('#xSide')
  card.innerHTML =
    `<div class="xTag">${domainCN[domain]} · ${xTime()}</div><h2>${fieldName(id)}</h2><div class="xEnglish">${esc(en ? cn : english)}</div>` +
    `<div class="xRate"><strong>${rateText(v[4])}</strong> ${_('每千库评测')} <small>${_('全站 {n}', { n: rateText(all[4]) })}</small></div>` +
    `<p>${
      X.bench === 3
        ? _('{n} 个匹配仓库中有 {b} 个评测候选。', { n: fmt(v[2]), b: fmt(v[3]) })
        : _('{n} 个匹配仓库中有 {b} 个明确标记的评测。', { n: fmt(v[2]), b: fmt(v[3]) })
    }${v[2] < 100 ? ' ' + _('本组仓库较少，比例容易波动。') : ''}</p>` +
    `<details class="xWords"><summary>${_('核对关键词和仓库')}</summary><p>${esc(list(keywords.split(' ')))}</p>` +
    examples
      .map(
        (g) =>
          `<div><small>${g.year} · ${g.i ? _('评测') : _('其他仓库')} · ${_('匹配 {w}', { w: esc(g.term) })}</small>` +
          xURL('https://huggingface.co/datasets/' + g.repo, g.repo) +
          '</div>',
      )
      .join('') +
    '</details>' +
    `<div class="xSubCaption">OpenAlex · ${_('{n} 个子学科', { n: subs.length })}</div>` +
    `<div class="xSub xSubHead"><span>${_('子学科')}</span><span>${_('论文')}</span><span>${_('数据集')}</span></div>` +
    subs
      .map(([, label, a, d]) => `<div class="xSub"><span>${esc(label)}</span><span>${fmt(a)}</span><span>${fmt(d)}</span></div>`)
      .join('') +
    `<p class="minor">${_('子学科按主主题汇总。HF 关键词只匹配到学科层，无法据此分配给各子学科。')}</p>`
  card.scrollTop = 0
  if (scroll && innerWidth <= 1020) card.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
function showXMethod() {
  const openalex = xURL('https://help.openalex.org/data/fields/', _('OpenAlex 分类')),
    articles = xLink('article', _('article 记录')),
    datasets = xLink('dataset', _('dataset 记录')),
    icatus = xURL('https://unstats.un.org/unsd/gender/timeuse/23012019%20ICATUS.pdf', _('ICATUS 时间使用分类')),
    gbif = xURL('https://docs.gbif.org/guide-publishing-survey-data/en/', _('GBIF 调查规范'))
  const body = en
    ? `<h3>Start with something that can be counted</h3><p>The human layer of the map is only a sketch. The HF repositories here come from the Hub snapshot of ${stamp}. Containment can be computed only between HF datasets and evaluation candidates. Where the full set of phenomena cannot be listed, no percentage is given for the unknown. Observations may be unpublished or held by specialised institutions.</p>
<h3>Research literature as a reference</h3><p>The 4 domains, 26 fields and 252 subfields follow the ${openalex}. ${articles} and ${datasets} are queried by year of publication, and each counts under the field of its primary topic. The data was collected on ${world.accessed}. A record may be one version or an attachment of a result; it is not an independent project, and no paper is matched to a dataset.</p>
<h3>Looking for fields on HF</h3><p>A separate Chinese and English word list is matched against repository names, tags without a colon and the first 360 characters of the description. Click a field to see all its words and public examples. Repositories are grouped by creation year, counted once per field and may appear in several. HF does not use the official OpenAlex model; missing tags, language and ambiguous words all affect the result.</p>
<p>Bars scale with the square root of the largest field in each column. Shares divide by all records in the column, including unmatched ones. Benchmarks per thousand compares only repositories hit by the same HF word list, and the numerator can be limited to explicitly tagged ones. Small samples, mirrors and publishing habits all shift the ratio. Choosing a year shows that year alone, and ${end} is not over yet.</p>
<h3>What lies outside the classification?</h3><p>Research topics suit a view of the scientific community. For care, housework and mutual help, see the UN's ${icatus}. Ecological surveys can follow the ${gbif} and record plots, visits and sampling effort. They answer different questions and are not part of this table.</p>`
    : `<h3>先选一个可统计的范围</h3><p>任务前沿的人类经验层是概念示意。这里的 HF 仓库来自 ${stamp} 的 Hub 快照。只能在 HF 数据集与评测候选之间计算包含关系。没有可枚举的全部现象时，未知范围不填百分比。观测资料可能未公开，也可能只存放在专业机构。</p>
<h3>用研究文献作参照</h3><p>采用 ${openalex} 的 4 个大类、26 个学科和 252 个子学科。按出版年查询 ${articles} 和 ${datasets}，每条只取主主题所属学科。数据于 ${world.accessed} 采集。记录可以是一个版本或一项成果的附件，不能视为独立研究项目，也没有将某篇文章对应到某个数据集。</p>
<h3>在 HF 上寻找学科线索</h3><p>使用一套独立编写的中英文词表，匹配仓库名、无冒号的标签及简介开头 360 个字符。点击学科可展开全部词条和公开仓库示例。仓库按创建年归组，每个学科内去重，跨学科可重复。HF 没有使用 OpenAlex 官方模型，缺标签、语言和同名词都会影响结果。</p>
<p>条长按该列最大学科值的平方根比例缩放。占比的分母是各列全部记录，包含未匹配项。每千库评测只比较相同 HF 词表命中的仓库，分子可切换为明确标记。少量样本、同源镜像和公开习惯都会影响比值。切换年份仅筛选当年，${end} 年尚未结束。</p>
<h3>分类之外还有什么？</h3><p>研究主题适合观察科学共同体。照护家人、料理家务和社区互助等活动可另参照联合国 ${icatus}。生态调查可依据 ${gbif} 另记样区、调查次数和采样投入。它们回答不同的问题，目前未并入上表。</p>`
  showDialog(_('怎样读学科疏密分布'), `<article>${body}</article>`)
}
function showGaps(topic) {
  const data = world.months
  let total = 0,
    n = 0
  const tiles = data.map(([days, ppm], j) => {
    const y = 1975 + Math.floor(j / 12),
      m = (j % 12) + 1,
      max = new Date(Date.UTC(y, m, 0)).getUTCDate()
    total += max
    n += days
    return (
      '<button style="--light:' +
      (0.09 + (0.91 * days) / max).toFixed(3) +
      '" data-month="' +
      j +
      '" aria-label="' +
      _('{ym}，{n} 个观测日', { ym: y + '-' + String(m).padStart(2, '0'), n: days }) +
      '"></button>'
    )
  })
  const years = Math.ceil(tiles.length / 12)
  const bands = Array.from(
    { length: years },
    (_, j) => '<div>' + tiles.slice(j * 12, j * 12 + 12).join('') + '</div>',
  ).join('')
  const last = data.length - 1,
    lastMonth = `${1975 + Math.floor(last / 12)}-${String((last % 12) + 1).padStart(2, '0')}`,
    lastYear = 1975 + Math.floor(last / 12)
  const noaa = xURL('https://oceanexplorer.noaa.gov/ocean-fact/explored/', _('NOAA 海洋探索')),
    bell = xURL('https://repository.library.noaa.gov/view/noaa/77629', _('Bell 等，深海影像覆盖研究')),
    table = xURL('https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv', _('下载带来源说明的月表')),
    guide = xURL('https://docs.gbif.org/guide-publishing-survey-data/en/', _('GBIF 调查与监测数据指南')),
    nsf = xURL(
      'https://www.nsf.gov/science-matters/understanding-long-term-changes-global-ecosystems',
      _('NSF 长期生态观测'),
    ),
    bench2 = xURL('https://weatherbench2.readthedocs.io/en/latest/evaluation.html', 'WeatherBench 2')
  const calendar =
    `<div class="monthMap">${bands}</div><div class="calendarKey"><span>1975</span>` +
    `<span>${_('各列从 1 月到 12 月 · 越亮，天数占比越高')}</span><span>${lastYear}</span></div><div id="dayInfo" aria-live="polite"></div>`
  const parts = en
    ? {
        ocean: `<h3>When has a sea been seen?</h3><div class="oceanMetrics"><div><b>28.7%</b><span>of the global seafloor mapped at modern high resolution</span></div><div><b>&lt; 0.001%</b><span>of the deep seafloor ever imaged optically</span></div></div><p>The first figure is the mapping progress NOAA reported in April 2026. The second comes from a 2025 study of deep-sea imagery. One covers seafloor terrain worldwide, the other images from at least 200 m deep. Object and method differ, so the two cannot be subtracted.</p><p>Fix a depth, region, instrument and resolution and there is a denominator that can be checked. For everything not yet discovered there is none.</p><p>${noaa} · ${bell}</p>`,
        time: `<h3>One smooth curve: how many days were sampled?</h3><p>Hawaii's monthly CO₂ record runs from January 1975 to ${lastMonth}, ${tiles.length} months in all. Adding the days that contribute to each monthly mean in NOAA's table, ${fmt(n)} of ${fmt(total)} days provided data, or ${ratio(n, total)}. The others were missing or did not pass the filters.</p>${calendar}<p>Click a tile for its month. Monthly means can be interpolated. Mauna Loa paused after the eruption in late 2022, and observations from December 2022 to 4 July 2023 come from Maunakea, so that stretch is not a continuous record of the original site.</p><p>Data by the NOAA Global Monitoring Laboratory and Scripps. ${table}. This case does not follow the year filter above.</p>`,
        data: `<h3>Public repositories hold only part of what is collected</h3><p>For the chosen period OpenAlex lists ${fmt(xSum(0)[1])} dataset records and HF has ${fmt(xSum(0)[2])} public dataset repositories. One dataset can have several versions and repositories, or stay inside an institution. The two catalogues may overlap and cannot be added or divided.</p><p>To learn how densely a region's biodiversity was surveyed, record visits, duration and groups covered by grid cell and season. A list of species found cannot tell apart never visited, visited but not found, and found but not filed.</p><p>${guide}</p>`,
        bench: `<h3>How does data become a question that can be scored?</h3><p>An evaluation needs an input, a target, a scoring rule and a time of verification. A model's forecast of forest recovery over ten years can be collected today, yet only later observations can check it.</p><p>One can train on earlier years, backtest on later ones and hold out unseen sites. Real forecasts are sealed until they can be verified. Backtests, proxies and later measurements should be reported separately. ${nsf} explains why records across decades matter, and ${bench2} separates reanalysis from observation.</p><p>Few benchmarks can have many reasons: tasks that are slow to score, no permission to share, or little upload to HF. This table cannot tell them apart.</p>`,
      }
    : {
        ocean: `<h3>同一片海，怎样才算看过？</h3><div class="oceanMetrics"><div><b>28.7%</b><span>全球海底已获现代高分辨率测绘</span></div><div><b>&lt; 0.001%</b><span>深海海底曾被光学设备拍摄</span></div></div><p>前者来自 NOAA 介绍的 2026 年 4 月测绘进度。后者来自 2025 年的深海影像研究。一个看全球海底地形，一个看水深至少 200 米的海底影像。对象和测量方式都不同，两个比例不能相减。</p><p>把问题限定到特定深度、区域、仪器和分辨率，就有了能核查的分母。所有尚未发现的现象没有这样的分母。</p><p>${noaa} · ${bell}</p>`,
        time: `<h3>一条连续曲线，实际采了多少天？</h3><p>夏威夷的 CO₂ 月均记录从 1975 年 1 月到 ${lastMonth} 共 ${tiles.length} 个月。按 NOAA 表中贡献月均值的天数合计，${fmt(total)} 天中有 ${fmt(n)} 天贡献了数据，占 ${ratio(n, total)}。其余日期可能有缺测或未通过筛选。</p>${calendar}<p>点击色块查当月。月均值可以来自插值。2022 年底茂纳罗亚站因火山喷发暂停，2022 年 12 月至 2023 年 7 月 4 日间的观测来自茂纳凯亚山，不能将这一段算作原站连续观测。</p><p>资料由 NOAA Global Monitoring Laboratory 和 Scripps 提供。${table}。这个案例独立于上方的仓库年份筛选。</p>`,
        data: `<h3>公开仓库只覆盖一部分采集成果</h3><p>所选时段 OpenAlex 收录了 ${fmt(xSum(0)[1])} 条数据集记录，HF 有 ${fmt(xSum(0)[2])} 个公开可见的数据集仓库。一份数据可以有多个版本和仓库，也可能只在机构内部保存。两份目录可能重叠，不能直接相加或相除。</p><p>想知道一个地区的生物多样性调查有多稠密，可以先按网格和季节登记调查次数、时长和覆盖的类群。只记录发现过的物种，无法区分没去过、去过但没找到、找到了但没入库。</p><p>${guide}</p>`,
        bench: `<h3>数据怎样才能变成可以判分的问题？</h3><p>一项评测需要输入、预测目标、评判规则和验证时点。例如预测未来十年的森林恢复，今天就能收集模型答案，却要等未来的观测才能验证。</p><p>可以用较早年份训练，在后来的年份回测，再按站点留出未见地区。真实未来预测另行封存，等待验证。回测、替代指标和未来实测应分别报告。${nsf} 说明了跨年代记录的价值。${bench2} 也区分了再分析资料与实际观测。</p><p>评测很少可以有多种解释，包括任务难以快速评分、缺少共享权限或较少上传到 HF。本表无法区分具体原因。</p>`,
      }
  const tabs = [
    ['ocean', _('未知范围')],
    ['time', _('观测缺口')],
    ['data', _('数据目录')],
    ['bench', _('评测条件')],
  ]
  showDialog(
    _('从现象到评测'),
    `<div class="depthTabs">${tabs.map(([key, name]) => `<button data-depth="${key}" aria-pressed="${key === topic}">${name}</button>`).join('')}</div><article>${parts[topic]}</article>`,
  )
  if (topic === 'time') {
    const update = (b) => {
      const j = +b.dataset.month,
        [d, v] = data[j],
        y = 1975 + Math.floor(j / 12),
        m = (j % 12) + 1,
        max = new Date(Date.UTC(y, m, 0)).getUTCDate()
      $('.monthMap .picked')?.classList.remove('picked')
      b.classList.add('picked')
      $('#dayInfo').textContent =
        `${y}-${String(m).padStart(2, '0')} · ${d ? _('{d} / {max} 天', { d, max }) : _('插值月份')} · ${v.toFixed(2)} ppm` +
        (j >= 575 && j <= 582 ? ' · ' + _('含替代站观测') : '')
    }
    const cal = $('.monthMap')
    cal.onpointerover =
      cal.onclick =
      cal.onfocusin =
        (e) => {
          if (e.target.dataset.month !== undefined) update(e.target)
        }
    update(cal.querySelector('[data-month="575"]'))
  }
}
function drawX() {
  pressed('#volume button', 'volume', X.mode)
  xTable()
  xDetail()
  $('#survey').innerHTML =
    `<div><h2>${_('还有两类空白，仓库数量无法回答')}</h2><p>${_('观测留下了多少缺口？哪些地方连观测都还没有？')}</p></div>` +
    `<button data-depth="time">${_('查看 CO₂ 观测日历')}</button><button data-depth="ocean">${_('看深海观测案例')}</button>`
}
$('#scopeTime').insertAdjacentHTML(
  'beforeend',
  Y.map((y) => '<option value="' + y + '">' + _('{y} 年', { y }) + '</option>').join(''),
)
$('#scopeTime').onchange = (e) => {
  X.year = +e.target.value
  drawX()
}
$('#scopeBench').onchange = (e) => {
  X.bench = +e.target.value
  drawX()
}
$('#volume').onclick = (e) => {
  if (e.target.dataset.volume) {
    X.mode = e.target.dataset.volume
    drawX()
  }
}
$('#extent').onclick = (e) => {
  const field = e.target.closest('[data-field]'),
    s = e.target.closest('[data-sort-x]')
  const switchSource = e.target.closest('[data-source-x]')
  if (switchSource) {
    const source = switchSource.dataset.sourceX
    pressed('.xWays button', 'sourceX', source)

    $('#xMatrix').dataset.source = source
    X.sort = source === 'oa' ? 1 : 3
    X.desc = true
    xTable()
  }
  if (field) {
    X.field = +field.dataset.field
    $$('.xValues').forEach((b) => b.setAttribute('aria-pressed', b === field))
    xDetail(true)
  }
  if (s) {
    const i = +s.dataset.sortX
    X.desc = X.sort === i ? !X.desc : true
    X.sort = i
    xTable()
  }
  if (e.target.closest('[data-xmethod]')) showXMethod()
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-depth]')
  if (t) showGaps(t.dataset.depth)
})
function exportX() {
  const sheet = [
    [
      _('年份'),
      _('学科编号'),
      _('学科'),
      _('子学科编号'),
      _('子学科'),
      _('OpenAlex 论文'),
      _('OpenAlex 数据集'),
      _('HF 仓库'),
      _('HF 评测候选'),
      _('HF 明确标记'),
      _('当前每千库评测'),
      _('当前口径'),
    ],
  ]
  for (const y of xYears().filter((k) => world.years[k])) {
    const [main, sub] = world.years[y]
    for (const id of [0, 1, ...fieldIDs]) {
      const cn = id === 0 ? _('总计') : id === 1 ? _('各列未归类') : fieldName(id),
        v = main[id]
      sheet.push([
        y,
        id,
        cn,
        '',
        '',
        ...v.slice(0, 5),
        v[2] ? ((v[X.bench] * 1000) / v[2]).toFixed(3) : '',
        X.bench === 3 ? _('全部候选') : _('明确标记'),
      ])
      for (const [sid, [parent, label]] of Object.entries(world.sub))
        if (parent === id) sheet.push([y, id, cn, sid, label, ...sub[sid], '', '', '', '', ''])
    }
  }
  const file = new Blob(
    [
      '\ufeff',
      sheet.map((l) => l.map((c) => '"' + String(c).replaceAll('"', '""') + '"').join(',')).join('\r\n'),
    ],
    { type: 'text/csv;charset=utf-8' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = 'BenchAtlas-coverage-' + (X.year || 'all') + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  note(_('已按年导出学科与子学科，空白表示未统计'))
}

function showDiscipline() {
  stopR()
  X.year = R.mode === 'one' ? R.y : 0
  $('#scopeTime').value = X.year
  drawX()
  $('#extent').showModal()
  $('.xScroll').scrollTop = 0
}
$('#closeX').onclick = () => $('#extent').close()
$('#saveX').onclick = exportX
$('#extent').addEventListener('click', (e) => {
  const rect = $('#extent').getBoundingClientRect()
  if (
    e.target === $('#extent') &&
    (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
  )
    $('#extent').close()
})

export { ratio, xURL, world, showDiscipline }
