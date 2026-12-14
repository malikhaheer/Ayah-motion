import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import { MultiTrackAudioEngine, renderMixedAudioBuffer } from './multiTrackAudio';
import { getResolutionForAspect, renderVideoFrame } from './videoRenderer';
import {
  SceneBeat,
  ScheduledAudioClip,
  UploadedAudioTrack,
  VideoSettings,
} from '../types/reflection';

export interface ExportProgress {
  currentTimeSec: number;
  totalDurationSec: number;
  sceneLabel: string;
  percent: number;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function buildExportFilename(surahRef: string, aspectRatio: string): string {
  const slug = (surahRef || 'ayah-reflection')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${slug || 'ayah-reflection'}-${aspectRatio.replace(':', 'x')}.webm`;
}

function getSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) {
      return c;
    }
  }
  return 'video/webm';
}

async function selectWebCodecsVideoConfig(
  width: number,
  height: number,
  bitrate: number
): Promise<{
  encoderCodec: string;
  muxerCodec: 'V_VP8' | 'V_VP9';
  bitrate: number;
} | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined'
  ) {
    return null;
  }

  const candidates: Array<{
    encoderCodec: string;
    muxerCodec: 'V_VP8' | 'V_VP9';
  }> = [
    { encoderCodec: 'vp8', muxerCodec: 'V_VP8' },
    { encoderCodec: 'vp09.00.41.08', muxerCodec: 'V_VP9' },
  ];

  const bitrates = bitrate > 3_500_000 ? [bitrate, 3_200_000] : [bitrate];

  for (const br of bitrates) {
    for (const cand of candidates) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec: cand.encoderCodec,
          width,
          height,
          bitrate: br,
          framerate: 30,
        });
        if (support.supported) {
          return { ...cand, bitrate: br };
        }
      } catch {
        // try next
      }
    }
  }
  return null;
}

async function isOpusSupported(): Promise<boolean> {
  if (
    typeof AudioEncoder === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return false;
  }
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

const yieldToMain = (ms = 0): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Deterministic, frame-accurate offline WebM exporter using WebCodecs +
 * OfflineAudioContext + webm-muxer. Guarantees 0ms audio/video drift on
 * mobile and desktop regardless of CPU encoding speed.
 */
async function exportWithWebCodecs(opts: {
  scenes: SceneBeat[];
  totalDurationSec: number;
  settings: VideoSettings;
  backdropImg: HTMLImageElement | null;
  backgroundUploadTrack: UploadedAudioTrack | null;
  scheduledClips: ScheduledAudioClip[];
  surahRef: string;
  highRes: boolean;
  onProgress: (progress: ExportProgress) => void;
  signal: AbortSignal;
}): Promise<ExportResult | null> {
  const {
    scenes,
    totalDurationSec,
    settings,
    backdropImg,
    backgroundUploadTrack,
    scheduledClips,
    surahRef,
    highRes,
    onProgress,
    signal,
  } = opts;

  const { width, height } = getResolutionForAspect(
    settings.aspectRatio,
    highRes
  );
  const bitrate = highRes ? 6_500_000 : 3_800_000;

  const videoConfig = await selectWebCodecsVideoConfig(width, height, bitrate);
  if (!videoConfig) return null;

  const hasAudioWanted =
    (settings.backgroundAudioEnabled &&
      (settings.backgroundAudioSource === 'ambient' ||
        Boolean(backgroundUploadTrack?.buffer))) ||
    (settings.readingAudioEnabled && scheduledClips.length > 0);

  if (hasAudioWanted && !(await isOpusSupported())) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (signal.aborted) {
    throw new Error('Export cancelled.');
  }

  onProgress({
    currentTimeSec: 0,
    totalDurationSec,
    sceneLabel: 'Mixing audio tracks',
    percent: 1,
  });

  const renderedAudio = hasAudioWanted
    ? await renderMixedAudioBuffer({
        totalDurationSec,
        backgroundEnabled: settings.backgroundAudioEnabled,
        backgroundSource: settings.backgroundAudioSource,
        ambientScale: settings.ambientScale,
        backgroundBuffer: backgroundUploadTrack?.buffer ?? null,
        backgroundVolume: settings.backgroundVolume,
        readingEnabled: settings.readingAudioEnabled,
        readingVolume: settings.readingVolume,
        scheduledClips,
      })
    : null;

  if (signal.aborted) {
    throw new Error('Export cancelled.');
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: videoConfig.muxerCodec,
      width,
      height,
      frameRate: 30,
    },
    audio: renderedAudio
      ? {
          codec: 'A_OPUS',
          numberOfChannels: 2,
          sampleRate: 48000,
        }
      : undefined,
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError =
        err instanceof Error ? err : new Error('Video encoding failed.');
    },
  });

  videoEncoder.configure({
    codec: videoConfig.encoderCodec,
    width,
    height,
    bitrate: videoConfig.bitrate,
    framerate: 30,
  });

  let audioEncoder: AudioEncoder | null = null;
  if (renderedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError =
          err instanceof Error ? err : new Error('Audio encoding failed.');
      },
    });
    audioEncoder.configure({
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
  }

  try {
    // 1. Encode mixed stereo audio buffer in clean 100ms chunks
    if (renderedAudio && audioEncoder) {
      const ch0 = renderedAudio.getChannelData(0);
      const ch1 =
        renderedAudio.numberOfChannels > 1
          ? renderedAudio.getChannelData(1)
          : ch0;
      const chunkFrames = 4800; // 100ms at 48kHz

      for (let offset = 0; offset < renderedAudio.length; offset += chunkFrames) {
        if (signal.aborted) throw new Error('Export cancelled.');
        if (encoderError) throw encoderError;

        const frames = Math.min(chunkFrames, renderedAudio.length - offset);
        const planar = new Float32Array(frames * 2);
        planar.set(ch0.subarray(offset, offset + frames), 0);
        planar.set(ch1.subarray(offset, offset + frames), frames);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: 48000,
          numberOfFrames: frames,
          numberOfChannels: 2,
          timestamp: Math.round((offset / 48000) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        if (audioEncoder.encodeQueueSize > 16) {
          await yieldToMain(4);
        }
      }
      await audioEncoder.flush();
    }

    // 2. Render & encode every video frame at exact 30fps timestamps
    const fps = 30;
    const totalFrames = Math.max(1, Math.ceil(totalDurationSec * fps));
    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal.aborted) throw new Error('Export cancelled.');
      if (encoderError) throw encoderError;

      const timeSec = Math.min(totalDurationSec, frameIdx / fps);
      const activeScene = renderVideoFrame(
        ctx,
        width,
        height,
        timeSec,
        totalDurationSec,
        scenes,
        settings,
        backdropImg
      );

      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((frameIdx * 1_000_000) / fps),
        duration: frameDurationUs,
      });
      videoEncoder.encode(frame, { keyFrame: frameIdx % 60 === 0 });
      frame.close();

      if (frameIdx % 6 === 0 || frameIdx === totalFrames - 1) {
        onProgress({
          currentTimeSec: timeSec,
          totalDurationSec,
          sceneLabel: activeScene?.label ?? 'Rendering',
          percent: Math.min(
            99,
            Math.max(2, Math.round(((frameIdx + 1) / totalFrames) * 100))
          ),
        });
      }

      // Keep UI responsive and bound encoder queue memory
      while (videoEncoder.encodeQueueSize > 8) {
        if (signal.aborted) throw new Error('Export cancelled.');
        await yieldToMain(10);
      }
      if (frameIdx % 3 === 0) {
        await yieldToMain(0);
      }
    }

    await videoEncoder.flush();
    if (encoderError) throw encoderError;

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/webm' });

    onProgress({
      currentTimeSec: totalDurationSec,
      totalDurationSec,
      sceneLabel: 'Finalizing',
      percent: 100,
    });

    return {
      blob,
      filename: buildExportFilename(surahRef, settings.aspectRatio),
      mimeType: 'video/webm',
    };
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Legacy real-time MediaRecorder fallback for older browsers without WebCodecs.
 */
async function exportWithMediaRecorder(opts: {
  scenes: SceneBeat[];
  totalDurationSec: number;
  settings: VideoSettings;
  backdropImg: HTMLImageElement | null;
  backgroundUploadTrack: UploadedAudioTrack | null;
  scheduledClips: ScheduledAudioClip[];
  surahRef: string;
  highRes: boolean;
  onProgress: (progress: ExportProgress) => void;
  signal: AbortSignal;
}): Promise<ExportResult> {
  const {
    scenes,
    totalDurationSec,
    settings,
    backdropImg,
    backgroundUploadTrack,
    scheduledClips,
    surahRef,
    highRes,
    onProgress,
    signal,
  } = opts;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  const { width, height } = getResolutionForAspect(
    settings.aspectRatio,
    highRes
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas rendering context.');
  }

  renderVideoFrame(
    ctx,
    width,
    height,
    0,
    totalDurationSec,
    scenes,
    settings,
    backdropImg
  );

  const videoStream = canvas.captureStream(30);
  const audioEngine = new MultiTrackAudioEngine();
  let mixedAudioStream: MediaStream | null = null;

  try {
    mixedAudioStream = audioEngine.start({
      offsetSec: 0,
      captureStream: true,
      backgroundEnabled: settings.backgroundAudioEnabled,
      backgroundSource: settings.backgroundAudioSource,
      ambientScale: settings.ambientScale,
      backgroundBuffer: backgroundUploadTrack?.buffer ?? null,
      backgroundVolume: settings.backgroundVolume,
      readingEnabled: settings.readingAudioEnabled,
      readingVolume: settings.readingVolume,
      scheduledClips,
    });
    await audioEngine.ready();
  } catch {
    mixedAudioStream = null;
  }

  const combinedStream =
    mixedAudioStream && mixedAudioStream.getAudioTracks().length > 0
      ? new MediaStream([
          ...videoStream.getVideoTracks(),
          ...mixedAudioStream.getAudioTracks(),
        ])
      : videoStream;

  const mimeType = getSupportedMimeType();

  return new Promise((resolve, reject) => {
    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: highRes ? 8_000_000 : 4_500_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    let rafId = 0;
    let finished = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      audioEngine.stop();
      combinedStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    };

    signal.addEventListener('abort', () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
      reject(new Error('Export cancelled.'));
    });

    recorder.onstop = () => {
      if (signal.aborted) return;
      const blob = new Blob(chunks, { type: mimeType });
      cleanup();
      resolve({
        blob,
        filename: buildExportFilename(surahRef, settings.aspectRatio),
        mimeType,
      });
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Video encoding encountered an error.'));
    };

    recorder.start(250);
    const startMs = performance.now();

    const step = () => {
      if (signal.aborted || finished) return;
      const audioSec = audioEngine.getCurrentPlaybackSec();
      const elapsedSec =
        audioSec !== null ? audioSec : (performance.now() - startMs) / 1000;
      const clamped = Math.min(elapsedSec, totalDurationSec);

      const activeScene = renderVideoFrame(
        ctx,
        width,
        height,
        clamped,
        totalDurationSec,
        scenes,
        settings,
        backdropImg
      );

      onProgress({
        currentTimeSec: clamped,
        totalDurationSec,
        sceneLabel: activeScene?.label ?? 'Rendering',
        percent: Math.min(100, Math.round((clamped / totalDurationSec) * 100)),
      });

      if (elapsedSec >= totalDurationSec) {
        finished = true;
        setTimeout(() => {
          try {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          } catch {
            // ignore
          }
        }, 120);
        return;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}

export async function exportReflectionVideo(opts: {
  scenes: SceneBeat[];
  totalDurationSec: number;
  settings: VideoSettings;
  backdropImg: HTMLImageElement | null;
  backgroundUploadTrack: UploadedAudioTrack | null;
  scheduledClips: ScheduledAudioClip[];
  surahRef: string;
  highRes: boolean;
  onProgress: (progress: ExportProgress) => void;
  signal: AbortSignal;
}): Promise<ExportResult> {
  // Prefer deterministic WebCodecs + OfflineAudioContext export for 0ms sync
  try {
    const webCodecsResult = await exportWithWebCodecs(opts);
    if (webCodecsResult) {
      return webCodecsResult;
    }
  } catch (err) {
    if (opts.signal.aborted) {
      throw err;
    }
    // Fall through to hardened MediaRecorder if WebCodecs fails on a device
  }

  return exportWithMediaRecorder(opts);
}
