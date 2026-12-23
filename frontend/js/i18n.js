// Chinese source text doubles as the message key. English lives in locales/en.js for the
// interface and in api/v1/i18n/en.json for names and summaries that come from the database.
const KEY = 'benchatlas-lang'
// English unless the address or an earlier choice says otherwise.
function preferred() {
  const asked = new URLSearchParams(location.search).get('lang')
  if (asked === 'zh' || asked === 'en') return asked
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'zh' || saved === 'en') return saved
  } catch {}
  return 'en'
}
const lang = preferred()
const en = lang === 'en'
const book = en ? (await import('./locales/en.js')).default : {}
let names = {}
if (en) {
  // Names fall back to Chinese when this file is unreachable; the map itself still opens.
  names = await fetch('./api/v1/i18n/en.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
}
const missing = new Set()
function lookup(text) {
  if (!en || typeof text !== 'string') return text
  const hit = book[text] ?? names[text]
  if (hit === undefined && /[\u4e00-\u9fff]/.test(text) && !missing.has(text)) {
    missing.add(text)
    console.warn('untranslated', text)
  }
  return hit ?? text
}
// {n} inserts a value. {n|repository|repositories} picks the English number form.
function t(text, values) {
  const line = lookup(text)
  if (!values) return line
  return line.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, key, one, many) => {
    if (one === undefined) return values[key] ?? ''
    return String(values[key]).replace(/<[^>]+>/g, '') === '1' ? one : many
  })
}
// Names and summaries from the database.
const tr = lookup
const list = (items) => items.join(en ? ', ' : '、')

function localizeDocument() {
  document.documentElement.lang = en ? 'en' : 'zh-CN'
  document.documentElement.dataset.lang = lang
  if (!en) return
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode,
      key = node.nodeValue.trim()
    if (key && /[\u4e00-\u9fff]/.test(key)) node.nodeValue = node.nodeValue.replace(key, () => t(key))
  }
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]'))
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const value = el.getAttribute(name)
      if (value && /[\u4e00-\u9fff]/.test(value)) el.setAttribute(name, t(value))
    }
}
localizeDocument()

function switchLanguage() {
  const next = en ? 'zh' : 'en'
  try {
    localStorage.setItem(KEY, next)
  } catch {}
  const url = new URL(location.href)
  // Keep the address shareable when the reader arrived with an explicit language.
  if (url.searchParams.has('lang')) url.searchParams.set('lang', next)
  history.replaceState(null, '', url)
  dispatchEvent(new Event('benchatlas:leave'))
  location.reload()
}

export { lang, en, t, tr, list, switchLanguage }
