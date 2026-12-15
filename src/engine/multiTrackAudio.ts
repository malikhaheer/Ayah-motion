import {
  AmbientScaleId,
  GeminiVoiceName,
  NarrationLanguage,
  ScheduledAudioClip,
  UnlimitedAccent,
} from '../types/reflection';
import { apiUrl } from '../utils/apiBase';

const ALLOWED_DIRECT_RECITERS = new Set([
  'ar.alafasy',
  'ar.abdulbasitmurattal',
  'ar.husary',
  'ar.minshawi',
  'ar.abdurrahmaansudais',
  'ar.mahermuaiqly',
  'ar.shaatree',
]);

function getAudioContextClass(): typeof AudioContext | undefined {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext
  );
}

export async function concatenateAudioBuffers(
  buffers: AudioBuffer[],
  gapSec = 0.25
): Promise<AudioBuffer> {
  const valid = buffers.filter((b) => b && b.length > 0);
  if (valid.length === 0) {
    throw new Error('No audio buffers available to combine.');
  }
  if (valid.length === 1) return valid[0];

  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  const ctx = new AudioCtx();
  try {
    const sampleRate = valid[0].sampleRate;
    const numChannels = Math.max(...valid.map((b) => b.numberOfChannels));
    const gapSamples = Math.round(gapSec * sampleRate);

    // Resample if needed or align sample rates via sample count
    const totalSamples =
      valid.reduce((acc, b) => acc + b.length, 0) +
      gapSamples * (valid.length - 1);

    const out = ctx.createBuffer(numChannels, totalSamples, sampleRate);
    let offset = 0;

    for (const buf of valid) {
      for (let ch = 0; ch < numChannels; ch++) {
        const srcCh = Math.min(ch, buf.numberOfChannels - 1);
        const srcData = buf.getChannelData(srcCh);
        const dstData = out.getChannelData(ch);
        dstData.set(srcData, offset);
      }
      offset += buf.length + gapSamples;
    }

    return out;
  } finally {
    void ctx.close().catch(() => {});
  }
}

export interface FetchedQuranAyahBundle {
  surahRef: string;
  arabicText: string;
  englishTranslation: string;
  urduTranslation: string;
  recitationBuffer: AudioBuffer | null;
}

async function fetchQuranDirectFallback(opts: {
  surah: number;
  ayahFrom: number;
  ayahTo: number;
  reciterId: string;
}): Promise<{
  surahRef: string;
  arabicText: string;
  englishTranslation: string;
  urduTranslation: string;
  audioUrls: string[];
}> {
  const reciter = ALLOWED_DIRECT_RECITERS.has(opts.reciterId)
    ? opts.reciterId
    : 'ar.alafasy';
  const arabicParts: string[] = [];
  const englishParts: string[] = [];
  const urduParts: string[] = [];
  const audioUrls: string[] = [];
  let surahEnglishName = '';

  for (let a = opts.ayahFrom; a <= opts.ayahTo; a++) {
    const resp = await fetch(
      `https://api.alquran.cloud/v1/ayah/${opts.surah}:${a}/editions/${reciter},quran-uthmani,en.sahih,ur.jalandhry`
    );
    if (!resp.ok) {
      throw new Error(`Unable to fetch Surah ${opts.surah}:${a}.`);
    }
    const json = (await resp.json()) as {
      data?: Array<{
        text?: string;
        audio?: string;
        audioSecondary?: string[];
        surah?: { englishName?: string };
      }>;
    };
    const editions = json.data;
    if (!Array.isArray(editions) || editions.length < 4) {
      throw new Error(`Incomplete verse data for Surah ${opts.surah}:${a}.`);
    }
    const [recEd, arEd, enEd, urEd] = editions;
    if (!surahEnglishName && arEd.surah?.englishName) {
      surahEnglishName = arEd.surah.englishName;
    }
    const mp3 = recEd.audioSecondary?.[0] || recEd.audio || '';
    if (mp3) audioUrls.push(mp3);
    if (arEd.text) arabicParts.push(arEd.text.trim());
    if (enEd.text) englishParts.push(enEd.text.trim());
    if (urEd.text) urduParts.push(urEd.text.trim());
  }

  const rangeLabel =
    opts.ayahFrom === opts.ayahTo
      ? `${opts.surah}:${opts.ayahFrom}`
      : `${opts.surah}:${opts.ayahFrom}–${opts.ayahTo}`;

  return {
    surahRef: `Surah ${surahEnglishName || opts.surah} · ${rangeLabel}`,
    arabicText: arabicParts.join(' ۝ '),
    englishTranslation: englishParts.join(' '),
    urduTranslation: urduParts.join(' '),
    audioUrls,
  };
}

