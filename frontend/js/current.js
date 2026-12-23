// The water in the side view is a small fluid simulation: thermal convection of a layer heated
// from below (Boussinesq approximation, vorticity and stream function on a coarse grid).
//
//   dw/dt + u.grad w = nu lap w - beta dT/dx - drag w + random eddies
//   dT/dt + u.grad T = kappa lap T - T / tau
//   lap psi = -w,   u = dpsi/dy,   v = -dpsi/dx      (y points down)
//
// Nothing steers the plumes. Warm water starts to rise where the floor is hotter, drifts,
// merges and curls over because the equations say so, so no two moments repeat. The sheet is
// periodic sideways, which lets it slide along when the reader pans.
const NX = 160,
  NY = 30,
  N = NX * NY,
  BUOYANCY = 3, // cells / s2 at full heat
  VISCOSITY = 0.35,
  DIFFUSION = 0.16,
  COOLING = 1 / 9,
  DRAG = 0.42

function convection(random = Math.random) {
  let heat = new Float32Array(N),
    spin = new Float32Array(N),
    heat2 = new Float32Array(N),
    spin2 = new Float32Array(N),
    eddies = []
  const psi = new Float32Array(N),
    u = new Float32Array(N),
    v = new Float32Array(N),
    floor = new Float32Array(NX).fill(0.3), // steady heat along the floor
    waver = new Float32Array(NX) // and its slow random part
  const wrap = (i) => (i + NX) % NX

  /** Carry a field along the flow: each cell takes the value from where its water came. */
  function carry(from, to, dt) {
    for (let j = 1; j < NY - 1; j++)
      for (let i = 0, k = j * NX; i < NX; i++, k++) {
        const x = i - u[k] * dt + NX,
          y = Math.min(NY - 1.001, Math.max(0, j - v[k] * dt)),
          a = Math.floor(x),
          b = y | 0,
          p = x - a,
          q = y - b,
          l = a % NX,
          r = (l + 1) % NX,
          t = b * NX,
          d = t + NX
        to[k] = (from[t + l] * (1 - p) + from[t + r] * p) * (1 - q) + (from[d + l] * (1 - p) + from[d + r] * p) * q
      }
  }

  function step(dt) {
    // The floor flickers: a random walk that is smoothed sideways and pulled back to zero.
    for (let i = 0; i < NX; i++) waver[i] += (random() - 0.5) * 1.5 * Math.sqrt(dt)
    for (let i = 0, last = waver[NX - 1]; i < NX; i++) {
      const mean = (last + waver[i] + waver[wrap(i + 1)]) / 3
      last = waver[i]
      waver[i] += (mean - waver[i]) * 0.5 - waver[i] * 0.5 * dt
      heat[N - NX + i] = heat[N - 2 * NX + i] = Math.max(0, Math.min(1.2, floor[i] + waver[i]))
    }
    carry(heat, heat2, dt)
    carry(spin, spin2, dt)
    for (let i = 0; i < NX; i++) {
      heat2[i] = spin2[i] = spin2[N - NX + i] = 0
      heat2[N - NX + i] = heat[N - NX + i]
    }
    for (let j = 1; j < NY - 1; j++)
      for (let i = 0, k = j * NX; i < NX; i++, k++) {
        const l = i ? k - 1 : k + NX - 1,
          r = i < NX - 1 ? k + 1 : k - NX + 1,
          t = heat2[k],
          w = spin2[k]
        heat[k] = t + dt * (DIFFUSION * (heat2[l] + heat2[r] + heat2[k - NX] + heat2[k + NX] - 4 * t) - COOLING * t)
        spin[k] =
          w +
          dt *
            (VISCOSITY * (spin2[l] + spin2[r] + spin2[k - NX] + spin2[k + NX] - 4 * w) -
              0.5 * BUOYANCY * (heat2[r] - heat2[l]) -
              DRAG * w)
      }
    // Now and then wind or tide stirs an eddy of random size and sense, over a few seconds.
    if (random() < 2.2 * dt)
      eddies.push({
        x: Math.floor(random() * NX),
        y: 4 + random() * (NY - 10),
        size: 2.2 + random() * 3.4,
        force: (random() < 0.5 ? -1 : 1) * (1 + random() * 1.4),
        span: 2.5 + random() * 3,
        age: 0,
      })
    for (const e of eddies) {
      const { x, y, size } = e,
        reach = Math.ceil(2.4 * size),
        push = (e.force * dt * (1 - Math.cos((2 * Math.PI * e.age) / e.span))) / e.span
      for (let j = Math.max(1, Math.floor(y - reach)); j < Math.min(NY - 1, y + reach); j++)
        for (let i = -reach; i <= reach; i++)
          spin[j * NX + wrap(x + i)] += push * Math.exp(-(i * i + (j - y) ** 2) / (2 * size * size))
      e.age += dt
    }
    eddies = eddies.filter((e) => e.age < e.span)
    // Stream function by successive over-relaxation, starting from the previous answer.
    for (let sweep = 0; sweep < 10; sweep++)
      for (let j = 1; j < NY - 1; j++)
        for (let i = 0, k = j * NX; i < NX; i++, k++) {
          const l = i ? k - 1 : k + NX - 1,
            r = i < NX - 1 ? k + 1 : k - NX + 1
          psi[k] += 1.62 * (0.25 * (psi[l] + psi[r] + psi[k - NX] + psi[k + NX] + spin[k]) - psi[k])
        }
    for (let j = 0; j < NY; j++)
      for (let i = 0, k = j * NX; i < NX; i++, k++) {
        const l = i ? k - 1 : k + NX - 1,
          r = i < NX - 1 ? k + 1 : k - NX + 1,
          up = j ? psi[k - NX] : -psi[k + NX],
          down = j < NY - 1 ? psi[k + NX] : -psi[k - NX]
        u[k] = 0.5 * (down - up)
        v[k] = 0.5 * (psi[l] - psi[r])
      }
  }
  /** Flow in cells per second and heat at a point in cells, into out = [u, v, heat]. */
  function sample(x, y, out) {
    const a = Math.floor(x),
      b = Math.min(NY - 2, Math.max(0, y | 0)),
      p = x - a,
      q = Math.min(1, Math.max(0, y - b)),
      l = ((a % NX) + NX) % NX,
      r = (l + 1) % NX,
      t = b * NX,
      d = t + NX,
      w0 = (1 - p) * (1 - q),
      w1 = p * (1 - q),
      w2 = (1 - p) * q,
      w3 = p * q
    out[0] = u[t + l] * w0 + u[t + r] * w1 + u[d + l] * w2 + u[d + r] * w3
    out[1] = v[t + l] * w0 + v[t + r] * w1 + v[d + l] * w2 + v[d + r] * w3
    out[2] = heat[t + l] * w0 + heat[t + r] * w1 + heat[d + l] * w2 + heat[d + r] * w3
  }
  return { step, sample, floor, field: () => ({ heat, u, v, spin }) }
}

export { convection, NX, NY }
