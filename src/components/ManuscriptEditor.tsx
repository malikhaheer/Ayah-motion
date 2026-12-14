import React, { useRef, useState } from 'react';
import { BookOpen, Eraser, Languages, Save } from 'lucide-react';
import { translateReflectionText } from '../engine/multiTrackAudio';
import { formatTimecode, segmentReflectionText } from '../engine/sceneBuilder';
import { NarrationLanguage, ReflectionProject } from '../types/reflection';

interface ManuscriptEditorProps {
  project: ReflectionProject;
  totalDurationSec: number;
  sceneCount: number;
  onChange: (patch: Partial<ReflectionProject>) => void;
  onClearForPaste: () => void;
  onSaveToLibrary: () => void;
  onOpenLibrary: () => void;
  justSaved: boolean;
}

export const ManuscriptEditor: React.FC<ManuscriptEditorProps> = ({
  project,
  totalDurationSec,
  sceneCount,
  onChange,
  onClearForPaste,
  onSaveToLibrary,
  onOpenLibrary,
  justSaved,
}) => {
  const reflectionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [translatingTo, setTranslatingTo] = useState<NarrationLanguage | null>(
    null
  );
  const [translateError, setTranslateError] = useState<string | null>(null);

  const wordCount = project.reflectionText
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const reflectionBeats = segmentReflectionText(project.reflectionText).length;

  const handleStartFresh = () => {
    onClearForPaste();
    requestAnimationFrame(() => {
      reflectionInputRef.current?.focus();
    });
  };

  const handleTranslate = async (target: NarrationLanguage) => {
    if (!project.reflectionText.trim() && !project.translation.trim()) return;
    setTranslatingTo(target);
    setTranslateError(null);
    try {
      const [newTrans, newRefl] = await Promise.all([
        project.translation.trim()
          ? translateReflectionText(project.translation, target)
          : Promise.resolve(''),
        project.reflectionText.trim()
          ? translateReflectionText(project.reflectionText, target)
          : Promise.resolve(''),
      ]);
      onChange({
        ...(newTrans ? { translation: newTrans } : {}),
        ...(newRefl ? { reflectionText: newRefl } : {}),
      });
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : 'Unable to translate text.'
      );
    } finally {
      setTranslatingTo(null);
    }
  };

  const isRtlReflection = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(
    project.reflectionText
  );
  const isRtlTranslation = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(
    project.translation
  );

  return (
    <div className="space-y-5">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/8">
        <div className="text-xs text-zinc-400 tabular-nums">
          <span>{wordCount} words</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>{reflectionBeats} reflection beats</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>
            {sceneCount} scenes ({formatTimecode(totalDurationSec)})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleStartFresh}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Clear &amp; Paste New</span>
          </button>

          <button
            type="button"
            onClick={onSaveToLibrary}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D4AF37] hover:text-[#E5C65C] bg-[#D4AF37]/10 hover:bg-[#D4AF37]/15 border border-[#D4AF37]/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{justSaved ? 'Saved to Library' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Title & Surah Reference */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1.5">
          <span className="block text-xs font-medium text-zinc-300">
            Surah &amp; Ayah Reference
          </span>
          <input
            type="text"
            value={project.surahRef}
            onChange={(e) => onChange({ surahRef: e.target.value })}
            placeholder="e.g. Surah Ash-Sharh · 94:5–6"
            className="w-full px-3.5 py-2.5 text-sm bg-[#09090C] border border-white/10 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#D4AF37]/60 transition-colors"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="block text-xs font-medium text-zinc-300">
            Opening Title (Optional)
          </span>
          <input
            type="text"
            value={project.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="e.g. With Hardship Comes Ease"
            className="w-full px-3.5 py-2.5 text-sm bg-[#09090C] border border-white/10 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#D4AF37]/60 transition-colors"
          />
        </label>
      </div>

      {/* Arabic Ayah */}
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-300">
            Arabic Ayah (Optional)
          </span>
          <span className="text-xs text-zinc-500">
            Rendered in Amiri calligraphy
          </span>
        </div>
        <textarea
          dir="rtl"
          rows={2}
          value={project.arabicText}
          onChange={(e) => onChange({ arabicText: e.target.value })}
          placeholder="Paste the Arabic verse here..."
          style={{ fontFamily: 'var(--font-arabic)' }}
          className="w-full px-3.5 py-2.5 text-lg leading-relaxed bg-[#09090C] border border-white/10 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#D4AF37]/60 transition-colors resize-y"
        />
      </label>

      {/* Translation */}
      <label className="block space-y-1.5">
        <span className="block text-xs font-medium text-zinc-300">
          Verse Translation (English or Urdu)
        </span>
        <textarea
          dir={isRtlTranslation ? 'rtl' : 'ltr'}
          rows={2}
          value={project.translation}
          onChange={(e) => onChange({ translation: e.target.value })}
          placeholder="Paste the English or Urdu translation of the ayah..."
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#09090C] border border-white/10 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#D4AF37]/60 transition-colors resize-y"
        />
      </label>

      {/* Written Reflection */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-300">
            Written Reflection (English or Urdu)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={translatingTo !== null}
              onClick={() => void handleTranslate('ur')}
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded transition-colors disabled:opacity-50"
            >
              <Languages className="w-3 h-3 text-[#D4AF37]" />
              <span>
                {translatingTo === 'ur' ? 'Translating...' : 'To Urdu'}
              </span>
            </button>
            <button
              type="button"
              disabled={translatingTo !== null}
              onClick={() => void handleTranslate('en')}
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded transition-colors disabled:opacity-50"
            >
              <Languages className="w-3 h-3 text-[#D4AF37]" />
              <span>
                {translatingTo === 'en' ? 'Translating...' : 'To English'}
              </span>
            </button>
          </div>
        </div>
        <textarea
          ref={reflectionInputRef}
          dir={isRtlReflection ? 'rtl' : 'ltr'}
          rows={6}
          value={project.reflectionText}
          onChange={(e) => onChange({ reflectionText: e.target.value })}
          placeholder="Paste the reflection here (English or Urdu). Blank lines create new animated scenes..."
          className="w-full px-3.5 py-3 text-sm leading-relaxed bg-[#09090C] border border-white/10 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#D4AF37]/60 transition-colors resize-y"
        />
        {translateError && (
          <p className="text-xs text-rose-300">{translateError}</p>
        )}
      </div>

      {/* Author Attribution + Sample Link */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1">
        <label className="block flex-1 space-y-1.5">
          <span className="block text-xs font-medium text-zinc-300">
            Written By (Closing Credit)
          </span>
          <input
            type="text"
            value={project.authorName}
            onChange={(e) => onChange({ authorName: e.target.value })}
            placeholder="Author's name"
            className="w-full px-3.5 py-2.5 text-sm bg-[#09090C] border border-white/10 rounded-lg text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-[#D4AF37]/60 transition-colors"
          />
        </label>

        <button
          type="button"
          onClick={onOpenLibrary}
          className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Browse Saved &amp; Samples</span>
        </button>
      </div>
    </div>
  );
};
