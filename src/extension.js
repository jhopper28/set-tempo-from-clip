import { AudioClip, AudioTrack, initialize } from "@ableton-extensions/sdk";
import * as fs from "node:fs/promises";
import { decodeAudioFile } from "./audio-file.js";
import { detectBpm, MIN_SECONDS } from "./detect.js";
import { chooseTempo, showMessage } from "./dialogs.js";
import { bpmFromWarpMarkers, formatBpm, playedRegion, TempoError, toLiveTempo } from "./tempo.js";

const ACTIONS = [
  { id: "set-tempo-from-clip.normal", title: "Set Tempo from Clip", factor: 1 },
  { id: "set-tempo-from-clip.half", title: "Set Tempo from Clip (Half)", factor: 0.5 },
  { id: "set-tempo-from-clip.double", title: "Set Tempo from Clip (Double)", factor: 2 },
];

const MAX_ANALYSIS_SECONDS = 120;

export function activate(activation) {
  const context = initialize(activation, "1.0.0");

  for (const { id, title, factor } of ACTIONS) {
    context.commands.registerCommand(id, (handle) => {
      run(context, handle, factor).catch((error) => console.error(error));
    });
    context.ui.registerContextMenuAction("AudioClip", title, id);
  }
}

async function run(context, handle, factor) {
  try {
    const clip = context.getObjectFromHandle(handle, AudioClip);
    const { warping } = clip;
    const tempo = warping
      ? toLiveTempo(bpmFromWarpMarkers(clip.warpMarkers, playedRegion(clip)) * factor)
      : await estimateTempo(context, clip, factor);
    if (tempo === null) return; // cancelled

    // The only change this extension ever makes, so it is one undo step.
    const { song } = context.application;
    const before = song.tempo;
    song.tempo = tempo;
    console.log(`Set tempo from clip: ${before} -> ${tempo} BPM`);

    // Extensions can't edit warp markers, so the clip keeps its own tempo and
    // Live now stretches it. Say so, rather than leave it playing at the wrong speed.
    if (warping && factor !== 1) {
      const word = factor < 1 ? "half" : "double";
      await showMessage(
        context.ui,
        `The set is now at ${formatBpm(tempo)} BPM. The clip is still warped at ${formatBpm(tempo / factor)}, so it plays at ${word} speed until you ${factor < 1 ? "halve" : "double"} its BPM in Clip View too.`,
      );
    }
  } catch (error) {
    if (!(error instanceof TempoError)) console.error(error);
    await showMessage(
      context.ui,
      error instanceof TempoError
        ? error.message
        : `The tempo wasn't changed, because something went wrong: ${error?.message ?? error}`,
    );
  }
}

// Unwarped clips have no tempo in Live, so listen to the audio instead. That works
// for the Arrangement only: for a Session clip the person has to turn Warp on.
async function estimateTempo(context, clip, factor) {
  const track = clip.parent;
  if (!(track instanceof AudioTrack)) {
    throw new TempoError(
      "This clip isn't warped, so Live has no tempo for it. Turn on Warp in the clip, check the BPM Live shows there, then try again.",
    );
  }

  const name = clip.name || "This clip";
  const start = clip.startTime;
  const beatsPerSecond = context.application.song.tempo / 60;
  const end = Math.min(clip.endTime, start + MAX_ANALYSIS_SECONDS * beatsPerSecond);

  const bpm = await context.ui.withinProgressDialog(
    "Listening for the clip's tempo…",
    {},
    async (_update, signal) => {
      const file = await context.resources.renderPreFxAudio(track, start, end);
      try {
        if (signal.aborted) return undefined;
        const { mono, sampleRate } = decodeAudioFile(await fs.readFile(file));
        if (mono.length < MIN_SECONDS * sampleRate) {
          throw new TempoError(
            `This clip isn't warped, and it's under ${MIN_SECONDS} seconds, which is too short to estimate a tempo from. Turn on Warp in the clip, check the BPM Live shows there, then try again.`,
          );
        }
        return detectBpm(mono, sampleRate);
      } finally {
        await fs.rm(file, { force: true }).catch(() => {});
      }
    },
  );

  if (bpm === undefined) return null; // cancelled
  if (bpm === null) {
    throw new TempoError(
      "I couldn't find a clear beat in this clip. Turn on Warp in the clip, set its BPM there, then try again.",
    );
  }
  return chooseTempo(context.ui, name, bpm, factor);
}
