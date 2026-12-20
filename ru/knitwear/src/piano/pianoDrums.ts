// Drum accompaniment: beat-grid estimation from a score + a groove generator that follows the music's density.
// Pure functions (no audio), so the same grid drives both the samples and the 3D stick animation.
import type { ScoreStep } from './pianoAudio';

export type DrumKind =
  | 'kick'
  | 'snare'
  | 'snare-soft'
  | 'hat'
  | 'hat-open'
  | 'crash'
  | 'ride'
  | 'tom-hi'
  | 'tom-mid'
  | 'tom-lo';

export const DRUM_KINDS: readonly DrumKind[] = [
  'kick',
  'snare',
  'snare-soft',
  'hat',
  'hat-open',
  'crash',
  'ride',
  'tom-hi',
  'tom-mid',
  'tom-lo',
];

export interface DrumGrid {
  /** Seconds per beat */
  period: number;
  /** Song time (s) of a bar downbeat, 0 <= phase < bar length */
  phase: number;
  beatsPerBar: number;
}

export interface DrumHit {
  kind: DrumKind;
  vel: number;
}

const BIN = 0.01;

function smooth(a: Float32Array): Float32Array {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    out[i] = 0.4 * a[i] + 0.2 * ((a[i - 1] ?? 0) + (a[i + 1] ?? 0)) + 0.1 * ((a[i - 2] ?? 0) + (a[i + 2] ?? 0));
  }
  return out;
}

/** Sum of env sampled every `p` bins from `start` (nearest bin). */
function comb(env: Float32Array, p: number, start: number): number {
  let sum = 0;
  for (let t = start; t < env.length; t += p) sum += env[Math.round(t)] ?? 0;
  return sum;
}

/**
 * Tempo + downbeat from note onsets. Pieces written in beats (built-ins) keep their notated tempo;
 * transcribed/imported pieces (stepSec) get autocorrelation tempo, refined to 0.02-bin precision so
 * the grid does not drift over a 2-minute song.
 */
export function estimateDrumGrid(
  steps: readonly ScoreStep[],
  times: readonly number[],
  durationSec: number,
  tempoBpm: number,
  timeSig: string,
): DrumGrid {
  const beatsPerBar = timeSig.startsWith('3') ? 3 : 4;
  const nb = Math.max(8, Math.min(40000, Math.ceil(durationSec / BIN) + 4));
  const rawEnv = new Float32Array(nb);
  const rawBass = new Float32Array(nb);
  steps.forEach((s, i) => {
    const b = Math.round((times[i] ?? 0) / BIN);
    if (b >= nb) return;
    for (const n of s.notes) {
      const v = n.vel ?? 0.7;
      rawEnv[b] += v;
      if (n.midi < 52) rawBass[b] += v;
    }
  });
  const env = smooth(smooth(rawEnv));
  const bass = smooth(smooth(rawBass));

  const notated = steps.length > 0 && steps.every((s) => !(typeof s.stepSec === 'number' && s.stepSec > 0));
  let p = (60 / Math.max(40, tempoBpm || 96)) / BIN;
  let phaseBins = 0;
  if (!notated) {
    const ac = (lag: number): number => {
      let sum = 0;
      for (let i = 0; i + lag < nb; i++) sum += env[i] * env[i + lag];
      return sum;
    };
    let bestScore = -1;
    for (let lag = 30; lag <= 100; lag++) {
      // Log-tempo prior centred on ~110 BPM; 2x lag support favours the beat over the eighth note
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(lag / 55) / 0.7, 2));
      const score = (ac(lag) + 0.5 * ac(lag * 2)) * prior;
      if (score > bestScore) {
        bestScore = score;
        p = lag;
      }
    }
    let best = -1;
    const base = p;
    for (let cand = base - 1; cand <= base + 1; cand += 0.02) {
      for (let ph = 0; ph < cand; ph += 1) {
        const score = comb(env, cand, ph);
        if (score > best) {
          best = score;
          p = cand;
          phaseBins = ph;
        }
      }
    }
  }
  // Downbeat: the beat (mod bar) that carries the most bass, with the overall onset strength as tiebreak
  let bestK = 0;
  let bestBar = -1;
  for (let k = 0; k < beatsPerBar; k++) {
    const start = phaseBins + k * p;
    const score = comb(bass, p * beatsPerBar, start) + 0.3 * comb(env, p * beatsPerBar, start);
    if (score > bestBar) {
      bestBar = score;
      bestK = k;
    }
  }
  const period = p * BIN;
  const bar = period * beatsPerBar;
  let phase = (phaseBins + bestK * p) * BIN;
  phase -= Math.floor(phase / bar) * bar;
  return { period, phase, beatsPerBar };
}

/**
 * Hits on one sixteenth of the groove. `energy` is notes/second of the music around now:
 * < 2 sparse ballad (ride + soft backbeat), < 5 steady pop groove, above that driving with open hats.
 * Every 8th bar ends with a tom fill; every 8-bar section opens with a crash.
 */
export function drumHitsAt(bar: number, sixteenth: number, beatsPerBar: number, energy: number): DrumHit[] {
  const out: DrumHit[] = [];
  const x = sixteenth;
  const barLen = beatsPerBar * 4;
  const intens = energy < 2 ? 0 : energy < 5 ? 1 : 2;
  const hit = (kind: DrumKind, vel: number): void => {
    out.push({ kind, vel });
  };

  if (bar % 8 === 7 && intens > 0 && x >= barLen - 8) {
    const FILL: DrumKind[] = ['tom-hi', 'tom-hi', 'tom-mid', 'tom-mid', 'tom-mid', 'tom-lo', 'tom-lo', 'snare'];
    const i = x - (barLen - 8);
    if (intens === 2 || i % 2 === 0) hit(FILL[i], 0.55 + i * 0.05);
    if (i === 0) hit('kick', 0.7);
    return out;
  }

  if (x === 0) {
    hit('kick', 0.95);
    if (bar % 8 === 0) hit('crash', bar === 0 ? 0.7 : 0.85);
  }

  if (intens === 0) {
    if (x % 4 === 0 && !(x === 0 && bar % 8 === 0)) hit('ride', x === 0 ? 0.6 : 0.42);
    if (beatsPerBar === 4 && x === 8) hit('snare-soft', 0.5);
    if (beatsPerBar === 3 && (x === 4 || x === 8)) hit('snare-soft', 0.42);
    return out;
  }

  if (beatsPerBar === 3) {
    // Waltz: strong 1, light 2 & 3
    if (x === 4 || x === 8) hit('snare', 0.55);
    if (x % 2 === 0 && !(x === 0 && bar % 8 === 0)) hit('hat', x === 0 ? 0.6 : 0.4);
    return out;
  }

  if (x === 8) hit('kick', 0.85);
  if (intens === 2 && x === 10) hit('kick', 0.6);
  if (x === 4 || x === 12) hit('snare', intens === 2 ? 0.92 : 0.78);
  if (x % 2 === 0) {
    if (x === 0 && bar % 8 === 0) return out; // crash already covers it
    if (intens === 2 && x === 14) hit('hat-open', 0.6);
    else hit('hat', x % 4 === 0 ? 0.68 : 0.45);
  } else if (intens === 2 && energy > 8) {
    hit('hat', 0.28);
  }
  return out;
}
