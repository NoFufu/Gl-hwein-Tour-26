'use client';
import { useEffect, useState } from 'react';
import { Download, LoaderCircle, Share2, X } from 'lucide-react';
import { buildZip, canShareFiles, loadPhotoFiles, saveBlob, shareFiles, type ExportPhoto } from '../lib/photoExport';

const PACK = 30; // WhatsApp & Co. kommen mit kleineren Paketen zuverlässiger klar

/**
 * Alle Fotos der Gruppe exportieren. Zwei Schritte, weil das iPhone das Teilen-Menü
 * nur direkt nach einem Tipp öffnet: erst laden, dann teilen oder als ZIP speichern.
 */
export default function PhotoExport({ photos, group, notify }: { photos: ExportPhoto[]; group: string; notify: (m: string) => void }) {
  const [state, setState] = useState<{ phase: 'idle' } | { phase: 'loading'; done: number } | { phase: 'ready'; files: File[]; failed: number }>({ phase: 'idle' });
  const [busy, setBusy] = useState(false);
  const key = photos.map(p => p.id).join();
  useEffect(() => setState({ phase: 'idle' }), [key]);
  if (!photos.length) return null;

  async function load() {
    setState({ phase: 'loading', done: 0 });
    // Älteste zuerst, damit die Fotos im Chat in der Reihenfolge der Tour ankommen.
    const { files, failed } = await loadPhotoFiles([...photos].reverse(), done => setState({ phase: 'loading', done }));
    if (!files.length) { setState({ phase: 'idle' }); return notify('Die Fotos ließen sich gerade nicht laden. Bitte mit Internet nochmal.'); }
    setState({ phase: 'ready', files, failed });
  }
  async function share(files: File[]) {
    setBusy(true);
    try { if (await shareFiles(files, 'Tour de Glüh – Fotos')) notify('Geteilt.'); }
    catch { notify('Teilen ging nicht. Speicher die Fotos als ZIP.'); }
    finally { setBusy(false); }
  }
  async function zip(files: File[]) {
    setBusy(true);
    try { saveBlob(await buildZip(files), `tour-de-glueh-${group}-fotos.zip`); }
    catch { notify('Die ZIP-Datei ließ sich nicht erstellen.'); }
    finally { setBusy(false); }
  }

  if (state.phase === 'idle') return (
    <button type="button" className="btn ghost wide photo-export-start" onClick={load}><Download size={17} /> Alle {photos.length} Fotos speichern oder teilen</button>
  );
  if (state.phase === 'loading') return (
    <div className="card photo-export" role="status"><LoaderCircle className="spin" size={18} /> <span>Fotos werden geladen … {state.done} / {photos.length}</span></div>
  );
  const { files, failed } = state, shareable = canShareFiles(files);
  const packs = files.length > PACK ? Array.from({ length: Math.ceil(files.length / PACK) }, (_, i) => files.slice(i * PACK, (i + 1) * PACK)) : [];
  return (
    <div className="card photo-export">
      <div className="photo-export-head">
        <strong>{files.length} Fotos bereit</strong>
        <button type="button" className="icon-button" aria-label="Schließen" onClick={() => setState({ phase: 'idle' })}><X size={18} /></button>
      </div>
      <p className="muted">{shareable ? 'Teilen öffnet das Menü vom Handy: direkt in die WhatsApp-Gruppe schicken oder mit „Bilder sichern“ in die Fotos-App.' : 'Als ZIP-Datei speichern, darin sind alle Fotos.'}{failed ? ` ${failed} ${failed === 1 ? 'Foto ließ' : 'Fotos ließen'} sich nicht laden.` : ''}</p>
      {shareable && <button type="button" className="btn primary wide" disabled={busy} onClick={() => share(files)}><Share2 size={17} /> Alle {files.length} teilen</button>}
      {shareable && packs.length > 0 && <>
        <p className="fine">Klappt es nicht auf einmal? In Paketen teilen:</p>
        <div className="photo-export-packs">
          {packs.map((p, i) => <button key={i} type="button" className="btn ghost small" disabled={busy} onClick={() => share(p)}>{i * PACK + 1}–{i * PACK + p.length}</button>)}
        </div>
      </>}
      <button type="button" className={`btn ${shareable ? 'ghost' : 'primary'} wide`} disabled={busy} onClick={() => zip(files)}><Download size={17} /> Als ZIP speichern</button>
    </div>
  );
}