export async function fetchQuranAyahAndRecitation(opts: {
  surah: number;
  ayahFrom: number;
  ayahTo: number;
  reciterId: string;
}): Promise<FetchedQuranAyahBundle> {
  const params = new URLSearchParams({
    surah: String(opts.surah),
    ayahFrom: String(opts.ayahFrom),
    ayahTo: String(opts.ayahTo),
    reciter: opts.reciterId,
  });

  interface AyahApiResponse {
    error?: string;
    surahRef?: string;
    arabicText?: string;
    englishTranslation?: string;
    urduTranslation?: string;
    audioUrls?: string[];
  }

  let data: AyahApiResponse | null = null;
  let serverError: string | null = null;

  try {
    const resp = await fetch(apiUrl(`/api/quran/ayah?${params.toString()}`));
    if (resp.ok) {
      data = (await resp.json()) as AyahApiResponse;
    } else if (resp.status !== 404) {
      const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
      if (errJson?.error) {
        serverError = errJson.error;
      }
    }
  } catch {
    // Network/APK offline fallback will run below
  }

  if (serverError) {
    throw new Error(serverError);
  }

  if (!data || data.error) {
    data = await fetchQuranDirectFallback(opts);
  }

  const audioUrls = data.audioUrls ?? [];
  let recitationBuffer: AudioBuffer | null = null;

  if (audioUrls.length > 0) {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }
    const ctx = new AudioCtx();
    try {
      const decodedSegments: AudioBuffer[] = [];
      for (const mp3Url of audioUrls) {
        let arrayBuf: ArrayBuffer | null = null;
        try {
          const proxyResp = await fetch(
            apiUrl(`/api/quran/proxy-audio?url=${encodeURIComponent(mp3Url)}`)
          );
          if (proxyResp.ok) {
            arrayBuf = await proxyResp.arrayBuffer();
          }
        } catch {
          // try direct CORS audio fetch below
        }

        if (!arrayBuf) {
          const directResp = await fetch(mp3Url);
          if (!directResp.ok) {
            throw new Error('Failed to download recitation audio segment.');
          }
          arrayBuf = await directResp.arrayBuffer();
        }

        const audioBuf = await ctx.decodeAudioData(arrayBuf);
        decodedSegments.push(audioBuf);
      }
      recitationBuffer = await concatenateAudioBuffers(decodedSegments, 0.35);
    } finally {
      void ctx.close().catch(() => {});
    }
  }

  return {
    surahRef: data.surahRef || `Surah ${opts.surah}:${opts.ayahFrom}`,
    arabicText: data.arabicText || '',
    englishTranslation: data.englishTranslation || '',
    urduTranslation: data.urduTranslation || '',
    recitationBuffer,
  };
}

export class TtsRateLimitError extends Error {
  public retryAfterSec?: number;
  constructor(message: string, retryAfterSec?: number) {
    super(message);
    this.name = 'TtsRateLimitError';
    this.retryAfterSec = retryAfterSec;
  }
}

const ttsBatchCache = new Map<string, Record<string, AudioBuffer>>();

export async function generateNaturalTtsBuffer(opts: {
  text: string;
  language: NarrationLanguage;
  voiceName: GeminiVoiceName;
  style?: string;
}): Promise<AudioBuffer> {
  const resp = await fetch(apiUrl('/api/tts'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: opts.text,
      language: opts.language,
      voiceName: opts.voiceName,
      style: opts.style,
    }),
  });

  const json = (await resp.json()) as {
    error?: string;
    retryAfterSec?: number;
    audioBase64?: string;
    mimeType?: string;
  };

  if (!resp.ok || json.error || !json.audioBase64) {
    if (resp.status === 429) {
      throw new TtsRateLimitError(
        json.error ||
          'Voice generation rate limit reached on the free tier. Please wait ~60s and try again.',
        json.retryAfterSec
      );
    }
    throw new Error(json.error || 'Natural voice generation failed.');
  }

  const binaryStr = atob(json.audioBase64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(bytes.buffer);
  } finally {
    void ctx.close().catch(() => {});
  }
}

function sliceAudioBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  startSample: number,
  endSample: number
): AudioBuffer {
  const safeStart = Math.max(0, Math.min(source.length - 1, startSample));
  const safeEnd = Math.max(safeStart + 1, Math.min(source.length, endSample));
  const length = safeEnd - safeStart;
  const out = ctx.createBuffer(
    source.numberOfChannels,
    length,
    source.sampleRate
  );
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const src = source.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(safeStart, safeEnd));
  }
  return out;
}

function trimAudioSilence(
  ctx: AudioContext,
  buffer: AudioBuffer
): AudioBuffer {
  if (buffer.length < 200) return buffer;
  const sr = buffer.sampleRate;
  const numChannels = buffer.numberOfChannels;
  const winLen = Math.max(1, Math.floor(sr * 0.01)); // 10ms RMS window ignores single-sample clicks
  const numWins = Math.floor(buffer.length / winLen);
  if (numWins < 4) return buffer;

  const winRms = new Float32Array(numWins);
  for (let w = 0; w < numWins; w++) {
    let maxChanRms = 0;
    const base = w * winLen;
    for (let ch = 0; ch < numChannels; ch++) {
      const data = buffer.getChannelData(ch);
      let sumSq = 0;
      for (let i = 0; i < winLen; i++) {
        const s = data[base + i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / winLen);
      if (rms > maxChanRms) maxChanRms = rms;
    }
    winRms[w] = maxChanRms;
  }

  let firstActiveWin = -1;
  let lastActiveWin = -1;
  for (let w = 0; w < numWins; w++) {
    if (winRms[w] > 0.0055) {
      firstActiveWin = w;
      break;
    }
  }
  for (let w = numWins - 1; w >= 0; w--) {
    if (winRms[w] > 0.0045) {
      lastActiveWin = w;
      break;
    }
  }

  if (firstActiveWin === -1 || firstActiveWin >= lastActiveWin) {
    return buffer;
  }

  const firstActive = firstActiveWin * winLen;
  const lastActive = Math.min(buffer.length, (lastActiveWin + 1) * winLen);

  const leadPad = Math.round(sr * 0.04); // 40ms breath lead-in
  const tailPad = Math.round(sr * 0.06); // 60ms natural tail
  const startIdx = Math.max(0, firstActive - leadPad);
  const endIdx = Math.min(buffer.length, lastActive + tailPad);
  const outLen = Math.max(1, endIdx - startIdx);

  // Skip copy if almost nothing was trimmed (<120ms saved)
  if (startIdx < sr * 0.06 && buffer.length - endIdx < sr * 0.06) {
    return buffer;
  }

  const out = ctx.createBuffer(numChannels, outLen, sr);
  const fadeSamples = Math.min(Math.round(sr * 0.012), Math.floor(outLen / 4));

  for (let ch = 0; ch < numChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(startIdx, endIdx));

    for (let i = 0; i < fadeSamples; i++) {
      const gain = i / Math.max(1, fadeSamples);
      dst[i] *= gain;
      dst[outLen - 1 - i] *= gain;
    }
  }

  return out;
}

