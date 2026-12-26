// Makes drum loops with a known tempo, and writes them the way Live renders audio.

function random(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

/** pattern: per 16th step, a string of k (kick), s (snare), h (hat), b (bass). */
export function drumLoop({ bpm, seconds, sampleRate = 44100, pattern, swing = 0, jitterMs = 0, noise = 0.003, pad = 0, offset = 0, drift = 0, seed = 7 }) {
  const out = new Float32Array(Math.floor(seconds * sampleRate));
  const rnd = random(seed);
  const add = (t, length, fn) => {
    const s = Math.floor(t * sampleRate);
    for (let i = 0; i < length * sampleRate && s + i < out.length; i++) if (s + i >= 0) out[s + i] += fn(i / sampleRate);
  };
  let t = offset;
  for (let step = 0; t < seconds; step++) {
    const now = bpm * (1 + drift * (t / seconds - 0.5));
    const sixteenth = 15 / now;
    const at = t + (step % 2 ? swing * sixteenth : 0) + (jitterMs / 1000) * rnd();
    for (const hit of pattern[step % pattern.length]) {
      if (hit === "k") add(at, 0.25, (x) => 0.8 * Math.sin(2 * Math.PI * (50 * x + 4 * (1 - Math.exp(-x * 40)))) * Math.exp(-x * 14));
      if (hit === "s") add(at, 0.2, (x) => (0.4 * rnd() + 0.2 * Math.sin(2 * Math.PI * 190 * x)) * Math.exp(-x * 20));
      if (hit === "h") add(at, 0.05, (x) => 0.2 * rnd() * Math.exp(-x * 80));
      if (hit === "b") add(at, 0.2, (x) => 0.3 * Math.sin(2 * Math.PI * 80 * x) * Math.min(1, x * 200) * Math.exp(-x * 6));
    }
    t += sixteenth;
  }
  for (let i = 0; i < out.length; i++) {
    const x = i / sampleRate;
    out[i] = 0.6 * (out[i] + noise * rnd() + pad * (Math.sin(2 * Math.PI * 220 * x) + Math.sin(2 * Math.PI * 277.2 * x)) * (1 + 0.3 * Math.sin(x)));
  }
  return out;
}

export const PATTERNS = {
  house: ["kh", "", "h", "", "ksh", "", "h", "", "kh", "", "h", "", "ksh", "", "h", "h"],
  rock: ["kh", "", "h", "", "sh", "", "h", "", "kh", "", "kh", "", "sh", "", "h", ""],
  breakbeat: ["kh", "", "kh", "", "sh", "", "h", "s", "h", "s", "kh", "", "sh", "", "h", "s"],
  bassline: ["b", "", "", "b", "", "", "b", "", "b", "", "", "b", "", "", "b", ""],
};

export function encode(mono, { sampleRate = 44100, bits = 24, float = false, container = "wav", channels = 2 } = {}) {
  const le = container === "wav";
  const bytes = bits / 8;
  const data = Buffer.alloc(mono.length * bytes * channels);
  let pos = 0;
  for (const raw of mono) {
    const x = Math.max(-1, Math.min(0.9999, raw));
    for (let c = 0; c < channels; c++, pos += bytes) {
      if (float) data.writeFloatLE(x, pos);
      else if (le) data.writeIntLE(Math.round(x * (2 ** (bits - 1) - 1)), pos, bytes);
      else data.writeIntBE(Math.round(x * (2 ** (bits - 1) - 1)), pos, bytes);
    }
  }
  const chunk = (id, body) => {
    const head = Buffer.alloc(8);
    head.write(id, 0, "latin1");
    le ? head.writeUInt32LE(body.length, 4) : head.writeUInt32BE(body.length, 4);
    return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
  };
  if (le) {
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(float ? 3 : 1, 0);
    fmt.writeUInt16LE(channels, 2);
    fmt.writeUInt32LE(sampleRate, 4);
    fmt.writeUInt32LE(sampleRate * channels * bytes, 8);
    fmt.writeUInt16LE(channels * bytes, 12);
    fmt.writeUInt16LE(bits, 14);
    const body = Buffer.concat([Buffer.from("WAVE"), chunk("JUNK", Buffer.alloc(27)), chunk("fmt ", fmt), chunk("data", data)]);
    return chunk("RIFF", body);
  }
  const comm = Buffer.alloc(18);
  comm.writeUInt16BE(channels, 0);
  comm.writeUInt32BE(mono.length, 2);
  comm.writeUInt16BE(bits, 6);
  const exponent = Math.floor(Math.log2(sampleRate));
  comm.writeUInt16BE(16383 + exponent, 8);
  comm.writeUInt32BE(sampleRate * 2 ** (31 - exponent), 10);
  return chunk("FORM", Buffer.concat([Buffer.from("AIFF"), chunk("COMM", comm), chunk("SSND", Buffer.concat([Buffer.alloc(8), data]))]));
}
