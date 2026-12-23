import { t } from './i18n.js'
const status = document.getElementById('loading')
try {
  const { startAtlas } = await import('./app.js')
  // Place names are drawn on canvas, which does not repaint by itself when a font arrives late.
  const faces = ['600', '700'].map((w) => document.fonts.load(w + ' 16px "Atlas Text"'))
  await Promise.race([Promise.allSettled(faces), new Promise((done) => setTimeout(done, 1500))])
  await startAtlas()
  status.remove()
} catch (error) {
  console.error(error)
  status.textContent = t('海图加载失败。请检查网络或本地服务，然后刷新。')
}
