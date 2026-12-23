import { convection, NX, NY } from './current.js'
// The living layer of the side view, in the tints of the chart itself.
//
//   currents motes carried by a simulated warm sea (current.js), drawn as tapering pen strokes
//   floor    a thin wash of magma that dissolves into the water as appearing and vanishing dots
//   eruption bombs on parabolas, and an ash column that widens as it rises
//   gilt     ash settling into land, and gold leaf running along the skyline
//
// The page moves the motes, about a millisecond per frame, and hands their latest positions to
// the graphics card, which remembers the last few and does the rest.
const LINE = 1024, // samples per profile across the window
  ROWS = 8, // skyline, heat of the floor, then up to six years
  CONES = 13,
  FRAME = 1000 / 30,
  SOFTWARE = /swiftshader|llvmpipe|software|basic render/i // no graphics card behind WebGL
const COUNT = { mote: 1500, dot: 3000, bomb: 330, ash: 1300, gilt: 2200 }
const KEEP = 14, // remembered positions per mote, one row each in a texture
  EVERY = 0.13, // seconds between them
  RATE = 1.9, // the simulated sea runs a little faster than the clock
  STEADY = 160 // steps until the first plumes have risen

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uSize;
uniform float uDpr, uT, uFront, uFloor, uFactor, uUnit, uPan;
uniform sampler2D uLine;
uniform vec4 uCone[${CONES}]; // x, y of the mouth, power, seed
uniform float uMouth[${CONES}];
uniform int uCones;
const float TAU = 6.2831853;
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float rnd(inout uint s) { s = pcg(s); return float(s >> 8u) / 16777216.0; }
float bell(inout uint s) { return (rnd(s) + rnd(s) + rnd(s)) * 0.6667 - 1.0; }
float line(int row, float x) {
  float u = clamp(x / uSize.x, 0.0, 1.0) * ${LINE - 1}.0;
  int i = int(u);
  return mix(texelFetch(uLine, ivec2(i, row), 0).r, texelFetch(uLine, ivec2(min(i + 1, ${LINE - 1}), row), 0).r, fract(u));
}
// One eruption per cycle. Gives the seconds since its start and how long it lasts.
vec3 cycle(float seed) {
  float span = 11.0 + 7.0 * fract(seed * 7.31), c = uT / span + seed, k = floor(c);
  return vec3((c - k) * span, 4.2 + 2.4 * fract(seed * 3.7 + k * 0.61), k);
}
float strength(float t, float span) { return smoothstep(0.0, 0.35, t) * (1.0 - smoothstep(span * 0.5, span, t)); }
`
const POINT = `
out vec4 vColor; // straight colour and opacity
out vec3 vLook; // softness, share of added light, diameter in device pixels
void put(vec2 p, float size, vec4 color, float soft, float light) {
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
  gl_PointSize = size * uDpr + 1.5; // room for a smooth rim, or small motes would flicker
  vColor = color;
  vLook = vec3(soft, light, size * uDpr);
}
void none() { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); gl_PointSize = 1.0; vColor = vec4(0.0); vLook = vec3(0.0); }
`
const DOT = `#version 300 es
precision highp float;
in vec4 vColor;
in vec3 vLook;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float px = length(p) * (vLook.z + 1.5), d = 4.0 * dot(p, p);
  if (d > 1.0) discard;
  float disc = clamp(vLook.z * 0.5 + 0.5 - px, 0.0, 1.0);
  float a = vColor.a * mix(disc, exp(-5.0 * d) * (1.0 - d), vLook.x);
  o = vec4(vColor.rgb * a, a * (1.0 - vLook.y));
}`

const WASH = `
in vec2 vP;
out vec4 o;
uniform sampler2D uNoise;
void main() {
  // Three thin washes of colour with a soft, uneven upper edge. There is no line to follow.
  vec2 q = vec2(vP.x - uPan, vP.y) * vec2(0.0016, 0.0034);
  vec2 w = texture(uNoise, q + vec2(uT * 0.003, 0.0)).rg - 0.5;
  float a = texture(uNoise, q * 1.4 + w * 0.5 + vec2(0.0, uT * 0.006)).b,
    b = texture(uNoise, q * 3.1 - w * 0.4 + vec2(uT * 0.005, 0.2)).a;
  float d = vP.y - uFloor + 15.0 * (a - 0.5) + 8.0 * (b - 0.5) + 7.0 * line(1, vP.x);
  float body = smoothstep(-22.0, 22.0, d);
  vec3 c = mix(vec3(0.93, 0.83, 0.66), vec3(0.88, 0.70, 0.53), smoothstep(-6.0, 16.0, d + 12.0 * (b - 0.5)));
  c = mix(c, vec3(0.80, 0.57, 0.44), smoothstep(8.0, 40.0, d + 22.0 * (a - 0.5)));
  float alpha = 0.92 * body * body * uFactor;
  o = vec4(c * alpha, alpha);
}`

const DOTS = `
void main() {
  // Where the floor meets the sea: dots appear, rise a little and vanish. Their number falls off
  // with height, which is all the boundary there is.
  uint id = uint(gl_VertexID), s = id * 7717u + 31u;
  float span = 1.6 + 3.2 * rnd(s), c = uT / span + rnd(s), n = floor(c), f = c - n;
  s = pcg(s ^ (uint(n) * 40503u + 7u));
  float x = fract(rnd(s) + uPan / uSize.x) * uSize.x, r = rnd(s), hue = rnd(s), sway = rnd(s);
  float heat = line(1, x), reach = 6.0 + 12.0 * heat;
  float h = -log(1.0 - 0.985 * r) * reach - 12.0 + (6.0 + 13.0 * heat) * f;
  x += 5.0 * sin(f * 3.0 + sway * 40.0);
  float y = uFloor - h, warm = clamp(1.0 - (h + 10.0) / 62.0, 0.0, 1.0);
  vec3 tone = mix(vec3(0.96, 0.91, 0.78), vec3(0.88, 0.69, 0.45), smoothstep(0.1, 0.55, warm));
  tone = mix(tone, hue > 0.5 ? vec3(0.80, 0.55, 0.41) : vec3(0.95, 0.85, 0.66), smoothstep(0.5, 0.95, warm));
  float a = smoothstep(0.0, 0.25, f) * (1.0 - smoothstep(0.6, 1.0, f)) * (0.35 + 0.5 * warm) * uFactor;
  put(vec2(x, y), 1.2 + 1.5 * hue * hue + 0.5 * warm, vec4(tone, a), 0.0, 0.0);
}`

// A mote's past: x, y, share of life spent and heat, one row per remembered moment.
const PAST = `
uniform sampler2D uTrack;
uniform int uHead, uYears;
uniform float uBase[6], uSpan, uTall;
vec4 past(int id, int k) { return texelFetch(uTrack, ivec2(id, (uHead - k + ${KEEP}) % ${KEEP}), 0); }
float across(float x) {
  float margin = 0.5 * (uSpan - uSize.x);
  return mod(x + uPan + margin, uSpan) - margin;
}
// Currents pass behind the ridges of past years.
float hidden(vec2 p) {
  for (int i = 0; i < uYears; i++) {
    float high = uBase[i] - p.y;
    if (high > -1.0 && high < uTall && high < line(2 + i, p.x)) return 0.0;
  }
  return 1.0;
}
// Cream and ink, as a pen would draw a current. Warm water takes on ochre, then brick.
vec4 tint(float hue, float heat) {
  vec4 c = hue < 0.4 ? vec4(1.0, 0.98, 0.91, 0.95) : vec4(0.25, 0.46, 0.45, 0.62);
  c = mix(c, vec4(0.80, 0.61, 0.36, 0.80), smoothstep(0.08, 0.3, heat));
  return mix(c, vec4(0.74, 0.43, 0.31, 0.85), smoothstep(0.35, 0.9, heat));
}
`
const DRIFT = `
out vec4 vColor;
out vec2 vEdge; // distance from the middle of the stroke and its half width, device pixels
vec2 spot(int id, int k, vec4 now) {
  // Points from an earlier life rest on the oldest one of this life.
  for (int i = 0; i < ${KEEP}; i++) {
    vec4 p = past(id, k);
    if (k == 0 || (p.z > 0.0 && p.z <= now.z + 0.0001)) {
      float d = p.x - now.x;
      return vec2(across(now.x) + d - uSpan * round(d / uSpan), uFront + p.y);
    }
    k--;
  }
  return vec2(0.0);
}
void main() {
  // All strokes are one strip. Each repeats its first and last corner, which hides the joins.
  int id = gl_VertexID / ${2 * KEEP + 2}, corner = clamp(gl_VertexID % ${2 * KEEP + 2} - 1, 0, ${2 * KEEP - 1}), k = corner >> 1;
  float side = float(corner & 1) * 2.0 - 1.0;
  vec4 now = past(id, 0);
  uint s = uint(id) * 9176u + 5u;
  float hue = rnd(s), weight = rnd(s), old = float(k) / ${KEEP - 1}.0;
  vec2 p = spot(id, k, now), way = spot(id, max(0, k - 1), now) - spot(id, min(${KEEP - 1}, k + 1), now);
  float pace = length(way);
  way = pace > 0.01 ? way / pace : vec2(1.0, 0.0);
  float half_ = 0.5 * uDpr * (0.75 + 0.75 * weight) * pow(sin(3.0 * pow(old, 0.7) + 0.07), 0.8); // fine at both ends
  vEdge = vec2(side * (half_ + 0.75), half_);
  p += vec2(-way.y, way.x) * vEdge.x / uDpr;
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
  // Still water stays blank, and strokes live in the sea only.
  float a = smoothstep(1.0, 4.4, pace) * smoothstep(4.0, 16.0, p.y - uFront) * (1.0 - smoothstep(-34.0, -8.0, p.y - uFloor));
  a *= uFactor * smoothstep(0.0, 0.18, now.z) * (1.0 - smoothstep(0.8, 1.0, now.z)) * (1.0 - 0.6 * old);
  vColor = vec4(0.0);
  if (a < 0.01) return;
  vColor = tint(hue, past(id, k).w);
  vColor.a *= a * hidden(p);
}`
const STROKE = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vEdge;
out vec4 o;
void main() {
  float a = vColor.a * clamp(vEdge.y + 0.5 - abs(vEdge.x), 0.0, 1.0) * min(1.0, 2.0 * vEdge.y + 0.25);
  o = vec4(vColor.rgb * a, a);
}`

