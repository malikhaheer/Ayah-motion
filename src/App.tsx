import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { AtmospherePanel } from './components/AtmospherePanel';
import { AudioPanel } from './components/AudioPanel';
import { ExportModal } from './components/ExportModal';
import { LibraryModal } from './components/LibraryModal';
import { ManuscriptEditor } from './components/ManuscriptEditor';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ScenesPanel } from './components/ScenesPanel';
import { VideoStage } from './components/VideoStage';
import { DEFAULT_VIDEO_SETTINGS, SAMPLE_REFLECTIONS } from './data/presets';
import {
  AudioSceneTiming,
  buildSceneTimeline,
  formatTimecode,
} from './engine/sceneBuilder';
import {
  AspectRatio,
  CustomBackdropImage,
  ReflectionProject,
  ScheduledAudioClip,
  UploadedAudioTrack,
  VideoSettings,
} from './types/reflection';

const STORAGE_ACTIVE_KEY = 'ayah_motion_active_project_v1';
const STORAGE_LIBRARY_KEY = 'ayah_motion_library_v1';
const STORAGE_SETTINGS_KEY = 'ayah_motion_settings_v3';
const LEGACY_SETTINGS_KEY_V2 = 'ayah_motion_settings_v2';

type StudioTab = 'manuscript' | 'atmosphere' | 'audio' | 'scenes';