/**
 * Estimates spoken duration weight across English, Urdu, and Arabic using
 * words, non-space character density, and natural punctuation pauses.
 */
function estimateSpokenWeight(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 4;
  const words = cleaned.split(/\s+/).filter(Boolean).length;
  const nonSpaceChars = cleaned.replace(/\s+/g, '').length;
  const sentenceStops = (cleaned.match(/[.!?؟۔؛;]+/g) || []).length;
  const clausePauses = (cleaned.match(/[,،:]+/g) || []).length;
  return Math.max(
    4,
    words * 0.44 +
      nonSpaceChars * 0.055 +
      sentenceStops * 0.35 +
      clausePauses * 0.16
  );
}

interface SilenceCandidate {
  sample: number;
  timeSec: number;
  durationSec: number;
  isFallback?: boolean;
}

/**
 * Splits a batched narration AudioBuffer into exact per-scene clips by
 * detecting real inter-paragraph silence gaps and aligning all N-1 scene
 * boundaries globally via monotonic Dynamic Programming.
 */
async function splitAudioBufferBySceneWeights(
  buffer: AudioBuffer,
  items: Array<{ id: string; text: string }>
): Promise<Record<string, AudioBuffer>> {
  if (items.length === 0) return {};
  if (items.length === 1) {
    return { [items[0].id]: buffer };
  }

  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  const channel = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const winSec = 0.015; // 15ms resolution
  const winSamples = Math.max(1, Math.floor(sr * winSec));
  const numWindows = Math.floor(channel.length / winSamples);

  if (numWindows < items.length * 4) {
    const ctx = new AudioCtx();
    try {
      const out: Record<string, AudioBuffer> = {};
      const step = Math.floor(buffer.length / items.length);
      for (let i = 0; i < items.length; i++) {
        out[items[i].id] = trimAudioSilence(
          ctx,
          sliceAudioBuffer(
            ctx,
            buffer,
            i * step,
            i === items.length - 1 ? buffer.length : (i + 1) * step
          )
        );
      }
      return out;
    } finally {
      void ctx.close().catch(() => {});
    }
  }

  const rms = new Float32Array(numWindows);
  const activeVals: number[] = [];

  for (let w = 0; w < numWindows; w++) {
    let sumSq = 0;
    const base = w * winSamples;
    for (let i = 0; i < winSamples; i++) {
      const s = channel[base + i];
      sumSq += s * s;
    }
    const r = Math.sqrt(sumSq / winSamples);
    rms[w] = r;
    if (r > 0.002) activeVals.push(r);
  }

  activeVals.sort((a, b) => a - b);
  const speechRef =
    activeVals.length > 0
      ? activeVals[Math.floor(activeVals.length * 0.7)]
      : 0.04;
  const silenceThresh = Math.max(0.0022, speechRef * 0.08);

  // Locate active speech envelope (excluding leading/trailing silence)
  let activeStartWin = 0;
  while (activeStartWin < numWindows - 1 && rms[activeStartWin] <= silenceThresh) {
    activeStartWin++;
  }
  let activeEndWin = numWindows - 1;
  while (activeEndWin > activeStartWin && rms[activeEndWin] <= silenceThresh) {
    activeEndWin--;
  }

  const activeStartSec = activeStartWin * winSec;
  const activeEndSec = Math.max(activeStartSec + 0.5, (activeEndWin + 1) * winSec);
  const activeSpanSec = activeEndSec - activeStartSec;

  // Build smoothed quiet mask (bridge single 15ms blips inside pauses)
  const isQuiet = new Uint8Array(numWindows);
  for (let w = 0; w < numWindows; w++) {
    isQuiet[w] = rms[w] <= silenceThresh ? 1 : 0;
  }
  for (let w = 1; w < numWindows - 1; w++) {
    if (!isQuiet[w] && isQuiet[w - 1] && isQuiet[w + 1]) {
      isQuiet[w] = 1;
    }
  }

  // Extract contiguous silence gaps inside the active speech span
  const candidates: SilenceCandidate[] = [];
  let runStart = -1;
  for (let w = activeStartWin + 3; w <= activeEndWin - 3; w++) {
    if (isQuiet[w]) {
      if (runStart === -1) runStart = w;
    } else if (runStart !== -1) {
      const runLen = w - runStart;
      if (runLen >= 4) {
        // >= 60ms pause
        let minRms = Infinity;
        let bestW = Math.floor((runStart + w) / 2);
        for (let k = runStart; k < w; k++) {
          if (rms[k] < minRms) {
            minRms = rms[k];
            bestW = k;
          }
        }
        const sample = bestW * winSamples;
        candidates.push({
          sample,
          timeSec: sample / sr,
          durationSec: runLen * winSec,
        });
      }
      runStart = -1;
    }
  }
  if (runStart !== -1) {
    const endW = activeEndWin - 2;
    const runLen = endW - runStart;
    if (runLen >= 4) {
      const bestW = Math.floor((runStart + endW) / 2);
      const sample = bestW * winSamples;
      candidates.push({
        sample,
        timeSec: sample / sr,
        durationSec: runLen * winSec,
      });
    }
  }

  // Expected weights & timestamps for each boundary i in [0 .. N-2]
  const weights = items.map((it) => estimateSpokenWeight(it.text));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const expSegDur = weights.map((w) => (w / totalWeight) * activeSpanSec);
  const expCutSec: number[] = [];
  let cumW = 0;
  for (let i = 0; i < items.length - 1; i++) {
    cumW += weights[i];
    expCutSec.push(activeStartSec + (cumW / totalWeight) * activeSpanSec);
  }

  // Ensure every expected boundary has at least a local-minimum fallback candidate
  for (let i = 0; i < expCutSec.length; i++) {
    const targetSec = expCutSec[i];
    const hasNearby = candidates.some(
      (c) => !c.isFallback && Math.abs(c.timeSec - targetSec) <= Math.max(1.2, expSegDur[i] * 0.45)
    );
    if (!hasNearby) {
      const targetWin = Math.round(targetSec / winSec);
      const radiusWin = Math.round(Math.max(0.8, expSegDur[i] * 0.35) / winSec);
      const lo = Math.max(activeStartWin + 2, targetWin - radiusWin);
      const hi = Math.min(activeEndWin - 2, targetWin + radiusWin);
      let bestW = Math.max(lo, Math.min(hi, targetWin));
      let bestScore = Infinity;
      for (let w = lo; w <= hi; w++) {
        const localRms = (rms[w - 1] + rms[w] + rms[w + 1]) / 3;
        const prox = (Math.abs(w - targetWin) / Math.max(1, radiusWin)) * 0.01;
        if (localRms + prox < bestScore) {
          bestScore = localRms + prox;
          bestW = w;
        }
      }
      const sample = bestW * winSamples;
      candidates.push({
        sample,
        timeSec: sample / sr,
        durationSec: 0.04,
        isFallback: true,
      });
    }
  }

  candidates.sort((a, b) => a.sample - b.sample);
  // Deduplicate candidates closer than 90ms (keep longer silence)
  const deduped: SilenceCandidate[] = [];
  for (const c of candidates) {
    const prev = deduped[deduped.length - 1];
    if (prev && c.timeSec - prev.timeSec < 0.09) {
      if (c.durationSec > prev.durationSec) {
        deduped[deduped.length - 1] = c;
      }
    } else {
      deduped.push(c);
    }
  }

  const numCuts = expCutSec.length;
  const numCands = deduped.length;
  const INF = 1e12;

  // Monotonic DP: dp[i][c] = min cost to place boundaries 0..i ending at candidate c
  const dp: number[][] = Array.from({ length: numCuts }, () =>
    new Array<number>(numCands).fill(INF)
  );
  const back: number[][] = Array.from({ length: numCuts }, () =>
    new Array<number>(numCands).fill(-1)
  );

  const silenceBonus = (c: SilenceCandidate) =>
    c.isFallback ? 1.2 : -Math.min(2.4, c.durationSec * 2.1);

  for (let c = 0; c < numCands; c++) {
    const cand = deduped[c];
    const segDur = cand.timeSec - activeStartSec;
    if (segDur < Math.max(0.3, expSegDur[0] * 0.35)) continue;
    const durErr = Math.pow(
      (segDur - expSegDur[0]) / Math.max(0.8, expSegDur[0]),
      2
    );
    const driftErr = Math.pow(
      (cand.timeSec - expCutSec[0]) / Math.max(1.2, expSegDur[0]),
      2
    );
    dp[0][c] = 3.2 * durErr + 1.4 * driftErr + silenceBonus(cand);
  }

  for (let i = 1; i < numCuts; i++) {
    const expDur = expSegDur[i];
    const minSeg = Math.max(0.3, expDur * 0.35);
    for (let c = i; c < numCands; c++) {
      const cand = deduped[c];
      const driftErr = Math.pow(
        (cand.timeSec - expCutSec[i]) / Math.max(1.2, expDur),
        2
      );
      const bonus = silenceBonus(cand);

      let bestPrev = -1;
      let bestCost = INF;
      for (let p = i - 1; p < c; p++) {
        if (dp[i - 1][p] >= INF / 2) continue;
        const segDur = cand.timeSec - deduped[p].timeSec;
        if (segDur < minSeg) continue;

        const durErr = Math.pow((segDur - expDur) / Math.max(0.8, expDur), 2);
        const total = dp[i - 1][p] + 3.2 * durErr + 1.4 * driftErr + bonus;
        if (total < bestCost) {
          bestCost = total;
          bestPrev = p;
        }
      }
      dp[i][c] = bestCost;
      back[i][c] = bestPrev;
    }
  }

  // Pick best final boundary (also include trailing last-scene duration fit)
  let bestEndCand = -1;
  let bestFinalScore = INF;
  const lastExpDur = expSegDur[items.length - 1];
  for (let c = numCuts - 1; c < numCands; c++) {
    if (dp[numCuts - 1][c] >= INF / 2) continue;
    const lastSegDur = activeEndSec - deduped[c].timeSec;
    if (lastSegDur < Math.max(0.3, lastExpDur * 0.35)) continue;
    const lastErr =
      3.2 *
      Math.pow((lastSegDur - lastExpDur) / Math.max(0.8, lastExpDur), 2);
    const total = dp[numCuts - 1][c] + lastErr;
    if (total < bestFinalScore) {
      bestFinalScore = total;
      bestEndCand = c;
    }
  }

  const splitSamples: number[] = [0];
  if (bestEndCand !== -1) {
    const chosen: number[] = new Array(numCuts);
    let cur = bestEndCand;
    for (let i = numCuts - 1; i >= 0; i--) {
      chosen[i] = deduped[cur].sample;
      cur = back[i][cur];
    }
    splitSamples.push(...chosen);
  } else {
    // Clean proportional fallback if DP found no feasible strict path
    for (const cutSec of expCutSec) {
      splitSamples.push(Math.max(1, Math.min(buffer.length - 1, Math.round(cutSec * sr))));
    }
  }
  splitSamples.push(buffer.length);

  const ctx = new AudioCtx();
  try {
    const result: Record<string, AudioBuffer> = {};
    for (let i = 0; i < items.length; i++) {
      const sliced = sliceAudioBuffer(
        ctx,
        buffer,
        splitSamples[i],
        splitSamples[i + 1]
      );
      result[items[i].id] = trimAudioSilence(ctx, sliced);
    }
    return result;
  } finally {
    void ctx.close().catch(() => {});
  }
}

