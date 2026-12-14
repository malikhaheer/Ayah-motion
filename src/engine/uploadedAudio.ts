import { UploadedAudioTrack } from '../types/reflection';

/**
 * Decodes a user-selected audio file (MP3, WAV, M4A, OGG) into an AudioBuffer
 * so it can be scrubbed cleanly during preview and muxed into exported WebM video.
 */
export async function decodeUploadedAudioFile(
  file: File
): Promise<UploadedAudioTrack> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const tempCtx = new AudioCtx();
  try {
    const audioBuffer = await tempCtx.decodeAudioData(arrayBuffer);
    return {
      name: file.name,
      sizeBytes: file.size,
      durationSec: audioBuffer.duration,
      buffer: audioBuffer,
    };
  } finally {
    void tempCtx.close().catch(() => {});
  }
}

/**
 * Plays an AudioBuffer from a specific timeline offset, supporting both
 * live speaker output and MediaStream capture for WebM export.
 */
export class UploadedAudioPlayer {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private playing = false;

  public start(
    buffer: AudioBuffer,
    offsetSec: number,
    volume: number,
    captureStream = false
  ): MediaStream | null {
    this.stop();

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const clampedOffset = Math.max(0, offsetSec);
    if (clampedOffset >= buffer.duration && !captureStream) {
      void ctx.close().catch(() => {});
      return null;
    }

    const gainNode = ctx.createGain();
    const safeVol = Math.max(0.0001, Math.min(1, volume));
    gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(safeVol, ctx.currentTime + 0.18);

    let capturedStream: MediaStream | null = null;
    if (captureStream) {
      const dest = ctx.createMediaStreamDestination();
      gainNode.connect(dest);
      capturedStream = dest.stream;
    } else {
      gainNode.connect(ctx.destination);
    }

    if (clampedOffset < buffer.duration) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gainNode);
      source.start(0, clampedOffset);
      this.source = source;
    }

    this.ctx = ctx;
    this.gainNode = gainNode;
    this.playing = true;
    return capturedStream;
  }

  public setVolume(volume: number): void {
    if (!this.ctx || !this.gainNode || !this.playing) return;
    const safeVol = Math.max(0.0001, Math.min(1, volume));
    this.gainNode.gain.setTargetAtTime(safeVol, this.ctx.currentTime, 0.08);
  }

  public stop(): void {
    if (!this.playing || !this.ctx) return;
    const ctx = this.ctx;
    const source = this.source;
    const gainNode = this.gainNode;

    try {
      if (gainNode) {
        gainNode.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      }
      setTimeout(() => {
        try {
          source?.stop();
          source?.disconnect();
        } catch {
          // ignore
        }
        void ctx.close().catch(() => {});
      }, 140);
    } catch {
      void ctx.close().catch(() => {});
    }

    this.playing = false;
    this.ctx = null;
    this.source = null;
    this.gainNode = null;
  }
}
