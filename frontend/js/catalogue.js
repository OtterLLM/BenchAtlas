import { F, rows } from './api.js'
import { repoURL } from './core.js'
import { radURL } from './front.js'
import { showDialog } from './dialog.js'
import { t as _, tr, en } from './i18n.js'
// Only name the benchmark when its purpose was checked against a primary source.
// A single task is a geographical anchor, never an inferred dataset description.
const arcRepo = 'allenai/ai2_arc'
const descriptions = Object.fromEntries(
  Object.entries(F.assessments).map(([slug, [title, summary, paper]]) => [slug, [tr(title), tr(summary), paper]]),
)
function purpose(r) {
  const a = descriptions[r.id]
  return (
    '<div class="purpose">' +
    (a
      ? `<strong>${a[0]}</strong><p>${a[1]} <a href="https://arxiv.org/abs/${a[2]}" target="_blank" rel="noopener">${_('原论文')}</a></p>`
      : `<p>${_('尚无经核对的整体简介。下方任务仅来自抽样匹配。')} <a target="_blank" rel="noopener" href="${repoURL(r)}">${_('查看数据卡')}</a></p>`) +
    (r.id === arcRepo && F.arcSource ? `<button data-arc>${_('200 道预览题的主题分布')}</button>` : '') +
    '</div>'
  )
}
// Editorial reading of the primary subject in each of the two preview slices.
// Rows are zero-based. Their subject index is separate from the task rules.
function arcReview() {
  const [j, rev] = F.arcSource
  const source = { repo: rows[j], split: 'test', rev }
  const intro = en
    ? '<p>Each of the first 100 rows of both test splits was given one main subject by hand. Cross-disciplinary items involve judgement. The grouping covers these 200 rows only, is not an official label and does not extend to all 7,787 questions.</p>'
    : '<p>按题目主要考查的内容，给两个 test 切分的前 100 行各选一个主题。跨学科题的归属有判断成分，分类仅供这 200 行对照，并非官方标签。不能外推至 7,787 道题。</p>'
  const slices = F.arc
    .map(([name, a, b]) => {
      const parts = [a, b]
        .map((arr, i) => {
          const cfg = i ? 'ARC-Easy' : 'ARC-Challenge'
          const links = arr
            .map((row) => `<a target="_blank" rel="noopener" href="${radURL({ ...source, cfg }, row)}">#${row}</a>`)
            .join(' ')
          return `<p>${cfg} · ${_('{n} 题', { n: arr.length })}</p>${links}`
        })
        .join('')
      return `<details class="rawConfigs arc"><summary>${tr(name)} · ${_('{n} 题', { n: a.length + b.length })}</summary><div>${parts}</div></details>`
    })
    .join('')
  showDialog(
    'AI2 ARC · ' + _('逐题核对'),
    `<article>${intro}${slices}<p>${_('行号从 0 起，链接打开 Hub 当前版本。')} <a target="_blank" rel="noopener" href="${repoURL(source.repo)}/tree/${rev}">${_('快照版本')}</a></p></article>`,
  )
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-arc]')) arcReview()
})

export { purpose, descriptions }