/**
 * Generates natural spoken voiceovers for all requested scenes, automatically
 * splitting into tight batches (<= 6 scenes / 1250 chars) with explicit pause cues
 * and global DP silence alignment so audio never drifts ahead or behind video.
 */
export async function generateBatchedNaturalVoiceovers(opts: {
  items: Array<{ id: string; text: string }>;
  language: NarrationLanguage;
  voiceName: GeminiVoiceName;
  style?: string;
  onProgress?: (completed: number, total: number) => void;
}): Promise<Record<string, AudioBuffer>> {
  const cleanItems = opts.items
    .map((it) => ({ id: it.id, text: it.text.trim() }))
    .filter((it) => Boolean(it.text));

  if (cleanItems.length === 0) return {};

  const fullKey = `${opts.language}|${opts.voiceName}|${opts.style || ''}|${cleanItems
    .map((it) => `${it.id}:${it.text}`)
    .join('\n')}`;
  const cached = ttsBatchCache.get(fullKey);
  if (cached) {
    opts.onProgress?.(cleanItems.length, cleanItems.length);
    return cached;
  }

  // Tight batches (max 6 scenes / 1250 chars) prevent cumulative speed drift
  // while keeping requests well within free-tier rate limits
  const batches: Array<Array<{ id: string; text: string }>> = [];
  let currentBatch: Array<{ id: string; text: string }> = [];
  let currentChars = 0;

  for (const item of cleanItems) {
    const addition = item.text.length + 12;
    if (
      currentBatch.length > 0 &&
      (currentBatch.length >= 6 || currentChars + addition > 1250)
    ) {
      batches.push(currentBatch);
      currentBatch = [item];
      currentChars = item.text.length;
    } else {
      currentBatch.push(item);
      currentChars += addition;
    }
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  const allClips: Record<string, AudioBuffer> = {};
  let completed = 0;

  for (const batch of batches) {
    if (batch.length === 1) {
      const singleBuf = await generateNaturalTtsBuffer({
        text: batch[0].text,
        language: opts.language,
        voiceName: opts.voiceName,
        style: opts.style,
      });
      const AudioCtx = getAudioContextClass();
      if (AudioCtx) {
        const ctx = new AudioCtx();
        try {
          allClips[batch[0].id] = trimAudioSilence(ctx, singleBuf);
        } finally {
          void ctx.close().catch(() => {});
        }
      } else {
        allClips[batch[0].id] = singleBuf;
      }
    } else {
      const combinedText = batch.map((it) => it.text).join('\n\n...\n...\n\n');
      const baseStyle = opts.style?.trim() || '';
      const batchedStyle = `${baseStyle ? `${baseStyle} ` : ''}Speak at an even, steady pace throughout. Leave a clear 1.4-second silent pause at every ellipsis break between paragraphs.`.trim();

      const combinedBuffer = await generateNaturalTtsBuffer({
        text: combinedText,
        language: opts.language,
        voiceName: opts.voiceName,
        style: batchedStyle,
      });
      const splitClips = await splitAudioBufferBySceneWeights(
        combinedBuffer,
        batch
      );
      Object.assign(allClips, splitClips);
    }

    completed += batch.length;
    opts.onProgress?.(completed, cleanItems.length);
  }

  ttsBatchCache.set(fullKey, allClips);
  return allClips;
}

const unlimitedTtsCache = new Map<string, Record<string, AudioBuffer>>();

async function decodeBase64ToAudioBuffer(
  ctx: AudioContext,
  base64: string
): Promise<AudioBuffer> {
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return ctx.decodeAudioData(bytes.buffer);
}

/**
 * Generates exact per-scene English or Urdu voiceovers via /api/free-tts
 * in fast batches of 15 scenes so 35-200+ scenes generate reliably with zero
 * API key quotas or cooldown wait times.
 */
export async function generateUnlimitedVoiceovers(opts: {
  items: Array<{ id: string; text: string }>;
  language: NarrationLanguage;
  voiceId?: string;
  accent?: UnlimitedAccent;
  speed?: number;
  onProgress?: (completed: number, total: number) => void;
}): Promise<Record<string, AudioBuffer>> {
  const cleanItems = opts.items
    .map((it) => ({ id: it.id, text: it.text.trim() }))
    .filter((it) => Boolean(it.text));

  if (cleanItems.length === 0) return {};

  const targetLang =
    opts.language === 'ur' ? 'ur' : opts.accent || 'en';
  const voiceId = opts.voiceId?.trim() || '';
  const speed =
    typeof opts.speed === 'number' && Number.isFinite(opts.speed)
      ? Math.max(0.75, Math.min(1.2, opts.speed))
      : 0.95;

  const cacheKey = `${targetLang}|${voiceId}|${speed}|${cleanItems
    .map((it) => `${it.id}:${it.text}`)
    .join('\n')}`;
  const cached = unlimitedTtsCache.get(cacheKey);
  if (cached) {
    opts.onProgress?.(cleanItems.length, cleanItems.length);
    return cached;
  }

  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  const ctx = new AudioCtx();
  const result: Record<string, AudioBuffer> = {};
  const BATCH_SIZE = 15;

  try {
    let completed = 0;
    for (let start = 0; start < cleanItems.length; start += BATCH_SIZE) {
      const batch = cleanItems.slice(start, start + BATCH_SIZE);

      const resp = await fetch(apiUrl('/api/free-tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: batch,
          language: targetLang,
          voiceId: voiceId || undefined,
          speed,
        }),
      });

      const json = (await resp.json()) as {
        error?: string;
        clips?: Record<string, string[]>;
      };

      if (!resp.ok || json.error || !json.clips) {
        throw new Error(json.error || 'Voiceover generation failed.');
      }

      for (const item of batch) {
        const encodedChunks = json.clips[item.id] ?? [];
        if (encodedChunks.length === 0) continue;

        const decodedChunks: AudioBuffer[] = [];
        for (const b64 of encodedChunks) {
          const rawBuf = await decodeBase64ToAudioBuffer(ctx, b64);
          decodedChunks.push(trimAudioSilence(ctx, rawBuf));
        }

        result[item.id] =
          decodedChunks.length === 1
            ? decodedChunks[0]
            : await concatenateAudioBuffers(decodedChunks, 0.08);
      }

      completed += batch.length;
      opts.onProgress?.(completed, cleanItems.length);
    }

    unlimitedTtsCache.set(cacheKey, result);
    return result;
  } finally {
    void ctx.close().catch(() => {});
  }
}