const MOTES = `
void main() {
  // The mote at the tip of a stroke. It appears as a point and goes out in a small soft flash.
  int id = gl_VertexID;
  vec4 now = past(id, 0);
  uint s = uint(id) * 9176u + 5u;
  float hue = rnd(s), weight = rnd(s);
  vec2 p = vec2(across(now.x), uFront + now.y);
  vec4 c = tint(hue, now.w);
  float rise = smoothstep(0.0, 0.06, now.z), end = smoothstep(0.84, 0.92, now.z) * (1.0 - smoothstep(0.93, 1.0, now.z));
  c.rgb = mix(c.rgb, vec3(1.0, 0.98, 0.91), end * 0.6);
  c.a = max(0.8 * c.a * (1.0 - smoothstep(0.08, 0.2, now.z)) * rise, 0.8 * end) * smoothstep(4.0, 16.0, now.y) * uFactor * hidden(p);
  put(p, 1.5 + 0.9 * weight + 3.4 * end, c, 0.8 * end, 0.0);
}`

const ERUPTION = `
uniform int uBombs; // vertices per cone that are bombs, the rest is ash
uniform int uEach;
void main() {
  int id = gl_VertexID, k = id / uEach, j = id - k * uEach;
  vec4 cone = uCone[k];
  vec3 now = cycle(cone.w);
  float mouth = uMouth[k], power = cone.z;
  if (now.x > now.y + 6.5) { none(); return; }
  uint s = uint(j) * 9973u + uint(k) * 131u + uint(now.z) * 7u;
  if (j == 0) {
    float e = strength(now.x, now.y);
    put(cone.xy, mouth * (2.2 + 1.6 * e), vec4(0.95, 0.66, 0.38, 0.12 + 0.55 * e), 1.0, 0.0);
    return;
  }
  if (j < uBombs) {
    // Three points a moment apart share one path, which draws a short streak.
    int group = j / 3, lag = j - group * 3;
    s = uint(group) * 9973u + uint(k) * 131u + uint(now.z) * 7u;
    float t0 = rnd(s) * now.y, age = now.x - t0 - float(lag) * 0.035, span = 0.9 + 1.3 * rnd(s);
    if (age < 0.0 || age > span) { none(); return; }
    float e = strength(t0, now.y) * power, f = age / span;
    vec2 v = vec2(bell(s) * 66.0, -(58.0 + 112.0 * rnd(s)) * (0.45 + 0.55 * e)) * uUnit;
    vec2 p = cone.xy + vec2(bell(s) * mouth * 0.35, 0.0) + v * age + vec2(0.0, 58.0 * uUnit) * age * age;
    vec3 tone = mix(vec3(0.99, 0.92, 0.72), vec3(0.92, 0.68, 0.40), smoothstep(0.0, 0.25, f));
    tone = mix(tone, vec3(0.76, 0.44, 0.30), smoothstep(0.25, 0.7, f));
    tone = mix(tone, vec3(0.46, 0.32, 0.25), smoothstep(0.7, 1.0, f));
    put(p, (3.7 - 2.0 * f) * (1.0 - 0.22 * float(lag)) * (0.55 + 0.45 * uUnit), vec4(tone, (e > 0.02 ? 1.0 : 0.0) * (1.0 - f * f * f) * (1.0 - 0.3 * float(lag))), 0.0, 0.0);
    return;
  }
  // The column: puffs of ash that entrain air, so their radius grows with the height reached.
  j -= uBombs;
  int puffs = 30, puff = j % puffs;
  uint g = uint(puff) * 7717u + uint(k) * 577u + uint(now.z) * 13u;
  float t0 = (float(puff) + rnd(g)) / float(puffs) * now.y * 0.92, age = now.x - t0, span = 3.6 + 2.2 * rnd(g);
  if (age < 0.0 || age > span) { none(); return; }
  float e = strength(t0 + 0.2, now.y) * power, f = age / span;
  float high = (142.0 * e + 16.0) * (1.0 - exp(-age * 0.78)) * uUnit, wide = (3.0 + 0.215 * high) * (0.8 + 0.5 * rnd(g));
  vec2 middle = vec2(cone.x + bell(g) * wide * 0.85 + (0.6 * age * age + 3.0 * sin(age * 1.6 + rnd(g) * 6.0)) * uUnit, cone.y - 2.0 - high);
  float ring = sqrt(rnd(s)), turn = TAU * rnd(s) + age * (rnd(g) - 0.5) * 2.2;
  vec2 in2 = ring * vec2(cos(turn), sin(turn));
  float edge = 1.0 + 0.16 * sin(turn * 5.0 + float(puff) + age);
  vec2 p = middle + in2 * wide * edge * vec2(1.0, 0.86);
  // Lit from the upper left like the engraving of the land.
  float lit = clamp(0.5 - 0.42 * (in2.x * 0.6 + in2.y * 0.9), 0.0, 1.0);
  vec3 tone = mix(vec3(0.58, 0.50, 0.42), vec3(0.88, 0.81, 0.69), lit);
  tone = mix(tone, vec3(0.80, 0.72, 0.59), 0.6 * f);
  float hot = exp(-high / (24.0 * uUnit + 4.0)) * (1.0 - smoothstep(0.0, 1.8, age));
  tone = mix(tone, mix(vec3(0.82, 0.50, 0.32), vec3(0.96, 0.80, 0.54), 1.0 - ring), hot);
  float a = (e > 0.03 ? 0.64 : 0.0) * smoothstep(0.0, 0.12, age) * pow(1.0 - f, 0.8);
  put(p, (1.5 + 0.17 * wide) * (0.75 + 0.5 * rnd(s)), vec4(tone, a), 0.12, 0.0);
}`

