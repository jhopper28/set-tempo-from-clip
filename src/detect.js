// Estimates the tempo of raw audio, for clips that aren't warped.
//
// 1. Onset curve: how sharply the level rises, in three frequency bands.
// 2. Autocorrelation: which beat length makes the curve line up with itself.
// 3. Fine tuning: a Fourier sum over the whole curve around that beat length.

const FRAME_RATE = 200; // onset curve points per second
export const MIN_SECONDS = 4; // shorter clips gave wrong answers in testing
const SEARCH = { min: 60, max: 200 };

/**
 * @param {Float32Array} mono
 * @param {number} sampleRate
 * @returns {number | null} BPM, or null when there is no clear beat
 */
export function detectBpm(mono, sampleRate) {
  if (mono.length < MIN_SECONDS * sampleRate) return null;
  const onsets = onsetCurve(mono, sampleRate);
  if (!onsets) return null;
  const coarse = coarseBpm(onsets);
  return coarse === null ? null : fineBpm(onsets, coarse);
}

function onsetCurve(mono, sampleRate) {
  const hop = sampleRate / FRAME_RATE;
  const frames = Math.floor(mono.length / hop);
  const bands = [0, 1, 2].map(() => new Float32Array(frames));
  const kLow = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  const kHigh = 1 - Math.exp((-2 * Math.PI * 2500) / sampleRate);
  let low = 0;
  let mid = 0;
  for (let f = 0, i = 0; f < frames; f++) {
    const end = Math.floor((f + 1) * hop);
    const count = end - i;
    let eLow = 0;
    let eMid = 0;
    let eHigh = 0;
    for (; i < end; i++) {
      const x = mono[i];
      low += kLow * (x - low);
      mid += kHigh * (x - mid);
      const m = mid - low;
      const h = x - mid;
      eLow += low * low;
      eMid += m * m;
      eHigh += h * h;
    }
    bands[0][f] = eLow / count;
    bands[1][f] = eMid / count;
    bands[2][f] = eHigh / count;
  }

  const curve = new Float64Array(frames);
  for (const band of bands) {
    let mean = 0;
    for (const e of band) mean += e / frames;
    if (mean < 1e-10) continue; // silent band
    // Smooth over 25 ms, so that a held low note doesn't ripple. Then compare each
    // point with the one 20 ms before, on a log scale with a floor, and ignore
    // small rises.
    const level = new Float64Array(frames);
    for (let f = 2; f < frames - 2; f++) {
      const smooth = (band[f - 2] + 2 * band[f - 1] + 3 * band[f] + 2 * band[f + 1] + band[f + 2]) / 9;
      level[f] = Math.log(1e-2 * mean + smooth);
    }
    for (let f = 6; f < frames - 2; f++) curve[f] += Math.max(0, level[f] - level[f - 4] - 0.15);
  }

  // Take away the local average (about 1 s), so that only the peaks count.
  const half = FRAME_RATE / 2;
  const sums = new Float64Array(frames + 1);
  for (let f = 0; f < frames; f++) sums[f + 1] = sums[f] + curve[f];
  const out = new Float64Array(frames);
  let power = 0;
  for (let f = 0; f < frames; f++) {
    const a = Math.max(0, f - half);
    const b = Math.min(frames, f + half);
    out[f] = curve[f] - (sums[b] - sums[a]) / (b - a);
    power += out[f] * out[f];
  }
  return power > 1e-6 ? out : null;
}

function coarseBpm(onsets) {
  const n = onsets.length;
  const maxLag = Math.min(Math.floor((60 / SEARCH.min) * 4 * FRAME_RATE) + 2, Math.floor(n * 0.75));
  const ac = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += onsets[i] * onsets[i - lag];
    ac[lag] = sum / (n - lag);
  }
  // Highest value within 10 ms, so that loose playing still counts.
  const at = (lag) => {
    const c = Math.round(lag);
    let best = -Infinity;
    for (let k = c - 2; k <= c + 2; k++) if (k <= maxLag && ac[k] > best) best = ac[k];
    return best / ac[0];
  };

  let best = { score: 0, strength: 0, bpm: 0 };
  for (let bpm = SEARCH.min; bpm <= SEARCH.max; bpm *= 1.0025) {
    const lag = (60 / bpm) * FRAME_RATE;
    let sum = 0;
    let weights = 0;
    for (const [mult, weight] of [[1, 1], [2, 1], [3, 0.5], [4, 1]]) {
      if (lag * mult > maxLag) continue;
      sum += weight * at(lag * mult);
      weights += weight;
    }
    const strength = sum / weights;
    // Double and half tempo often fit equally well: lean towards 120.
    const score = strength * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    if (score > best.score) best = { score, strength, bpm };
  }
  return best.strength >= 0.15 ? best.bpm : null;
}

function fineBpm(onsets, coarse) {
  const fit = (bpm) => {
    let total = 0;
    for (const harmonic of [1, 2, 4]) {
      const step = (2 * Math.PI * harmonic * bpm) / 60 / FRAME_RATE;
      let re = 0;
      let im = 0;
      for (let i = 0; i < onsets.length; i++) {
        re += onsets[i] * Math.cos(step * i);
        im += onsets[i] * Math.sin(step * i);
      }
      total += Math.hypot(re, im);
    }
    return total;
  };
  let center = coarse;
  let width = coarse * 0.02;
  while (width > 0.005) {
    let best = -Infinity;
    let bestBpm = center;
    for (let k = -10; k <= 10; k++) {
      const bpm = center + (k / 10) * width;
      const value = fit(bpm);
      if (value > best) [best, bestBpm] = [value, bpm];
    }
    center = bestBpm;
    width /= 5;
  }
  // Most produced music sits on a whole number, and the estimate can't tell
  // 124.00 from 124.05 anyway.
  const whole = Math.round(center);
  return Math.abs(center - whole) <= 0.1 ? whole : center;
}
