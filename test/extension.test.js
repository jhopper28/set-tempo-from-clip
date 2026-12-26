// Bundles the extension the way a release is bundled, with a fake SDK, and runs it.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, test } from "node:test";
import { bundle } from "../scripts/bundle.js";
import { createLive } from "./fake-live.js";
import { drumLoop, encode, PATTERNS } from "./synth.js";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tempo-"));
after(() => fs.rmSync(temp, { recursive: true }));

const file = path.join(temp, "extension.cjs");
await bundle(file, path.join(import.meta.dirname, "fake-sdk.js"));
const { activate } = createRequire(import.meta.url)(file);
const audio = path.join(temp, "audio");
fs.mkdirSync(audio);
const NORMAL = "Set Tempo from Clip";
const HALF = "Set Tempo from Clip (Half)";
const DOUBLE = "Set Tempo from Clip (Double)";

const warped = (bpm) => ({
  warping: true,
  looping: false,
  startMarker: 0,
  endMarker: 16,
  loopStart: 0,
  loopEnd: 16,
  startTime: 0,
  endTime: 16,
  name: "Loop",
  warpMarkers: [
    { beatTime: 0, sampleTime: 0.1 },
    { beatTime: 0.03125, sampleTime: 0.1 + (0.03125 * 60) / bpm },
  ],
});
const start = (options) => {
  const live = createLive(options);
  activate(live);
  return live;
};

let count = 0;
const renderer = (bpm, seconds, options) => () => {
  const file = path.join(audio, `${count++}.${options?.container ?? "wav"}`);
  fs.writeFileSync(file, encode(drumLoop({ bpm, seconds, pattern: PATTERNS.house }), options));
  return file;
};
const unwarped = { warping: false, warpMarkers: [], name: "Take <1> & \"2\"", startTime: 8, endTime: 40 };

test("adds three items to the audio clip menu only", () => {
  const { menu } = start({ clip: warped(120) });
  assert.deepEqual([...menu.keys()], [NORMAL, HALF, DOUBLE]);
  assert.ok([...menu.values()].every(({ scope }) => scope === "AudioClip"));
});

test("warped clip: sets the tempo once, with no dialog", async () => {
  const live = start({ clip: warped(97.53) });
  await live.choose(NORMAL);
  assert.deepEqual(live.writes, [97.53]);
  assert.equal(live.dialogs.length, 0);
});

test("half and double work from the clip, not from the last result, and explain the clip's speed", async () => {
  const live = start({ clip: warped(174) });
  await live.choose(HALF);
  await live.choose(HALF);
  await live.choose(DOUBLE);
  assert.deepEqual(live.writes, [87, 87, 348]);
  assert.match(live.dialogs[0], /now at 87 BPM.*still warped at 174.*half speed/);
  assert.match(live.dialogs[2], /now at 348 BPM.*still warped at 174.*double speed/);
});

test("nothing changes when the tempo is out of range, missing or refused by Live", async () => {
  for (const [clip, title, message] of [
    [warped(30), HALF, /15 BPM/],
    [{ ...warped(120), warpMarkers: [] }, NORMAL, /fewer than two/],
    [{ ...warped(120), warpMarkers: [{ beatTime: 0, sampleTime: 0 }, { beatTime: 4, sampleTime: 88200 }] }, NORMAL, /unit/],
  ]) {
    const live = start({ clip });
    await live.choose(title);
    assert.deepEqual(live.writes, []);
    assert.equal(live.dialogs.length, 1);
    assert.match(live.dialogs[0], message);
  }
  const live = start({ clip: warped(120) });
  live.refuseTempo = "locked";
  await live.choose(NORMAL);
  assert.match(live.dialogs[0], /wasn&#39;t changed.*locked/);
});

test("unwarped Arrangement clip: estimates, asks, then sets", async () => {
  for (const options of [{ bits: 24 }, { container: "aiff", bits: 16, sampleRate: 44100 }]) {
    const live = start({
      clip: unwarped,
      render: renderer(124, 16, options),
      answer: (html) => html.match(/value="([\d.]+)" checked/)[1],
    });
    await live.choose(NORMAL);
    assert.deepEqual(live.renders, [{ start: 8, end: 40 }]);
    assert.deepEqual(live.writes, [124]);
      assert.match(live.dialogs[0], /Take &#60;1&#62; &#38; &#34;2&#34;/);
    assert.match(live.dialogs[0], /value="62".*value="124" checked.*value="248"/s);
  }
  assert.deepEqual(fs.readdirSync(audio), [], "rendered files are cleaned up");
});

test("unwarped: long clips are cut to two minutes at the set's tempo", async () => {
  const live = start({ clip: { ...unwarped, endTime: 4000 }, tempo: 90, render: renderer(124, 8) });
  await live.choose(NORMAL);
  assert.equal(live.renders[0].end, 8 + 180);
});

test("unwarped: cancelling or an odd answer changes nothing", async () => {
  for (const answer of ["null", "", "999", "{}"]) {
    const live = start({ clip: unwarped, render: renderer(124, 8), answer: () => answer });
    await live.choose(NORMAL);
    assert.deepEqual(live.writes, []);
  }
  const live = start({ clip: unwarped, render: renderer(124, 8) });
  live.cancelProgress = true;
  await live.choose(NORMAL);
  assert.deepEqual(live.writes, []);
  assert.equal(live.dialogs.length, 0);
});

test("unwarped: too short, no beat, failed render and Session clips each say why", async () => {
  const silent = () => {
    const file = path.join(audio, `${count++}.wav`);
    fs.writeFileSync(file, encode(new Float32Array(44100 * 6)));
    return file;
  };
  for (const [options, message] of [
    [{ render: renderer(124, 2) }, /under 4 seconds/],
    [{ render: silent }, /clear beat/],
    [{ render: () => Promise.reject(new Error("no render")) }, /wasn&#39;t changed.*no render/],
    [{ session: true }, /Turn on Warp/],
  ]) {
    const live = start({ clip: unwarped, ...options });
    await live.choose(NORMAL);
    assert.deepEqual(live.writes, []);
    assert.equal(live.dialogs.length, 1);
    assert.match(live.dialogs[0], message);
  }
});