const GILT = `
uniform float uLand;
void main() {
  uint id = uint(gl_VertexID), s = id * 6151u + 13u;
  float kind = rnd(s);
  if (kind < 0.42 && uCones > 0) {
    // Ash drifts down, glows for a moment where it lands and turns green.
    float span = 5.0 + 4.0 * rnd(s), c = uT / span + rnd(s), n = floor(c), f = c - n;
    s = pcg(s ^ uint(n) * 977u);
    vec4 cone = uCone[int(rnd(s) * float(uCones)) % uCones];
    float x = cone.x + (bell(s) * 130.0 + 24.0) * uUnit, end = line(0, x) + rnd(s) * rnd(s) * 95.0 * uUnit, begin = cone.y - (40.0 + 80.0 * rnd(s)) * uUnit;
    if (end > uFront - 12.0 || end < 20.0 || end < begin) { none(); return; }
    float fall = min(1.0, f / 0.72), rest = clamp((f - 0.72) / 0.28, 0.0, 1.0);
    float px = x + sin(f * 13.0 + float(id)) * 7.0 * (1.0 - fall) * uUnit, y = mix(begin, end, fall);
    vec3 tone = rest > 0.0 ? mix(vec3(0.96, 0.87, 0.62), vec3(0.55, 0.69, 0.50), smoothstep(0.1, 0.8, rest)) : vec3(0.58, 0.48, 0.37);
    float a = rest > 0.0 ? 1.0 - smoothstep(0.55, 1.0, rest) : 0.62 * smoothstep(0.0, 0.1, f);
    put(vec2(px, y), rest > 0.0 ? 1.8 + 2.6 * (1.0 - rest) : 1.5, vec4(tone, a), rest > 0.0 ? 0.35 : 0.0, 0.1);
    return;
  }
  // Gold leaf on the line where charted land meets open sky, lifted by three passing pulses.
  float u = rnd(s), x = u * uSize.x, y = line(0, x);
  if (y < 20.0 || y > uFront) { none(); return; }
  float at = (x - uPan) / uSize.x, pulse = 0.0;
  pulse += exp(-abs(fract(at - uT * 0.041) - 0.5) * 17.0);
  pulse += exp(-abs(fract(at + uT * 0.029 + 0.37) - 0.5) * 21.0);
  pulse += exp(-abs(fract(at - uT * 0.057 + 0.71) - 0.5) * 24.0);
  float f = fract(uT / (1.8 + 2.4 * rnd(s)) + rnd(s)), lift = rnd(s);
  lift = lift > 0.55 ? pow((lift - 0.55) / 0.45, 2.0) * 34.0 : 0.0;
  float a = min(1.0, pulse) * (lift > 0.0 ? sin(3.14159 * f) * 0.85 : 0.8 + 0.2 * sin(uT * 6.0 + u * 90.0));
  vec3 tone = mix(vec3(0.74, 0.53, 0.27), vec3(0.97, 0.89, 0.66), lift > 0.0 ? 0.25 : pulse * 0.7);
  put(vec2(x + sin(f * 6.0 + u * 40.0) * lift * 0.2, y - 0.5 - lift * f), 1.5 + 1.1 * pulse, vec4(tone, a), 0.0, 0.0);
}`

