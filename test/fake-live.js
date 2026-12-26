// A fake Live for the tests: one set, one clip, and a record of all that happens.

export function createLive({ clip, tempo = 120, render, answer = () => "null", session = false }) {
  const live = { tempo, writes: [], dialogs: [], renders: [], menu: new Map(), commands: new Map() };

  live.connect = ({ AudioClip, AudioTrack, ClipSlot }) => {
    const track = new AudioTrack();
    const audioClip = new AudioClip(clip, session ? new ClipSlot() : track);
    return {
      application: {
        song: {
          get tempo() {
            return live.tempo;
          },
          set tempo(value) {
            if (live.refuseTempo) throw new Error(live.refuseTempo);
            live.writes.push(value);
            live.tempo = value;
          },
        },
      },
      commands: { registerCommand: (id, run) => live.commands.set(id, run) },
      getObjectFromHandle: () => audioClip,
      resources: {
        async renderPreFxAudio(from, start, end) {
          if (from !== track) throw new Error("Wrong track");
          live.renders.push({ start, end });
          return render();
        },
      },
      ui: {
        registerContextMenuAction: (scope, title, id) => live.menu.set(title, { scope, id }),
        async showModalDialog(url) {
          const html = decodeURIComponent(url.slice("data:text/html,".length));
          live.dialogs.push(html);
          return answer(html);
        },
        withinProgressDialog: (_text, _options, work) =>
          work(async () => {}, live.cancelProgress ? AbortSignal.abort() : new AbortController().signal),
      },
    };
  };

  /** Chooses a menu item on the clip and waits until everything has settled. */
  live.choose = async (title) => {
    live.commands.get(live.menu.get(title).id)({});
    for (let quiet = 0, last = ""; quiet < 5; ) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const now = `${live.writes.length}/${live.dialogs.length}/${live.renders.length}`;
      quiet = now === last ? quiet + 1 : 0;
      last = now;
    }
  };
  return live;
}
