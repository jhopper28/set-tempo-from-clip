# Set Tempo from Clip

An extension for Ableton Live. Right-click an audio clip, and the set's tempo changes to match it.

By stereoesque.

> This is a community project. It is not affiliated, associated, authorized, endorsed by, or in any way
> officially connected with Ableton AG.

## What you need

- Live 12 Suite **beta**, 12.4.5 or later, on macOS or Windows. Extensions don't run in the Standard, Intro
  or Lite editions. You can join the beta on [Ableton's site](https://www.ableton.com/en/live/extensions/).

It hasn't been tried on Windows yet.

## Install

1. Download the `.ablx` file from the newest [release](../../releases).
2. In Live, open **Settings → Extensions** and drop the file there.

If your browser renames the file, change its ending back to `.ablx`.

## Use

Right-click an audio clip and choose one of these:

- **Set Tempo from Clip**
- **Set Tempo from Clip (Half)**
- **Set Tempo from Clip (Double)**

The set's tempo is the only thing that changes, and one undo brings the old one back.

| Clip | What happens |
| --- | --- |
| Warped | The tempo is set right away, from the warp markers in the part that plays. |
| Unwarped, in Arrangement View | The extension listens to the clip and shows an estimate, with half and double beside it. You confirm before anything changes. |
| Unwarped, in Session View | A message asks you to turn on Warp first. |
| MIDI | There is no menu item, because MIDI clips don't store a tempo. |

## Limits

- **Drifting clips** give one average tempo. To make the set follow a clip that drifts, use Live's own
  Lead/Follow switch on a warped clip in the Arrangement.
- **Half and Double on a warped clip** change the set, not the clip. If Live warped a clip at twice its real
  tempo, Half fixes the set, but the clip then plays at half speed until you halve its BPM in Clip View too.
  A message reminds you.
- **Estimates** need at least 4 seconds of audio with a clear beat, use up to the first 2 minutes, and can be
  off by half or double. In tests with made-up drum loops, the tempo or its half or double was right every
  time, and the right one of the three came first in 48 of 60. Real music will be harder.

Everything runs on your computer. The extension doesn't use the network.

## Build it yourself

You need [Node.js](https://nodejs.org) 24.14.1 or later.

```sh
npm install
npm test
```

The tests use a small fake version of Live, so they work without Ableton's SDK. To build the extension, you
need the Extensions SDK 1.0.0-beta.2, which comes from Ableton's beta program and can't be shared here:

1. Copy its SDK and CLI packages into `vendor/` ([file names](vendor/README.md)).
2. Run `npm run setup`, then `npm run package`. That writes `Set Tempo from Clip 1.0.1.ablx`.

Run `npm run setup` again after any later `npm install`.

| File | What it does |
| --- | --- |
| `src/extension.js` | Menu items, and what each one does |
| `src/tempo.js` | Tempo from warp markers |
| `src/detect.js` | Tempo from audio |
| `src/audio-file.js` | Reads WAV and AIFF |
| `src/dialogs.js` | The estimate and message windows |

## License

The code in this repository is under the [MIT license](LICENSE).

The `.ablx` files on the releases page contain parts of Ableton's Extensions SDK. Those parts belong to
Ableton AG and stay under Ableton's own license.

Ableton and Live are trademarks of Ableton AG.
