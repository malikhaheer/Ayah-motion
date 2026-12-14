import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BACKDROPS } from '../data/presets';
import { MultiTrackAudioEngine } from '../engine/multiTrackAudio';
import { formatTimecode } from '../engine/sceneBuilder';
import {
  cancelSyntheticSpeech,
  speakSceneContent,
} from '../engine/speechReciter';
import { getResolutionForAspect, renderVideoFrame } from '../engine/videoRenderer';
import {
  AspectRatio,
  CustomBackdropImage,
  SceneBeat,
  ScheduledAudioClip,
  UploadedAudioTrack,
  VideoSettings,
} from '../types/reflection';

interface VideoStageProps {
  scenes: SceneBeat[];
  totalDurationSec: number;
  settings: VideoSettings;
  customImage: CustomBackdropImage | null;
  backgroundUploadTrack: UploadedAudioTrack | null;
  scheduledClips: ScheduledAudioClip[];
  currentTimeSec: number;
  isPlaying: boolean;
  onTimeChange: (timeSec: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  onToggleMasterAudio: () => void;
  onOpenAudioTab: () => void;
  onBackdropImageReady: (img: HTMLImageElement | null) => void;
}

const ASPECT_OPTIONS: { id: AspectRatio; label: string }[] = [
  { id: '16:9', label: '16:9 Landscape' },
  { id: '9:16', label: '9:16 Vertical' },
  { id: '1:1', label: '1:1 Square' },
];

export const VideoStage: React.FC<VideoStageProps> = ({
  scenes,
  totalDurationSec,
  settings,
  customImage,
  backgroundUploadTrack,
  scheduledClips,
  currentTimeSec,
  isPlaying,
  onTimeChange,
  onPlayingChange,
  onAspectRatioChange,
  onToggleMasterAudio,
  onOpenAudioTab,
  onBackdropImageReady,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const audioEngineRef = useRef<MultiTrackAudioEngine | null>(null);
  const lastSpokenSceneIdRef = useRef<string | null>(null);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [imgTick, setImgTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const timeRef = useRef(currentTimeSec);
  timeRef.current = currentTimeSec;

  const activeScene =
    scenes.find(
      (s) => currentTimeSec >= s.startSec && currentTimeSec < s.endSec
    ) ?? scenes[scenes.length - 1];

  // Wait for Google Fonts (Amiri, Noto Naskh Arabic, Cormorant Garamond)
  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (active) setFontsLoaded(true);
      });
    } else {
      setFontsLoaded(true);
    }
    return () => {
      active = false;
    };
  }, []);

  // Load selected backdrop image (built-in or custom phone/device photo)
  useEffect(() => {
    const srcUrl =
      settings.backdrop === 'custom-image'
        ? customImage?.objectUrl ?? null
        : BACKDROPS.find((b) => b.id === settings.backdrop)?.imageUrl ?? null;

    if (!srcUrl) {
      backdropImgRef.current = null;
      onBackdropImageReady(null);
      setImgTick((t) => t + 1);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      backdropImgRef.current = img;
      onBackdropImageReady(img);
      setImgTick((t) => t + 1);
    };
    img.onerror = () => {
      backdropImgRef.current = null;
      onBackdropImageReady(null);
      setImgTick((t) => t + 1);
    };
    img.src = srcUrl;
  }, [settings.backdrop, customImage, onBackdropImageReady]);

  // Dual-Layer Multi-Track Audio lifecycle synced to Play/Pause
  useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.stop();
      return;
    }

    if (!audioEngineRef.current) {
      audioEngineRef.current = new MultiTrackAudioEngine();
    }

    audioEngineRef.current.start({
      offsetSec: timeRef.current,
      captureStream: false,
      backgroundEnabled: settings.backgroundAudioEnabled,
      backgroundSource: settings.backgroundAudioSource,
      ambientScale: settings.ambientScale,
      backgroundBuffer: backgroundUploadTrack?.buffer ?? null,
      backgroundVolume: settings.backgroundVolume,
      readingEnabled: settings.readingAudioEnabled,
      readingVolume: settings.readingVolume,
      scheduledClips,
    });

    return () => {
      audioEngineRef.current?.stop();
    };
  }, [
    isPlaying,
    settings.backgroundAudioEnabled,
    settings.backgroundAudioSource,
    settings.ambientScale,
    backgroundUploadTrack,
    settings.readingAudioEnabled,
    scheduledClips,
  ]);

  // Live volume adjustments without interrupting playback
  useEffect(() => {
    audioEngineRef.current?.setVolumes(
      settings.backgroundVolume,
      settings.readingVolume
    );
  }, [settings.backgroundVolume, settings.readingVolume]);

  // Optional Browser Quick TTS fallback if user chose browser-tts
  useEffect(() => {
    if (
      !isPlaying ||
      !settings.readingAudioEnabled ||
      settings.narrationSource !== 'browser-tts'
    ) {
      lastSpokenSceneIdRef.current = null;
      cancelSyntheticSpeech();
      return;
    }

    if (activeScene && activeScene.id !== lastSpokenSceneIdRef.current) {
      lastSpokenSceneIdRef.current = activeScene.id;
      speakSceneContent({
        scene: activeScene,
        scope: settings.speechScope,
        rate: settings.speechRate,
        arabicVoiceURI: settings.speechArabicVoiceURI,
        englishVoiceURI: settings.speechEnglishVoiceURI,
      });
    }
  }, [
    isPlaying,
    settings.readingAudioEnabled,
    settings.narrationSource,
    settings.speechScope,
    settings.speechRate,
    settings.speechArabicVoiceURI,
    settings.speechEnglishVoiceURI,
    activeScene,
  ]);

  useEffect(() => {
    return () => cancelSyntheticSpeech();
  }, []);

  const canvasDims = useMemo(
    () => getResolutionForAspect(settings.aspectRatio, false),
    [settings.aspectRatio]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderVideoFrame(
      ctx,
      canvasDims.width,
      canvasDims.height,
      currentTimeSec,
      totalDurationSec,
      scenes,
      settings,
      backdropImgRef.current
    );
  }, [
    canvasDims.width,
    canvasDims.height,
    currentTimeSec,
    totalDurationSec,
    scenes,
    settings,
    fontsLoaded,
    imgTick,
  ]);

  // Playback RAF loop locked to hardware audio clock (zero drift)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const startOffset = timeRef.current;
    let startWallMs: number | null = null;

    const tick = (nowMs: number) => {
      if (audioEngineRef.current?.isWaitingForAudioStart()) {
        onTimeChange(startOffset);
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (startWallMs === null) {
        startWallMs = nowMs;
      }

      const audioSec = audioEngineRef.current?.getCurrentPlaybackSec();
      const next =
        audioSec !== null && audioSec !== undefined
          ? audioSec
          : startOffset + Math.max(0, (nowMs - startWallMs) / 1000);

      if (next >= totalDurationSec) {
        onTimeChange(totalDurationSec);
        onPlayingChange(false);
        return;
      }
      onTimeChange(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDurationSec, onTimeChange, onPlayingChange]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen().catch(() => {});
    } else {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const handleTogglePlay = () => {
    if (!isPlaying && currentTimeSec >= totalDurationSec - 0.05) {
      onTimeChange(0);
    }
    onPlayingChange(!isPlaying);
  };

  const handleRestart = () => {
    lastSpokenSceneIdRef.current = null;
    onTimeChange(0);
    onPlayingChange(true);
  };

  const progressPct = Math.min(
    100,
    Math.max(0, (currentTimeSec / Math.max(0.1, totalDurationSec)) * 100)
  );

  const stageAspectClass =
    settings.aspectRatio === '9:16'
      ? 'aspect-[9/16] h-[520px] sm:h-[580px] w-auto mx-auto'
      : settings.aspectRatio === '1:1'
        ? 'aspect-square h-[460px] sm:h-[520px] w-auto mx-auto'
        : 'aspect-video w-full';

  const anyAudioOn =
    settings.backgroundAudioEnabled || settings.readingAudioEnabled;
  const audioStatusLabel =
    settings.backgroundAudioEnabled && settings.readingAudioEnabled
      ? 'Background + Reading'
      : settings.backgroundAudioEnabled
        ? 'Background Audio'
        : settings.readingAudioEnabled
          ? 'Reading Voice'
          : 'Audio Muted';

  return (
    <div
      ref={stageContainerRef}
      className={`flex flex-col justify-between bg-[#0D0D11] border border-white/10 rounded-xl p-4 sm:p-5 ${
        isFullscreen ? 'h-screen w-screen rounded-none border-none p-6' : ''
      }`}
    >
      {/* Stage Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div
          role="group"
          aria-label="Video aspect ratio"
          className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/8 rounded-lg"
        >
          {ASPECT_OPTIONS.map((opt) => {
            const active = settings.aspectRatio === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onAspectRatioChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                  active
                    ? 'bg-white/12 text-[#F4F4F5]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAudioTab}
            title="Configure background audio, Qari recitation, and voiceovers"
            className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
          >
            <Music
              className={`w-3.5 h-3.5 shrink-0 ${
                anyAudioOn ? 'text-[#D4AF37]' : 'text-zinc-500'
              }`}
            />
            <span>{audioStatusLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMasterAudio}
            aria-label={anyAudioOn ? 'Mute all audio' : 'Unmute audio'}
            className="p-2 text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 rounded-lg transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
          >
            {anyAudioOn ? (
              <Volume2 className="w-4 h-4 text-[#D4AF37]" />
            ) : (
              <VolumeX className="w-4 h-4 text-zinc-500" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            className="p-2 text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 rounded-lg transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Cinema Canvas Frame */}
      <div className="relative flex-1 flex items-center justify-center bg-[#050507] rounded-lg overflow-hidden border border-white/[0.06] min-h-[280px]">
        <div
          className={`relative flex items-center justify-center ${
            isFullscreen ? 'h-full w-full' : stageAspectClass
          }`}
        >
          <canvas
            ref={canvasRef}
            width={canvasDims.width}
            height={canvasDims.height}
            onClick={handleTogglePlay}
            className="max-h-full max-w-full w-auto h-auto object-contain cursor-pointer select-none"
          />

          {!isPlaying && currentTimeSec < 0.05 && (
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label="Play animated reflection"
              className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 transition-colors group focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
            >
              <span className="flex items-center justify-center w-14 h-14 rounded-full bg-[#09090C]/80 border border-[#D4AF37]/50 text-[#F4F4F5] group-hover:scale-105 transition-transform">
                <Play className="w-5 h-5 ml-0.5 fill-current" />
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Transport & Timeline Scrubber */}
      <div className="mt-4 space-y-3">
        <div className="relative">
          <div className="relative h-6 flex items-center">
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden relative">
              <div
                className="h-full bg-[#D4AF37] transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {scenes.map((s) => {
              if (s.startSec <= 0) return null;
              const leftPct = (s.startSec / totalDurationSec) * 100;
              return (
                <div
                  key={s.id}
                  title={`${s.label} (${formatTimecode(s.startSec)})`}
                  className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3 bg-white/30 pointer-events-none"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            <input
              type="range"
              min={0}
              max={totalDurationSec}
              step={0.05}
              value={currentTimeSec}
              aria-label="Video timeline scrubber"
              onChange={(e) => {
                onPlayingChange(false);
                lastSpokenSceneIdRef.current = null;
                cancelSyntheticSpeech();
                onTimeChange(parseFloat(e.target.value));
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#09090B] rounded-lg hover:bg-[#DFBE4B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play Film</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart from beginning"
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <span className="text-zinc-200 font-medium truncate max-w-[180px] sm:max-w-[260px]">
              {activeScene?.label ?? 'Ready'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {formatTimecode(currentTimeSec)} / {formatTimecode(totalDurationSec)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
