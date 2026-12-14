import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, Share2, X } from 'lucide-react';
import { formatTimecode } from '../engine/sceneBuilder';
import {
  ExportProgress,
  ExportResult,
  exportReflectionVideo,
} from '../engine/videoExporter';
import { getResolutionForAspect } from '../engine/videoRenderer';
import {
  SceneBeat,
  ScheduledAudioClip,
  UploadedAudioTrack,
  VideoSettings,
} from '../types/reflection';

interface ExportModalProps {
  isOpen: boolean;
  scenes: SceneBeat[];
  totalDurationSec: number;
  settings: VideoSettings;
  backdropImg: HTMLImageElement | null;
  backgroundUploadTrack: UploadedAudioTrack | null;
  scheduledClips: ScheduledAudioClip[];
  surahRef: string;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  scenes,
  totalDurationSec,
  settings,
  backdropImg,
  backgroundUploadTrack,
  scheduledClips,
  surahRef,
  onClose,
}) => {
  const [highRes, setHighRes] = useState(true);
  const [status, setStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>(
    'idle'
  );
  const [progress, setProgress] = useState<ExportProgress>({
    currentTimeSec: 0,
    totalDurationSec,
    sceneLabel: 'Preparing',
    percent: 0,
  });
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      setStatus('idle');
      setResult(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && status !== 'rendering') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, status, onClose]);

  if (!isOpen) return null;

  const dims = getResolutionForAspect(settings.aspectRatio, highRes);

  const triggerDownload = (res: ExportResult) => {
    try {
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          const a = document.createElement('a');
          a.href = reader.result;
          a.download = res.filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      };
      reader.readAsDataURL(res.blob);
    }
  };

  const canShareFile = (res: ExportResult): boolean => {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function' ||
      typeof File === 'undefined'
    ) {
      return false;
    }
    try {
      const testFile = new File([res.blob], res.filename, {
        type: res.mimeType || 'video/webm',
      });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  };

  const handleShareVideo = async (res: ExportResult) => {
    try {
      const file = new File([res.blob], res.filename, {
        type: res.mimeType || 'video/webm',
      });
      await navigator.share({
        files: [file],
        title: res.filename,
      });
    } catch {
      // ignore user cancel
    }
  };

  const handleStartExport = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('rendering');
    setErrorMsg(null);
    setResult(null);
    setProgress({
      currentTimeSec: 0,
      totalDurationSec,
      sceneLabel: scenes[0]?.label ?? 'Opening',
      percent: 0,
    });

    try {
      const exportResult = await exportReflectionVideo({
        scenes,
        totalDurationSec,
        settings,
        backdropImg,
        backgroundUploadTrack,
        scheduledClips,
        surahRef,
        highRes,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
      });
      setResult(exportResult);
      setStatus('done');
      triggerDownload(exportResult);
    } catch (err) {
      if (controller.signal.aborted) {
        setStatus('idle');
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to export video.'
      );
      setStatus('error');
    }
  };

  const handleCancel = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStatus('idle');
  };

  const describeAudioSummary = (): string => {
    const parts: string[] = [];
    if (settings.backgroundAudioEnabled) {
      parts.push(
        settings.backgroundAudioSource === 'upload' && backgroundUploadTrack
          ? `background track (${backgroundUploadTrack.name})`
          : 'ambient background pad'
      );
    }
    if (settings.readingAudioEnabled && scheduledClips.length > 0) {
      parts.push('recitation & voiceover track');
    }
    if (parts.length === 0) return 'silent video';
    return parts.join(' + ');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={() => {
        if (status !== 'rendering') onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#111115] border border-white/12 rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
          <h2
            id="export-modal-title"
            className="text-base font-semibold text-zinc-100"
          >
            Export Animated Video
          </h2>
          {status !== 'rendering' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/8 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {status === 'idle' && (
            <>
              <div className="text-xs text-zinc-400 leading-relaxed">
                Your reflection will be rendered frame-by-frame into a
                downloadable WebM video ({settings.aspectRatio},{' '}
                {describeAudioSummary()}).
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-zinc-300">
                  Output Resolution
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setHighRes(true)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      highRes
                        ? 'border-[#D4AF37] bg-white/[0.06]'
                        : 'border-white/10 bg-[#09090C] hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-100">
                      1080p Full HD
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-1">
                      {getResolutionForAspect(settings.aspectRatio, true).width}×
                      {getResolutionForAspect(settings.aspectRatio, true).height}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHighRes(false)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      !highRes
                        ? 'border-[#D4AF37] bg-white/[0.06]'
                        : 'border-white/10 bg-[#09090C] hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-100">
                      720p Compact
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-1">
                      {getResolutionForAspect(settings.aspectRatio, false).width}×
                      {getResolutionForAspect(settings.aspectRatio, false).height}
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-zinc-400 pt-2 border-t border-white/8 tabular-nums">
                <span>Video duration</span>
                <span className="font-mono text-zinc-200">
                  {formatTimecode(totalDurationSec)} · frame-accurate sync
                </span>
              </div>

              <button
                type="button"
                onClick={handleStartExport}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#D4AF37] text-[#09090B] rounded-lg hover:bg-[#DFBE4B] transition-colors"
              >
                <Film className="w-4 h-4" />
                <span>
                  Render {dims.width}×{dims.height} Video
                </span>
              </button>
            </>
          )}

          {status === 'rendering' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-200 font-medium">
                  Rendering {progress.sceneLabel}
                </span>
                <span className="font-mono tabular-nums text-[#D4AF37]">
                  {progress.percent}%
                </span>
              </div>

              <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#D4AF37] transition-[width] duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-zinc-400 font-mono tabular-nums">
                <span>{formatTimecode(progress.currentTimeSec)}</span>
                <span>{formatTimecode(progress.totalDurationSec)}</span>
              </div>

              <p className="text-xs text-zinc-500 leading-relaxed">
                Keep this tab visible while the canvas frames and audio tracks are encoded.
              </p>

              <button
                type="button"
                onClick={handleCancel}
                className="w-full px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-lg transition-colors"
              >
                Cancel Export
              </button>
            </div>
          )}

          {status === 'done' && result && (
            <div className="space-y-4 text-center py-2">
              <CheckCircle2 className="w-10 h-10 text-[#D4AF37] mx-auto" />
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Video Ready
                </div>
                <div className="text-xs text-zinc-400 mt-1 font-mono truncate">
                  {result.filename}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => triggerDownload(result)}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D4AF37] text-[#09090B] rounded-lg hover:bg-[#DFBE4B] transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Again</span>
                </button>
                {canShareFile(result) && (
                  <button
                    type="button"
                    onClick={() => void handleShareVideo(result)}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-zinc-200 bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Share2 className="w-4 h-4 text-[#D4AF37]" />
                    <span>Save / Share</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-lg transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
                {errorMsg}
              </div>
              <button
                type="button"
                onClick={() => setStatus('idle')}
                className="w-full px-4 py-2 text-xs font-medium text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1] rounded-lg transition-colors"
              >
                Try Again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
