'use client';
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { asset } from '../lib/asset';

const RELOADED_KEY = 'glueh26-reloaded-for';
/** Gerade nichts in Arbeit? Keine offene Bewertung oder Eingabe, die beim Neuladen verloren ginge. */
const idle = () => !document.querySelector('dialog[open], .onboard, .map-wrap.big') && !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLSelectElement);

/** Registriert den Service Worker und lädt eine neue Version automatisch (Vergleich mit version.json).
 *  Neu geladen wird nur, wenn gerade nichts offen ist, am liebsten beim Zurückkommen in die App. Sonst erscheint der Hinweis. */
export default function PwaRegister() {
  const [update, setUpdate] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    let reg: ServiceWorkerRegistration | undefined, latest = '';
    if ('serviceWorker' in navigator) navigator.serviceWorker.register(asset('/sw.js'), { scope: asset('/') }).then(r => { reg = r; }, () => {});
    let reloading = false;
    const reload = async () => {
      if (reloading) return;
      // Nur einmal pro Version automatisch, falls der Server noch die alte Seite liefert (sonst Endlosschleife).
      try { if (sessionStorage.getItem(RELOADED_KEY) === latest) return; sessionStorage.setItem(RELOADED_KEY, latest); } catch {}
      reloading = true;
      // Seite am HTTP-Cache vorbei holen, damit nach dem Neuladen wirklich die neue Version da ist.
      try { await fetch(location.pathname, { cache: 'reload' }); } catch {}
      location.reload();
    };
    const check = async () => {
      if (document.hidden) return;
      try {
        const { v } = await (await fetch(asset('/version.json'), { cache: 'no-store' })).json();
        if (v && v !== process.env.NEXT_PUBLIC_BUILD_ID) {
          latest = v;
          setUpdate(true);
          await reg?.update().catch(() => {});
          if (idle()) reload();
        }
      } catch {}
    };
    check();
    const timer = setInterval(check, 2 * 60_000);
    // Schließt man eine Bewertung, kommt die neue Version sofort.
    const settle = setInterval(() => { if (latest && !document.hidden && idle()) reload(); }, 5_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); clearInterval(settle); document.removeEventListener('visibilitychange', check); };
  }, []);
  if (!update) return null;
  return (
    <button type="button" className="update-banner" onClick={() => location.reload()}>
      <RefreshCw size={16} /><span><strong>Neue Version verfügbar</strong><small>Tippen zum Aktualisieren</small></span>
    </button>
  );
}
