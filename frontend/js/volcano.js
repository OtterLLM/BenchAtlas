import { turn, tasks } from './front.js'
// Orthographic projection of the same sampled terrain as the vertical chart.
// Each vertical screen strip keeps the foremost visible task, including on slopes.
// The projection only depends on the direction of view: panning and zooming move the finished
// plate, and it is projected again once the camera rests or turns.
const REACH = 650 // world units from the centre to the edge of the sampled sheet
function volcanicScene(canvas, world) {
  const ctx = canvas.getContext('2d'),
    plate = document.createElement('canvas'),
    pen = plate.getContext('2d')
  const camera = { yaw: 0, pitch: 19 } // shared by both views, turned in ocean.js
  let terrain = '',
    mesh,
    owners,
    depth,
    veil, // opacity of each pixel, so that a highlight fades with the reflection
    made = null, // how the plate was projected: { tag, S, left, top, density, fast }
    place = null, // where it lies on screen now: { X, Y, ratio }
    spots = [],
    nodes = [],
    bounds = [],
    skyline = [],
    highlight = -1,
    patch = null
  /** Index into the plate for a point on screen, or -1. */
  function at(x, y) {
    const i = Math.floor(((x - place.X) / place.ratio - made.left) * made.density),
      j = Math.floor(((y - place.Y) / place.ratio - made.top) * made.density)
    return i < 0 || j < 0 || i >= plate.width || j >= plate.height ? -1 : j * plate.width + i
  }

  function project({ sites, vents, tag, fast, width, height, dpr, S, X, Y, s, e, c, b }) {
    const k = mesh.k
    const { z, which, heat, rock, w, h } = mesh
    // A plate at rest is wider than the window, but never past the land itself: at normal zoom
    // the whole map is on it. While the view turns, only the window counts.
    const extra = fast ? 0 : 1,
      left = Math.max(-REACH * S, -X - width * 0.4 * extra),
      right = Math.min(REACH * S, width - X + width * 0.4 * extra),
      top = Math.max(-(REACH * s + 120 * e) * S, -Y - height * 0.3 * extra),
      low = Math.min((REACH * s + 60 * e) * S, height - Y + height * 0.3 * extra)
    let density = Math.min(fast ? 0.73 : 1.38, (fast ? 1000 : 1750) / width, dpr)
    density = Math.min(density, Math.sqrt((fast ? 1.1e6 : 4e6) / Math.max(1, (right - left) * (low - top))))
    const W = (plate.width = Math.max(1, Math.ceil((right - left) * density))),
      H = (plate.height = Math.max(1, Math.ceil((low - top) * density)))
    const out = pen.createImageData(W, H),
      pixels = out.data
    bounds = sites.map(() => [W, H, 0, 0])
    highlight = -1
    patch = null
    owners = new Int16Array(W * H).fill(-1)
    depth = new Float32Array(W * H).fill(-999)
    veil = new Uint8Array(W * H)
    const centerX = 580,
      centerY = 392.5
    const step = fast ? 2.9 : 1.05,
      ds = density * S,
      seaY = -top * density
    const palette = [
      [208, 154, 112],
      [141, 163, 124],
      [184, 163, 126],
    ]
    // Traverse from front to back. Fill strips between successive projected heights.
    for (let ix = 0; ix < W; ix++) {
      const u = (ix / density + left) / S
      if (Math.abs(u) > REACH) continue
      let last = H,
        prev = -40
      for (let v = REACH; v >= -REACH; v -= step) {
        const px = Math.round((centerX + c * u - b * v) * k),
          py = Math.round((centerY + b * u + c * v) * k)
        if (px < 1 || py < 1 || px > w - 2 || py > h - 2) {
          prev = -40
          last = H
          continue
        }
        const j = py * w + px,
          n = z[j],
          id = which[j]
        const y0 = Math.round(seaY + (v * s - n * e) * ds)
        if (n < -28 || id < 0 || y0 >= last || y0 >= H || last < 0) {
          last = y0
          prev = n
          continue
        }
        const dark = (z[j - 1] - z[j + 1]) * 0.28 + (z[j - w] - z[j + w]) * 0.1
        const coast = n <= 0
        let [red, green, blue] = palette[sites[id].kind]
        if (rock?.[j] && !coast) {
          const f = rock[j] / 255,
            hot = heat[j] / 255
          red += (160 - red) * f
          green += (134 - green) * f
          blue += (111 - blue) * f
          red += (212 - red) * hot
          green += (142 - green) * hot
          blue += (102 - blue) * hot
        }
        const start = Math.max(0, y0),
          finish = Math.min(H, last, y0 + Math.ceil(ds * (step + 10 * e)) + 1)
        for (let y = start; y < finish; y++) {
          const pos = y * W + ix
          if (owners[pos] >= 0) continue
          const level = n + ((prev - n) * (y - y0)) / Math.max(1, last - y0)
          const ridge = y === y0 && prev < n - 0.65 && owners[pos - W] < 0
          const contour = Math.abs(level - Math.round(level / 5) * 5) < 0.29
          const cut = ridgedShade(ix, y, level, dark, ridge, contour)
          const q = 4 * pos
          pixels[q] = (coast ? 118 : red) + cut
          pixels[q + 1] = (coast ? 164 : green) + cut
          pixels[q + 2] = (coast ? 157 : blue) + cut * 0.76
          pixels[q + 3] = coast ? Math.max(0, 205 + n * 7.4) : 255
          depth[pos] = v
          veil[pos] = pixels[q + 3]
          owners[pos] = id
          const box = bounds[id]
          if (ix < box[0]) box[0] = ix
          if (y < box[1]) box[1] = y
          if (ix > box[2]) box[2] = ix
          if (y > box[3]) box[3] = y
        }
        last = y0
        prev = n
      }
    }
    pen.putImageData(out, 0, 0)
    made = { tag, S, left, top, right, low, density, fast, bounded: [left <= -REACH * S + 1, right >= REACH * S - 1] }
    place = { X, Y, ratio: 1 }
    // The skyline, one sample every two pixels, in plate units.
    skyline = []
    for (let i = 0; i < (right - left) / 2; i++) {
      const ix = Math.min(W - 1, Math.round(i * 2 * density))
      let y = 0
      while (y < H && !(owners[y * W + ix] >= 0 && pixels[4 * (y * W + ix) + 3] > 250)) y++
      skyline.push(y < H ? y / density + top : NaN)
    }
    const height3 = (x, y) =>
      z[Math.round((y + 80) * k) * w + Math.round((x + 80) * k)]
    function spot(p, lift) {
      const x = p.x - 500,
        y = p.y - 312.5,
        v = -b * x + c * y
      const n = lift ?? height3(p.x, p.y)
      const ux = c * x + b * y,
        uy = s * v - e * n
      const pos = at(X + S * ux, Y + S * uy - 1)
      return { ux, uy, v, visible: pos >= 0 && depth[pos] <= v + (lift === undefined ? 6 : 14) }
    }
    spots = vents
      .filter((o) => o.size > 0.1)
      .map((o) => {
        if (!o.major) return { ...o, ...spot(o) }
        // The mouth sits on the rim, not in the hollow behind it.
        const r = o.width * o.mouth
        const rim = Math.max(height3(o.x - r, o.y), height3(o.x + r, o.y), height3(o.x, o.y + r))
        return { ...o, ...spot(o, rim) }
      })
      .filter((o) => o.visible)
      .sort((a, b) => a.v - b.v)
    nodes = sites.map((p) => ({ ...spot(p), t: p.t }))
  }

  function draw({
    sites,
    vents,
    key,
    fast,
    moving,
    width,
    height,
    dpr,
    year,
    S,
    X,
    Y,
    transition,
    pointed,
    sea,
    history,
  }) {
    const a = (camera.pitch * Math.PI) / 180,
      s = Math.sin(a),
      e = Math.cos(a) * 2.86
    const yaw = camera.yaw,
      c = Math.cos(yaw),
      b = Math.sin(yaw)
    const k = fast ? 0.4 : 0.73,
      tag = [key, width, height, yaw, a].join('/')
    const ratio = made ? S / made.S : 1
    const covered =
      made &&
      (made.bounded[0] || X + made.left * ratio <= 0) &&
      (made.bounded[1] || X + made.right * ratio >= width)
    const reuse = !transition && made?.tag === tag && covered && (moving || (ratio === 1 && !made.fast)) && ratio > 0.4 && ratio < 2.4
    if (reuse) place = { X, Y, ratio }
    else {
      if (transition || terrain !== key + k) {
        mesh = world.render(sites, k, null, vents, true)
        terrain = transition ? '' : key + k
      }
      project({ sites, vents, tag: transition ? '' : tag, fast: fast || moving, width, height, dpr, S, X, Y, s, e, c, b })
    }
    const on = (o) => ({ ...o, sx: X + S * o.ux, sy: Y + S * o.uy })
    const pins = spots.map(on)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    sea.paint(ctx, { ...history, width, height, X, Y, S, s, yaw, dpr, year, pitch: camera.pitch })
    ctx.save()
    ctx.beginPath()
    ctx.rect(10, 10, width - 20, height - 20) // the painted frame stays clean
    ctx.clip()
    ctx.translate(X + made.left * place.ratio, Y + made.top * place.ratio)
    ctx.scale(place.ratio / made.density, place.ratio / made.density)
    ctx.drawImage(plate, 0, 0)
    // Trace the exact pixels picked by the pointer, including partially occluded slopes.
    const target = pointed?.id
    if (Number.isInteger(target) && bounds[target] && !made.fast) {
      const [x, y, x2, y2] = bounds[target],
        W = plate.width
      if (target !== highlight && x <= x2 && y <= y2) {
        highlight = target
        patch = document.createElement('canvas')
        const w = (patch.width = x2 - x + 1),
          h = (patch.height = y2 - y + 1)
        const c = patch.getContext('2d'),
          mask = c.createImageData(w, h)
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const a = (j + y) * W + x + i
            if (owners[a] !== target) continue
            const edge =
              owners[a - 1] !== target ||
              owners[a + 1] !== target ||
              owners[a - W] !== target ||
              owners[a + W] !== target
            mask.data.set([255, edge ? 240 : 214, edge ? 186 : 122, (edge ? 240 : 104) * (veil[a] / 255) ** 3], 4 * (j * w + i))
          }
        c.putImageData(mask, 0, 0)
      }
      if (patch && target === highlight) ctx.drawImage(patch, x, y)
    }
    ctx.restore()
    ctx.save()
    ctx.beginPath()
    ctx.rect(10, 10, width - 20, height - 20)
    ctx.clip()
    for (const o of pins) {
      const hot = o.repo.y === year
      if (o.major) continue // the living layer lights these mouths
      ctx.fillStyle = hot ? '#c2431a' : '#325852c8'
      ctx.lineWidth = hot ? 1.1 : 0.8
      ctx.strokeStyle = hot ? '#fceac0' : '#fceac0a8'
      ctx.beginPath()
      ctx.arc(o.sx, o.sy, hot ? 2.7 : 1.9, 0, turn)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
    sea.finish(ctx, width, height)
    return {
      pins,
      nodes: nodes.map(on).map((o) => ({ ...o, visible: o.visible && o.sx >= 0 && o.sx < width && o.sy > 0 && o.sy < height })),
      X,
      Y,
      S,
      turned: yaw + '/' + a,
      left: X + made.left * place.ratio,
      stride: 2 * place.ratio,
      skyline: skyline.map((y) => Y + y * place.ratio),
      solid: (x, y) => owners[at(x, y)] >= 0,
    }
  }
  function ridgedShade(x, y, z, dark, edge, contour) {
    const hatch = (x + Math.round(y * 0.62)) % 6 === 0
    return (
      Math.min(54, Math.max(-33, dark * 42 + 12 - z * 0.66)) -
      (edge ? 66 : Math.abs(z) < 0.42 ? 76 : contour ? 46 : hatch ? 24 : 0)
    )
  }
  return {
    camera,
    draw,
    hit: (x, y) => (made ? tasks[owners[at(x, y)]] : undefined),
    invalidate: () => {
      made = null
      terrain = ''
    },
  }
}

export { volcanicScene }
