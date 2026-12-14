import {
  PacingId,
  ReflectionProject,
  SceneBeat,
  VideoSettings,
} from '../types/reflection';

const PACING_CONFIG: Record<
  PacingId,
  { wordsPerSec: number; beatPaddingSec: number; prologueSec: number; ayahBaseSec: number; epilogueSec: number }
> = {
  contemplative: {
    wordsPerSec: 2.0,
    beatPaddingSec: 2.8,
    prologueSec: 4.5,
    ayahBaseSec: 6.5,
    epilogueSec: 4.5,
  },
  balanced: {
    wordsPerSec: 2.7,
    beatPaddingSec: 2.1,
    prologueSec: 3.6,
    ayahBaseSec: 5.2,
    epilogueSec: 3.8,
  },
  brisk: {
    wordsPerSec: 3.4,
    beatPaddingSec: 1.5,
    prologueSec: 2.8,
    ayahBaseSec: 4.2,
    epilogueSec: 3.0,
  },
};

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Segments a long reflection manuscript into balanced, cinematic scenes.
 * Preserves author paragraph breaks, and softly splits oversized paragraphs
 * at sentence boundaries so text never feels crowded on screen.
 */
export function segmentReflectionText(rawText: string): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const paragraphs = cleaned
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const beats: string[] = [];
  const maxWordsPerBeat = 38;

  for (const para of paragraphs) {
    if (countWords(para) <= maxWordsPerBeat) {
      beats.push(para);
      continue;
    }

    // Split along sentence boundaries while keeping punctuation
    const sentences = para
      .split(/(?<=[.!?؟۔;])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let currentChunk = '';
    for (const sentence of sentences) {
      const candidate = currentChunk ? `${currentChunk} ${sentence}` : sentence;
      if (countWords(candidate) > maxWordsPerBeat && currentChunk) {
        beats.push(currentChunk);
        currentChunk = sentence;
      } else {
        currentChunk = candidate;
      }
    }

    if (currentChunk) {
      // Fallback if a single sentence has no punctuation and is still huge
      if (countWords(currentChunk) > 48) {
        const words = currentChunk.split(/\s+/);
        for (let i = 0; i < words.length; i += 30) {
          beats.push(words.slice(i, i + 30).join(' '));
        }
      } else {
        beats.push(currentChunk);
      }
    }
  }

  return beats;
}

export interface AudioSceneTiming {
  durationSec: number;
  voiceStartOffsetSec?: number;
  voiceDurationSec?: number;
}

