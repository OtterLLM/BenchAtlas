import { db, F, Y, end, repoCount, stamp } from './api.js'
import { esc, fmt } from './core.js'
import { showDialog } from './dialog.js'
import { signals, dataNotes } from './layers.js'
import { survey, tasks } from './front.js'
import { en, t as _ } from './i18n.js'
const share = (n, d) => (d ? ((100 * n) / d).toFixed(1) : '0.0') + '%'
// Long-form texts keep one block per language, side by side, so both are edited together.
export function guidebook(year, names, definitions, taskTag) {
  function coverageTable(yr) {
    const heads = en
      ? ['Created', 'Candidates', 'Preview read', 'On the map', 'of which passed screening', 'Coverage', 'Rows used']
      : ['创建年', '候选仓库', '读到预览', '参与地形', '其中通过筛查', '参与比例', '所用行数']
    const line = (label, s, cls = '') =>
      `<tr class="${cls}"><td>${label}</td><td>${fmt(s.candidates)}</td><td>${fmt(s.readable)}</td><td>${fmt(s.charted)}</td><td>${fmt(s.charted - s.cards)}</td><td>${share(s.charted, s.candidates)}</td><td>${fmt(s.rows)}</td></tr>`
    return (
      `<div class="oTable"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>` +
      Y.map((y) => line(y, survey.years[y], y === yr ? 'now' : '')).join('') +
      line(en ? 'All' : '合计', survey, 'sum') +
      '</tbody></table></div>'
    )
  }
  function scope() {
    const yr = year(),
      s = survey
    const body = en
      ? `<h3>From ${fmt(s.candidates)} candidates to the mountains</h3>
<p>The right-hand panel counts <b>sampled evidence</b>, not every question ever published. For each public candidate the pipeline asks the Dataset Viewer for up to ${s.configs} configurations and reads up to the first 100 rows of each. ${fmt(s.readable)} repositories returned a preview; many of those hold only images, identifiers or run logs, and give no question to classify.</p>
${coverageTable(yr)}
<h3>What instance-level screening means</h3>
<p><b>Passed</b> (${fmt(s.grades[0] + s.grades[1])} repositories): the pipeline read individual questions (instances) sampled from the repository, and enough of them fit a task. For ${fmt(s.grades[0])} a hand-written pattern matched; for ${fmt(s.grades[1])} the wording is close to questions already matched. The screening is automatic, no person checked each question.</p><p><b>Did not pass</b> (${fmt(s.grades[2])}): rows are gated, unreadable or withheld as sensitive, or they were read and fit no task. The name, tags and description place these repositories instead. Each repository counts once, under its stronger basis.</p><p>“+ Instance-level screening” above the map sets the second group aside. A mountain that stays high rests on real questions. One that shrinks was held up mostly by names and descriptions.</p>
<h3>What is still missing</h3>
<p>${fmt(s.unplaced)} candidates had too little to go on. They stay unplaced and off the terrain. ${fmt(s.gated)} are gated and ${fmt(s.sensitive)} are never sampled because their names point to dangerous or private content. Small configurations beyond the first ${s.configs} are not read. Years are repository creation years; ${end} runs to ${stamp}.</p>
<p>A language model checked ${s.audit.n} semantic matches mixed with decoys and judged ${s.audit.good} correct (${share(s.audit.good, s.audit.n)}). No person has reviewed them. Treat a single match as a lead and the mountain as a pattern.</p>`
      : `<h3>从 ${fmt(s.candidates)} 个候选到地图上的山</h3>
<p>右侧面板统计的是<b>抽样证据</b>，并非已发布的全部题目。对每个公开候选仓库，流水线通过 Dataset Viewer 读取最多 ${s.configs} 个配置，每个配置读取开头最多 100 行。共有 ${fmt(s.readable)} 个仓库返回了预览，其中不少只有图像、编号或运行记录，没有可以归类的题目。</p>
${coverageTable(yr)}
<h3>什么是题目级筛查</h3>
<p><b>通过</b>（${fmt(s.grades[0] + s.grades[1])} 个仓库）：流水线抽样读了仓库里的具体题目（instance），有足够多的题目对得上某项任务。其中 ${fmt(s.grades[0])} 个由手写规则匹配，${fmt(s.grades[1])} 个是题意与已匹配的题目相近。筛查由程序完成，没有逐题人工核对。</p><p><b>未通过</b>（${fmt(s.grades[2])} 个）：访问受限、无法预览、因内容敏感而不读取，或读了题目却对不上任何任务。这些仓库只能按名称、标签和简介归类。每个仓库按较可靠的一种依据计一次。</p><p>点亮地图上方的“+ 题目级筛查”，就会移出第二类。仍然高的山有真实题目支撑，明显变矮的山主要靠名称和简介撑起来。</p>
<h3>仍然缺少什么</h3>
<p>${fmt(s.unplaced)} 个候选信息不足，未归类，没有进入地形。${fmt(s.gated)} 个设有访问门槛，另有 ${fmt(s.sensitive)} 个因名称涉及危险或隐私内容而不抽样。超过 ${s.configs} 个的配置没有逐一读取。年份取仓库创建年，${end} 年截至 ${stamp}。</p>
<p>由语言模型对混入干扰项的 ${s.audit.n} 条语义匹配做盲检，判为正确的有 ${s.audit.good} 条（${share(s.audit.good, s.audit.n)}），尚未经人工复核。单条匹配宜当线索看，整座山的形状更可靠。</p>`
    showDialog(_('抽样覆盖与题目级筛查'), '<article>' + body + '</article>')
  }
  function depth() {
    const yr = year(),
      s = survey.years[yr],
      n = db.years[yr]
    const list = Object.entries(signals)
      .map(([id, v]) => {
        const [all, tests] = v.years[yr]
        return `<button data-dive="dataset" data-sig="${id}">${esc(dataNotes[id][0])}<small>${fmt(tests)} / ${fmt(all)}</small></button>`
      })
      .join('')
    const body = en
      ? `<h3>Which records broke the surface?</h3><p>The Hugging Face snapshot holds ${fmt(db.annual[yr])} dataset repositories created in ${yr}. ${fmt(n)} look like evaluations, and ${fmt(s.charted)} of those carry enough evidence to shape this year's map.</p><p>In the side view, the number of motes in the sea grows with the square root of the dataset repositories visible by then, so the water fills up year by year. On the contour map, each ink dot stands for about 500. Their positions mean nothing. Beyond the chart lie experiences nobody recorded and phenomena that are hard to observe. Empty water has no statistical meaning.</p><h3>From records to testable questions</h3><p>Ten keyword groups searched across all dataset repositories. Each line shows evaluation candidates over matching repositories for the year. Groups can overlap.</p>`
      : `<h3>哪些记录浮出了水面？</h3><p>按仓库创建年，Hugging Face 快照里有 ${fmt(db.annual[yr])} 个 ${yr} 年的数据集仓库。${fmt(n)} 个被识别为评测候选，其中 ${fmt(s.charted)} 个有足够证据参与这一年的地形。</p><p>火山侧视图的海里，光点数量按当年可见的数据集仓库总数的平方根增加，所以海会逐年变得稠密。等高图背景中每个墨点约代表 500 个。它们的位置都没有含义。地图以外仍有未被系统记录的经验和难以观测的现象，空白面积没有统计含义。</p><h3>从记录到可评测的问题</h3><p>下面的十组关键词在全部数据集仓库中检索。每行给出当年评测候选数与相应数据集仓库数，主题之间可能重叠。</p>`
    showDialog(
      _('数据之海') + ' · ' + _('{y} 年', { y: yr }),
      `<article>${body}<div class="oList">${list}</div><div class="oLinks"><button data-dive="dataset">${_('浏览数据集')}</button><button data-dive="human">${_('探索未记录的经验')}</button></div></article>`,
    )
  }
  function guide() {
    const s = survey,
      mined = tasks.filter((t) => t.mined).length
    const marks = names.map((n, k) => `<p>${taskTag(k)}　${definitions[k]}</p>`).join('')
    const body = en
      ? `<h3>If you do not know the shape of the world, where do you start drawing?</h3><p>With a question. Every site is one concrete task that appears once evidence for it exists. Press play and watch which problems were first measured, which kept being asked, and which began to appear together.</p>${marks}
<h3>What the panel counts</h3><p>The panel on the right describes sampled evidence. ${fmt(s.charted)} of ${fmt(s.candidates)} candidates (${share(s.charted, s.candidates)}) shape the terrain. Green marks repositories that passed instance-level screening, ochre those that did not.</p>
<h3>From place names to samples</h3><p>Zoom to 1.45× for provinces and 2.45× for tasks. Click a name for its task list. At 4.2× the repository layer opens as a field of light. Each star is a repository, larger when more downloaded and liked. Only the popular ones are lit at first; zoom in and more appear. Continents and provinces are editorial names. ${mined} landmarks were found by clustering questions that no hand-written rule covered.</p>
<h3>From data to frontier</h3><p>The side view reads from the bottom up. At the very bottom lies a thin bed of magma that dissolves into the sea. In the water, motes of data appear, drift with the currents and vanish. The currents are a small simulation of a sea warmed from below, so they never repeat. Warm water rises beneath the volcanoes, which throw out new benchmarks. Their ash settles and the land of evaluation grows. The gold along the skyline is the frontier of what people have thought to measure. The motion is an illustration, with one link to the data: the more dataset repositories exist by that year, the more currents are drawn. The ridges under water are the terrain of past years.</p>
<h3>Mountains and craters</h3><p>Drag to pan, scroll or pinch to zoom. To turn, drag the compass sideways, or switch dragging from “Pan” to “Turn” below the map. Dragging up or down tips the map between the contour map and the side view. The right button or Shift does the other of the two for a moment, and two fingers do all three at once. Click the compass to reset. All of this works the same in both views, which are one map seen at different angles. A mountain grows with the logarithm of its publishers and repositories, on one scale for all years. Each crater marks one of the ${F.volcanoes.length} most-liked repositories of its year, placed at the task with most matching rows. The cones that erupt are up to 13 of this year's most-liked repositories, enlarged so that they can be seen. Other new ones are red dots, older ones dark dots. Height does not measure model ability or research value.</p>
<h3>Ridges under water</h3><p>Each line is the terrain of an earlier year, seen from the current direction. Vertical spacing marks time, not depth. Click a ridge to return to that year and task.</p>
<h3>How the coastline forms</h3><p>Distances between tasks blend the meaning of their questions with how often the same publishers and repositories cover both. Tasks filed under the same continent or province attract each other slightly. The projection is refitted weekly from the previous positions, so places drift slowly and never jump. Nearness is a hint, not proof of a link. Pale brown land has no new repositories this year. “Last year's coast” overlays the earlier outline in dark red.</p>
<h3>Blind spots</h3><p>This is a map of public evaluation repositories on one platform. First seen does not mean invented, and faded does not mean abandoned. The snapshot of ${stamp} holds ${fmt(repoCount)} candidates.</p><p>Drag to pan, wheel or pinch to zoom, arrow keys to move, press / to search.</p>`
      : `<h3>如果不知道世界的形状，从哪里开始画？</h3><p>从一道题开始。每个测点是一项具体任务，有证据之后才显现。点击播放，观察哪些问题第一次被测量、反复被问，哪些开始一起出现。</p>${marks}
<h3>右侧面板在数什么</h3><p>右侧面板描述的是抽样证据。${fmt(s.candidates)} 个候选中有 ${fmt(s.charted)} 个（${share(s.charted, s.candidates)}）参与地形。绿色表示通过题目级筛查，赭色表示未通过。</p>
<h3>从地名到样本</h3><p>放大到 1.45 倍显示分区，2.45 倍显示具体任务。点名字可以查看任务清单。4.2 倍进入仓库层，每个光点是一个仓库，下载和点赞越多越大。先亮起较热门的，继续放大会出现更多。大洲和分区是编辑归纳的导航名称。其中 ${mined} 个地标由自动聚类发现，来自手写规则没有覆盖的题目。</p>
<h3>从数据到前沿</h3><p>侧视图从下往上读：最底下是薄薄一层岩浆，向上散入海水。海里的数据点不断出现，随海流漂移，然后消失。海流来自一个底部受热的海水仿真，所以不会重复。暖流在火山下方升起，火山喷出新的评测，灰烬沉降，堆成评测的大陆。沿天际线游走的金光，是人们想到要去测量的前沿。动画只是示意，其中一处对应数据：到当年为止的数据集仓库越多，海流的笔触越多。水下的山脊是往年的地形。</p>
<h3>山体与火山口</h3><p>拖动平移，滚轮或双指缩放。要旋转，可以左右拖动左上角的罗盘，或把地图下方的拖动方式从“平移”切到“旋转”。上下拖动会把地图在等高俯视和火山侧视之间翻转。按住右键或 Shift 拖动，会临时换成另一种；双指可以同时平移、缩放和旋转。点一下罗盘回正。两种视角是同一张图换了角度，操作完全一样。山体随发布者数和仓库数的对数增长，各年使用同一把尺。${F.volcanoes.length} 座火山口对应各年点赞最多的入图仓库，立在它匹配行数最多的任务旁。会喷发的是当年点赞靠前的至多 13 个新仓库，为了看得清而放大。其余当年新仓库是红点，往年的是深色点。高度不衡量模型能力或研究价值。</p>
<h3>水下的山脊</h3><p>每一行是往年地形沿当前视线的剖面。纵向分行表示年份，与真实海深无关。点击水下山脊可回到对应年份和任务。</p>
<h3>海岸线怎样形成？</h3><p>任务之间的距离综合了题意的接近程度，以及相同仓库、相同发布者同时涉及两项任务的频率。归在同一大洲或分区的任务之间另有轻微牵引。每周从上一版的位置出发重新拟合，地点会缓慢漂移，不会跳变。靠得近只是提示，不能证明存在关联。浅褐色陆地表示本年没有新仓库。“上年岸线”用深红线叠加前一年的轮廓。</p>
<h3>地图的盲区</h3><p>这是单一平台上公开评测仓库的地图。首见不等于问题被发明，淡出不等于研究停止。${stamp} 的快照含 ${fmt(repoCount)} 个评测候选。</p><p>拖动平移，滚轮或双指缩放，方向键移动，按 / 搜索。</p>`
    showDialog(
      _('怎样阅读前沿地图'),
      `<article>${body}<div class="oLinks"><button data-dive="dataset">${_('数据集')}</button><button data-dive="human">${_('人类经验')}</button></div></article>`,
    )
  }
  return { scope, depth, guide }
}
