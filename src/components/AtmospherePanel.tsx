import React, { useRef } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { BACKDROPS, THEMES } from '../data/presets';
import {
  BackdropId,
  CustomBackdropImage,
  PacingId,
  VideoSettings,
  VisualThemeId,
} from '../types/reflection';

interface AtmospherePanelProps {
  settings: VideoSettings;
  customImage: CustomBackdropImage | null;
  onUpdate: (patch: Partial<VideoSettings>) => void;
  onUploadCustomImage: (file: File) => void;
  onRemoveCustomImage: () => void;
}

const PACING_OPTIONS: { id: PacingId; label: string; detail: string }[] = [
  { id: 'contemplative', label: 'Contemplative', detail: 'Slow & unhurried' },
  { id: 'balanced', label: 'Balanced', detail: 'Natural reading cadence' },
  { id: 'brisk', label: 'Brisk', detail: 'Compact for short reels' },
];

export const AtmospherePanel: React.FC<AtmospherePanelProps> = ({
  settings,
  customImage,
  onUpdate,
  onUploadCustomImage,
  onRemoveCustomImage,
}) => {
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-6">
      {/* Backdrop Imagery */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-medium text-zinc-300">Visual Backdrop</h3>
          <span className="text-xs text-zinc-500">Subtle Ken Burns motion</span>
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadCustomImage(file);
            }
            e.target.value = '';
          }}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-3">
          {BACKDROPS.map((b) => {
            const active = settings.backdrop === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onUpdate({ backdrop: b.id as BackdropId })}
                className={`group text-left rounded-lg overflow-hidden border transition-colors focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                  active
                    ? 'border-[#D4AF37] bg-white/[0.06]'
                    : 'border-white/10 bg-[#09090C] hover:border-white/25'
                }`}
              >
                <div
                  className="h-20 w-full relative overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${b.fallbackGradient[0]}, ${b.fallbackGradient[1]}, ${b.fallbackGradient[2]})`,
                  }}
                >
                  {b.imageUrl && (
                    <img
                      src={b.imageUrl}
                      alt={b.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                </div>
                <div className="p-2.5">
                  <div className="text-xs font-semibold text-zinc-100 truncate">
                    {b.name}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {b.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Background Photo from Phone / Device Storage */}
        {!customImage ? (
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg border border-dashed border-white/20 hover:border-[#D4AF37]/60 bg-[#09090C] hover:bg-white/[0.03] text-xs font-medium text-zinc-200 transition-colors"
          >
            <ImagePlus className="w-4 h-4 text-[#D4AF37]" />
            <span>Choose Background Photo from Phone / Device</span>
          </button>
        ) : (
          <div
            className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border transition-colors ${
              settings.backdrop === 'custom-image'
                ? 'border-[#D4AF37] bg-white/[0.06]'
                : 'border-white/10 bg-[#09090C]'
            }`}
          >
            <button
              type="button"
              onClick={() => onUpdate({ backdrop: 'custom-image' })}
              className="flex items-center gap-3 min-w-0 flex-1 text-left"
            >
              <img
                src={customImage.objectUrl}
                alt={customImage.name}
                className="w-12 h-12 rounded object-cover shrink-0 border border-white/10"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-100 truncate">
                  {customImage.name}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  Custom device background
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-md transition-colors"
              >
                Change
              </button>
              <button
                type="button"
                onClick={onRemoveCustomImage}
                aria-label="Remove custom background photo"
                className="p-1.5 text-zinc-400 hover:text-rose-400 rounded-md hover:bg-white/5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Color & Ink Palette */}
      <div className="space-y-2.5 pt-4 border-t border-white/8">
        <h3 className="text-xs font-medium text-zinc-300">Ink &amp; Veil Tone</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {THEMES.map((theme) => {
            const active = settings.theme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onUpdate({ theme: theme.id as VisualThemeId })}
                className={`flex items-center gap-3 p-3 rounded-lg border text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                  active
                    ? 'border-[#D4AF37] bg-white/[0.06]'
                    : 'border-white/10 bg-[#09090C] hover:border-white/25'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full shrink-0 border border-white/20"
                  style={{
                    background: `linear-gradient(135deg, ${theme.bgBase} 45%, ${theme.accent} 100%)`,
                  }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 truncate">
                    {theme.name}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pacing & Cadence */}
      <div className="space-y-2.5 pt-4 border-t border-white/8">
        <h3 className="text-xs font-medium text-zinc-300">Reading Cadence</h3>
        <div className="grid grid-cols-3 gap-2 p-1 bg-[#09090C] border border-white/10 rounded-lg">
          {PACING_OPTIONS.map((opt) => {
            const active = settings.pacing === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdate({ pacing: opt.id, customBeatDurations: {} })
                }
                className={`py-2 px-2.5 rounded-md text-center transition-colors focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                  active
                    ? 'bg-white/12 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="text-xs font-medium whitespace-nowrap">
                  {opt.label}
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5 truncate">
                  {opt.detail}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Visual Layers */}
      <div className="space-y-2.5 pt-4 border-t border-white/8">
        <h3 className="text-xs font-medium text-zinc-300">Visual Layers</h3>
        <div className="space-y-2">
          {[
            {
              key: 'showGeometry' as const,
              label: 'Sacred Geometry Lattice',
              hint: 'Subtle rotating 8-point star linework',
              value: settings.showGeometry,
            },
            {
              key: 'showParticles' as const,
              label: 'Drifting Light Motes',
              hint: 'Gentle upward stardust particles',
              value: settings.showParticles,
            },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="switch"
              aria-checked={item.value}
              onClick={() => onUpdate({ [item.key]: !item.value })}
              className="w-full flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-lg bg-[#09090C] border border-white/10 hover:border-white/20 transition-colors text-left"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-200">
                  {item.label}
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {item.hint}
                </div>
              </div>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                  item.value ? 'bg-[#D4AF37]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-[#09090B] transition-transform mt-0.5 ${
                    item.value ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
