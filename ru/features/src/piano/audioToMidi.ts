// Русская сборка: превращает звук из видео/аудио (mp4, mp3, wav…) в MIDI —
// мелодия (автокорреляция по кадрам) + аккорды для левой руки (хрома по 2 с).
// Дальше MIDI идёт во встроенный импорт пианино.

export const AUDIO_FILE_RE = /\.(mp4|m4a|mp3|wav|ogg|oga|webm|mov|aac|flac|opus)$/i;
export const AUDIO_FILE_ACCEPT = '.mp4,.m4a,.mp3,.wav,.ogg,.webm,.mov,.aac,.flac';

const SR = 22050;
const MAX_SEC = 240;
const WIN = 2048;
const HOP = 441; // 20 мс
const TPQ = 480; // 120 BPM: 1 с = 960 тиков

export async function audioFileToMidi(file: File): Promise<ArrayBuffer> {
  const raw = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(1, SR, SR);
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(raw);
  } catch {
    throw new Error('Не удалось прочитать звук из файла (поддерживаются mp4, mp3, wav, ogg, webm)');
  }
  const len = Math.min(audio.length, MAX_SEC * SR);
  const mono = new Float32Array(len);
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const d = audio.getChannelData(ch);
    for (let i = 0; i < len; i++) mono[i] += d[i] / audio.numberOfChannels;
  }
  return pcmToMidi(mono, audio.sampleRate);
}

type Note = { pitch: number; start: number; end: number; vel: number };

export function pcmToMidi(pcm: Float32Array, sr: number): ArrayBuffer {
  const frames = Math.floor((pcm.length - WIN) / HOP);
  if (frames < 10) throw new Error('Запись слишком короткая');
  const re = new Float64Array(WIN);
  const im = new Float64Array(WIN);
  const hann = new Float64Array(WIN).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
  const minLag = Math.floor(sr / 1050);
  const maxLag = Math.min(WIN / 2, Math.ceil(sr / 65));
  const pitch = new Float64Array(frames); // 0 = тишина
  const rms = new Float64Array(frames);
  const seg = Math.round(2 / (HOP / sr)); // кадров в 2 с
  const chroma: Float64Array[] = [];

  for (let f = 0; f < frames; f++) {
    const off = f * HOP;
    let e = 0;
    for (let i = 0; i < WIN; i++) {
      const v = pcm[off + i];
      e += v * v;
      re[i] = v * hann[i];
      im[i] = 0;
    }
    rms[f] = Math.sqrt(e / WIN);
    fft(re, im, false);
    // хрома по спектру 80–2000 Гц
    const ci = Math.floor(f / seg);
    const ch = (chroma[ci] ??= new Float64Array(12));
    for (let k = Math.ceil((80 * WIN) / sr); k < Math.min(WIN / 2, (2000 * WIN) / sr); k++) {
      const m = Math.hypot(re[k], im[k]);
      const midi = 69 + 12 * Math.log2((k * sr) / WIN / 440);
      ch[((Math.round(midi) % 12) + 12) % 12] += m;
    }
    // автокорреляция = IFFT(|X|²)
    for (let k = 0; k < WIN; k++) {
      re[k] = re[k] * re[k] + im[k] * im[k];
      im[k] = 0;
    }
    fft(re, im, true);
    const r0 = re[0];
    if (r0 <= 1e-9) continue;
    let best = 0;
    let bestLag = 0;
    let crossed = false;
    for (let lag = minLag; lag <= maxLag; lag++) {
      const n = re[lag] / r0;
      if (!crossed) {
        if (n < 0) crossed = true;
        continue;
      }
      if (n > best && n >= re[lag - 1] / r0 && n >= re[lag + 1] / r0) {
        best = n;
        bestLag = lag;
        if (n > 0.85) break; // первый сильный пик — основной тон
      }
    }
    if (best > 0.45 && bestLag) pitch[f] = 69 + 12 * Math.log2(sr / bestLag / 440);
  }

  const maxRms = rms.reduce((a, b) => Math.max(a, b), 0);
  const gate = maxRms * 0.08;
  const notesIn: number[] = [];
  for (let f = 0; f < frames; f++) notesIn.push(rms[f] > gate && pitch[f] > 0 ? Math.round(pitch[f]) : 0);
  const med = notesIn.map((_, i) => median(notesIn.slice(Math.max(0, i - 2), i + 3)));

  const frameSec = HOP / sr;
  const mel: Note[] = [];
  let i = 0;
  while (i < frames) {
    const p = med[i];
    let j = i + 1;
    while (j < frames && med[j] === p) j++;
    if (p > 0 && (j - i) * frameSec >= 0.08) {
      let v = 0;
      for (let k = i; k < j; k++) v = Math.max(v, rms[k]);
      let q = p;
      while (q < 55) q += 12;
      while (q > 84) q -= 12;
      const prev = mel[mel.length - 1];
      if (prev && prev.pitch === q && i * frameSec - prev.end < 0.05) prev.end = j * frameSec;
      else mel.push({ pitch: q, start: i * frameSec, end: j * frameSec, vel: 60 + Math.round(50 * (v / maxRms)) });
    }
    i = j;
  }
  if (mel.length < 4) throw new Error('В записи не нашлось мелодии — попробуй файл, где лучше слышно музыку');

  const bass: Note[] = [];
  chroma.forEach((c, n) => {
    const tot = c.reduce((a, b) => a + b, 0);
    if (tot <= 0) return;
    let bestS = -1;
    let root = 0;
    let minor = false;
    for (let r = 0; r < 12; r++) {
      for (const m of [false, true]) {
        const s = c[r] + c[(r + (m ? 3 : 4)) % 12] + c[(r + 7) % 12];
        if (s > bestS) [bestS, root, minor] = [s, r, m];
      }
    }
    const start = n * seg * frameSec;
    const end = Math.min((n + 1) * seg, frames) * frameSec;
    const base = 36 + root; // до 2-й октавы
    for (const p of [base, base + 7, base + 12 + (minor ? 3 : 4)]) bass.push({ pitch: p, start, end, vel: 48 });
  });

  return writeMidi([...mel, ...bass]);
}

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
}

function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

function writeMidi(notes: Note[]): ArrayBuffer {
  const ev: Array<{ t: number; on: boolean; p: number; v: number }> = [];
  for (const n of notes) {
    ev.push({ t: Math.round(n.start * TPQ * 2), on: true, p: n.pitch, v: n.vel });
    ev.push({ t: Math.max(Math.round(n.start * TPQ * 2) + 1, Math.round(n.end * TPQ * 2)), on: false, p: n.pitch, v: 0 });
  }
  ev.sort((a, b) => a.t - b.t || Number(a.on) - Number(b.on));
  const trk: number[] = [0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20]; // 120 BPM
  let last = 0;
  for (const e of ev) {
    trk.push(...vlq(e.t - last), e.on ? 0x90 : 0x80, e.p, e.v);
    last = e.t;
  }
  trk.push(0x00, 0xff, 0x2f, 0x00);
  const out = [
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, TPQ >> 8, TPQ & 0xff],
    ...[0x4d, 0x54, 0x72, 0x6b],
    ...u32(trk.length),
    ...trk,
  ];
  return new Uint8Array(out).buffer;
}

function vlq(n: number): number[] {
  const b = [n & 0x7f];
  while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
  return b;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}
