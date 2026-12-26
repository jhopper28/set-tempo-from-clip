import assert from "node:assert/strict";
import { test } from "node:test";
import { bpmFromWarpMarkers, playedRegion, TempoError, toLiveTempo } from "../src/tempo.js";

const near = (actual, expected, by = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= by, `${actual} is not ${expected}`);
const m = (beatTime, sampleTime) => ({ beatTime, sampleTime });

test("one visible marker plus Live's hidden one", () => {
  near(bpmFromWarpMarkers([m(0, 0.25), m(0.03125, 0.25 + (0.03125 * 60) / 123.87)], { start: 0, end: 64 }), 123.87);
});

test("steady clip, region past both ends, negative beats", () => {
  const markers = [m(-4, 1), m(0, 3), m(16, 11)];
  near(bpmFromWarpMarkers(markers, { start: -8, end: 32 }), 120);
});

test("drifting clip gives beats played over seconds covered", () => {
  // 16 beats at 120 (8 s), then 16 at 100 (9.6 s)
  const markers = [m(0, 0), m(16, 8), m(32, 17.6), m(32.03125, 17.6 + (0.03125 * 60) / 100)];
  near(bpmFromWarpMarkers(markers, { start: 0, end: 32 }), (32 * 60) / 17.6);
  near(bpmFromWarpMarkers(markers, { start: 0, end: 16 }), 120);
  near(bpmFromWarpMarkers(markers, { start: 16, end: 32 }), 100);
  near(bpmFromWarpMarkers(markers, { start: 8, end: 24 }), (16 * 60) / (4 + 4.8));
});

test("markers outside the played part don't count", () => {
  const markers = [m(0, 0), m(4, 4), m(8, 6), m(12, 8), m(16, 20)];
  near(bpmFromWarpMarkers(markers, { start: 4, end: 12 }), 120);
});

test("unsorted and duplicate markers", () => {
  near(bpmFromWarpMarkers([m(8, 4), m(0, 0), m(8, 4), m(4, 2)], { start: 0, end: 8 }), 120);
});

test("an empty region falls back to all markers", () => {
  near(bpmFromWarpMarkers([m(0, 0), m(8, 4)], { start: 0, end: 0 }), 120);
});

test("too few markers, or times in samples, is an error and not a tempo", () => {
  assert.throws(() => bpmFromWarpMarkers([m(0, 0)], { start: 0, end: 4 }), TempoError);
  assert.throws(() => bpmFromWarpMarkers([], { start: 0, end: 4 }), TempoError);
  for (const rate of [8000, 44100, 192000]) {
    for (const bpm of [5, 120, 999]) {
      const markers = [m(0, 0), m(8, ((8 * 60) / bpm) * rate)];
      assert.throws(() => bpmFromWarpMarkers(markers, { start: 0, end: 8 }), /unit/);
    }
  }
});

test("played region follows the loop switch", () => {
  const clip = { loopStart: 4, loopEnd: 8, startMarker: 0, endMarker: 32 };
  assert.deepEqual(playedRegion({ ...clip, looping: true }), { start: 4, end: 8 });
  assert.deepEqual(playedRegion({ ...clip, looping: false }), { start: 0, end: 32 });
});

test("rounding and Live's range", () => {
  assert.equal(toLiveTempo(119.99999997), 120);
  assert.equal(toLiveTempo(123.8734), 123.87);
  assert.equal(toLiveTempo(20), 20);
  assert.equal(toLiveTempo(999), 999);
  assert.throws(() => toLiveTempo(19.9), TempoError);
  assert.throws(() => toLiveTempo(1000), TempoError);
  assert.throws(() => toLiveTempo(NaN), TempoError);
});
