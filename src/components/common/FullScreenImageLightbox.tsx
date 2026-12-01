import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';

export interface LightboxImageItem {
  url: string;
  caption?: string;
}

interface FullScreenImageLightboxProps {
  images: LightboxImageItem[];
  initialIndex?: number;
  onClose: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.5;

export const FullScreenImageLightbox: React.FC<FullScreenImageLightboxProps> = ({
  images,
  initialIndex = 0,
  onClose,
}) => {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)))
  );
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const clampScale = (next: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(next.toFixed(2))));

  const handleZoomIn = useCallback(() => {
    setScale(prev => {
      const next = clampScale(prev + ZOOM_STEP);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const handleZoomOut = useCallback(() => {
    setScale(prev => {
      const next = clampScale(prev - ZOOM_STEP);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const goPrev = useCallback(() => {
    if (images.length <= 1) return;
    resetZoom();
    setIndex(prev => (prev - 1 + images.length) % images.length);
  }, [images.length, resetZoom]);

  const goNext = useCallback(() => {
    if (images.length <= 1) return;
    resetZoom();
    setIndex(prev => (prev + 1) % images.length);
  }, [images.length, resetZoom]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goNext, goPrev, handleZoomIn, handleZoomOut, resetZoom]);

  // Prevent background page scrolling while open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const current = images[index];
  if (!current) return null;

  const clampOffset = (nextX: number, nextY: number, currentScale: number) => {
    if (currentScale <= 1) return { x: 0, y: 0 };
    const stage = stageRef.current;
    const maxW = stage ? (stage.clientWidth * (currentScale - 1)) / 2 + 120 : 600;
    const maxH = stage ? (stage.clientHeight * (currentScale - 1)) / 2 + 120 : 600;
    return {
      x: Math.max(-maxW, Math.min(maxW, nextX)),
      y: Math.max(-maxH, Math.min(maxH, nextY)),
    };
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.28 : -0.28;
    setScale(prev => {
      const next = clampScale(prev + delta);
      if (next <= 1) {
        setOffset({ x: 0, y: 0 });
      } else {
        setOffset(cur => clampOffset(cur.x, cur.y, next));
      }
      return next;
    });
  };

  const handleDoubleClick = () => {
    if (scale > 1.05) {
      resetZoom();
    } else {
      setScale(2.5);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !dragStartRef.current || scale <= 1) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.originX + dx, dragStartRef.current.originY + dy, scale));
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const getTouchDistance = (touches: React.TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartRef.current = {
        dist: getTouchDistance(e.touches),
        startScale: scale,
      };
      dragStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        handleDoubleClick();
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;

      if (scale > 1) {
        setIsDragging(true);
        dragStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          originX: offset.x,
          originY: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current && pinchStartRef.current.dist > 0) {
      const currentDist = getTouchDistance(e.touches);
      const nextScale = clampScale(
        pinchStartRef.current.startScale * (currentDist / pinchStartRef.current.dist)
      );
      setScale(nextScale);
      if (nextScale <= 1) {
        setOffset({ x: 0, y: 0 });
      }
      return;
    }

    if (e.touches.length === 1 && dragStartRef.current && scale > 1) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setOffset(clampOffset(dragStartRef.current.originX + dx, dragStartRef.current.originY + dy, scale));
    }
  };

  const handleTouchEnd = () => {
    pinchStartRef.current = null;
    setIsDragging(false);
    dragStartRef.current = null;
  };

  return (
    <div
      id="fullscreen-image-lightbox"
      className="fixed inset-0 z-[90] w-screen h-screen bg-black flex flex-col select-none overflow-hidden"
    >
      {/* Top Floating Control Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-b from-black/90 via-black/65 to-transparent absolute top-0 left-0 right-0 z-20">
        <div className="min-w-0 flex-1">
          <div className="text-xs sm:text-sm font-semibold text-white truncate">
            {current.caption || 'Picha ya Bidhaa'}
          </div>
          {images.length > 1 && (
            <div className="text-[11px] font-mono text-slate-300 mt-0.5 tabular-nums">
              {index + 1} / {images.length}
            </div>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center bg-slate-900/85 border border-slate-700/80 rounded-lg p-0.5 backdrop-blur-md">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={scale <= MIN_ZOOM}
              aria-label="Punguza ukubwa (Zoom Out)"
              title="Zoom Out (-)"
              className="p-2 rounded-md text-slate-200 hover:bg-slate-800 hover:text-white transition disabled:opacity-35"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetZoom}
              title="Rudisha ukubwa wa kawaida (100%)"
              className="px-2 py-1 text-xs font-mono font-semibold text-white hover:bg-slate-800 rounded-md transition tabular-nums min-w-[52px] text-center"
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={scale >= MAX_ZOOM}
              aria-label="Kuza picha (Zoom In)"
              title="Zoom In (+)"
              className="p-2 rounded-md text-slate-200 hover:bg-slate-800 hover:text-white transition disabled:opacity-35"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {scale > 1 && (
              <button
                type="button"
                onClick={resetZoom}
                aria-label="Rudisha Zoom"
                title="Reset Zoom (0)"
                className="p-2 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white transition border-l border-slate-700/80 ml-0.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Funga picha"
            title="Funga (Esc)"
            className="p-2.5 rounded-lg bg-slate-900/90 hover:bg-rose-600 text-white border border-slate-700/80 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Full-Screen Interactive Zoom & Pan Canvas */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`flex-1 w-full h-full flex items-center justify-center overflow-hidden touch-none ${
          scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        <img
          src={current.url}
          alt={current.caption || 'Picha ya bidhaa'}
          draggable={false}
          referrerPolicy="no-referrer"
          className="max-w-full max-h-full w-auto h-auto object-contain select-none"
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transition: isDragging ? 'none' : 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)',
            willChange: 'transform',
          }}
        />
      </div>

      {/* Prev / Next Navigation Arrows */}
      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Picha iliyotangulia"
            className="fixed left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-black/70 hover:bg-slate-800 text-white border border-slate-700/80 backdrop-blur-md transition"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Picha inayofuata"
            className="fixed right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-black/70 hover:bg-slate-800 text-white border border-slate-700/80 backdrop-blur-md transition"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      {/* Bottom Hint & Multi-Image Thumbnail Strip */}
      <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 py-3 flex flex-col items-center gap-2">
        {images.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-0.5">
            {images.map((img, i) => (
              <button
                key={`${img.url}-${i}`}
                type="button"
                onClick={() => {
                  resetZoom();
                  setIndex(i);
                }}
                className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition shrink-0 ${
                  i === index
                    ? 'border-emerald-400 scale-105'
                    : 'border-slate-700/70 opacity-65 hover:opacity-100'
                }`}
              >
                <img
                  src={img.url}
                  alt={`Thumbnail ${i + 1}`}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </button>
            ))}
          </div>
        )}
        <div className="text-[11px] text-slate-300/85 text-center">
          {scale > 1
            ? 'Buruta kusogeza picha • Bonyeza mara mbili kurudisha kawaida'
            : 'Vuta kwa vidole (pinch), bonyeza mara mbili, au tumia + / - kukuza picha'}
        </div>
      </div>
    </div>
  );
};