function loadInitialProject(): ReflectionProject {
  try {
    const raw = localStorage.getItem(STORAGE_ACTIVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ReflectionProject;
      if (parsed && typeof parsed.reflectionText === 'string') {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...SAMPLE_REFLECTIONS[0] };
}

function loadInitialLibrary(): ReflectionProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ReflectionProject[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function loadInitialSettings(): VideoSettings {
  try {
    const rawV3 = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<VideoSettings>;
      return {
        ...DEFAULT_VIDEO_SETTINGS,
        ...parsed,
        // Reset custom-image backdrop if no objectUrl exists after reload
        backdrop:
          parsed.backdrop === 'custom-image'
            ? DEFAULT_VIDEO_SETTINGS.backdrop
            : parsed.backdrop ?? DEFAULT_VIDEO_SETTINGS.backdrop,
      };
    }

    const rawV2 = localStorage.getItem(LEGACY_SETTINGS_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<VideoSettings>;
      return {
        ...DEFAULT_VIDEO_SETTINGS,
        ...parsed,
        // Migrate existing users off quota-limited Gemini onto Unlimited Neural Voices
        aiVoiceEngine: 'unlimited',
        backdrop:
          parsed.backdrop === 'custom-image'
            ? DEFAULT_VIDEO_SETTINGS.backdrop
            : parsed.backdrop ?? DEFAULT_VIDEO_SETTINGS.backdrop,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_VIDEO_SETTINGS };
}

export default function App() {
  const [project, setProject] = useState<ReflectionProject>(loadInitialProject);
  const [library, setLibrary] = useState<ReflectionProject[]>(loadInitialLibrary);
  const [settings, setSettings] = useState<VideoSettings>(loadInitialSettings);
  const [activeTab, setActiveTab] = useState<StudioTab>('manuscript');

  // Device media & generated audio state
  const [customImage, setCustomImage] = useState<CustomBackdropImage | null>(
    null
  );
  const [backgroundUploadTrack, setBackgroundUploadTrack] =
    useState<UploadedAudioTrack | null>(null);
  const [arabicRecitationTrack, setArabicRecitationTrack] =
    useState<UploadedAudioTrack | null>(null);
  const [voiceoverUploadTrack, setVoiceoverUploadTrack] =
    useState<UploadedAudioTrack | null>(null);
  const [aiNarrationClips, setAiNarrationClips] = useState<
    Record<string, AudioBuffer>
  >({});

  const [lastEnabledLayers, setLastEnabledLayers] = useState<{
    bg: boolean;
    reading: boolean;
  }>({ bg: true, reading: true });

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);

  // Compute exact audio-driven scene timings so each scene ends right as its voiceover finishes
  const audioTimings = useMemo(() => {
    const timings: Record<string, AudioSceneTiming> = {};
    if (!settings.readingAudioEnabled) return timings;

    const LEAD_IN_SEC = 0.14;
    const TAIL_BREATH_SEC = 0.22;

    const hasArabicClip =
      settings.arabicRecitationSource !== 'none' &&
      Boolean(arabicRecitationTrack);
    const ayahVoiceClip =
      settings.narrationSource === 'ai-agent'
        ? aiNarrationClips['scene-ayah']
        : undefined;

    if (hasArabicClip || ayahVoiceClip) {
      let cursor = LEAD_IN_SEC;
      let voiceOffset = LEAD_IN_SEC;
      let voiceDur = 0;

      if (hasArabicClip && arabicRecitationTrack) {
        cursor += arabicRecitationTrack.durationSec;
        voiceDur = arabicRecitationTrack.durationSec;
        if (ayahVoiceClip) {
          cursor += 0.25;
        }
      }

      if (ayahVoiceClip) {
        voiceOffset = cursor;
        voiceDur = ayahVoiceClip.duration;
        cursor += ayahVoiceClip.duration;
      }

      timings['scene-ayah'] = {
        durationSec: cursor + TAIL_BREATH_SEC,
        voiceStartOffsetSec: voiceOffset,
        voiceDurationSec: voiceDur,
      };
    }

    if (settings.narrationSource === 'ai-agent') {
      for (const [sceneId, buf] of Object.entries(aiNarrationClips)) {
        if (sceneId === 'scene-ayah') continue;
        timings[sceneId] = {
          durationSec: LEAD_IN_SEC + buf.duration + TAIL_BREATH_SEC,
          voiceStartOffsetSec: LEAD_IN_SEC,
          voiceDurationSec: buf.duration,
        };
      }
    }

    return timings;
  }, [
    settings.readingAudioEnabled,
    settings.arabicRecitationSource,
    settings.narrationSource,
    arabicRecitationTrack,
    aiNarrationClips,
  ]);

  const { scenes, totalDurationSec } = useMemo(
    () => buildSceneTimeline(project, settings, audioTimings),
    [project, settings, audioTimings]
  );

  // Schedule foreground audio clips at exact matching scene timestamps
  const scheduledClips = useMemo<ScheduledAudioClip[]>(() => {
    if (!settings.readingAudioEnabled) return [];
    const clips: ScheduledAudioClip[] = [];

    const ayahScene = scenes.find((s) => s.id === 'scene-ayah');
    let ayahCursor = ayahScene ? ayahScene.startSec + 0.14 : 0.14;

    if (
      settings.arabicRecitationSource !== 'none' &&
      arabicRecitationTrack &&
      ayahScene
    ) {
      clips.push({
        id: 'arabic-recitation',
        startSec: ayahCursor,
        buffer: arabicRecitationTrack.buffer,
      });
      ayahCursor += arabicRecitationTrack.durationSec + 0.25;
    }

    if (settings.narrationSource === 'ai-agent') {
      if (ayahScene && aiNarrationClips['scene-ayah']) {
        clips.push({
          id: 'ai-scene-ayah',
          startSec: ayahCursor,
          buffer: aiNarrationClips['scene-ayah'],
        });
      }
      for (const s of scenes) {
        if (s.id === 'scene-ayah') continue;
        const buf = aiNarrationClips[s.id];
        if (buf) {
          clips.push({
            id: `ai-${s.id}`,
            startSec: s.startSec + (s.voiceStartOffsetSec ?? 0.14),
            buffer: buf,
          });
        }
      }
    } else if (settings.narrationSource === 'upload' && voiceoverUploadTrack) {
      const startAt =
        arabicRecitationTrack && ayahScene
          ? ayahCursor
          : ayahScene?.startSec ?? scenes[0]?.startSec ?? 0;
      clips.push({
        id: 'uploaded-voiceover',
        startSec: startAt,
        buffer: voiceoverUploadTrack.buffer,
      });
    }

    return clips;
  }, [
    settings.readingAudioEnabled,
    settings.arabicRecitationSource,
    settings.narrationSource,
    scenes,
    arabicRecitationTrack,
    aiNarrationClips,
    voiceoverUploadTrack,
  ]);

  // Persist active project, library, and settings
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_KEY, JSON.stringify(project));
    } catch {
      // ignore
    }
  }, [project]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIBRARY_KEY, JSON.stringify(library));
    } catch {
      // ignore
    }
  }, [library]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    if (settings.backgroundAudioEnabled || settings.readingAudioEnabled) {
      setLastEnabledLayers({
        bg: settings.backgroundAudioEnabled,
        reading: settings.readingAudioEnabled,
      });
    }
  }, [settings.backgroundAudioEnabled, settings.readingAudioEnabled]);

  // Revoke object URL on unmount or image replacement
  useEffect(() => {
    return () => {
      if (customImage?.objectUrl) {
        URL.revokeObjectURL(customImage.objectUrl);
      }
    };
  }, [customImage]);

  useEffect(() => {
    if (currentTimeSec > totalDurationSec) {
      setCurrentTimeSec(0);
      setIsPlaying(false);
    }
  }, [totalDurationSec, currentTimeSec]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (libraryOpen || exportOpen) return;
      e.preventDefault();
      setIsPlaying((prev) => {
        if (!prev && currentTimeSec >= totalDurationSec - 0.05) {
          setCurrentTimeSec(0);
        }
        return !prev;
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [libraryOpen, exportOpen, currentTimeSec, totalDurationSec]);

  const handleProjectChange = useCallback(
    (patch: Partial<ReflectionProject>) => {
      setProject((prev) => ({
        ...prev,
        ...patch,
        updatedAt: Date.now(),
      }));
    },
    []
  );

  const handleClearForPaste = useCallback(() => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setAiNarrationClips({});
    setProject({
      id: `custom-${Date.now()}`,
      title: '',
      surahRef: '',
      arabicText: '',
      translation: '',
      reflectionText: '',
      authorName: '',
      updatedAt: Date.now(),
    });
    setSettings((prev) => ({ ...prev, customBeatDurations: {} }));
  }, []);

  const handleSaveToLibrary = useCallback(() => {
    const customId = project.id.startsWith('sample-')
      ? `custom-${Date.now()}`
      : project.id;
    const entry: ReflectionProject = {
      ...project,
      id: customId,
      updatedAt: Date.now(),
    };
    setProject(entry);
    setLibrary((prev) => {
      const exists = prev.some((p) => p.id === entry.id);
      if (exists) {
        return prev.map((p) => (p.id === entry.id ? entry : p));
      }
      return [entry, ...prev];
    });
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1800);
  }, [project]);

  const handleSelectProject = useCallback((selected: ReflectionProject) => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setAiNarrationClips({});
    setProject({ ...selected });
    setSettings((prev) => ({ ...prev, customBeatDurations: {} }));
  }, []);

  const handleDeleteSaved = useCallback((id: string) => {
    setLibrary((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<VideoSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUploadCustomImage = useCallback((file: File) => {
    const objectUrl = URL.createObjectURL(file);
    setCustomImage({ name: file.name, objectUrl });
    setSettings((prev) => ({ ...prev, backdrop: 'custom-image' }));
  }, []);

  const handleRemoveCustomImage = useCallback(() => {
    setCustomImage(null);
    setSettings((prev) => ({
      ...prev,
      backdrop:
        prev.backdrop === 'custom-image' ? 'twilight-dunes' : prev.backdrop,
    }));
  }, []);

  const handleAspectRatioChange = useCallback((ratio: AspectRatio) => {
    setSettings((prev) => ({ ...prev, aspectRatio: ratio }));
  }, []);

  const handleToggleMasterAudio = useCallback(() => {
    setSettings((prev) => {
      const anyOn = prev.backgroundAudioEnabled || prev.readingAudioEnabled;
      if (anyOn) {
        return {
          ...prev,
          backgroundAudioEnabled: false,
          readingAudioEnabled: false,
        };
      }
      return {
        ...prev,
        backgroundAudioEnabled: lastEnabledLayers.bg,
        readingAudioEnabled: lastEnabledLayers.reading,
      };
    });
  }, [lastEnabledLayers]);

  const handleBackdropReady = useCallback((img: HTMLImageElement | null) => {
    backdropImgRef.current = img;
  }, []);

  const handleSeekToScene = useCallback((startSec: number) => {
    setCurrentTimeSec(startSec + 0.05);
    setIsPlaying(true);
  }, []);

  const handleAdjustSceneDuration = useCallback(
    (sceneIndex: number, deltaSec: number) => {
      const target = scenes.find((s) => s.index === sceneIndex);
      if (!target) return;
      const nextDur = Math.max(
        1.2,
        Math.min(120, Math.round((target.durationSec + deltaSec) * 10) / 10)
      );
      setSettings((prev) => ({
        ...prev,
        customBeatDurations: {
          ...prev.customBeatDurations,
          [sceneIndex]: nextDur,
        },
      }));
    },
    [scenes]
  );

  const handleResetDurations = useCallback(() => {
    setSettings((prev) => ({ ...prev, customBeatDurations: {} }));
  }, []);

  const handleOpenExport = () => {
    setIsPlaying(false);
    setExportOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F4F4F5] flex flex-col overflow-x-hidden pb-[env(safe-area-inset-bottom)]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-white/8 bg-[#08080A]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-4 md:gap-8">
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('manuscript');
            }}
            style={{ fontFamily: 'var(--font-serif)' }}
            className="text-xl sm:text-2xl font-medium tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
          >
            Ayah Motion
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
            <button
              type="button"
              onClick={() => setActiveTab('manuscript')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'manuscript'
                  ? 'text-zinc-100 underline underline-offset-8 decoration-[#D4AF37]'
                  : ''
              }`}
            >
              Manuscript
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('atmosphere')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'atmosphere'
                  ? 'text-zinc-100 underline underline-offset-8 decoration-[#D4AF37]'
                  : ''
              }`}
            >
              Atmosphere
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audio')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'audio'
                  ? 'text-zinc-100 underline underline-offset-8 decoration-[#D4AF37]'
                  : ''
              }`}
            >
              Audio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('scenes')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'scenes'
                  ? 'text-zinc-100 underline underline-offset-8 decoration-[#D4AF37]'
                  : ''
              }`}
            >
              Scenes
            </button>
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Library
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleOpenExport}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#09090B] rounded-lg hover:bg-[#DFBE4B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Video</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main
        id="studio"
        className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-8 py-5 sm:py-8 min-w-0"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div className="min-w-0">
            <h1
              style={{ fontFamily: 'var(--font-serif)', textWrap: 'balance' }}
              className="text-2xl sm:text-3xl font-medium tracking-tight text-zinc-100"
            >
              Turn written ayah reflections into quiet, animated films.
            </h1>
            <p className="text-sm text-zinc-400 mt-1.5 max-w-2xl">
              Paste the verse and reflection, pair famous Qari recitation with natural English or Urdu voiceovers and continuous background audio, or upload photos and audio from your device.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-400 tabular-nums shrink-0">
            <span>{project.surahRef || 'New Reflection'}</span>
            <span aria-hidden="true">·</span>
            <span>{scenes.length} scenes</span>
            <span aria-hidden="true">·</span>
            <span>{formatTimecode(totalDurationSec)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Cinema Stage (7 cols) */}
          <div className="lg:col-span-7 min-w-0">
            <VideoStage
              scenes={scenes}
              totalDurationSec={totalDurationSec}
              settings={settings}
              customImage={customImage}
              backgroundUploadTrack={backgroundUploadTrack}
              scheduledClips={scheduledClips}
              currentTimeSec={currentTimeSec}
              isPlaying={isPlaying}
              onTimeChange={setCurrentTimeSec}
              onPlayingChange={setIsPlaying}
              onAspectRatioChange={handleAspectRatioChange}
              onToggleMasterAudio={handleToggleMasterAudio}
              onOpenAudioTab={() => setActiveTab('audio')}
              onBackdropImageReady={handleBackdropReady}
            />
          </div>

          {/* Right: Manuscript & Direction Panel (5 cols) */}
          <aside className="lg:col-span-5 min-w-0 bg-[#0D0D11] border border-white/10 rounded-xl p-4 sm:p-5">
            <div
              role="tablist"
              aria-label="Studio workspace panels"
              className="grid grid-cols-4 gap-1 p-1 bg-[#09090C] border border-white/8 rounded-lg mb-5"
            >
              {(
                [
                  { id: 'manuscript', label: 'Manuscript' },
                  { id: 'atmosphere', label: 'Atmosphere' },
                  { id: 'audio', label: 'Audio' },
                  { id: 'scenes', label: 'Scenes' },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-2 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                      active
                        ? 'bg-white/12 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab === 'manuscript' && (
              <ManuscriptEditor
                project={project}
                totalDurationSec={totalDurationSec}
                sceneCount={scenes.length}
                onChange={handleProjectChange}
                onClearForPaste={handleClearForPaste}
                onSaveToLibrary={handleSaveToLibrary}
                onOpenLibrary={() => setLibraryOpen(true)}
                justSaved={justSaved}
              />
            )}

            {activeTab === 'atmosphere' && (
              <AtmospherePanel
                settings={settings}
                customImage={customImage}
                onUpdate={handleUpdateSettings}
                onUploadCustomImage={handleUploadCustomImage}
                onRemoveCustomImage={handleRemoveCustomImage}
              />
            )}

            {activeTab === 'audio' && (
              <AudioPanel
                project={project}
                settings={settings}
                scenes={scenes}
                backgroundUploadTrack={backgroundUploadTrack}
                arabicRecitationTrack={arabicRecitationTrack}
                voiceoverUploadTrack={voiceoverUploadTrack}
                aiNarrationClips={aiNarrationClips}
                onUpdateSettings={handleUpdateSettings}
                onUpdateProject={handleProjectChange}
                onSetBackgroundUpload={setBackgroundUploadTrack}
                onSetArabicRecitationTrack={setArabicRecitationTrack}
                onSetVoiceoverUpload={setVoiceoverUploadTrack}
                onSetAiNarrationClips={setAiNarrationClips}
              />
            )}

            {activeTab === 'scenes' && (
              <ScenesPanel
                scenes={scenes}
                currentTimeSec={currentTimeSec}
                hasCustomDurations={
                  Object.keys(settings.customBeatDurations).length > 0
                }
                onSeekToScene={handleSeekToScene}
                onAdjustDuration={handleAdjustSceneDuration}
                onResetDurations={handleResetDurations}
              />
            )}
          </aside>
        </div>
      </main>

      <LibraryModal
        isOpen={libraryOpen}
        savedProjects={library}
        activeProjectId={project.id}
        onClose={() => setLibraryOpen(false)}
        onSelectProject={handleSelectProject}
        onDeleteProject={handleDeleteSaved}
      />

      <ExportModal
        isOpen={exportOpen}
        scenes={scenes}
        totalDurationSec={totalDurationSec}
        settings={settings}
        backdropImg={backdropImgRef.current}
        backgroundUploadTrack={backgroundUploadTrack}
        scheduledClips={scheduledClips}
        surahRef={project.surahRef}
        onClose={() => setExportOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
