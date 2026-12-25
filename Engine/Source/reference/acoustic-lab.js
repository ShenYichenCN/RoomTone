/* RoomTone — offline analysis. Load in a Worker for long IRs or batch comparisons.
 * Pass the complete IR (including the direct arrival), not just the reflection bus.
 * No DOM, worker message handler, audio context, or mutable analysis state. */
(function (root) {
  'use strict';

  // ISO 9613-1:1993, pure-tone attenuation, oxygen and nitrogen relaxation.
  // h is the molar concentration of water vapour in PERCENT (RH input 0..100).
  // Evaluation beyond the standard's meteorological range is an extrapolation.
  function airDbPerMeter(freqHz, tempC = 20, humidityPercent = 50, pressureKPa = 101.325) {
    const T = tempC + 273.15, tr = T / 293.15, pr = pressureKPa / 101.325;
    if (![freqHz, tempC, humidityPercent, pressureKPa].every(Number.isFinite) ||
        freqHz < 0 || T <= 0 || humidityPercent < 0 || humidityPercent > 100 || pr <= 0) {
      throw new RangeError('Invalid frequency, air temperature, relative humidity or pressure');
    }
    const saturationRatio = 10 ** (4.6151 - 6.8346 * (273.16 / T) ** 1.261);
    const h = humidityPercent * saturationRatio / pr;
    const oxygen = pr * (24 + 4.04e4 * h * (0.02 + h) / (0.391 + h));
    const nitrogen = pr / Math.sqrt(tr) * (9 + 280 * h * Math.exp(-4.17 * (tr ** (-1/3) - 1)));
    const f2 = freqHz * freqHz;
    const classical = 1.84e-11 * Math.sqrt(tr) / pr;
    const vibrational = tr ** -2.5 * (
      0.01275 * Math.exp(-2239.1 / T) / (oxygen + f2 / oxygen) +
      0.1068 * Math.exp(-3352 / T) / (nitrogen + f2 / nitrogen));
    const db = 8.686 * f2 * (classical + vibrational);
    if (!Number.isFinite(db)) throw new RangeError('Air attenuation outside numerical range');
    return db;
  }

  // Centre-frequency approximations, not integrated band averages. Apply a path
  // of d metres as 10^(-alpha*d/20) in pressure, 10^(-alpha*d/10) in energy.
  function airLoss(tempC, humidityPercent, pressureKPa) {
    return [125, 1000, 4000].map(f => airDbPerMeter(f, tempC, humidityPercent, pressureKPa));
  }

  function validIR(left, right, fs) {
    return Number.isFinite(fs) && fs > 0 && left instanceof Float32Array &&
      right instanceof Float32Array && left.length > 0 && left.length === right.length;
  }

  // Least-squares fit in dB vs sample index; both results extrapolate to 60 dB.
  // Quality gates are engineering safeguards, not an ISO measurement certificate:
  // require 90% of the specified span, a good straight line, and enough recorded
  // signal for 10 dB more decay. Zero padding cannot extend that guard interval.
  function fitDecay(edc, fs, last, upper, lower) {
    const startEnergy = edc[0] * 10 ** (upper / 10);
    const stopEnergy = edc[0] * 10 ** (lower / 10);
    let first = 0;
    while (first <= last && edc[first] > startEnergy) first++;
    let n = 0, mean = 0, yy = 0, xy = 0, top, bottom;
    for (let i = first; i <= last && edc[i] >= stopEnergy; i++) {
      const db = 10 * Math.log10(edc[i] / edc[0]);
      if (!n) top = db;
      bottom = db;
      // For x = 0,1,...,n, the centred new x is n/2.
      const delta = db - mean;
      xy += n * 0.5 * delta;
      mean += delta / ++n;
      yy += delta * (db - mean);
    }
    if (n < 8 || top - bottom < 0.9 * (upper - lower) || yy <= 0) return null;
    const xx = n * (n * n - 1) / 12, slope = xy / xx;
    const r2 = xy * xy / (xx * yy);
    if (slope >= 0 || r2 < 0.95 || -slope * (last - first - n + 1) < 10) return null;
    return -60 / (slope * fs);
  }

  // Broadband Schroeder backward integral of L²+R². The common factor 1/(2fs)
  // cancels in all ratios. Like the solver, include the first fractional-delay
  // tap at floor(t0); an arrival exactly on a clarity boundary counts as late.
  // Integration stops at the supplied window; missing tail energy biases clarity
  // high and decay times low. No noise subtraction or synthetic tail extension.
  function metrics(left, right, fs, directMs = 0) {
    const out = {edt: null, t20: null, c50: null, c80: null, d50: null};
    if (!validIR(left, right, fs) || !Number.isFinite(directMs) || directMs < 0) return out;
    const start = Math.floor(directMs * fs / 1000 + 1e-8);
    const n = left.length - start;
    if (n <= 0) return out;
    const cut = ms => Math.ceil((directMs + ms) * fs / 1000 - 1e-8) - start;
    const at50 = cut(50), at80 = cut(80);
    const edc = new Float64Array(n);
    let total = 0, early50 = 0, early80 = 0, last = -1;
    for (let i = n - 1; i >= 0; i--) {
      const l = left[start + i], r = right[start + i], e = l*l + r*r;
      if (e > 0 && last < 0) last = i;
      edc[i] = total += e;
      // Sum early and late independently to retain very small components.
      if (i < at50) early50 += e;
      if (i < at80) early80 += e;
    }
    if (!(total > 0) || !Number.isFinite(total)) return out;
    // Guard the energy ratio, not the waveform. IIR ring-down alone may leave
    // a subnormal residual far below the useful numerical range. Keep D50 and
    // the actual samples, including very quiet recordings, independent of gain.
    const clarity = (early, late) => Math.min(early,late) > 1e-16*Math.max(early,late)
      ? 10 * Math.log10(early / late) : null;
    if (at50 <= n) {
      out.d50 = early50 / total;
      out.c50 = clarity(early50, edc[at50]);
    }
    if (at80 <= n) out.c80 = clarity(early80, edc[at80]);
    out.edt = fitDecay(edc, fs, last, 0, -10);
    out.t20 = fitDecay(edc, fs, last, -5, -25);
    return out;
  }

  // Final Goertzel magnitude, in quadrature form to reduce cancellation near DC.
  function power(a, b, cos, sin) {
    const x = a - cos*b, y = sin*b;
    return x*x + y*y;
  }

  // Exact-frequency DTFT samples on a log axis, without truncation, peak
  // normalisation or a phase-cancelling mono mix. 0 dB = a unit impulse in both
  // ears; -160 dB display floor. O(192*N), constant scratch space. The plotted
  // samples can miss narrow resonances/notches between frequencies.
  function frequencyResponse(left, right, fs) {
    if (!validIR(left, right, fs) || fs <= 40) return [];
    const count = 192, high = Math.min(20000, fs / 2), result = [];
    const hz = i => i === count - 1 ? high : 20 * (high / 20) ** (i / (count - 1));
    let start = 0, stop = left.length;
    while (start < stop && left[start] === 0 && right[start] === 0) start++;
    while (stop > start && left[stop-1] === 0 && right[stop-1] === 0) stop--;
    const db = sum => 10 * Math.log10(Math.max(1e-16, sum / 2));
    // Interleave two frequencies and both ears so the recurrences can run in parallel.
    for (let j = 0; j < count; j += 2) {
      const h0 = hz(j), h1 = hz(j+1), w0 = 2*Math.PI*h0/fs, w1 = 2*Math.PI*h1/fs;
      const c0 = Math.cos(w0), s0 = Math.sin(w0), c1 = Math.cos(w1), s1 = Math.sin(w1);
      let la = 0, lb = 0, ra = 0, rb = 0, lc = 0, ld = 0, rc = 0, rd = 0;
      for (let i = start; i < stop; i++) {
        const l = left[i], r = right[i];
        const a = l + 2*c0*la - lb, b = r + 2*c0*ra - rb;
        const c = l + 2*c1*lc - ld, d = r + 2*c1*rc - rd;
        lb = la; la = a; rb = ra; ra = b;
        ld = lc; lc = c; rd = rc; rc = d;
      }
      const p0 = power(la,lb,c0,s0) + power(ra,rb,c0,s0);
      const p1 = power(lc,ld,c1,s1) + power(rc,rd,c1,s1);
      if (!Number.isFinite(p0 + p1)) return [];
      result.push({hz:h0, db:db(p0)}, {hz:h1, db:db(p1)});
    }
    return result;
  }

  // Neumann eigenmodes of a rigid rectangular box. The product of source and
  // receiver pressure shapes is relative to antinodes (±1), not SPL or a Q.
  function modes(size, speed, source, listener, maxHz = 180, limit = 30) {
    const src = source?.pos ?? source;
    if (!Number.isFinite(speed) || speed <= 0 || !Number.isFinite(maxHz) || maxHz <= 0 ||
        !Number.isSafeInteger(limit) || limit <= 0) return [];
    const axes = [0, 1, 2];
    for (const i of axes) {
      if (!Number.isFinite(size?.[i]) || size[i] <= 0 ||
          ![src?.[i], listener?.[i]].every(x => Number.isFinite(x) && x >= 0 && x <= size[i])) return [];
    }
    const step = axes.map(i => speed / 2 / size[i]);
    const earlier = (a, b) => (a.hz - b.hz || a.index[0] - b.index[0] ||
      a.index[1] - b.index[1] || a.index[2] - b.index[2]) < 0;
    // Best-first traversal: each tuple's unique parent decrements its first
    // nonzero coordinate. O(limit log limit), no full lattice for large rooms.
    const heap = [], out = [];
    function push(index) {
      const hz = Math.hypot(index[0]*step[0], index[1]*step[1], index[2]*step[2]);
      if (!(hz > 0 && hz <= maxHz)) return;
      const item = {hz, index};
      let i = heap.length;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (!earlier(item, heap[parent])) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = item;
    }
    function pop() {
      const first = heap[0], end = heap.pop();
      if (!heap.length) return first;
      let i = 0;
      while (2*i + 1 < heap.length) {
        let child = 2*i + 1;
        if (child+1 < heap.length && earlier(heap[child+1], heap[child])) child++;
        if (!earlier(heap[child], end)) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = end;
      return first;
    }
    push([1,0,0]); push([0,1,0]); push([0,0,1]);
    while (heap.length && out.length < limit) {
      const {hz, index} = pop();
      let active = 0, coupling = 1;
      for (const i of axes) {
        if (!index[i]) continue;
        active++;
        const k = Math.PI * index[i] / size[i];
        coupling *= Math.cos(k * src[i]) * Math.cos(k * listener[i]);
      }
      if (Math.abs(coupling) < 1e-14) coupling = 0;
      const type = ['', '轴向', '切向', '斜向'][active];
      out.push({hz, index, type, coupling});
      const [x,y,z] = index;
      push([x+1,y,z]);
      if (!x) push([0,y+1,z]);
      if (!x && !y) push([0,0,z+1]);
    }
    return out;
  }

  const api = {airDbPerMeter, airLoss, metrics, frequencyResponse, modes};
  root.RoomLab = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
