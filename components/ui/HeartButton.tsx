'use client';
import { Heart } from 'lucide-react';

/** Herz für ein Foto: Anzahl + ob du selbst schon geherzt hast. Stoppt den Klick, damit Foto/Vollbild nicht reagieren. */
export default function HeartButton({ count, mine, onToggle, className = '' }: { count: number; mine: boolean; onToggle: () => void; className?: string }) {
  return (
    <button type="button" className={`heart-btn${mine ? ' on' : ''}${className ? ` ${className}` : ''}`} aria-pressed={mine}
      aria-label={mine ? `Herz wegnehmen (${count})` : `Foto herzen (${count})`}
      onClick={e => { e.stopPropagation(); onToggle(); }}>
      <Heart size={17} fill={mine ? 'currentColor' : 'none'} aria-hidden="true" />
      {count > 0 && <span>{count}</span>}
    </button>
  );
}
