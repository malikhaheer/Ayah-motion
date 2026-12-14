import React from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { formatTimecode } from '../engine/sceneBuilder';
import { SceneBeat } from '../types/reflection';

interface ScenesPanelProps {
  scenes: SceneBeat[];
  currentTimeSec: number;
  hasCustomDurations: boolean;
  onSeekToScene: (startSec: number) => void;
  onAdjustDuration: (sceneIndex: number, deltaSec: number) => void;
  onResetDurations: () => void;
}

export const ScenesPanel: React.FC<ScenesPanelProps> = ({
  scenes,
  currentTimeSec,
  hasCustomDurations,
  onSeekToScene,
  onAdjustDuration,
  onResetDurations,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-white/8">
        <div className="text-xs text-zinc-400">
          Click any scene to jump directly in the preview
        </div>
        {hasCustomDurations && (
          <button
            type="button"
            onClick={onResetDurations}
            className="flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Timing</span>
          </button>
        )}
      </div>

      <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
        {scenes.map((scene) => {
          const isActive =
            currentTimeSec >= scene.startSec && currentTimeSec < scene.endSec;
          return (
            <div
              key={scene.id}
              className={`rounded-lg border p-3.5 transition-colors ${
                isActive
                  ? 'border-[#D4AF37]/60 bg-white/[0.06]'
                  : 'border-white/8 bg-[#09090C] hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSeekToScene(scene.startSec)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
                >
                  <span className="text-xs font-semibold text-zinc-100 truncate">
                    {scene.label}
                  </span>
                  <span className="text-xs text-zinc-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs font-mono tabular-nums text-zinc-400 shrink-0">
                    {formatTimecode(scene.startSec)}–{formatTimecode(scene.endSec)}
                  </span>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Shorten ${scene.label}`}
                    onClick={() => onAdjustDuration(scene.index, -0.5)}
                    className="p-1 text-zinc-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.1] rounded transition-colors"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-10 text-center text-xs font-mono tabular-nums text-zinc-300">
                    {scene.durationSec.toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    aria-label={`Extend ${scene.label}`}
                    onClick={() => onAdjustDuration(scene.index, 0.5)}
                    className="p-1 text-zinc-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.1] rounded transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSeekToScene(scene.startSec)}
                className="mt-2 block w-full text-left text-xs text-zinc-400 line-clamp-2 leading-relaxed"
              >
                {scene.arabic ? `${scene.arabic} — ${scene.text}` : scene.text}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
