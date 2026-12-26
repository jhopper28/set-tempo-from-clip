// Works out a warped clip's tempo from its warp markers. No SDK calls here.

export const MIN_TEMPO = 20; // Live's own tempo range
export const MAX_TEMPO = 999;

/** An error whose message is meant to be shown to the person as is. */
export class TempoError extends Error {}

/**
 * Average BPM of a warped clip over the part that plays.
 *
 * Every pair of neighbouring markers is a stretch of constant tempo. The average
 * is (beats played) / (seconds of audio they cover), so long stretches count for
 * more than short ones, and markers outside the played part only matter where
 * they set the tempo of a stretch that reaches into it. The same goes for the
 * hidden marker that Live keeps just after the last visible one.
 *
 * @param {{beatTime: number, sampleTime: number}[]} warpMarkers
 * @param {{start: number, end: number}} region in beats
 */
export function bpmFromWarpMarkers(warpMarkers, region) {
  const markers = cleanMarkers(warpMarkers);
  if (markers.length < 2) {
    throw new TempoError(
      "Live reports fewer than two warp markers for this clip, so there is no tempo to read.",
    );
  }

  checkSeconds(markers);

  const valid =
    Number.isFinite(region.start) && Number.isFinite(region.end) && region.end > region.start;
  const start = valid ? region.start : markers[0].beatTime;
  const end = valid ? region.end : markers.at(-1).beatTime;

  const seconds = secondsAtBeat(markers, end) - secondsAtBeat(markers, start);
  return (60 * (end - start)) / seconds;
}

/** The part of the clip that plays, in beats: the loop, or start to end marker. */
export function playedRegion(clip) {
  return clip.looping
    ? { start: clip.loopStart, end: clip.loopEnd }
    : { start: clip.startMarker, end: clip.endMarker };
}

/** Rounds to what Live shows, and refuses anything Live can't be set to. */
export function toLiveTempo(bpm) {
  const rounded = Math.round(bpm * 100) / 100;
  if (!(rounded >= MIN_TEMPO && rounded <= MAX_TEMPO)) {
    throw new TempoError(
      `That works out to ${formatBpm(bpm)} BPM, and Live only goes from ${MIN_TEMPO} to ${MAX_TEMPO}.`,
    );
  }
  return rounded;
}

export function formatBpm(bpm) {
  return String(Math.round(bpm * 100) / 100);
}

function cleanMarkers(warpMarkers) {
  const sorted = warpMarkers
    .filter((m) => Number.isFinite(m.beatTime) && Number.isFinite(m.sampleTime))
    .sort((a, b) => a.beatTime - b.beatTime);
  const kept = [];
  for (const m of sorted) {
    const last = kept.at(-1);
    if (last && (m.beatTime - last.beatTime < 1e-6 || m.sampleTime <= last.sampleTime)) continue;
    kept.push(m);
  }
  return kept;
}

// Marker times are in seconds, as in Live's Max API. If a Live version ever sent
// sample counts instead, the tempo would come out far under 1 BPM. Stop in that
// case rather than set a wrong tempo.
function checkSeconds(markers) {
  const first = markers[0];
  const last = markers.at(-1);
  const bpm = (60 * (last.beatTime - first.beatTime)) / (last.sampleTime - first.sampleTime);
  if (bpm < 1) {
    throw new TempoError(
      "Live sent warp marker times in a unit this extension doesn't expect, so it left the tempo alone.",
    );
  }
}

// Straight lines between markers; the first and last stretch carry on outwards.
function secondsAtBeat(markers, beat) {
  let i = 0;
  while (i < markers.length - 2 && beat > markers[i + 1].beatTime) i++;
  const a = markers[i];
  const b = markers[i + 1];
  const slope = (b.sampleTime - a.sampleTime) / (b.beatTime - a.beatTime);
  return a.sampleTime + (beat - a.beatTime) * slope;
}