/** Four octaves of tileable value noise, one kind per channel. */
function noise(size = 256) {
  const data = new Uint8Array(size * size * 4)
  let seed = 9241
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(size * size)
    for (let o = 0, cells = 5 + c, gain = 0.54; o < 5; o++, cells *= 2, gain *= 0.5) {
      const g = Float32Array.from({ length: cells * cells }, rand)
      for (let y = 0, k = 0; y < size; y++)
        for (let x = 0; x < size; x++, k++) {
          const u = (x / size) * cells,
            v = (y / size) * cells,
            i = u | 0,
            j = v | 0,
            a = u - i,
            b = v - j,
            p = a * a * (3 - 2 * a),
            q = b * b * (3 - 2 * b),
            i2 = (i + 1) % cells,
            j2 = (j + 1) % cells
          sum[k] +=
            gain *
            ((g[j * cells + i] * (1 - p) + g[j * cells + i2] * p) * (1 - q) +
              (g[j2 * cells + i] * (1 - p) + g[j2 * cells + i2] * p) * q)
        }
    }
    let lo = Infinity,
      hi = -Infinity
    for (const v of sum) {
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    for (let k = 0; k < sum.length; k++) data[4 * k + c] = (255 * (sum[k] - lo)) / (hi - lo)
  }
  return data
}

