import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Mic,
  Music,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  QARI_RECITERS,
  UNLIMITED_ENGLISH_VOICES,
  UNLIMITED_URDU_VOICES,
  VOICE_AGENTS,
} from '../data/presets';
import {
  fetchQuranAyahAndRecitation,
  generateBatchedNaturalVoiceovers,
  generateUnlimitedVoiceovers,
  TtsRateLimitError,
} from '../engine/multiTrackAudio';
import { formatTimecode } from '../engine/sceneBuilder';
import {
  AvailableVoices,
  cancelSyntheticSpeech,
  getCategorizedVoices,
} from '../engine/speechReciter';
import { decodeUploadedAudioFile } from '../engine/uploadedAudio';
import {
  AiVoiceEngine,
  AmbientScaleId,
  ArabicRecitationSource,
  BackgroundAudioSource,
  GeminiVoiceName,
  NarrationLanguage,
  NarrationSource,
  ReflectionProject,
  SceneBeat,
  SpeechReadScope,
  UnlimitedVoiceId,
  UploadedAudioTrack,
  VideoSettings,
} from '../types/reflection';

interface AudioPanelProps {
  project: ReflectionProject;
  settings: VideoSettings;
  scenes: SceneBeat[];
  backgroundUploadTrack: UploadedAudioTrack | null;
  arabicRecitationTrack: UploadedAudioTrack | null;
  voiceoverUploadTrack: UploadedAudioTrack | null;
  aiNarrationClips: Record<string, AudioBuffer>;
  onUpdateSettings: (patch: Partial<VideoSettings>) => void;
  onUpdateProject: (patch: Partial<ReflectionProject>) => void;
  onSetBackgroundUpload: (track: UploadedAudioTrack | null) => void;
  onSetArabicRecitationTrack: (track: UploadedAudioTrack | null) => void;
  onSetVoiceoverUpload: (track: UploadedAudioTrack | null) => void;
  onSetAiNarrationClips: (clips: Record<string, AudioBuffer>) => void;
}

const SCALE_OPTIONS: { id: AmbientScaleId; label: string }[] = [
  { id: 'warm-fifth', label: 'Warm Fifth' },
  { id: 'hijaz-dusk', label: 'Hijaz Dusk' },
  { id: 'nahawand-stillness', label: 'Nahawand' },
];

const SPEECH_SCOPES: { id: SpeechReadScope; label: string }[] = [
  { id: 'ayah-and-reflection', label: 'Ayah + Reflection' },
  { id: 'ayah-only', label: 'Ayah Only' },
  { id: 'reflection-only', label: 'Reflection Only' },
];

function parseSurahAyahFromRef(ref: string): {
  surah: number;
  from: number;
  to: number;
} {
  const match = ref.match(/(\d{1,3})\s*:\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?/);
  if (!match) return { surah: 94, from: 5, to: 6 };
  const surah = Math.max(1, Math.min(114, Number(match[1])));
  const from = Math.max(1, Number(match[2]));
  const to = match[3] ? Math.max(from, Number(match[3])) : from;
  return { surah, from, to: Math.min(from + 9, to) };
}