export async function translateReflectionText(
  text: string,
  targetLanguage: NarrationLanguage
): Promise<string> {
  const resp = await fetch(apiUrl('/api/translate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, targetLanguage }),
  });
  const json = (await resp.json()) as {
    error?: string;
    translatedText?: string;
  };
  if (!resp.ok || json.error) {
    throw new Error(json.error || 'Translation failed.');
  }
  return json.translatedText || '';
}

const SCALE_FREQS: Record<AmbientScaleId, number[]> = {
  'warm-fifth': [73.42, 110.0, 146.83, 220.0],
  'hijaz-dusk': [73.42, 110.0, 155.56, 185.0],
  'nahawand-stillness': [73.42, 110.0, 130.81, 174.61],
};

export interface MultiTrackStartOptions {
  offsetSec: number;
  captureStream?: boolean;
  // Background layer
  backgroundEnabled: boolean;
  backgroundSource: 'ambient' | 'upload';
  ambientScale: AmbientScaleId;
  backgroundBuffer: AudioBuffer | null;
  backgroundVolume: number;
  // Reading / Foreground layer
  readingEnabled: boolean;
  readingVolume: number;
  scheduledClips: ScheduledAudioClip[];
}

/**
 * Coordinates simultaneous background audio (continuous ambient pad or uploaded
 * background track) and foreground reading clips (Arabic Qari recitation +
 * English/Urdu voiceovers) in one shared AudioContext for glitch-free live
 * preview and WebM video export muxing.
 */
