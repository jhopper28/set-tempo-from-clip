import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeAudioFile } from "../src/audio-file.js";
import { detectBpm } from "../src/detect.js";
import { drumLoop, encode, PATTERNS } from "./synth.js";

const RATE = 44100;

test("reads WAV and AIFF in the formats Live can record", () => {
  const tone = Float32Array.from({ length: 4801 }, (_, i) => 0.5 * Math.sin(i * 0.05));
  for (const options of [
    { bits: 16 }, { bits: 24 }, { bits: 32 }, { bits: 32, float: true }, { bits: 24, channels: 1 },
    { container: "aiff", bits: 16 }, { container: "aiff", bits: 24 }, { container: "aiff", bits: 32 },
  ]) {
    for (const sampleRate of [44100, 48000, 96000]) {
      const { mono, sampleRate: rate } = decodeAudioFile(encode(tone, { sampleRate, ...options }));
      assert.equal(rate, sampleRate);
      assert.equal(mono.length, tone.length);
      for (let i = 0; i < tone.length; i++) assert.ok(Math.abs(mono[i] - tone[i]) < 1e-3, JSON.stringify(options));
    }
  }
  assert.throws(() => decodeAudioFile(Buffer.from("not audio at all")), /Unsupported/);
});

test("finds the tempo, or half or double of it, in made-up drum loops", () => {
  let exact = 0;
  let total = 0;
  for (const [name, pattern] of Object.entries(PATTERNS)) {
    for (const bpm of [85, 93.37, 123.87, 128, 150]) {
      for (const extra of [{}, { jitterMs: 8, noise: 0.02 }, { pad: 0.3, offset: 0.37 }]) {
        const found = detectBpm(drumLoop({ bpm, seconds: 12, pattern, ...extra }), RATE);
        const ratio = [1, 0.5, 2].find((r) => found && Math.abs(found / (bpm * r) - 1) < 0.004);
        assert.ok(ratio, `${name} at ${bpm} ${JSON.stringify(extra)}: got ${found}`);
        total++;
        if (ratio === 1) exact++;
      }
    }
  }
  console.log(`right octave: ${exact} of ${total}`);
  assert.ok(exact / total > 0.6);
});

test("says nothing when there is no beat", () => {
  const seconds = (n, fn) => Float32Array.from({ length: n * RATE }, fn);
  assert.equal(detectBpm(seconds(12, () => 0), RATE), null);
  assert.equal(detectBpm(seconds(12, (_, i) => 0.3 * Math.sin(i * 0.03)), RATE), null);
  assert.equal(detectBpm(seconds(12, () => Math.random() * 0.4 - 0.2), RATE), null);
  assert.equal(detectBpm(drumLoop({ bpm: 120, seconds: 3, pattern: PATTERNS.house }), RATE), null);
});
