import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Presentation,
  X,
} from 'lucide-react';
import type { AdminMaterialItem } from '../../utils/adminMaterialsStore';
import {
  parsePptxPresentation,
  renderParsedPptxSlidesToDataUrls,
  type RenderedPptxSlidePage,
} from '../../utils/pptxImporter';
import { resolveStudioSwipeDirection } from '../../utils/studioSwipe';

interface UploadedPptxViewerModalProps {
  item: AdminMaterialItem | null;
  onClose: () => void;
}

export function UploadedPptxViewerModal({
  item,
  onClose,
}: UploadedPptxViewerModalProps) {
  const [slides, setSlides] = useState<RenderedPptxSlidePage[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchOriginRef = useRef<{ x: number; y: number; timeMs: number } | null>(null);

  useEffect(() => {
    if (!item?.url) {
      setSlides([]);
      setErrorMsg(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setSlides([]);
    setActiveIndex(0);

    (async () => {
      try {
        const res = await fetch(item.url as string, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error('PowerPoint-Datei konnte nicht geladen werden.');
        }
        const buffer = await res.arrayBuffer();
        const deck = await parsePptxPresentation(buffer);
        if (deck.slides.length === 0) {
          throw new Error('In dieser PowerPoint wurden keine lesbaren Folien gefunden.');
        }
        const rendered = await renderParsedPptxSlidesToDataUrls(deck);
        if (!cancelled) {
          setSlides(rendered);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'PowerPoint-Vorschau konnte nicht erstellt werden.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, slides.length, onClose]);

  if (!item) return null;

  const safeIndex = Math.min(activeIndex, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIndex] || null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchOriginRef.current = null;
      return;
    }
    touchOriginRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      timeMs: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const origin = touchOriginRef.current;
    touchOriginRef.current = null;
    if (!origin || e.changedTouches.length === 0 || slides.length <= 1) return;
    const dx = e.changedTouches[0].clientX - origin.x;
    const dy = e.changedTouches[0].clientY - origin.y;
    const dir = resolveStudioSwipeDirection(dx, dy, Date.now() - origin.timeMs);
    if (dir === 0) return;
    setActiveIndex((prev) => Math.max(0, Math.min(slides.length - 1, prev + dir)));
  };

  return (
    <div
      data-testid="uploaded-pptx-viewer-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`PowerPoint-Ansicht: ${item.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto touch-pan-y"
    >
      <div className="w-full max-w-4xl bg-white rounded-2xl sm:rounded-3xl border border-[#d8e6df] shadow-2xl overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-3.5 bg-[#0b2545] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-300/40 text-amber-200 flex items-center justify-center shrink-0">
              <Presentation className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold truncate">
                {item.title}
              </h3>
              <p className="text-[11px] font-mono text-emerald-200 truncate">
                {item.fileName || 'PowerPoint-Präsentation'}
                {slides.length > 0 ? ` · Folie ${safeIndex + 1}/${slides.length}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {item.url && (
              <a
                href={item.url}
                download={item.fileName || undefined}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0b2545] text-xs font-extrabold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">.pptx laden</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="PowerPoint-Ansicht schließen"
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3.5 sm:p-6 bg-[#f7faf9] space-y-4">
          {loading ? (
            <div className="aspect-[16/9] rounded-2xl border border-[#d8e6df] bg-white flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Loader2 className="w-8 h-8 text-[#0d9488] animate-spin" />
              <p className="text-sm font-bold text-[#0b2545]">
                PowerPoint-Folien werden geladen...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-3">
              <p className="text-sm font-bold text-amber-950">{errorMsg}</p>
              <p className="text-xs text-amber-900">
                Du kannst die Original-PowerPoint-Datei jederzeit direkt herunterladen und in PowerPoint öffnen.
              </p>
              {item.url && (
                <a
                  href={item.url}
                  download={item.fileName || undefined}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0b2545] text-white text-xs font-bold"
                >
                  <Download className="w-4 h-4" />
                  <span>Original-Datei herunterladen</span>
                </a>
              )}
            </div>
          ) : activeSlide ? (
            <>
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden border border-[#d8e6df] bg-white shadow-sm select-none"
              >
                <img
                  src={activeSlide.backgroundDataUrl}
                  alt={`Folie ${activeSlide.slideNumber}: ${activeSlide.title}`}
                  className="w-full h-full object-contain bg-white"
                  draggable={false}
                />
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[#0b2545] truncate">
                    {activeSlide.title}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Wischen oder Pfeile nutzen zum Blättern
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Vorherige Folie"
                    disabled={safeIndex <= 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    className="w-11 h-11 rounded-xl border border-[#d8e6df] bg-white hover:border-[#0d9488] text-[#0b2545] flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <span className="px-3 py-1.5 rounded-xl bg-white border border-[#d8e6df] font-mono text-xs font-bold text-[#0b2545] tabular-nums">
                    {safeIndex + 1} / {slides.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Nächste Folie"
                    disabled={safeIndex >= slides.length - 1}
                    onClick={() =>
                      setActiveIndex((i) => Math.min(slides.length - 1, i + 1))
                    }
                    className="w-11 h-11 rounded-xl border border-[#d8e6df] bg-white hover:border-[#0d9488] text-[#0b2545] flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {slides.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {slides.map((s, idx) => (
                    <button
                      key={`pptx-thumb-${s.slideNumber}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`shrink-0 w-28 rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-white ${
                        idx === safeIndex
                          ? 'border-[#0d9488] ring-2 ring-[#0d9488]/30'
                          : 'border-[#d8e6df] opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={s.backgroundDataUrl}
                        alt={`Vorschau Folie ${s.slideNumber}`}
                        className="w-full aspect-[16/9] object-contain bg-white"
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
