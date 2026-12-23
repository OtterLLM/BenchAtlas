import { turn } from './front.js'
// The chart titles name sets of actual tasks. They never set their coordinates.
// A single family may cover several outlying islands, especially in AI for Science.
const placeFor = (t) => [t.continent, t.region]
const typeface = '"Atlas Text",Georgia,"Songti SC","Noto Serif CJK SC","STSong",serif'
/** Open water for ornaments: the points farthest from land, controls and the frame. */
function openWater(land, w, h, blocks, wanted) {
  const spots = [],
    placed = []
  for (let y = 40; y < h - 30; y += 12)
    for (let x = 30; x < w - 24; x += 12) {
      let room = Math.min(x - 14, w - 14 - x, y - 14, h - 14 - y)
      for (const [l, t, r, b] of blocks)
        room = Math.min(room, Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b)))
      for (const [u, v, r] of land) {
        if (room < 26) break
        room = Math.min(room, Math.hypot(u - x, v - y) - r)
      }
      if (room >= 26) spots.push([x, y, room])
    }
  for (const size of wanted) {
    let best = null
    for (const [x, y, clear] of spots) {
      let room = clear
      for (const [u, v, r] of placed) room = Math.min(room, Math.hypot(u - x, v - y) - r * 1.5)
      room = Math.min(room, size * 1.12)
      if (room >= size * 0.55 && (!best || room > best[2])) best = [x, y, room]
    }
    placed.push(best || [-999, -999, 0])
  }
  return placed
}
/** Degree scale around the sheet, as on engraved sea charts. */
function neatline(ctx, w, h, small) {
  const band = small ? 4 : 5,
    a = 6,
    step = small ? 26 : 38
  ctx.save()
  ctx.strokeStyle = '#7b4c26'
  ctx.lineWidth = 0.9
  ctx.fillStyle = '#f6e7c3'
  ctx.fillRect(a, a, w - 2 * a, band)
  ctx.fillRect(a, h - a - band, w - 2 * a, band)
  ctx.fillRect(a, a, band, h - 2 * a)
  ctx.fillRect(w - a - band, a, band, h - 2 * a)
  ctx.fillStyle = '#7b4c26'
  const nx = 2 * Math.round((w - 2 * (a + band)) / step / 2) + 1,
    ny = 2 * Math.round((h - 2 * (a + band)) / step / 2) + 1,
    dx = (w - 2 * (a + band)) / nx,
    dy = (h - 2 * (a + band)) / ny
  for (let i = 0; i < nx; i += 2) {
    ctx.fillRect(a + band + i * dx, a + 1, dx, band - 2)
    ctx.fillRect(a + band + i * dx, h - a - band + 1, dx, band - 2)
  }
  for (let i = 0; i < ny; i += 2) {
    ctx.fillRect(a + 1, a + band + i * dy, band - 2, dy)
    ctx.fillRect(w - a - band + 1, a + band + i * dy, band - 2, dy)
  }
  for (const k of [a, a + band]) ctx.strokeRect(k, k, w - 2 * k, h - 2 * k)
  ctx.lineWidth = 0.6
  ctx.strokeRect(a + band + 4, a + band + 4, w - 2 * (a + band + 4), h - 2 * (a + band + 4))
  ctx.fillStyle = '#984923'
  for (const [x, y] of [
    [a, a],
    [a, h - a - band],
    [w - a - band, a],
    [w - a - band, h - a - band],
  ])
    ctx.fillRect(x, y, band, band)
  ctx.restore()
}
function serpent(ctx, x, y, room) {
  ctx.save()
  ctx.translate(x, y)
  const f = room / 62
  ctx.scale(f, f)
  ctx.globalAlpha = 0.86
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.strokeStyle = '#46402a'
  ctx.lineWidth = 1.25
  const line = (d, fill) => {
    const p = new Path2D(d)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(p)
    }
    ctx.stroke(p)
  }
  line('M-13 14C-12 -17 23 -19 25 14L14 14C13 -2 -1 -2 -2 14Z', '#8aa487')
  line('M28 14C29 -5 49 -6 50 14L43 14C42 5 36 5 35 14Z', '#8aa487')
  line('M52 14Q58 5 56 -6L46 -13Q55 -14 58 -10Q61 -17 69 -18L63 -5Q65 6 60 14Z', '#a7563a')
  line(
    'M-31 14C-28 1 -45 -4 -43 -19C-42 -32 -29 -36 -20 -31L-6 -27Q-3 -23 -8 -21L-19 -20Q-13 -17 -9 -17Q-12 -12 -20 -13C-31 -14 -31 -8 -25 -2C-20 4 -18 8 -18 14Z',
    '#8aa487',
  )
  line('M-39 -30L-47 -38L-36 -35L-37 -45L-28 -36L-23 -43L-22 -33M-43 -20L-53 -22L-43 -14L-50 -9L-38 -8', '#a7563a')
  line('M-8 -22Q1 -24 4 -19M4 -19L9 -20M4 -19L6 -14')
  line('M-36 -12Q-31 -13 -29 -9M-35 -5Q-29 -7 -25 -2M-30 3Q-25 1 -20 5M-28 10Q-23 7 -18 11M-9 1Q-5 -4 -1 0M0 -8Q3 -4 6 -8M11 -7Q12 -1 17 -2M18 3L24 2M33 3Q37 4 38 0M42 2Q45 6 49 5')
  ctx.fillStyle = '#fff1ca'
  ctx.beginPath()
  ctx.arc(-24, -26, 2.7, 0, turn)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#392918'
  ctx.beginPath()
  ctx.arc(-23.4, -26, 1.1, 0, turn)
  ctx.fill()
  ctx.strokeStyle = '#435954'
  ctx.lineWidth = 0.95
  line('M-55 15q5 -4 10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0M-42 20q5 -4 10 0t10 0t10 0M8 20q5 -4 10 0t10 0t10 0t10 0M-22 25q5 -4 10 0t10 0t10 0t10 0')
  ctx.restore()
}
/** Rhumb lines meet at the compass. The ship and the serpent only sail where the map leaves room. */
function parchment(ctx, w, h, count, rand, rose, spots = []) {
  const bg = ctx.createRadialGradient(w * 0.49, h * 0.48, 0, w * 0.49, h * 0.48, Math.hypot(w, h) * 0.56)
  bg.addColorStop(0, '#f8edcb')
  bg.addColorStop(0.66, '#ecdab1')
  bg.addColorStop(1, '#cfaa74')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  // Mottling on a single cached paper layer.
  for (let i = 0; i < 145; i++) {
    const x = rand() * w,
      y = rand() * h,
      r = rand() * 135 + 5,
      ink = i % 3 ? '130,77,32,' : '255,255,239,'
    const wash = ctx.createRadialGradient(x, y, 0, x, y, r)
    wash.addColorStop(0, 'rgba(' + ink + rand() * 0.076 + ')')
    wash.addColorStop(1, 'rgba(' + ink + '0)')
    ctx.fillStyle = wash
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  const tile = document.createElement('canvas')
  tile.width = tile.height = 185
  const c = tile.getContext('2d'),
    bits = c.createImageData(185, 185)
  for (let i = 0; i < bits.data.length; i += 4) {
    const k = rand() > 0.49 ? 255 : 55
    bits.data.set([k, k, k, rand() * 19], i)
  }
  c.putImageData(bits, 0, 0)
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')
  ctx.fillRect(0, 0, w, h)
  const small = w < 615,
    [caravel, beast] = spots
  ctx.save()
  ctx.strokeStyle = '#9460394a'
  ctx.lineWidth = 0.68
  for (const [x, y] of [rose, [w * 0.79, h * 0.69], [w * 0.32, h * 0.78], [w * 0.923, h * 0.234]]) {
    ctx.beginPath()
    for (let k = 0; k < 16; k++) {
      const a = (k * turn) / 16
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(a) * (w + h), y + Math.sin(a) * (w + h))
    }
    ctx.stroke()
  }
  ctx.setLineDash([1, 4])
  ctx.strokeStyle = '#42665b56'
  ctx.beginPath()
  const step = small ? 61 : 94
  for (let x = (w / 2) % step; x < w; x += step) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, h)
  }
  for (let y = (h / 2) % step; y < h; y += step) {
    ctx.moveTo(0, y)
    ctx.lineTo(w, y)
  }
  ctx.stroke()
  ctx.setLineDash([])
  for (let i = 0; i < count; i++) {
    const x = rand() * w,
      y = rand() * h,
      s = 0.45 + rand() ** 4 * 1.12
    ctx.fillStyle = 'rgba(94,72,43,' + (0.12 + rand() * 0.22) + ')'
    ctx.fillRect(x, y, s, s)
  }
  ctx.strokeStyle = '#49736b66'
  ctx.lineWidth = 0.85
  ctx.beginPath()
  for (let i = 0; i < (w * h) / 7800; i++) {
    const x = rand() * w,
      y = rand() * h
    for (let j = 0; j < 2; j++) {
      ctx.moveTo(x + j * 3, y + 3 * j)
      for (let t = 0; t < 3 - j; t++)
        ctx.bezierCurveTo(
          x + j * 3 + t * 6 + 1.4,
          y + j * 3 + 1.5,
          x + j * 3 + t * 6 + 4.3,
          y + j * 3 + 1.5,
          x + j * 3 + t * 6 + 6,
          y + j * 3,
        )
    }
  }
  ctx.stroke()
  if (beast?.[2]) serpent(ctx, ...beast)
  if (caravel?.[2]) {
    // Hand-drawn caravel and woodcut wake, deliberately outside the task marks.
    ctx.translate(caravel[0], caravel[1] + caravel[2] * 0.12)
    ctx.scale(caravel[2] / 68, caravel[2] / 68)
    ctx.globalAlpha = 0.84
    ctx.lineWidth = 1.35
    ctx.strokeStyle = '#55361f'
    ctx.lineJoin = 'round'
    const line = (d, fill) => {
      const p = new Path2D(d)
      if (fill) {
        ctx.fillStyle = fill
        ctx.fill(p)
      }
      ctx.stroke(p)
    }
    line('M-47 10L-25 16L28 12L53 1L31 24Q12 31 -27 25Z', '#af7540')
    line(
      'M-41 14Q-6 29 45 9M-34 20Q-7 29 39 15M-42 9V4H-19V13M-25 15V-40M4 15V-61M31 11V-32M41 7L64 -5M-40 5L4 -54L56 2',
    )
    line('M4 -59Q18 -66 24 -60L34 -64L26 -56L34 -54Q25 -49 18 -54L4 -51Z', '#98361d')
    line('M-13 -45L23 -40Q12 -29 21 -10L-17 -14Q-27 -30 -13 -45Z', '#f8ebc5')
    line(
      'M-39 -34L-19 -30Q-26 -13 -18 -4L-43 -7Q-50 -20 -39 -34ZM29 -29L50 -5L27 1Q35 -12 29 -29Z',
      '#faeac3',
    )
    line('M-16 -10L23 -6Q18 2 25 9H-15Q-23 3 -16 -10Z', '#fff2cf')
    line('M-6 -38L2 -37L0 -31L9 -31V-25L0 -26L1 -18L-6 -19L-5 -27L-12 -27L-11 -33L-5 -32Z', '#984129')
    line(
      'M-42 -29Q-47 -22 -42 -11M-14 -42Q-24 -31 -15 -16M-10 -43Q-18 -34 -13 -31M17 -36Q12 -24 17 -14M-14 -7Q-18 1 -12 7',
    )
    ctx.lineWidth = 0.94
    ctx.strokeStyle = '#435954'
    for (let i = 0; i < 6; i++) {
      ctx.translate(i % 2 ? 7 : -11, 3)
      line('M-54 23q6 -4 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0')
    }
  }
  ctx.restore()
  neatline(ctx, w, h, small)
}

export { placeFor, parchment, openWater, typeface }