export const AudioPanel: React.FC<AudioPanelProps> = ({
  project,
  settings,
  scenes,
  backgroundUploadTrack,
  arabicRecitationTrack,
  voiceoverUploadTrack,
  aiNarrationClips,
  onUpdateSettings,
  onUpdateProject,
  onSetBackgroundUpload,
  onSetArabicRecitationTrack,
  onSetVoiceoverUpload,
  onSetAiNarrationClips,
}) => {
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const arabicFileRef = useRef<HTMLInputElement | null>(null);
  const voiceFileRef = useRef<HTMLInputElement | null>(null);

  const initialParsed = parseSurahAyahFromRef(project.surahRef);
  const [surahNum, setSurahNum] = useState(initialParsed.surah);
  const [ayahFrom, setAyahFrom] = useState(initialParsed.from);
  const [ayahTo, setAyahTo] = useState(initialParsed.to);
  const [applyFetchedVerseText, setApplyFetchedVerseText] = useState(true);

  const [fetchingQari, setFetchingQari] = useState(false);
  const [qariError, setQariError] = useState<string | null>(null);

  const [generatingAiVoice, setGeneratingAiVoice] = useState(false);
  const [aiVoiceProgress, setAiVoiceProgress] = useState<string | null>(null);
  const [aiVoiceError, setAiVoiceError] = useState<string | null>(null);
  const [geminiQuotaHit, setGeminiQuotaHit] = useState(false);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [voices, setVoices] = useState<AvailableVoices>(() =>
    getCategorizedVoices()
  );

  useEffect(() => {
    const refresh = () => setVoices(getCategorizedVoices());
    refresh();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refresh);
      return () => {
        window.speechSynthesis.removeEventListener('voiceschanged', refresh);
      };
    }
    return undefined;
  }, []);

  const handleDecodeAudio = async (
    file: File | undefined,
    onDone: (track: UploadedAudioTrack) => void
  ) => {
    if (!file) return;
    setUploadError(null);
    try {
      const decoded = await decodeUploadedAudioFile(file);
      onDone(decoded);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Could not decode audio file. Try MP3, WAV, M4A, or OGG.'
      );
    }
  };

  const handleFetchQari = async () => {
    setFetchingQari(true);
    setQariError(null);
    try {
      const res = await fetchQuranAyahAndRecitation({
        surah: surahNum,
        ayahFrom,
        ayahTo,
        reciterId: settings.selectedReciterId,
      });

      if (res.recitationBuffer) {
        const qariName =
          QARI_RECITERS.find((r) => r.id === settings.selectedReciterId)
            ?.name ?? 'Qari';
        onSetArabicRecitationTrack({
          name: `${qariName} (${res.surahRef})`,
          sizeBytes: 0,
          durationSec: res.recitationBuffer.duration,
          buffer: res.recitationBuffer,
        });
      }

      if (applyFetchedVerseText) {
        onUpdateProject({
          surahRef: res.surahRef,
          arabicText: res.arabicText,
          translation:
            settings.narrationLanguage === 'ur' && res.urduTranslation
              ? res.urduTranslation
              : res.englishTranslation,
        });
      }

      onUpdateSettings({
        readingAudioEnabled: true,
        arabicRecitationSource: 'qari',
      });
    } catch (err) {
      setQariError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch recitation audio.'
      );
    } finally {
      setFetchingQari(false);
    }
  };

  const handleGenerateAiVoiceover = async (forceEngine?: AiVoiceEngine) => {
    const engine = forceEngine ?? settings.aiVoiceEngine ?? 'unlimited';
    const targetScenes = scenes.filter(
      (s) =>
        (s.kind === 'ayah' && Boolean(s.text.trim())) ||
        s.kind === 'reflection' ||
        s.kind === 'epilogue'
    );

    if (targetScenes.length === 0) return;

    setGeneratingAiVoice(true);
    setAiVoiceError(null);
    setGeminiQuotaHit(false);
    setAiVoiceProgress(`Generating 0 / ${targetScenes.length} scenes...`);

    try {
      const onProgress = (completed: number, total: number) => {
        setAiVoiceProgress(`Generating ${completed} / ${total} scenes...`);
      };

      const unlimitedVoiceId =
        settings.narrationLanguage === 'ur'
          ? settings.unlimitedUrduVoiceId
          : settings.unlimitedEnglishVoiceId;

      const clips =
        engine === 'unlimited'
          ? await generateUnlimitedVoiceovers({
              items: targetScenes.map((s) => ({ id: s.id, text: s.text })),
              language: settings.narrationLanguage,
              voiceId: unlimitedVoiceId,
              accent: settings.unlimitedAccent,
              speed: settings.unlimitedSpeed,
              onProgress,
            })
          : await generateBatchedNaturalVoiceovers({
              items: targetScenes.map((s) => ({ id: s.id, text: s.text })),
              language: settings.narrationLanguage,
              voiceName: settings.narrationVoiceName,
              style: settings.narrationStyle,
              onProgress,
            });

      onSetAiNarrationClips(clips);
      onUpdateSettings({
        readingAudioEnabled: true,
        narrationSource: 'ai-agent',
        aiVoiceEngine: engine,
      });
      setAiVoiceProgress(null);
    } catch (err) {
      if (err instanceof TtsRateLimitError) {
        setGeminiQuotaHit(true);
        setAiVoiceError(
          'Gemini Studio Voice hit its free-tier limit. Switch to Unlimited Voice below to generate immediately with zero cooldown.'
        );
      } else {
        setAiVoiceError(
          err instanceof Error ? err.message : 'Voice generation failed.'
        );
      }
      setAiVoiceProgress(null);
    } finally {
      setGeneratingAiVoice(false);
    }
  };

  const handleComboPreset = (bg: boolean, reading: boolean) => {
    cancelSyntheticSpeech();
    onUpdateSettings({
      backgroundAudioEnabled: bg,
      readingAudioEnabled: reading,
    });
  };

  const aiClipCount = Object.keys(aiNarrationClips).length;

  return (
    <div className="space-y-6">
      {/* Quick Audio Layer Combination Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-300">
            Active Audio Layers
          </span>
          <span className="text-[11px] text-zinc-500">
            Background stays on during reading
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#09090C] border border-white/10 rounded-lg">
          {[
            { label: 'Both Layers', bg: true, rd: true },
            { label: 'Background Only', bg: true, rd: false },
            { label: 'Reading Only', bg: false, rd: true },
            { label: 'Silent (None)', bg: false, rd: false },
          ].map((preset) => {
            const active =
              settings.backgroundAudioEnabled === preset.bg &&
              settings.readingAudioEnabled === preset.rd;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleComboPreset(preset.bg, preset.rd)}
                className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/12 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* LAYER A: Background Audio */}
      <div className="space-y-3.5 pt-4 border-t border-white/8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Music className="w-3.5 h-3.5 text-[#D4AF37]" />
            <h3 className="text-xs font-semibold text-zinc-200">
              1. Background Audio (Continuous)
            </h3>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.backgroundAudioEnabled}
            onClick={() =>
              onUpdateSettings({
                backgroundAudioEnabled: !settings.backgroundAudioEnabled,
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              settings.backgroundAudioEnabled ? 'bg-[#D4AF37]' : 'bg-white/15'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-[#09090B] transition-transform mt-0.5 ${
                settings.backgroundAudioEnabled
                  ? 'translate-x-4.5'
                  : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        {settings.backgroundAudioEnabled && (
          <div className="space-y-3 pl-1">
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#09090C] border border-white/10 rounded-lg">
              {(
                [
                  { id: 'ambient', label: 'Ambient Pad' },
                  { id: 'upload', label: 'Upload from Device' },
                ] as { id: BackgroundAudioSource; label: string }[]
              ).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ backgroundAudioSource: src.id })
                  }
                  className={`py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.backgroundAudioSource === src.id
                      ? 'bg-white/12 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>

            {settings.backgroundAudioSource === 'ambient' ? (
              <div className="grid grid-cols-3 gap-2">
                {SCALE_OPTIONS.map((opt) => {
                  const active = settings.ambientScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ambientScale: opt.id })
                      }
                      className={`py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#D4AF37] bg-white/[0.06] text-zinc-100'
                          : 'border-white/10 bg-[#09090C] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div>
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                  onChange={(e) => {
                    void handleDecodeAudio(e.target.files?.[0], (t) =>
                      onSetBackgroundUpload(t)
                    );
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                {!backgroundUploadTrack ? (
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="w-full py-3.5 px-4 rounded-lg border border-dashed border-white/20 hover:border-[#D4AF37]/60 bg-[#09090C] text-xs text-zinc-300 flex items-center justify-center gap-2 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Choose Background Audio from Phone / Device</span>
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#09090C] border border-[#D4AF37]/40">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-100 truncate">
                        {backgroundUploadTrack.name}
                      </div>
                      <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
                        {formatTimecode(backgroundUploadTrack.durationSec)} · Loops smoothly
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSetBackgroundUpload(null)}
                      aria-label="Remove background audio"
                      className="p-1.5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Background Volume</span>
                <span className="font-mono tabular-nums text-zinc-300">
                  {Math.round(settings.backgroundVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={settings.backgroundVolume}
                onChange={(e) =>
                  onUpdateSettings({
                    backgroundVolume: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#D4AF37] cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>

      {/* LAYER B: Reading & Recitation Voices */}
      <div className="space-y-4 pt-4 border-t border-white/8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mic className="w-3.5 h-3.5 text-[#D4AF37]" />
            <h3 className="text-xs font-semibold text-zinc-200">
              2. Reading &amp; Recitation Voices
            </h3>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.readingAudioEnabled}
            onClick={() =>
              onUpdateSettings({
                readingAudioEnabled: !settings.readingAudioEnabled,
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              settings.readingAudioEnabled ? 'bg-[#D4AF37]' : 'bg-white/15'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-[#09090B] transition-transform mt-0.5 ${
                settings.readingAudioEnabled
                  ? 'translate-x-4.5'
                  : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        {settings.readingAudioEnabled && (
          <div className="space-y-5 pl-1">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Reading &amp; Recitation Volume</span>
                <span className="font-mono tabular-nums text-zinc-300">
                  {Math.round(settings.readingVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={settings.readingVolume}
                onChange={(e) =>
                  onUpdateSettings({
                    readingVolume: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-[#D4AF37] cursor-pointer"
              />
            </label>

            {/* Sub-part A: Arabic Qur'an Recitation */}
            <div className="space-y-3 p-3.5 rounded-lg bg-[#09090C] border border-white/8">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">
                  A. Arabic Qur’an Recitation
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-[#121217] rounded-md">
                {(
                  [
                    { id: 'qari', label: 'Famous Qaris' },
                    { id: 'upload', label: 'Device File' },
                    { id: 'none', label: 'Off' },
                  ] as { id: ArabicRecitationSource; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ arabicRecitationSource: opt.id })
                    }
                    className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      settings.arabicRecitationSource === opt.id
                        ? 'bg-white/12 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {settings.arabicRecitationSource === 'qari' && (
                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-400">
                      Select Reciter
                    </span>
                    <select
                      value={settings.selectedReciterId}
                      onChange={(e) =>
                        onUpdateSettings({ selectedReciterId: e.target.value })
                      }
                      className="w-full px-3 py-2 text-xs bg-[#111116] border border-white/10 rounded-lg text-zinc-100 focus:outline-none focus:border-[#D4AF37]/60"
                    >
                      {QARI_RECITERS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · {r.style}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-zinc-400">Surah</span>
                      <input
                        type="number"
                        min={1}
                        max={114}
                        value={surahNum}
                        onChange={(e) =>
                          setSurahNum(
                            Math.max(1, Math.min(114, Number(e.target.value) || 1))
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#111116] border border-white/10 rounded-md text-zinc-100"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-zinc-400">From Ayah</span>
                      <input
                        type="number"
                        min={1}
                        max={286}
                        value={ayahFrom}
                        onChange={(e) => {
                          const v = Math.max(1, Number(e.target.value) || 1);
                          setAyahFrom(v);
                          if (ayahTo < v) setAyahTo(v);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#111116] border border-white/10 rounded-md text-zinc-100"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-zinc-400">To Ayah</span>
                      <input
                        type="number"
                        min={ayahFrom}
                        max={ayahFrom + 9}
                        value={ayahTo}
                        onChange={(e) =>
                          setAyahTo(
                            Math.max(
                              ayahFrom,
                              Math.min(ayahFrom + 9, Number(e.target.value) || ayahFrom)
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#111116] border border-white/10 rounded-md text-zinc-100"
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyFetchedVerseText}
                      onChange={(e) => setApplyFetchedVerseText(e.target.checked)}
                      className="accent-[#D4AF37]"
                    />
                    <span>Also fill Arabic verse &amp; translation in Manuscript</span>
                  </label>

                  <button
                    type="button"
                    disabled={fetchingQari}
                    onClick={() => void handleFetchQari()}
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C65C] transition-colors disabled:opacity-50"
                  >
                    {fetchingQari ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Downloading Recitation...</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Fetch Recitation Audio</span>
                      </>
                    )}
                  </button>

                  {qariError && (
                    <p className="text-xs text-rose-300">{qariError}</p>
                  )}
                </div>
              )}

              {settings.arabicRecitationSource === 'upload' && (
                <div>
                  <input
                    ref={arabicFileRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                    onChange={(e) => {
                      void handleDecodeAudio(e.target.files?.[0], (t) =>
                        onSetArabicRecitationTrack(t)
                      );
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => arabicFileRef.current?.click()}
                    className="w-full py-2.5 px-3 rounded-lg border border-dashed border-white/20 hover:border-[#D4AF37]/60 text-xs text-zinc-300 flex items-center justify-center gap-2 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Upload Arabic Recitation from Phone / Device</span>
                  </button>
                </div>
              )}

              {settings.arabicRecitationSource !== 'none' &&
                arabicRecitationTrack && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8 text-xs">
                    <div className="flex items-center gap-2 min-w-0 text-zinc-200">
                      <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                      <span className="truncate">{arabicRecitationTrack.name}</span>
                      <span className="text-zinc-500 font-mono tabular-nums shrink-0">
                        ({formatTimecode(arabicRecitationTrack.durationSec)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSetArabicRecitationTrack(null)}
                      className="text-zinc-500 hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
            </div>

            {/* Sub-part B: Natural English & Urdu Voiceover */}
            <div className="space-y-3 p-3.5 rounded-lg bg-[#09090C] border border-white/8">
              <span className="block text-xs font-semibold text-zinc-200">
                B. Translation &amp; Reflection Voiceover
              </span>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#121217] rounded-md">
                {(
                  [
                    { id: 'ai-agent', label: 'AI Voice Agent' },
                    { id: 'upload', label: 'Device File' },
                    { id: 'browser-tts', label: 'Quick TTS' },
                    { id: 'none', label: 'Off' },
                  ] as { id: NarrationSource; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      cancelSyntheticSpeech();
                      onUpdateSettings({ narrationSource: opt.id });
                    }}
                    className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      settings.narrationSource === opt.id
                        ? 'bg-white/12 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {settings.narrationSource === 'ai-agent' && (
                <div className="space-y-3 min-w-0">
                  {/* Voice Engine Selector */}
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] text-zinc-400">
                        Voice Engine
                      </span>
                      <span className="text-[10px] text-[#D4AF37]">
                        {settings.aiVoiceEngine === 'unlimited'
                          ? 'Zero cooldown · Male & Female'
                          : 'Gemini AI Studio'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#111116] border border-white/10 rounded-md">
                      {(
                        [
                          { id: 'unlimited', label: 'Unlimited Neural' },
                          { id: 'gemini', label: 'Gemini Studio' },
                        ] as { id: AiVoiceEngine; label: string }[]
                      ).map((eng) => (
                        <button
                          key={eng.id}
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ aiVoiceEngine: eng.id });
                            setAiVoiceError(null);
                            setGeminiQuotaHit(false);
                          }}
                          className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                            settings.aiVoiceEngine === eng.id
                              ? 'bg-white/12 text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {eng.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Language Selection */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <span className="block text-[11px] text-zinc-400 mb-1">
                        Language
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-[#111116] border border-white/10 rounded-md">
                        {(
                          [
                            { id: 'en', label: 'English' },
                            { id: 'ur', label: 'Urdu (اردو)' },
                          ] as { id: NarrationLanguage; label: string }[]
                        ).map((lang) => (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({ narrationLanguage: lang.id })
                            }
                            className={`py-1 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                              settings.narrationLanguage === lang.id
                                ? 'bg-white/12 text-zinc-100'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {lang.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {settings.aiVoiceEngine === 'unlimited' ? (
                      <label className="block min-w-0">
                        <span className="block text-[11px] text-zinc-400 mb-1">
                          Speaking Voice (Male / Female)
                        </span>
                        <select
                          value={
                            settings.narrationLanguage === 'ur'
                              ? settings.unlimitedUrduVoiceId
                              : settings.unlimitedEnglishVoiceId
                          }
                          onChange={(e) => {
                            const nextId = e.target.value as UnlimitedVoiceId;
                            if (settings.narrationLanguage === 'ur') {
                              onUpdateSettings({ unlimitedUrduVoiceId: nextId });
                            } else {
                              onUpdateSettings({ unlimitedEnglishVoiceId: nextId });
                            }
                          }}
                          className="w-full max-w-full px-2.5 py-1.5 text-xs bg-[#111116] border border-white/10 rounded-md text-zinc-100 truncate"
                        >
                          {(settings.narrationLanguage === 'ur'
                            ? UNLIMITED_URDU_VOICES
                            : UNLIMITED_ENGLISH_VOICES
                          ).map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} · {v.tone}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label className="block min-w-0">
                        <span className="block text-[11px] text-zinc-400 mb-1">
                          Speaking Agent
                        </span>
                        <select
                          value={settings.narrationVoiceName}
                          onChange={(e) =>
                            onUpdateSettings({
                              narrationVoiceName: e.target.value as GeminiVoiceName,
                            })
                          }
                          className="w-full max-w-full px-2.5 py-1.5 text-xs bg-[#111116] border border-white/10 rounded-md text-zinc-100 truncate"
                        >
                          {VOICE_AGENTS.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} · {v.tone}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  {settings.aiVoiceEngine === 'unlimited' ? (
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">Speaking Pace</span>
                        <span className="font-mono tabular-nums text-zinc-300">
                          {settings.unlimitedSpeed.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.75}
                        max={1.15}
                        step={0.05}
                        value={settings.unlimitedSpeed}
                        onChange={(e) =>
                          onUpdateSettings({
                            unlimitedSpeed: parseFloat(e.target.value),
                          })
                        }
                        className="w-full accent-[#D4AF37] cursor-pointer"
                      />
                    </label>
                  ) : (
                    <label className="block space-y-1">
                      <span className="text-[11px] text-zinc-400">
                        Delivery Tone (Optional)
                      </span>
                      <input
                        type="text"
                        value={settings.narrationStyle}
                        onChange={(e) =>
                          onUpdateSettings({ narrationStyle: e.target.value })
                        }
                        placeholder={
                          settings.narrationLanguage === 'ur'
                            ? 'e.g. Warm, soulful, unhurried Urdu narration'
                            : 'e.g. Calm, contemplative documentary tone'
                        }
                        className="w-full px-3 py-1.5 text-xs bg-[#111116] border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-600"
                      />
                    </label>
                  )}

                  <button
                    type="button"
                    disabled={generatingAiVoice}
                    onClick={() => void handleGenerateAiVoiceover()}
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#D4AF37] hover:bg-[#DFBE4B] text-xs font-semibold text-[#09090B] transition-colors disabled:opacity-60"
                  >
                    {generatingAiVoice ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span className="truncate">
                          {aiVoiceProgress || 'Generating Voiceover...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Generate{' '}
                          {settings.narrationLanguage === 'ur' ? 'Urdu' : 'English'}{' '}
                          Voiceover
                        </span>
                      </>
                    )}
                  </button>

                  {aiClipCount > 0 && !generatingAiVoice && (
                    <div className="flex items-center justify-between text-xs text-zinc-300 pt-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                        <span className="truncate">
                          {aiClipCount} scene voiceovers ready &amp; synced
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSetAiNarrationClips({})}
                        className="text-zinc-500 hover:text-rose-400 shrink-0 ml-2"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  {aiVoiceError && (
                    <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 leading-relaxed break-words space-y-2.5">
                      <p>{aiVoiceError}</p>
                      {geminiQuotaHit && (
                        <button
                          type="button"
                          disabled={generatingAiVoice}
                          onClick={() => {
                            onUpdateSettings({ aiVoiceEngine: 'unlimited' });
                            setGeminiQuotaHit(false);
                            setAiVoiceError(null);
                            void handleGenerateAiVoiceover('unlimited');
                          }}
                          className="w-full py-1.5 px-3 rounded-md bg-[#D4AF37] hover:bg-[#DFBE4B] text-[11px] font-semibold text-[#09090B] transition-colors"
                        >
                          Switch to Unlimited Voice &amp; Generate Now
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {settings.narrationSource === 'upload' && (
                <div className="space-y-2.5">
                  <input
                    ref={voiceFileRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                    onChange={(e) => {
                      void handleDecodeAudio(e.target.files?.[0], (t) =>
                        onSetVoiceoverUpload(t)
                      );
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  {!voiceoverUploadTrack ? (
                    <button
                      type="button"
                      onClick={() => voiceFileRef.current?.click()}
                      className="w-full py-2.5 px-3 rounded-lg border border-dashed border-white/20 hover:border-[#D4AF37]/60 text-xs text-zinc-300 flex items-center justify-center gap-2 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Upload Reflection Voiceover from Phone / Device</span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-200 pt-1">
                      <span className="truncate">{voiceoverUploadTrack.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-zinc-500 font-mono tabular-nums">
                          {formatTimecode(voiceoverUploadTrack.durationSec)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSetVoiceoverUpload(null)}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {settings.narrationSource === 'browser-tts' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#111116] rounded-md">
                    {SPEECH_SCOPES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onUpdateSettings({ speechScope: s.id })}
                        className={`py-1 px-1.5 rounded text-[11px] font-medium transition-colors ${
                          settings.speechScope === s.id
                            ? 'bg-white/12 text-zinc-100'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={
                        settings.speechEnglishVoiceURI ||
                        voices.english[0]?.voiceURI ||
                        ''
                      }
                      onChange={(e) =>
                        onUpdateSettings({ speechEnglishVoiceURI: e.target.value })
                      }
                      className="w-full px-2 py-1.5 text-[11px] bg-[#111116] border border-white/10 rounded text-zinc-200"
                    >
                      {voices.english.length > 0 ? (
                        voices.english.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name}
                          </option>
                        ))
                      ) : (
                        <option value="">System Default Voice</option>
                      )}
                    </select>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span>Speed</span>
                      <input
                        type="range"
                        min={0.7}
                        max={1.2}
                        step={0.05}
                        value={settings.speechRate}
                        onChange={(e) =>
                          onUpdateSettings({
                            speechRate: parseFloat(e.target.value),
                          })
                        }
                        className="flex-1 accent-[#D4AF37]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
          {uploadError}
        </div>
      )}
    </div>
  );
};