export function buildSceneTimeline(
  project: ReflectionProject,
  settings: VideoSettings,
  audioTimings: Record<string, AudioSceneTiming> = {}
): { scenes: SceneBeat[]; totalDurationSec: number } {
  const cfg = PACING_CONFIG[settings.pacing];
  const hasVoiceSync = Object.keys(audioTimings).length > 0;
  const rawScenes: Omit<SceneBeat, 'startSec' | 'endSec'>[] = [];
  let idx = 0;

  const resolveSceneTiming = (
    sceneIdx: number,
    sceneId: string,
    autoDuration: number
  ): {
    durationSec: number;
    voiceStartOffsetSec?: number;
    voiceDurationSec?: number;
  } => {
    const audioTiming = audioTimings[sceneId];
    const custom = settings.customBeatDurations[sceneIdx];

    if (typeof custom === 'number' && custom >= 1.2 && custom <= 120) {
      return {
        durationSec:
          Math.round(Math.max(custom, audioTiming?.durationSec || 0) * 100) /
          100,
        voiceStartOffsetSec: audioTiming?.voiceStartOffsetSec,
        voiceDurationSec: audioTiming?.voiceDurationSec,
      };
    }

    if (audioTiming && audioTiming.durationSec > 0) {
      return {
        durationSec: Math.max(
          1.2,
          Math.round(audioTiming.durationSec * 100) / 100
        ),
        voiceStartOffsetSec: audioTiming.voiceStartOffsetSec,
        voiceDurationSec: audioTiming.voiceDurationSec,
      };
    }

    return {
      durationSec: Math.round(autoDuration * 10) / 10,
    };
  };

  // 1. Prologue / Opening Reference (keep brisk when narration is synced so voice begins quickly)
  const surahText = project.surahRef.trim() || 'Qur’anic Reflection';
  const prologueAuto = hasVoiceSync ? Math.min(cfg.prologueSec, 2.2) : cfg.prologueSec;
  const prologueTiming = resolveSceneTiming(idx, 'scene-prologue', prologueAuto);
  rawScenes.push({
    id: `scene-prologue`,
    index: idx,
    kind: 'prologue',
    label: 'Opening Illumination',
    text: surahText,
    subtext: project.title.trim() || undefined,
    ...prologueTiming,
  });
  idx++;

  // 2. Ayah Scene (if Arabic or Translation present)
  const hasArabic = Boolean(project.arabicText.trim());
  const hasTranslation = Boolean(project.translation.trim());
  if (hasArabic || hasTranslation) {
    const transWords = countWords(project.translation);
    const autoAyahDur = Math.max(
      cfg.ayahBaseSec,
      3.5 + transWords / cfg.wordsPerSec + (hasArabic ? 1.8 : 0)
    );
    const ayahTiming = resolveSceneTiming(idx, 'scene-ayah', autoAyahDur);
    rawScenes.push({
      id: `scene-ayah`,
      index: idx,
      kind: 'ayah',
      label: 'The Ayah',
      arabic: project.arabicText.trim() || undefined,
      text: project.translation.trim() || project.surahRef.trim(),
      subtext: project.surahRef.trim() || undefined,
      ...ayahTiming,
    });
    idx++;
  }

  // 3. Reflection Beats
  const segments = segmentReflectionText(project.reflectionText);
  if (segments.length === 0) {
    const emptyTiming = resolveSceneTiming(idx, 'scene-reflection-empty', 6.0);
    rawScenes.push({
      id: `scene-reflection-empty`,
      index: idx,
      kind: 'reflection',
      label: 'Reflection 01',
      text: 'Paste your written reflection in the manuscript panel to animate it line by line.',
      subtext: surahText,
      ...emptyTiming,
    });
    idx++;
  } else {
    segments.forEach((seg, segIdx) => {
      const words = countWords(seg);
      const autoDur = Math.max(4.5, words / cfg.wordsPerSec + cfg.beatPaddingSec);
      const num = String(segIdx + 1).padStart(2, '0');
      const sceneId = `scene-reflection-${segIdx}`;
      const beatTiming = resolveSceneTiming(idx, sceneId, autoDur);
      rawScenes.push({
        id: sceneId,
        index: idx,
        kind: 'reflection',
        label: `Reflection ${num}`,
        text: seg,
        subtext: surahText,
        ...beatTiming,
      });
      idx++;
    });
  }

  // 4. Epilogue / Attribution
  const author = project.authorName.trim();
  const epilogueAuto = hasVoiceSync ? Math.min(cfg.epilogueSec, 2.8) : cfg.epilogueSec;
  const epilogueTiming = resolveSceneTiming(idx, 'scene-epilogue', epilogueAuto);
  rawScenes.push({
    id: `scene-epilogue`,
    index: idx,
    kind: 'epilogue',
    label: 'Closing Attribution',
    text: author ? `Written by ${author}` : 'Reflect upon His signs',
    subtext: surahText,
    ...epilogueTiming,
  });

  // Compute cumulative timestamps
  let cursor = 0;
  const scenes: SceneBeat[] = rawScenes.map((s) => {
    const startSec = cursor;
    const endSec = cursor + s.durationSec;
    cursor = endSec;
    return {
      ...s,
      startSec,
      endSec,
    };
  });

  return {
    scenes,
    totalDurationSec: Math.max(1, cursor),
  };
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
