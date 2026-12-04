'use client';

import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export type ViewerPhoto = { id?: string; src: string; label: string };
export type ViewerState = { items: ViewerPhoto[]; index: number };

const SWIPE_MIN = 45;

/**
 * Vollbild-Foto mit Wischen nach links/rechts (iPhone + Android), Pfeiltasten und Pfeil-Buttons.
 * Schließen wie bisher: Tippen aufs Bild/den Hintergrund, X oder Zurück/Esc.
 * Nach einem Wischer wird der folgende Klick verschluckt, damit das Wischen nicht schließt.
 */
export default function PhotoViewer({ state, onIndex, onClose, extra }: { state: ViewerState | null; onIndex: (i: number) => void; onClose: () => void; extra?: (photo: ViewerPhoto) => ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number; axis: 'x' | 'y' | null } | null>(null);
  const swallowClickUntil = useRef(0);
  const [drag, setDrag] = useState(0);

  const count = state?.items.length ?? 0;
  const index = state?.index ?? 0;
  const photo = state?.items[index];
  const canPrev = index > 0;
  const canNext = index < count - 1;

  useEffect(() => { if (state) { if (!dialog.current?.open) dialog.current?.showModal(); } else dialog.current?.close(); }, [state]);

  // Nachbarn vorladen, damit beim Wischen sofort das Bild da ist.
  useEffect(() => {
    if (!state) return;
    [index - 1, index + 1].forEach(i => { const p = state.items[i]; if (p) { const img = new Image(); img.src = p.src; } });
  }, [state, index]);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      if (e.key === 'ArrowRight' && index < state.items.length - 1) onIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, index, onIndex]);

  const go = (dir: -1 | 1) => { const i = index + dir; if (i >= 0 && i < count) onIndex(i); };

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) { start.current = null; setDrag(0); return; }
    start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, axis: null };
  };
  const onTouchMove = (e: TouchEvent) => {
    const s = start.current;
    if (!s || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - s.x;
    const dy = e.touches[0].clientY - s.y;
    if (!s.axis && Math.hypot(dx, dy) > 8) s.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (s.axis === 'x') {
      // Am Rand gummiartig bremsen.
      const edge = (dx > 0 && !canPrev) || (dx < 0 && !canNext);
      setDrag(edge ? dx / 4 : dx);
    }
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = start.current;
    start.current = null;
    setDrag(0);
    if (!s || s.axis !== 'x') return;
    const dx = e.changedTouches[0].clientX - s.x;
    swallowClickUntil.current = Date.now() + 350;
    if (dx <= -SWIPE_MIN) go(1);
    else if (dx >= SWIPE_MIN) go(-1);
  };

  const onDialogClick = () => {
    if (Date.now() < swallowClickUntil.current) return;
    onClose();
  };

  return (
    <dialog ref={dialog} className="lightbox" aria-label="Foto" onCancel={onClose} onClose={() => { if (state) onClose(); }} onClick={onDialogClick} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={() => { start.current = null; setDrag(0); }}>
      <button type="button" className="icon-btn lightbox-close" aria-label="Foto schließen"><X /></button>
      {photo && <>
        <div className="lightbox-stage">
          <img key={photo.src} src={photo.src} alt={photo.label} draggable={false} style={drag ? { transform: `translateX(${drag}px)`, transition: 'none' } : undefined} />
          {count > 1 && <>
            <button type="button" className="icon-btn lightbox-nav prev" aria-label="Vorheriges Foto" disabled={!canPrev} onClick={e => { e.stopPropagation(); go(-1); }}><ChevronLeft /></button>
            <button type="button" className="icon-btn lightbox-nav next" aria-label="Nächstes Foto" disabled={!canNext} onClick={e => { e.stopPropagation(); go(1); }}><ChevronRight /></button>
          </>}
        </div>
        <p>{photo.label}{count > 1 && <span className="lightbox-count">{index + 1} / {count}</span>}{extra?.(photo)}</p>
      </>}
    </dialog>
  );
}