function cosmosLayer(canvas, alive) {
  let gl = null,
    programs = null,
    texture = null,
    view = null,
    playing = false,
    failed = false,
    settled = 0, // steps the sea has run before anyone looked
    raf = 0,
    clock = 60, // seconds; starts in the middle of things
    last = 0,
    quality = 1,
    pace = FRAME,
    sharp = 1.5, // most device pixels per css pixel
    slow = 0
  const lines = new Float32Array(LINE * ROWS)
  // The motes: place in the sheet of water, share of life spent, heat they carry.
  const sea = convection(),
    track = new Float32Array(COUNT.mote * 4),
    traits = new Float32Array(COUNT.mote * 3), // pace of life, own speed across and down
    flow = [0, 0, 0]
  let trackTexture = null,
    head = 0,
    since = 0,
    due = 0, // simulated seconds not yet solved
    span = 0,
    depth = 0
  function born(i, anywhere) {
    const k = 4 * i
    // Many start on the warm floor, the others anywhere, as if they had always been there.
    track[k] = Math.random() * span
    track[k + 1] = depth * (anywhere || Math.random() < 0.55 ? 0.03 + 0.95 * Math.random() : 1 - 0.1 * Math.random() ** 2)
    track[k + 2] = anywhere ? Math.random() : 0.0005
    track[k + 3] = 0
    traits[3 * i] = 1 / (3 + 6 * Math.random())
    traits[3 * i + 1] = traits[3 * i + 2] = 0
  }
  /** Let the sea run for some seconds. Short steps keep the strokes smooth on slow machines. */
  function advance(time) {
    for (let n = Math.ceil(time * 20 - 0.01), i = 0; i < n; i++) move(time / n)
  }
  function move(dt) {
    due += dt * RATE
    while (due > 1 / 9) {
      sea.step(1 / 9)
      due -= 1 / 9
    }
    const cx = span / NX,
      cy = depth / (NY - 1),
      n = Math.round(view.motes * quality),
      calm = Math.exp(-1.1 * dt), // a random push is forgotten within a second
      gust = 11 * Math.sqrt(dt),
      tide = 0.5 * Math.sin(clock * 0.11)
    for (let i = 0; i < n; i++) {
      const k = 4 * i,
        q = 3 * i
      track[k + 2] += dt * traits[q]
      if (track[k + 2] >= 1) born(i, false)
      sea.sample(track[k] / cx, track[k + 1] / cy, flow)
      // The solved flow, a slow tide that turns with depth, and a random walk of the speed.
      const shear = tide + 0.45 * Math.cos((3.6 * track[k + 1]) / depth + clock * 0.05)
      traits[q + 1] = traits[q + 1] * calm + (Math.random() - 0.5) * gust
      traits[q + 2] = traits[q + 2] * calm + (Math.random() - 0.5) * gust * 0.7
      track[k] += ((flow[0] + shear) * cx * RATE + traits[q + 1]) * dt
      track[k + 1] += (flow[1] * cy * RATE + traits[q + 2]) * dt
      if (track[k] < 0) track[k] += span
      else if (track[k] >= span) track[k] -= span
      track[k + 1] = Math.max(3, Math.min(depth - 1, track[k + 1]))
      track[k + 3] += (Math.min(1, flow[2] * 2.4) - track[k + 3]) * Math.min(1, 2.2 * dt)
    }
    // The newest row follows the mote. Now and then it is left behind as history.
    since += dt
    if (since > EVERY) {
      since = 0
      head = (head + 1) % KEEP
    }
    gl.activeTexture(gl.TEXTURE2)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, head, COUNT.mote, 1, gl.RGBA, gl.FLOAT, track)
  }

  function build(name, vertex, fragment) {
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    return { name, program, at: null }
  }
  /** Ask for the result as late as possible: the driver compiles in the background until then. */
  function finish(made) {
    const { name, program } = made
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(name + ': ' + gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(program))
    const at = {}
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(program, i)
      at[name.replace('[0]', '')] = gl.getUniformLocation(program, name)
    }
    made.at = at
  }
  function setup() {
    gl ||= canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
    if (!gl) return
    const card = gl.getExtension('WEBGL_debug_renderer_info')
    if (SOFTWARE.test(card ? gl.getParameter(card.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))) {
      quality = 0.45
      pace = 1000 / 12
      sharp = 0.75
    }
    const quad = `out vec2 vP;
uniform vec2 uSpan;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vP = vec2(c.x * uSize.x, mix(uSpan.x, uSpan.y, c.y));
  gl_Position = vec4(vP.x / uSize.x * 2.0 - 1.0, 1.0 - vP.y / uSize.y * 2.0, 0.0, 1.0);
}`
    programs = {
      wash: build('wash', COMMON + quad, COMMON + WASH),
      dots: build('dots', COMMON + POINT + DOTS, DOT),
      drift: build('drift', COMMON + PAST + DRIFT, STROKE),
      motes: build('motes', COMMON + POINT + PAST + MOTES, DOT),
      eruption: build('eruption', COMMON + POINT + ERUPTION, DOT),
      gilt: build('gilt', COMMON + POINT + GILT, DOT),
    }
    gl.bindVertexArray(gl.createVertexArray())
    const grain = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, grain)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise())
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    trackTexture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, trackTexture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, COUNT.mote, KEEP)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, LINE, ROWS)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    programs = null
  })
  canvas.addEventListener('webglcontextrestored', () => {
    setup()
    if (view) scene(view)
  })

  function paint() {
    if (!programs || !view) return
    const { width, height, dpr, cones, front, floor, factor } = view
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.SCISSOR_TEST)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.SCISSOR_TEST) // the painted frame stays clean
    gl.scissor(10 * dpr, 10 * dpr, canvas.width - 20 * dpr, canvas.height - 20 * dpr)
    const use = (made) => {
      if (!made.at) finish(made)
      const { program, at } = made
      gl.useProgram(program)
      gl.uniform2f(at.uSize, width, height)
      gl.uniform1f(at.uDpr, dpr)
      gl.uniform1f(at.uT, clock)
      gl.uniform1f(at.uFront, front)
      gl.uniform1f(at.uFloor, floor)
      gl.uniform1f(at.uFactor, factor)
      gl.uniform1f(at.uUnit, view.unit)
      gl.uniform1f(at.uPan, view.pan)
      gl.uniform1i(at.uLine, 0)
      gl.uniform4fv(at.uCone, view.coneData)
      gl.uniform1fv(at.uMouth, view.mouths)
      gl.uniform1i(at.uCones, cones.length)
      return at
    }
    if (factor > 0.02) {
      let at = use(programs.wash)
      gl.uniform1i(at.uNoise, 1)
      gl.uniform2f(at.uSpan, floor - 60, height)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      use(programs.dots)
      gl.drawArrays(gl.POINTS, 0, Math.round(COUNT.dot * quality * view.share))
      const n = Math.round(view.motes * quality)
      for (const p of [programs.drift, programs.motes]) {
        at = use(p)
        gl.uniform1i(at.uTrack, 2)
        gl.uniform1i(at.uHead, head)
        gl.uniform1f(at.uSpan, span)
        gl.uniform1f(at.uTall, view.tall)
        gl.uniform1i(at.uYears, view.bases.length)
        gl.uniform1fv(at.uBase, view.baseData)
        if (p === programs.drift) gl.drawArrays(gl.TRIANGLE_STRIP, 0, (2 * KEEP + 2) * n)
        else gl.drawArrays(gl.POINTS, 0, n)
      }
    }
    use(programs.gilt)
    gl.drawArrays(gl.POINTS, 0, Math.round(COUNT.gilt * quality * view.share))
    if (cones.length) {
      const at = use(programs.eruption),
        bombs = COUNT.bomb,
        each = bombs + Math.round(COUNT.ash * quality * view.share)
      gl.uniform1i(at.uBombs, bombs)
      gl.uniform1i(at.uEach, each)
      gl.drawArrays(gl.POINTS, 0, each * cones.length)
    }
  }

  function frame(t) {
    raf = 0
    if (!alive()) playing = false
    if (!playing) return
    raf = requestAnimationFrame(frame)
    const gap = t - last
    if (gap < pace - 4) return
    // A machine that cannot keep up gets fewer particles instead of a stuttering page.
    slow = gap > pace * 1.75 && gap < 400 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 24 && quality > 0.3) {
      quality *= 0.62
      slow = 0
    }
    last = t
    const dt = Math.min(0.1, gap / 1000)
    clock += dt
    if (view.factor > 0.02) advance(dt)
    if (clock > 7200) clock = 60 // keeps the shader's arithmetic exact on pages left open
    paint()
  }

  /** The sea is heated along its floor, most of all under the volcanoes in view. */
  function warmFloor() {
    const wide = 1.2 * view.width
    for (let i = 0; i < NX; i++) {
      let warm = 0.22
      for (const c of view.cones) {
        let d = Math.abs((((c.x - view.pan - (i * wide) / NX) % wide) + wide) % wide)
        d = Math.min(d, wide - d)
        warm += 0.75 * Math.exp(-((d / 30) ** 2))
      }
      sea.floor[i] = Math.min(1, warm)
    }
  }
  /** What the camera sees now. Called after each redraw of the terrain below. */
  function scene(v) {
    if (!gl && !failed) setup()
    failed = !gl
    if (!programs) return
    const ratio = Math.min(sharp, devicePixelRatio || 1),
      w = Math.round(v.width * ratio),
      h = Math.round(v.height * ratio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const cones = v.cones.slice(0, CONES),
      step = v.width / (LINE - 1)
    for (let i = 0; i < LINE; i++) {
      const x = i * step,
        k = Math.floor((x - v.left) / v.stride),
        sky = v.skyline[k]
      lines[i] = sky > 0 ? sky : 0
      let warm = 0
      for (const c of cones) warm += Math.exp(-(((x - c.x) / 34) ** 2))
      lines[LINE + i] = Math.min(1, warm)
    }
    let tall = 0 // of all the ridges
    v.sections.slice(0, ROWS - 2).forEach((row, n) => {
      for (let i = 0; i < LINE; i++) tall = Math.max(tall, (lines[LINE * (2 + n) + i] = v.ridge(row, i * step)))
    })
    gl.activeTexture(gl.TEXTURE0)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LINE, ROWS, gl.RED, gl.FLOAT, lines)
    const area = Math.min(1, (v.width * v.height) / 640000),
      baseData = new Float32Array(6),
      coneData = new Float32Array(4 * CONES),
      mouths = new Float32Array(CONES)
    v.sections.slice(0, 6).forEach((s, i) => (baseData[i] = s.base))
    cones.forEach((c, i) => {
      coneData.set([c.x, c.y, c.power, ((c.id * 0.6180339) % 1) + 0.001], 4 * i)
      mouths[i] = c.mouth
    })
    view = {
      ...v,
      cones,
      dpr: ratio,
      share: Math.sqrt(area),
      motes: COUNT.mote * (0.25 + 0.75 * v.fill) * area, // more data, more currents
      pan: v.X - v.width / 2,
      bases: v.sections.slice(0, 6),
      baseData,
      tall,
      coneData,
      mouths,
    }
    // Drawn in the same frame as the terrain, so that nothing swims while the map moves. The
    // clock moves along, and the loop below skips the frame that this one replaces.
    warmFloor()
    if (span !== 1.2 * v.width || depth !== v.floor + 14 - v.front) {
      span = 1.2 * v.width
      depth = v.floor + 14 - v.front
      for (let i = 0; i < COUNT.mote; i++) born(i, true)
      // Open on a sea already in motion, with every stroke at full length.
      for (; settled < STEADY; settled++) sea.step(1 / 9)
      advance(KEEP * EVERY)
    } else if (playing) {
      const t = performance.now(),
        dt = Math.min(0.1, Math.max(0, t - last) / 1000)
      clock += dt
      if (view.factor > 0.02) advance(dt)
      last = t
    }
    paint()
  }
  /** Get ready in idle moments, so that the first tilt of the map does not stall. */
  function prepare(idle) {
    if (!gl && !failed) setup()
    else if (settled < STEADY) while (settled < STEADY && idle.timeRemaining() > 3) (sea.step(1 / 9), settled++)
    else return
    if (gl) requestIdleCallback(prepare)
  }
  /** Start if the page allows it. The loop ends by itself once `alive` says no. */
  function run() {
    if (playing || !programs || !view || !alive()) return
    playing = true
    slow = 0
    last = performance.now()
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(frame)
  }
  return { scene, run, prepare, able: () => !failed }
}

export { cosmosLayer }
