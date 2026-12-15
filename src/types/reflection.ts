export type AspectRatio = '16:9' | '9:16' | '1:1';

export type BackdropId =
  | 'twilight-dunes'
  | 'golden-dawn'
  | 'sanctuary-light'
  | 'obsidian-void'
  | 'custom-image';

export type VisualThemeId = 'nocturne-gold' | 'silver-mist' | 'warm-parchment';

export type PacingId = 'contemplative' | 'balanced' | 'brisk';

export type BackgroundAudioSource = 'ambient' | 'upload';

export type ArabicRecitationSource = 'qari' | 'upload' | 'none';

export type NarrationSource = 'ai-agent' | 'upload' | 'browser-tts' | 'none';

export type NarrationLanguage = 'en' | 'ur';

export type AiVoiceEngine = 'unlimited' | 'gemini';

export type UnlimitedAccent = 'en' | 'en-GB' | 'en-AU';

export type UnlimitedVoiceId =
  | 'ur-PK-AsadNeural'
  | 'ur-IN-SalmanNeural'
  | 'ur-PK-UzmaNeural'
  | 'ur-IN-GulNeural'
  | 'en-US-AndrewNeural'
  | 'en-US-ChristopherNeural'
  | 'en-GB-RyanNeural'
  | 'en-AU-WilliamMultilingualNeural'
  | 'en-US-AvaNeural'
  | 'en-US-JennyNeural'
  | 'en-GB-SoniaNeural';

export interface UnlimitedVoiceOption {
  id: UnlimitedVoiceId;
  name: string;
  tone: string;
}

export type GeminiVoiceName = 'Kore' | 'Charon' | 'Zephyr' | 'Puck' | 'Fenrir';

export type SpeechReadScope = 'ayah-and-reflection' | 'ayah-only' | 'reflection-only';

export type AmbientScaleId = 'warm-fifth' | 'hijaz-dusk' | 'nahawand-stillness';

export interface UploadedAudioTrack {
  name: string;
  sizeBytes: number;
  durationSec: number;
  buffer: AudioBuffer;
}

export interface CustomBackdropImage {
  name: string;
  objectUrl: string;
}

export interface QariReciter {
  id: string;
  name: string;
  style: string;
}

export interface VoiceAgentOption {
  id: GeminiVoiceName;
  name: string;
  tone: string;
}

export interface ScheduledAudioClip {
  id: string;
  startSec: number;
  buffer: AudioBuffer;
}

export interface ReflectionProject {
  id: string;
  title: string;
  surahRef: string;
  arabicText: string;
  translation: string;
  reflectionText: string;
  authorName: string;
  updatedAt: number;
}

export interface VideoSettings {
  aspectRatio: AspectRatio;
  backdrop: BackdropId;
  theme: VisualThemeId;
  pacing: PacingId;
  showGeometry: boolean;
  showParticles: boolean;
  // Layer A: Background Audio (independent of reading audio)
  backgroundAudioEnabled: boolean;
  backgroundAudioSource: BackgroundAudioSource;
  ambientScale: AmbientScaleId;
  backgroundVolume: number;
  // Layer B: Reading / Recitation Audio (independent of background audio)
  readingAudioEnabled: boolean;
  readingVolume: number;
  arabicRecitationSource: ArabicRecitationSource;
  selectedReciterId: string;
  narrationSource: NarrationSource;
  narrationLanguage: NarrationLanguage;
  aiVoiceEngine: AiVoiceEngine;
  unlimitedAccent: UnlimitedAccent;
  unlimitedEnglishVoiceId: UnlimitedVoiceId;
  unlimitedUrduVoiceId: UnlimitedVoiceId;
  unlimitedSpeed: number;
  narrationVoiceName: GeminiVoiceName;
  narrationStyle: string;
  // Browser TTS fallback options
  speechScope: SpeechReadScope;
  speechRate: number;
  speechArabicVoiceURI: string;
  speechEnglishVoiceURI: string;
  customBeatDurations: Record<number, number>;
}

export type SceneKind = 'prologue' | 'ayah' | 'reflection' | 'epilogue';

export interface SceneBeat {
  id: string;
  index: number;
  kind: SceneKind;
  label: string;
  arabic?: string;
  text: string;
  subtext?: string;
  startSec: number;
  durationSec: number;
  endSec: number;
  voiceStartOffsetSec?: number;
  voiceDurationSec?: number;
}

export interface ThemePalette {
  id: VisualThemeId;
  name: string;
  description: string;
  bgBase: string;
  scrimTop: string;
  scrimMiddle: string;
  scrimBottom: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentSoft: string;
  particleColor: string;
  geometryColor: string;
}

export interface BackdropMeta {
  id: Exclude<BackdropId, 'custom-image'>;
  name: string;
  subtitle: string;
  imageUrl: string | null;
  fallbackGradient: [string, string, string];
}
