'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Camera, Check, LoaderCircle, MapPin, Navigation, Pencil, Star, Trash2, X } from 'lucide-react';
import { criteria, formatScore, stopNumber, type Stand } from '../lib/data';
import { average, type Review } from '../lib/reviews';
import Avatar from './ui/Avatar';
import CountUp from './ui/CountUp';
import Stars from './ui/Stars';
import NoseBadge from './ui/NoseBadge';
import Radar from './ui/Radar';

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function StandSheet({ stand, reviews, missing, photoOnly = [], onPhotos, ownId, nasenId, isCurrent, onRate, onHere, onRoute, onDelete, onPhoto, onClose, onRename }: {
  stand: Stand; reviews: Review[]; ownId: string;
  /** Gruppenmitglieder, die diesen Stand noch nicht bewertet haben. null = Mitgliederliste unbekannt. */
  missing?: { id: string; name: string }[] | null;
  /** Einträge nur mit Fotos, ohne Bewertung. Zählen nicht in Schnitt und Zähler. */
  photoOnly?: Review[]; onPhotos?: () => void; nasenId: string | null; isCurrent: boolean;
  onRate: () => void; onHere: () => void; onRoute: () => void; onDelete: (review: Review) => Promise<void>; onPhoto: (items: { src: string; label: string }[], index: number) => void; onClose: () => void;
  /** Nur für Admins: Standnamen für die ganze Gruppe ändern. */
  onRename?: (name: string) => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmPhotos, setConfirmPhotos] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(stand.name);
  const [savingName, setSavingName] = useState(false);
  async function rename(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!onRename || !name) return;
    if (name === stand.name) { setRenaming(false); return; }
    setSavingName(true);
    const ok = await onRename(name);
    setSavingName(false);
    if (ok) setRenaming(false);
  }
  useEffect(() => {
    const el = dialog.current, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (el && !el.open) el.showModal();
    return () => { el?.close(); document.body.style.overflow = overflow; };
  }, []);
  const avg = average(reviews.map(r => average(r.values)));
  const perCriterion = criteria.map((_, i) => average(reviews.map(r => r.values[i]).filter(v => v > 0)));
  const own = reviews.find(r => r.authorId === ownId);
  const byOwnThenNew = (a: Review, b: Review) => (a.authorId === ownId ? -1 : b.authorId === ownId ? 1 : b.updated.localeCompare(a.updated));
  const sorted = [...reviews].sort(byOwnThenNew);
  const extra = [...photoOnly].sort(byOwnThenNew);
  const allPhotos = [...sorted, ...extra].flatMap(x => x.photos.map(q => ({ id: q.id, src: q.src, label: `${stand.name} · ${x.author}` })));
  const openPhoto = (id: string) => onPhoto(allPhotos.map(({ src, label }) => ({ src, label })), Math.max(0, allPhotos.findIndex(q => q.id === id)));

  return (
    <dialog ref={dialog} className="sheet stand-sheet" aria-labelledby="stand-title" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-media">
        <img src={stand.image} alt="" width={560} height={210} />
        <button type="button" className="icon-btn sheet-close" aria-label="Schließen" onClick={onClose}><X size={20} /></button>
        {stand.credit && <small className="photo-credit">{stand.credit}</small>}
        <span className="sheet-number">Stopp {stopNumber(stand.id)}{isCurrent && ' · Jetzt hier'}</span>
      </div>
      <div className="sheet-body">
        {renaming ? (
          <form className="rename-stand" onSubmit={rename}>
            <label className="sr-only" htmlFor="stand-rename">Neuer Name</label>
            <input id="stand-rename" autoFocus autoComplete="off" value={newName} maxLength={60} required onChange={e => setNewName(e.target.value)} />
            <button type="submit" className="icon-btn" aria-label="Namen speichern" disabled={savingName || !newName.trim()}>{savingName ? <LoaderCircle className="spin" size={18} /> : <Check size={18} />}</button>
            <button type="button" className="icon-btn" aria-label="Abbrechen" disabled={savingName} onClick={() => { setRenaming(false); setNewName(stand.name); }}><X size={18} /></button>
            <small className="muted">Alle in der Gruppe sehen den neuen Namen sofort. Bewertungen bleiben erhalten.</small>
          </form>
        ) : (
          <div className="stand-title-row">
            <h2 id="stand-title">{stand.name}</h2>
            {onRename && <button type="button" className="icon-btn" aria-label={`${stand.name} umbenennen`} onClick={() => { setNewName(stand.name); setRenaming(true); }}><Pencil size={16} /></button>}
          </div>
        )}
        <p className="sheet-place">{stand.place} · {stand.wine}</p>

        <section className="score-panel" aria-label="Gruppenwertung">
          <div className={`score-big${reviews.length ? '' : ' is-empty'}`}>
            <strong>{reviews.length ? <CountUp value={avg} decimals={1} /> : '–'}</strong>
            <div>
              <Stars value={avg} size={15} />
              <span>{reviews.length === 0 ? 'Noch keine Bewertung' : reviews.length === 1 ? '1 Bewertung' : `${reviews.length} Bewertungen`}</span>
            </div>
          </div>
          {reviews.length > 0 && <div className="radar-wrap"><Radar labels={criteria} group={perCriterion} own={own && own.values.length === criteria.length ? own.values : undefined} />{own && <p className="radar-legend"><i className="g" /> Gruppe <i className="o" /> Du</p>}</div>}
          {reviews.length > 0 && (
            <ul className="criteria-bars">
              {criteria.map((c, i) => (
                <li key={c}><span>{c}</span><i><b style={{ width: `${(perCriterion[i] / 5) * 100}%` }} /></i><em>{formatScore(perCriterion[i])}</em></li>
              ))}
            </ul>
          )}
        </section>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onRoute}><Navigation size={17} /> Route</button>
          <button type="button" className="btn primary" onClick={onRate}>{own ? <><Pencil size={17} /> Meine Bewertung ändern</> : <><Star size={17} /> Jetzt bewerten</>}</button>
        </div>
        {onPhotos && <button type="button" className="btn ghost wide" onClick={onPhotos}><Camera size={17} /> Foto ohne Bewertung</button>}
        {!isCurrent && <button type="button" className="btn ghost wide" onClick={onHere}><MapPin size={17} /> Wir sind jetzt hier</button>}

        {missing && (missing.length
          ? <div className="missing-panel"><h3 className="sheet-heading">Fehlt noch <span>{missing.length}</span></h3>
              <ul className="missing-list">{missing.map(p => <li key={p.id}><Avatar name={p.name} size={22} /><span>{p.id === ownId ? 'Du' : p.name}</span></li>)}</ul></div>
          : reviews.length > 0 && <p className="missing-done"><Check size={15} /> Alle haben hier bewertet.</p>)}

        <h3 className="sheet-heading">Alle Bewertungen <span>{reviews.length}</span></h3>
        {sorted.length === 0 && <p className="empty">Sei die erste Person, die hier bewertet.</p>}
        <ol className="review-list">
          {sorted.map(r => (
            <li key={r.id} className="review">
              <header>
                <Avatar name={r.author} size={36} />
                <div><strong>{r.author}{r.authorId === nasenId && <NoseBadge />}{r.authorId === ownId && <span className="you">Du</span>}</strong><time dateTime={r.updated}>{dateFmt.format(new Date(r.updated))}</time></div>
                <span className="review-score">{formatScore(average(r.values))}</span>
              </header>
              <ul className="chips">{criteria.map((c, i) => <li key={c}>{c} <b>{r.values[i] ?? '–'}</b></li>)}</ul>
              {r.comment && <p className="review-comment">{r.comment}</p>}
              {r.authorId === ownId && (
                <div className="review-own">
                  {confirming
                    ? <><span>Bewertung wirklich löschen?</span><button type="button" className="btn ghost small" onClick={() => setConfirming(false)}>Behalten</button><button type="button" className="btn danger small" onClick={async () => { await onDelete(r); setConfirming(false); }}>Löschen</button></>
                    : <button type="button" className="link-btn" onClick={() => setConfirming(true)}><Trash2 size={14} /> Meine Bewertung löschen</button>}
                </div>
              )}
              {r.photos.length > 0 && (
                <div className="review-photos">
                  {r.photos.map((p, i) => <button key={p.id} type="button" onClick={() => openPhoto(p.id)}><img src={p.thumb || p.src} loading="lazy" decoding="async" alt={`Foto ${i + 1} von ${r.author}`} /></button>)}
                </div>
              )}
            </li>
          ))}
        </ol>

        {extra.length > 0 && <>
          <h3 className="sheet-heading">Fotos ohne Bewertung <span>{extra.reduce((n, r) => n + r.photos.length, 0)}</span></h3>
          <ol className="review-list">
            {extra.map(r => (
              <li key={r.id} className="review">
                <header>
                  <Avatar name={r.author} size={36} />
                  <div><strong>{r.author}{r.authorId === nasenId && <NoseBadge />}{r.authorId === ownId && <span className="you">Du</span>}</strong><time dateTime={r.updated}>{dateFmt.format(new Date(r.updated))}</time></div>
                </header>
                <div className="review-photos">
                  {r.photos.map((p, i) => <button key={p.id} type="button" onClick={() => openPhoto(p.id)}><img src={p.thumb || p.src} loading="lazy" decoding="async" alt={`Foto ${i + 1} von ${r.author}`} /></button>)}
                </div>
                {r.authorId === ownId && (
                  <div className="review-own">
                    {confirmPhotos
                      ? <><span>Deine Fotos hier löschen?</span><button type="button" className="btn ghost small" onClick={() => setConfirmPhotos(false)}>Behalten</button><button type="button" className="btn danger small" onClick={async () => { await onDelete(r); setConfirmPhotos(false); }}>Löschen</button></>
                      : <><button type="button" className="link-btn" onClick={onPhotos}><Pencil size={14} /> Fotos ändern</button><button type="button" className="link-btn" onClick={() => setConfirmPhotos(true)}><Trash2 size={14} /> Löschen</button></>}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </>}

        <details className="sources">
          <summary>Über diesen Stopp · Quellen</summary>
          <p>{stand.description}</p>
          <p>Preise vor Ort prüfen. Die Markierung zeigt den Ortsbereich, keine vermessene Standposition.</p>
          {stand.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}<ArrowUpRight size={13} /></a>)}
        </details>
      </div>
    </dialog>
  );
}
