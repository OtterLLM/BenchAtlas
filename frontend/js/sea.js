import { randFor } from './layers.js'
import { Y } from './api.js'
import { typeface } from './chart.js'
import { tasks } from './front.js'
import { t as _ } from './i18n.js'
// Seawater and the historical sections use the same yaw, horizontal origin and
// scale as the islands. Vertical spacing in the water encodes time, not depth.
function seaSection(world) {
  const layer = document.createElement('canvas'),
    brush = layer.getContext('2d')
  let last = '',
    lastFront = '',
    basis = '',
    memory = new Map(),
    sections = [],
    picture = null
  /** Sample the land of a past year once. */
  function remember(id, year, makeField) {
    if (id !== basis) {
      memory.clear()
      basis = id
    }
    if (memory.has(year)) return
    const { points, vents } = makeField(year)
    const mesh = world.render(points, 0.34, null, vents, true)
    // The terrain sampler reuses buffers. Keep only positive samples for
    // azimuth changes and avoid allocating full grids again during a drag.
    const samples = []
    for (let j = 0; j < mesh.z.length; j++)
      if (mesh.z[j] > 0 && mesh.which[j] >= 0) {
        samples.push(
          (j % mesh.w) / mesh.k - 580,
          Math.floor(j / mesh.w) / mesh.k - 392.5,
          mesh.z[j],
          mesh.which[j],
        )
      }
    memory.set(year, { samples: Float32Array.from(samples) })
  }
  function profiles(id, years, makeField, yaw) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    return years.map((year) => {
      remember(id, year, makeField)
      const data = memory.get(year)
      if (data.yaw !== yaw) {
        const height = new Float32Array(1441),
          task = new Int16Array(1441).fill(-1)
        const q = data.samples
        for (let i = 0; i < q.length; i += 4) {
          const centre = 720 + Math.round(c * q[i] + s * q[i + 1])
          for (let j = centre - 1; j <= centre + 1; j++)
            if (q[i + 2] > height[j]) {
              height[j] = q[i + 2]
              task[j] = q[i + 3]
            }
        }
        Object.assign(data, { height, task, yaw })
      }
      return { year, ...data }
    })
  }
  function trace(ctx, w, y, a) {
    ctx.beginPath()
    for (let i = 8; i < w - 7; i += 2) {
      ctx.lineTo(
        i,
        y + a * (Math.sin(i * 0.048) + Math.sin(i * 0.182) * 0.38 + Math.sin(i * 0.357) * 0.16),
      )
    }
  }
  function paint(
    ctx,
    { width: w, height: h, X, Y: mid, S, s, yaw, dpr, year, mode, signature, makeField, enabled, pitch },
  ) {
    const small = w < 641
    const factor = Math.min(1, Math.max(0, (66 - pitch) / 23))
    // Panning changes the ridges in the glass but not the water behind them.
    const level = Math.round(mid),
      spread = Math.round(S * s * 1000) / 1000 // drawn with the rounded values that make up the key
    const key = [w, h, level, spread, dpr, factor].join('|'),
      frontKey = [key, X, S, yaw, year, mode, signature, enabled].join('|')
    if (last !== key) {
      last = key
      const context = brush
      layer.width = Math.ceil(w * dpr)
      layer.height = Math.ceil(h * dpr)
      context.scale(dpr, dpr)
      context.save()
      context.beginPath()
      context.rect(10, 10, w - 20, h - 20)
      context.clip()
      // From the top: waterline, the years, a thin bed of magma behind the toolbar.
      const floor = h - (small ? 52 : 46),
        bottom = floor - (small ? 38 : 45),
        front = bottom - h * (small ? 0.24 : 0.245)
      const horizon = Math.max(small ? 118 : 87, level - Math.min(400 * spread, h * 0.41))
      // One water for the surface and for the cross-section below the near waterline.
      const plane = context.createLinearGradient(0, horizon, 0, Math.max(front, horizon + 54))
      plane.addColorStop(0, '#aeccbc73')
      plane.addColorStop(0.45, '#9dc5b99a')
      plane.addColorStop(1, '#90bfb8b3')
      trace(context, w, horizon, 1.1)
      context.lineTo(w - 8, h)
      context.lineTo(8, h)
      context.closePath()
      context.fillStyle = plane
      context.fill()
      context.strokeStyle = '#4d807a99'
      context.lineWidth = 1.2
      context.stroke()
      const rand = randFor(7531)
      context.lineWidth = 0.85
      for (let j = 0; j < (w * (h - horizon)) / 510; j++) {
        const u = rand() * w,
          v = horizon + rand() * (h - horizon),
          r = rand() * 16 + 2
        // Ripples belong to the surface. Below the waterline the currents take their place.
        context.globalAlpha = v > front - 3 ? 1 - factor : 1
        context.strokeStyle = j % 3 ? '#fffaeab8' : '#4d837f80'
        context.beginPath()
        context.moveTo(u, v)
        context.quadraticCurveTo(u + r * 0.4, v - 1.8, u + r, v + 0.25)
        context.stroke()
      }
      context.restore()
      picture = { front, bottom, floor, factor }
    }
    if (lastFront !== frontKey) {
      lastFront = frontKey
      const { front, bottom } = picture
      Object.assign(picture, { X, S, edge: small ? 57 : 78, small, width: w })
      // A separate transparent foreground lets the visible volcano bases show through.
      const years = enabled && factor > 0.03 ? Y.filter((y) => y < year).reverse() : []
      const stripes = profiles(signature + '/' + mode, years, makeField, yaw)
      const gap = (bottom - front - 6) / Math.max(4, stripes.length)
      sections = stripes.map((stripe, i) => {
        const base = bottom - gap * (stripes.length - 1 - i)
        return { ...stripe, base, gain: gap / 38 }
      })
      drawFront(w, h, dpr, small)
    }
    ctx.save()
    ctx.globalAlpha = Math.min(1, (90 - pitch) / 14)
    ctx.drawImage(layer, 0, 0, w, h)
    ctx.restore()
  }
  let glass = document.createElement('canvas')
  function drawFront(w, h, dpr, small) {
    const { front, bottom, floor, factor, edge } = picture
    glass.width = layer.width
    glass.height = layer.height
    const ctx = glass.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.globalAlpha = factor
    ctx.beginPath()
    ctx.rect(10, 10, w - 20, h - 20)
    ctx.clip()
    // The living layer lays its magma over this one, which stays for browsers without it.
    const melt = ctx.createLinearGradient(0, floor - 20, 0, h - 10)
    for (const [at, c] of [[0, '#ecd4a800'], [0.4, '#e2b98a99'], [1, '#cc9270d9']]) melt.addColorStop(at, c)
    ctx.fillStyle = melt
    ctx.fillRect(9, floor - 20, w - 18, h - floor + 11)
    for (let k = 0; k < 3; k++) {
      trace(ctx, w, front + k * 3, 2.5 - k * 0.46)
      ctx.strokeStyle = ['#fdf7e3', '#5f8f8a', '#e4eeda'][k]
      ctx.lineWidth = k === 0 ? 2.4 : 1
      ctx.stroke()
    }
    // Past ridges, cut from the same paper and engraved like the land above. Older years are paler.
    sections.forEach((row, n) => {
      const { base, gain } = row,
        level = (x) => (ridge(row, x - 1.5) + ridge(row, x) + ridge(row, x + 1.5)) / 3,
        crest = new Path2D(),
        shape = new Path2D(),
        ends = w - 14,
        tall = 46 * gain
      shape.moveTo(edge, base)
      for (let x = edge; x <= ends; x++) {
        const y = base - level(x)
        crest.lineTo(x, y)
        shape.lineTo(x, y)
      }
      shape.lineTo(ends, base)
      ctx.save()
      ctx.globalAlpha = factor * (1 - 0.07 * n)
      const fill = ctx.createLinearGradient(0, base - tall, 0, base)
      fill.addColorStop(0, '#f1e3bf')
      fill.addColorStop(0.55, '#dcd9ae')
      fill.addColorStop(1, '#b4c9a4')
      ctx.fillStyle = fill
      ctx.fill(shape)
      ctx.save()
      ctx.clip(shape)
      // Hatching on the slopes that face away from the light.
      ctx.beginPath()
      for (let x = edge; x < ends; x += 3) {
        const y = level(x),
          fall = y - level(x + 5)
        if (y < 4 || fall < 0.8) continue
        const long = Math.min(y - 1, 4 + 1.6 * fall)
        ctx.moveTo(x, base - y)
        ctx.quadraticCurveTo(x + long * 0.15, base - y + long * 0.5, x + long * 0.5, base - y + long)
      }
      ctx.strokeStyle = '#6a563a80'
      ctx.lineWidth = 0.75
      ctx.stroke()
      ctx.restore()
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#fdf5da'
      ctx.lineWidth = 3
      ctx.globalCompositeOperation = 'destination-over'
      ctx.stroke(crest)
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = '#4d3a26'
      ctx.lineWidth = 1.05
      ctx.stroke(crest)
      ctx.restore()
    })
  }
  /** Height in pixels of a past year's ridge at one screen column. */
  const ridge = (row, x) => (row.height[720 + Math.round((x - picture.X) / picture.S)] || 0) * row.gain
  /** Years and the waterline title, written above the moving light. Returns the title's box. */
  function captions(ctx) {
    const { front, factor, small } = picture
    if (factor <= 0.03) return []
    ctx.save()
    ctx.globalAlpha = factor
    ctx.lineJoin = 'round'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = 'bold ' + (small ? 13 : 16) + 'px ' + typeface
    for (const { year, base } of sections) {
      ctx.strokeStyle = '#f8edcfd9'
      ctx.lineWidth = 3.6
      ctx.strokeText(year, small ? 18 : 26, base - 3)
      ctx.fillStyle = '#4a3520'
      ctx.fillText(year, small ? 18 : 26, base - 3)
    }
    ctx.font = '600 ' + (small ? 12 : 14) + 'px ' + typeface
    ctx.textBaseline = 'middle'
    const title = _(sections.length ? '海平面   ·   水下为历年山脊剖面' : '海平面')
    ctx.fillStyle = '#f6e8c6e6'
    const w = ctx.measureText(title).width + 18
    ctx.fillRect(16, front - 22, w, 23)
    ctx.strokeStyle = '#7b4c2699'
    ctx.lineWidth = 0.8
    ctx.strokeRect(16, front - 22, w, 23)
    ctx.fillStyle = '#245a5c'
    ctx.fillText(title, 25, front - 10)
    ctx.restore()
    return [{ x: 16 + w / 2, y: front - 10, w }]
  }
  /** Below the waterline the land gives way to the very same water as on the surface. */
  function finish(ctx, w, h) {
    const { front, factor } = picture
    if (factor <= 0) return
    ctx.save()
    trace(ctx, w, front, 2.5)
    ctx.lineTo(w - 8, h)
    ctx.lineTo(8, h)
    ctx.clip()
    ctx.globalAlpha = factor
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(layer, 0, 0, w, h)
    ctx.restore()
    ctx.drawImage(glass, 0, 0, w, h)
  }
  function hit(x, y) {
    if (!picture || picture.factor < 0.32) return
    const j = 720 + Math.round((x - picture.X) / picture.S)
    for (let i = sections.length - 1; i >= 0; i--) {
      const row = sections[i]
      if (x < picture.edge || !(row.task[j] >= 0)) continue
      if (y <= row.base + 2 && y >= row.base - row.height[j] * row.gain - 4)
        return { past: row.year, task: tasks[row.task[j]] }
    }
  }
  return { remember, paint, finish, captions, hit, ridge, section: () => ({ ...picture, sections: picture.factor > 0.03 ? sections : [] }) }
}

export { seaSection }