export class MultiTrackAudioEngine {
  private ctx: AudioContext | null = null;
  private bgGain: GainNode | null = null;
  private fgGain: GainNode | null = null;
  private stopFns: Array<() => void> = [];
  private active = false;
  private ctxStartTime = 0;
  private playbackStartOffsetSec = 0;

  public start(opts: MultiTrackStartOptions): MediaStream | null {
    this.stop();

    const hasBg =
      opts.backgroundEnabled &&
      (opts.backgroundSource === 'ambient' || Boolean(opts.backgroundBuffer));
    const hasFg = opts.readingEnabled && opts.scheduledClips.length > 0;

    if (!hasBg && !hasFg) {
      return null;
    }

    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(1.0, ctx.currentTime);

    let capturedStream: MediaStream | null = null;
    const stopFns: Array<() => void> = [];

    if (opts.captureStream) {
      const dest = ctx.createMediaStreamDestination();
      masterGain.connect(dest);
      // Keep MediaStream audio packets flowing continuously during silent openings/gaps
      try {
        const keepaliveOsc = ctx.createOscillator();
        const keepaliveGain = ctx.createGain();
        keepaliveOsc.frequency.setValueAtTime(20, ctx.currentTime);
        keepaliveGain.gain.setValueAtTime(0.00001, ctx.currentTime);
        keepaliveOsc.connect(keepaliveGain);
        keepaliveGain.connect(masterGain);
        keepaliveOsc.start();
        stopFns.push(() => {
          try {
            keepaliveOsc.stop();
            keepaliveOsc.disconnect();
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore if unsupported
      }
      capturedStream = dest.stream;
    } else {
      masterGain.connect(ctx.destination);
    }

    const bgGain = ctx.createGain();
    const safeBgVol = Math.max(0.0001, Math.min(1, opts.backgroundVolume));
    bgGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    bgGain.gain.exponentialRampToValueAtTime(safeBgVol, ctx.currentTime + 0.6);
    bgGain.connect(masterGain);

    const fgGain = ctx.createGain();
    const safeFgVol = Math.max(0.0001, Math.min(1, opts.readingVolume));
    fgGain.gain.setValueAtTime(safeFgVol, ctx.currentTime);
    fgGain.connect(masterGain);

    // 1. Background Layer
    if (opts.backgroundEnabled) {
      if (opts.backgroundSource === 'upload' && opts.backgroundBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = opts.backgroundBuffer;
        src.loop = true;
        const loopOffset =
          opts.backgroundBuffer.duration > 0
            ? opts.offsetSec % opts.backgroundBuffer.duration
            : 0;
        src.connect(bgGain);
        src.start(0, loopOffset);
        stopFns.push(() => {
          try {
            src.stop();
            src.disconnect();
          } catch {
            // ignore
          }
        });
      } else if (opts.backgroundSource === 'ambient') {
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(520, ctx.currentTime);
        lowpass.Q.setValueAtTime(0.7, ctx.currentTime);

        // Scale down internal pad gain so slider 100% stays warm and gentle
        const padTrim = ctx.createGain();
        padTrim.gain.setValueAtTime(0.32, ctx.currentTime);
        lowpass.connect(padTrim);
        padTrim.connect(bgGain);

        const freqs = SCALE_FREQS[opts.ambientScale] ?? SCALE_FREQS['warm-fifth'];
        const types: OscillatorType[] = ['sine', 'sine', 'triangle', 'sine'];
        const gains = [0.42, 0.3, 0.14, 0.12];

        freqs.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = types[idx];
          osc.frequency.setValueAtTime(f, ctx.currentTime);
          osc.detune.setValueAtTime((idx - 1.5) * 3.5, ctx.currentTime);
          g.gain.setValueAtTime(gains[idx], ctx.currentTime);
          osc.connect(g);
          g.connect(lowpass);
          osc.start();
          stopFns.push(() => {
            try {
              osc.stop();
              osc.disconnect();
            } catch {
              // ignore
            }
          });
        });

        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.11, ctx.currentTime);
        lfoGain.gain.setValueAtTime(170, ctx.currentTime);
        lfo.connect(lfoGain);
        lfoGain.connect(lowpass.frequency);
        lfo.start();
        stopFns.push(() => {
          try {
            lfo.stop();
            lfo.disconnect();
          } catch {
            // ignore
          }
        });
      }
    }

    // 2. Foreground Scheduled Clips (Qari Recitation + Narration Voiceovers)
    if (opts.readingEnabled && opts.scheduledClips.length > 0) {
      for (const clip of opts.scheduledClips) {
        const clipEnd = clip.startSec + clip.buffer.duration;
        if (clipEnd <= opts.offsetSec) {
          continue;
        }
        const src = ctx.createBufferSource();
        src.buffer = clip.buffer;
        src.connect(fgGain);

        if (clip.startSec >= opts.offsetSec) {
          const delayFromNow = clip.startSec - opts.offsetSec;
          src.start(ctx.currentTime + delayFromNow, 0);
        } else {
          const innerOffset = opts.offsetSec - clip.startSec;
          src.start(0, innerOffset);
        }

        stopFns.push(() => {
          try {
            src.stop();
            src.disconnect();
          } catch {
            // ignore
          }
        });
      }
    }

    this.ctx = ctx;
    this.bgGain = bgGain;
    this.fgGain = fgGain;
    this.stopFns = stopFns;
    this.ctxStartTime = ctx.currentTime;
    this.playbackStartOffsetSec = opts.offsetSec;
    this.active = true;
    return capturedStream;
  }

