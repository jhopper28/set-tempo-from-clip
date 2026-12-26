// Reads the WAV or AIFF file that Live renders into one mono Float32Array.

/** @param {Buffer} buf */
export function decodeAudioFile(buf) {
  const id = buf.toString("latin1", 0, 4);
  const type = buf.toString("latin1", 8, 12);
  if ((id === "RIFF" || id === "RF64") && type === "WAVE") return decodeWav(buf);
  if (id === "FORM" && (type === "AIFF" || type === "AIFC")) return decodeAiff(buf);
  throw new Error(`Unsupported audio file (${JSON.stringify(id)})`);
}

function decodeWav(buf) {
  let fmt = null;
  for (let pos = 12; pos + 8 <= buf.length; ) {
    const id = buf.toString("latin1", pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === "fmt ") {
      let format = buf.readUInt16LE(body);
      if (format === 0xfffe) format = buf.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE
      fmt = {
        float: format === 3,
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
      if (format !== 1 && format !== 3) throw new Error(`Unsupported WAV format ${format}`);
    } else if (id === "data") {
      if (!fmt) throw new Error("WAV data before format");
      // RF64 files put 0xffffffff here; take the rest of the file.
      return toMono(buf.subarray(body, Math.min(buf.length, body + size)), { ...fmt, le: true });
    }
    pos = body + size + (size & 1);
  }
  throw new Error("WAV file has no audio data");
}

function decodeAiff(buf) {
  let fmt = null;
  let data = null;
  for (let pos = 12; pos + 8 <= buf.length; ) {
    const id = buf.toString("latin1", pos, pos + 4);
    const size = buf.readUInt32BE(pos + 4);
    const body = pos + 8;
    if (id === "COMM") {
      const compression =
        buf.toString("latin1", 8, 12) === "AIFC" ? buf.toString("latin1", body + 18, body + 22) : "NONE";
      if (!["NONE", "twos", "sowt", "fl32", "FL32"].includes(compression)) {
        throw new Error(`Unsupported AIFF compression ${compression}`);
      }
      fmt = {
        channels: buf.readUInt16BE(body),
        bits: buf.readUInt16BE(body + 6),
        sampleRate: readFloat80(buf, body + 8),
        float: compression.toLowerCase() === "fl32",
        le: compression === "sowt",
      };
    } else if (id === "SSND") {
      const offset = buf.readUInt32BE(body);
      data = buf.subarray(body + 8 + offset, Math.min(buf.length, body + size));
    }
    pos = body + size + (size & 1);
  }
  if (!fmt || !data) throw new Error("AIFF file has no audio data");
  return toMono(data, fmt);
}

function readFloat80(buf, pos) {
  const exponent = buf.readUInt16BE(pos) & 0x7fff;
  const mantissa = buf.readUInt32BE(pos + 2) * 2 ** 32 + buf.readUInt32BE(pos + 6);
  return mantissa * 2 ** (exponent - 16383 - 63);
}

function toMono(data, { channels, bits, sampleRate, float, le }) {
  const bytes = bits / 8;
  const read = sampleReader(data, bits, float, le);
  const frames = Math.floor(data.length / (bytes * channels));
  const mono = new Float32Array(frames);
  for (let i = 0, pos = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++, pos += bytes) sum += read(pos);
    mono[i] = sum / channels;
  }
  return { mono, sampleRate };
}

function sampleReader(d, bits, float, le) {
  if (float && bits === 32) return le ? (p) => d.readFloatLE(p) : (p) => d.readFloatBE(p);
  if (!float) {
    if (bits === 16) return le ? (p) => d.readInt16LE(p) / 2 ** 15 : (p) => d.readInt16BE(p) / 2 ** 15;
    if (bits === 24) return le ? (p) => d.readIntLE(p, 3) / 2 ** 23 : (p) => d.readIntBE(p, 3) / 2 ** 23;
    if (bits === 32) return le ? (p) => d.readInt32LE(p) / 2 ** 31 : (p) => d.readInt32BE(p) / 2 ** 31;
  }
  throw new Error(`Unsupported sample format (${bits}-bit${float ? " float" : ""})`);
}
