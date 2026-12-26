// Takes the place of Ableton's SDK in the tests, so they run without it. It has
// only what this extension uses. Each test hands its own fake Live to activate(),
// and anything the extension shouldn't touch throws.

export class AudioTrack {}
export class ClipSlot {}

export class AudioClip {
  constructor(values, parent) {
    const allowed = { ...values, parent };
    return new Proxy(this, {
      get(target, key) {
        if (key in allowed) return allowed[key];
        if (typeof key === "symbol" || key in target) return target[key];
        throw new Error(`Unexpected read: ${String(key)}`);
      },
      set(_target, key) {
        throw new Error(`The clip must stay as it was, but ${String(key)} was set`);
      },
    });
  }
}

export const initialize = (live) => live.connect({ AudioClip, AudioTrack, ClipSlot });