  public isWaitingForAudioStart(): boolean {
    return this.active && this.ctx !== null && this.ctx.state === 'suspended';
  }

  public async ready(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
      if (this.ctx) {
        this.ctxStartTime = this.ctx.currentTime;
      }
    }
  }

  public getCurrentPlaybackSec(): number | null {
    if (!this.active || !this.ctx || this.ctx.state !== 'running') {
      return null;
    }
    return (
      this.playbackStartOffsetSec +
      Math.max(0, this.ctx.currentTime - this.ctxStartTime)
    );
  }

  public setVolumes(bgVolume: number, fgVolume: number): void {
    if (!this.ctx || !this.active) return;
    if (this.bgGain) {
      this.bgGain.gain.setTargetAtTime(
        Math.max(0.0001, Math.min(1, bgVolume)),
        this.ctx.currentTime,
        0.08
      );
    }
    if (this.fgGain) {
      this.fgGain.gain.setTargetAtTime(
        Math.max(0.0001, Math.min(1, fgVolume)),
        this.ctx.currentTime,
        0.08
      );
    }
  }

  public stop(): void {
    if (!this.active || !this.ctx) return;
    const ctx = this.ctx;
    const fns = [...this.stopFns];

    try {
      if (this.bgGain) {
        this.bgGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      }
      if (this.fgGain) {
        this.fgGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      }
      setTimeout(() => {
        fns.forEach((fn) => fn());
        void ctx.close().catch(() => {});
      }, 160);
    } catch {
      fns.forEach((fn) => fn());
      void ctx.close().catch(() => {});
    }

    this.active = false;
    this.ctx = null;
    this.bgGain = null;
    this.fgGain = null;
    this.stopFns = [];
  }
}

