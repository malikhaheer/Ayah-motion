import React, { useEffect } from 'react';
import { Trash2, X } from 'lucide-react';
import { SAMPLE_REFLECTIONS } from '../data/presets';
import { ReflectionProject } from '../types/reflection';

interface LibraryModalProps {
  isOpen: boolean;
  savedProjects: ReflectionProject[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (project: ReflectionProject) => void;
  onDeleteProject: (id: string) => void;
}

export const LibraryModal: React.FC<LibraryModalProps> = ({
  isOpen,
  savedProjects,
  activeProjectId,
  onClose,
  onSelectProject,
  onDeleteProject,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#111115] border border-white/12 rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
          <h2
            id="library-modal-title"
            className="text-base font-semibold text-zinc-100"
          >
            Reflections Library
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library"
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/8 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {savedProjects.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-medium text-zinc-400">
                Your Saved Reflections
              </h3>
              <div className="space-y-2.5">
                {savedProjects.map((item) => {
                  const active = item.id === activeProjectId;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-start justify-between gap-4 p-4 rounded-lg border transition-colors ${
                        active
                          ? 'border-[#D4AF37]/60 bg-white/[0.05]'
                          : 'border-white/8 bg-[#09090C] hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProject(item);
                          onClose();
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-sm font-semibold text-zinc-100 truncate">
                          {item.title || item.surahRef || 'Untitled Reflection'}
                        </div>
                        <div className="text-xs text-zinc-400 mt-1">
                          <span>{item.surahRef || 'No reference'}</span>
                          <span className="mx-2" aria-hidden="true">·</span>
                          <span>{item.authorName || 'Unattributed'}</span>
                        </div>
                        <p className="text-xs text-zinc-500 mt-2 line-clamp-2">
                          {item.reflectionText}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteProject(item.id)}
                        aria-label={`Delete ${item.title || 'saved reflection'}`}
                        className="p-2 text-zinc-500 hover:text-rose-400 rounded-lg hover:bg-white/5 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-xs font-medium text-zinc-400">
              Curated Examples
            </h3>
            <div className="space-y-2.5">
              {SAMPLE_REFLECTIONS.map((sample) => {
                const active = sample.id === activeProjectId;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onSelectProject({ ...sample });
                      onClose();
                    }}
                    className={`w-full text-left p-4 rounded-lg border transition-colors ${
                      active
                        ? 'border-[#D4AF37]/60 bg-white/[0.05]'
                        : 'border-white/8 bg-[#09090C] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-zinc-100">
                        {sample.title}
                      </span>
                      <span className="text-xs text-[#D4AF37] shrink-0">
                        {sample.surahRef}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-2 line-clamp-2 leading-relaxed">
                      {sample.reflectionText}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
