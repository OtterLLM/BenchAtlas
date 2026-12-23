// A field over the shared task plane. Sites never move between years. Very small
// edge perturbations, shading and sounding lines are cartographic texture only.
function coastline() {
  const W = 1160,
    H = 785,
    margin = 80,
    cache = new Map(),
    bitmaps = new Map()
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  function noiseTable() {
    const n = new Float32Array(256 * 256)
    let seed = 7145
    for (let j = 0; j < n.length; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      n[j] = seed / 2147483648 - 1
    }
    return (x, y) => {
      let i = Math.floor(x),
        j = Math.floor(y),
        u = x - i,
        v = y - j
      u = u * u * (3 - 2 * u)
      v = v * v * (3 - 2 * v)
      const a = (j & 255) * 256,
        b = ((j + 1) & 255) * 256,
        c = i & 255,
        d = (i + 1) & 255
      return (n[a + c] * (1 - u) + n[a + d] * u) * (1 - v) + (n[b + c] * (1 - u) + n[b + d] * u) * v
    }
  }
  const noise = noiseTable()
  function basis(k) {
    if (cache.has(k)) return cache.get(k)
    const w = Math.round(W * k),
      h = Math.round(H * k),
      count = w * h
    const jitter = new Float32Array(count),
      wx = new Float32Array(count),
      wy = new Float32Array(count)
    const height = new Float32Array(count),
      which = new Int16Array(count)
    for (let i = 0, p = 0; i < h; i++) {
      const y = i / k
      for (let j = 0; j < w; j++, p++) {
        const x = j / k
        const a = noise(x * 0.047, y * 0.047),
          b = noise(y * 0.037, 11 + x * 0.037)
        wx[p] = x + 6 * a + 1.9 * noise(x * 0.16, y * 0.16)
        wy[p] = y + 6 * b + 1.9 * noise(y * 0.17, x * 0.17)
        const X = wx[p],
          Z = wy[p]
        jitter[p] =
          4.3 * noise(X * 0.074, Z * 0.074) +
          2.9 * noise(X * 0.147, Z * 0.147) +
          1.5 * noise(X * 0.29, Z * 0.29) +
          0.97 * noise(x * 0.516, y * 0.516) +
          0.58 * noise(x * 0.977, y * 0.977)
      }
    }
    const sheet = document.createElement('canvas')
    sheet.width = w
    sheet.height = h
    const ctx = sheet.getContext('2d'),
      img = ctx.createImageData(w, h)
    const block = { height, which, wx, wy, jitter, w, h, img, ctx, sheet }
    cache.set(k, block)
    return block
  }
  function render(points, k, key, vents = [], mesh = false) {
    if (key && bitmaps.has(key)) return bitmaps.get(key)
    const { height: z, which, wx, wy, jitter, w, h, img, ctx, sheet } = basis(k)
    z.fill(-58)
    which.fill(-1)
    const palette = []
    for (let i = 0; i < points.length; i++) {
      const m = points[i],
        r = m.radius
      if (r < 0.01) continue
      const x = m.x + margin,
        y = m.y + margin
      const d = r + 42,
        x0 = Math.max(0, Math.floor((x - d) * k)),
        x1 = Math.min(w, Math.ceil((x + d) * k)),
        y0 = Math.max(0, Math.floor((y - d) * k)),
        y1 = Math.min(h, Math.ceil((y + d) * k))
      palette[i] = m.kind
      for (let py = y0; py < y1; py++)
        for (let px = x0, j = py * w + x0; px < x1; px++, j++) {
          const dx = wx[j] - x,
            dy = wy[j] - y,
            dd = dx * dx + dy * dy
          if (dd > d * d) continue
          let dist = Math.sqrt(dd),
            f = Math.min(1, dist / 12)
          // Smooth union between nearby sites. An isolated centre always survives.
          const v = r - dist + jitter[j] * f * Math.min(1, r / 12)
          const old = z[j],
            gap = Math.abs(v - old)
          if (v > old) {
            which[j] = i
            z[j] = v
          }
          if (gap < 7) z[j] += ((7 - gap) * (7 - gap)) / 28
        }
    }
    // Sea level cuts through a common relief in plan and perspective.
    const heat = new Uint8Array(z.length),
      rock = mesh && vents.some((v) => v.major) ? new Uint8Array(z.length) : null
    for (let i = 0; i < z.length; i++) {
      const p = z[i]
      const bed = -32 + jitter[i] * 0.66
      z[i] = Math.max(bed, p - 8.6)
    }
    for (const v of vents) {
      if (v.size <= 0) continue
      const r = v.width,
        x = v.x + margin,
        y = v.y + margin
      const y0 = Math.max(1, Math.floor((y - r) * k)),
        y1 = Math.min(h - 1, Math.ceil((y + r) * k))
      const x0 = Math.max(1, Math.floor((x - r) * k)),
        x1 = Math.min(w - 1, Math.ceil((x + r) * k))
      for (let a = y0; a < y1; a++)
        for (let b = x0, j = a * w + b; b < x1; b++, j++) {
          const ax = b / k - x,
            ay = a / k - y
          const dist = Math.sqrt(ax * ax + ay * ay) / r
          if (dist >= 1) continue
          const q = Math.max(0, 1 - dist)
          if (v.major) {
            // Side view only: this year's best-known repositories stand as basalt cones with an
            // open crater and a few streams of lava down the flanks.
            const mouth = v.mouth,
              wall = Math.min(1, dist / mouth),
              turnTo = Math.atan2(ay, ax),
              stream = Math.sin(turnTo * 3 + v.repo.j) + 0.35 * Math.sin(dist * 17 + v.repo.j)
            z[j] += v.size * (q ** 1.35 * 1.12 - (1 - wall * wall) * 0.42)
            rock[j] = Math.max(rock[j], 255 * Math.min(1, q * 2.3))
            const lava = dist < mouth * 0.9 ? 1 : stream > 1.02 ? Math.min(1, (0.86 - dist) * 1.7) : 0
            heat[j] = Math.max(heat[j], Math.max(0, lava) * 255)
            continue
          }
          const cone = q * q * (1 + dist * 0.45) - Math.max(0, 1 - dist * 7) * 0.52
          z[j] += v.size * cone
          const lava = dist < 0.118 ? 1 : Math.max(0, 0.82 - Math.abs(dist - 0.135) * 8)
          heat[j] = Math.max(heat[j], lava * 255)
        }
    }
    if (mesh) return { z, w, h, k, heat, rock, jitter, which }
    const data = img.data
    let seed = 93514
    const palettes = [
      [
        [242, 190, 111],
        [180, 76, 34],
        [85, 43, 24],
      ],
      [
        [175, 203, 164],
        [57, 128, 108],
        [34, 71, 60],
      ],
      [
        [220, 204, 159],
        [163, 139, 92],
        [95, 78, 51],
      ],
    ]
    function line(x, width) {
      return Math.max(0, 1 - Math.abs(x) / width)
    }
    const px = 1 / k
    data.fill(0)
    for (let i = w; i < w * (h - 1); i++) {
      const v = z[i]
      if (v < -32) continue
      const tag = palette[which[i]] ?? 2,
        cold = tag === 2,
        n = 4 * i
      const [deep, mid, light] = palettes[tag]
      let d1 = z[i - 1] - z[i + 1],
        d2 = z[i - w] - z[i + w]
      const slope = clamp((d1 + d2 * 0.73) * k * 0.2, -0.78, 0.78)
      const slopeLen = clamp(Math.sqrt(d1 * d1 + d2 * d2) * 0.4, 0.45 * px, 2 * px)
      const grain = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
      const coast = line(v, slopeLen + 0.46)
      if (v < 0) {
        const u = -v
        const echo =
          0.39 * line(u - 3, slopeLen + 0.18) +
          0.22 * line(u - 6.8, slopeLen + 0.1) +
          0.14 * line(u - 11.8, slopeLen) +
          0.095 * line(u - 18, slopeLen) +
          0.052 * line(u - 25.5, slopeLen)
        data[n] = light[0]
        data[n + 1] = light[1]
        data[n + 2] = light[2]
        data[n + 3] = (cold ? 211 : 255) * (coast + echo * 1.38 + Math.max(0, 1 - u / 25) ** 3 * 0.21)
        continue
      }
      const step = 4.2,
        contour = line(v - Math.round(v / step) * step, 0.22 + 0.65 * slopeLen)
      const tone = clamp(0.16 + 0.51 * Math.min(1, v / 22) + slope * 0.52 + grain * 0.19, 0.03, 1.2)
      const shine = clamp(
        coast + 0.6 * contour + 0.14 * line(v - 1.4, 0.84) + 0.088 * line(v - 6.4, 0.93),
        0,
        1,
      )
      for (let a = 0; a < 3; a++) {
        const col = deep[a] + (mid[a] - deep[a]) * tone
        data[n + a] = (1 - shine) * col + light[a] * shine
      }
      data[n + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    if (!key) return sheet
    const copy = document.createElement('canvas')
    copy.width = w
    copy.height = h
    copy.getContext('2d').drawImage(sheet, 0, 0)
    if (bitmaps.size >= 2) bitmaps.delete(bitmaps.keys().next().value)
    bitmaps.set(key, copy)
    return copy
  }
  return { render, W, H, margin }
}

export { coastline }