/**
 * Renders the complete dual-layer mix (background pad/track + all scheduled
 * recitation/voiceover clips) into a single sample-accurate stereo AudioBuffer
 * via OfflineAudioContext for 0ms-drift WebM export.
 */
export async function renderMixedAudioBuffer(opts: {
  totalDurationSec: number;
  backgroundEnabled: boolean;
  backgroundSource: 'ambient' | 'upload';
  ambientScale: AmbientScaleId;
  backgroundBuffer: AudioBuffer | null;
  backgroundVolume: number;
  readingEnabled: boolean;
  readingVolume: number;
  scheduledClips: ScheduledAudioClip[];
}): Promise<AudioBuffer | null> {
  const hasBg =
    opts.backgroundEnabled &&
    (opts.backgroundSource === 'ambient' || Boolean(opts.backgroundBuffer));
  const hasFg = opts.readingEnabled && opts.scheduledClips.length > 0;

  if (!hasBg && !hasFg) {
    return null;
  }

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as {
      webkitOfflineAudioContext: typeof OfflineAudioContext;
    }).webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const sampleRate = 48000;
  const totalSamples = Math.max(1, Math.ceil(opts.totalDurationSec * sampleRate));
  const ctx = new OfflineCtx(2, totalSamples, sampleRate);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(1.0, 0);
  masterGain.connect(ctx.destination);

  // 1. Background Layer
  if (opts.backgroundEnabled) {
    const bgGain = ctx.createGain();
    const safeBgVol = Math.max(0.0001, Math.min(1, opts.backgroundVolume));
    bgGain.gain.setValueAtTime(0.0001, 0);
    bgGain.gain.exponentialRampToValueAtTime(safeBgVol, Math.min(0.6, opts.totalDurationSec));
    bgGain.connect(masterGain);

    if (opts.backgroundSource === 'upload' && opts.backgroundBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = opts.backgroundBuffer;
      src.loop = true;
      src.connect(bgGain);
      src.start(0);
    } else if (opts.backgroundSource === 'ambient') {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(520, 0);
      lowpass.Q.setValueAtTime(0.7, 0);

      const padTrim = ctx.createGain();
      padTrim.gain.setValueAtTime(0.32, 0);
      lowpass.connect(padTrim);
      padTrim.connect(bgGain);

      const freqs = SCALE_FREQS[opts.ambientScale] ?? SCALE_FREQS['warm-fifth'];
      const types: OscillatorType[] = ['sine', 'sine', 'triangle', 'sine'];
      const gains = [0.42, 0.3, 0.14, 0.12];

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = types[idx];
        osc.frequency.setValueAtTime(f, 0);
        osc.detune.setValueAtTime((idx - 1.5) * 3.5, 0);
        g.gain.setValueAtTime(gains[idx], 0);
        osc.connect(g);
        g.connect(lowpass);
        osc.start(0);
      });

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.11, 0);
      lfoGain.gain.setValueAtTime(170, 0);
      lfo.connect(lfoGain);
      lfoGain.connect(lowpass.frequency);
      lfo.start(0);
    }
  }

  // 2. Foreground Scheduled Clips
  if (opts.readingEnabled && opts.scheduledClips.length > 0) {
    const fgGain = ctx.createGain();
    const safeFgVol = Math.max(0.0001, Math.min(1, opts.readingVolume));
    fgGain.gain.setValueAtTime(safeFgVol, 0);
    fgGain.connect(masterGain);

    for (const clip of opts.scheduledClips) {
      if (clip.startSec >= opts.totalDurationSec) continue;
      const src = ctx.createBufferSource();
      src.buffer = clip.buffer;
      src.connect(fgGain);
      src.start(Math.max(0, clip.startSec), 0);
    }
  }

  return ctx.startRendering();
}
