'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowUpRight, BookOpen, Camera, ImagePlus, Crown, Download, Navigation, KeyRound, Shield, Check, ChevronDown, ChevronRight, Copy, Palette, Images, Map, PartyPopper, Star, Trophy, Users, Wifi, WifiOff, X } from 'lucide-react';
import RatingSheet from '../components/RatingSheet';
import StandSheet from '../components/StandSheet';
import Guide from '../components/Guide';
import AdminView from '../components/AdminView';
import EventBanner from '../components/EventBanner';
import NextPicker from '../components/NextPicker';
import NoseBadge from '../components/ui/NoseBadge';
import NoseSheet from '../components/NoseSheet';
import StyleSheet from '../components/StyleSheet';
import Onboarding, { type NewGroup } from '../components/Onboarding';
import PaperArch from '../components/PaperArch';
import PhotoViewer, { type ViewerState } from '../components/PhotoViewer';
import PhotoExport from '../components/PhotoExport';
import { exportBackup, exportCsv } from '../lib/export';
import { applyTheme, CUP_KEY, DEFAULT_THEME, isCupChoice, THEME_KEY, themeById, type CupChoice } from '../lib/themes';
import Avatar from '../components/ui/Avatar';
import CountUp from '../components/ui/CountUp';
import ShinyText from '../components/ui/ShinyText';
import SpotlightCard from '../components/ui/SpotlightCard';
import Stars from '../components/ui/Stars';
import HeartButton from '../components/ui/HeartButton';
import { formatScore, setStands, stands, stopNumber, type Rating, type Stand } from '../lib/data';
import type { RouteRequest } from '../components/TourMap';
import { average, isRated, TOUR_ID, type PhotoLike, createGroupRecord, createStore, explainError, groupExists, loadAdminKey, saveAdminKey, ADMIN_PROFILE, HOME_GROUP, type GroupEvent, type GroupMeta, type Member, inviteLink, liveConfigured, loadGroupCode, loadProfile, newGroupCode, normalizeCode, reviewId, saveGroupCode, saveProfile, type Profile, type Review, type ReviewStore, type SyncStatus } from '../lib/reviews';

const TourMap = dynamic(() => import('../components/TourMap'), { ssr: false, loading: () => <div className="map-skeleton">Karte wird geladen …</div> });
const BackgroundScene = dynamic(() => import('../components/BackgroundScene'), { ssr: false });

type View = 'tour' | 'ranking' | 'photos' | 'group' | 'admin';
const nav: { id: View; label: string; icon: typeof Map }[] = [
  { id: 'tour', label: 'Tour', icon: Map },
  { id: 'ranking', label: 'Ranking', icon: Trophy },
  { id: 'photos', label: 'Fotos', icon: Images },
  { id: 'group', label: 'Gruppe', icon: Users },
];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Weiche Trennstellen in langen zusammengesetzten Standnamen, damit es auf dem Handy „Weihnachts-pyramide“ heißt und nicht „Weihnachtspy-ramide“. */
const softName = (name: string) => name.replace(/(Weihnachts|Feuerzangen|Glühwein|Winter|Glüh|Advents|Kirch|Stern)(?=\p{Ll}{4,})/gu, '$1\u00AD');
/** „Du, Anna und 3 weitere“ */
function crewLine(names: string[]) {
  if (names.length <= 3) return names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0];
  return `${names.slice(0, 2).join(', ')} und ${names.length - 2} weitere`;
}
const standById = (id: string) => stands.find(s => s.id === id) || stands[0];
const STANDS_CACHE = (g: string) => `glueh26-stands:${g}`;
const SEEN_KEY = 'glueh26-seen-events';
function loadSeen(): string[] { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch { return []; } }
const CURRENT_KEY = 'glueh26-current';
const GUIDE_KEY = 'glueh26-guide-done';
const MAP_KEY = 'glueh26-map';
function loadCurrent() { try { const id = localStorage.getItem(CURRENT_KEY) || ''; return stands.some(s => s.id === id) ? id : ''; } catch { return ''; } }
function saveCurrent(id: string) { try { localStorage.setItem(CURRENT_KEY, id); } catch {} }

export default function Home() {
  const [view, setView] = useState<View>('tour');
  const [profile, setProfile] = useState<Profile>({ id: '', name: '' });
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [store, setStore] = useState<ReviewStore | null>(null);
  const [group, setGroup] = useState('');
  const [gate, setGate] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const unsubscribeRef = useRef<() => void>(() => {});
  // Alle Einträge, auch reine Foto-Einträge ohne Werte. `reviews` (weiter unten) sind nur echte Bewertungen.
  const [allReviews, setReviews] = useState<Review[]>([]);
  const reviews = useMemo(() => allReviews.filter(isRated), [allReviews]);
  // Alle Mitglieder der Gruppe, auch ohne Bewertung. null = Supabase kennt die Liste (noch) nicht.
  const [members, setMembers] = useState<Member[] | null>(null);
  const [likes, setLikes] = useState<PhotoLike[] | null>(null); // null = keine Herzen (Tabelle fehlt oder lokal)
  const [sync, setSync] = useState<SyncStatus>({ online: true, pending: 0, error: '' });
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState(stands[0].id);
  const [current, setCurrent] = useState('');
  const [route, setRoute] = useState<RouteRequest | null>(null);
  const [firstName, setFirstName] = useState(false);
  const [guide, setGuide] = useState(false);
  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [cup, setCup] = useState<CupChoice>('auto');
  const [mapOpen, setMapOpen] = useState(true);
  const [styleOpen, setStyleOpen] = useState(false);
  const [standsVersion, setStandsVersion] = useState(0);
  const [adminKey, setAdminKey] = useState('');
  const [hasAdmin, setHasAdmin] = useState<boolean | null>(null);
  const [adminDraft, setAdminDraft] = useState('');
  const [events, setEvents] = useState<GroupEvent[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [pickNext, setPickNext] = useState(false);
  const [noseOpen, setNoseOpen] = useState(false);
  const [onboard, setOnboard] = useState(false);
  const [invited, setInvited] = useState('');
  const [flashLive, setFlashLive] = useState(false);
  const wasOnline = useRef(false);
  const [meta, setMeta] = useState<GroupMeta>({ nasenmeisterId: null, nasenmeisterName: null });
  const [openStand, setOpenStand] = useState<Stand | null>(null);
  const [rateStand, setRateStand] = useState<Stand | null>(null);
  const [photoMode, setPhotoMode] = useState(false); // Sheet nur für Fotos, ohne Bewertung
  const [askName, setAskName] = useState<null | (() => void)>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [lightbox, setLightbox] = useState<ViewerState | null>(null);
  const [toast, setToast] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nameDialog = useRef<HTMLDialogElement>(null);
  const showPhoto = useCallback((index: number) => setLightbox(v => v && { ...v, index }), []);
  const closePhoto = useCallback(() => setLightbox(null), []);

  const notify = (message: string) => { setToast(message); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 3200); };

  const refresh = useCallback(async (s: ReviewStore) => {
    s.listMembers().then(setMembers, () => {});
    s.listLikes().then(setLikes, () => {});
    try { setReviews(await s.list()); setLoadError(''); }
    catch (e) { setLoadError(`Bewertungen konnten gerade nicht geladen werden. ${explainError(e)}`); }
  }, []);

  const loadStands = useCallback(async (s: ReviewStore, code: string) => {
    if (s.mode !== 'live') { setStands(null); setStandsVersion(v => v + 1); return; }
    try {
      const list = await s.listStands();
      setStands(list);
      try { localStorage.setItem(STANDS_CACHE(code), JSON.stringify(list)); } catch {}
    } catch {
      // Offline: zuletzt bekannte Standliste der Gruppe.
      try { setStands(JSON.parse(localStorage.getItem(STANDS_CACHE(code)) || 'null')); } catch {}
    }
    setStandsVersion(v => v + 1);
  }, []);

  const connect = useCallback(async (code: string) => {
    unsubscribeRef.current();
    setMembers(null); setLikes(null);
    const key = loadAdminKey(code);
    const s = await createStore(() => profileRef.current, code, key);
    setStore(s);
    setAdminKey(s.isAdmin ? key : '');
    setSeen(loadSeen());
    await loadStands(s, code);
    await refresh(s);
    s.listEvents().then(setEvents, () => {});
    if (s.mode === 'live' && !s.isAdmin) s.hasAdmin().then(setHasAdmin, () => setHasAdmin(null));
    const offStands = s.onStands(() => loadStands(s, code));
    const loadMeta = () => s.getMeta().then(setMeta, () => {});
    loadMeta();
    const offMeta = s.onMeta(loadMeta);
    const offEvent = s.onEvent(e => {
      setEvents(list => [e, ...list.filter(x => x.id !== e.id)]);
      if (new Date(e.expiresAt).getTime() > Date.now()) navigator.vibrate?.([180, 80, 180]);
    });
    const offChange = s.subscribe(() => { refresh(s); s.listEvents().then(setEvents, () => {}); });
    setSync(s.status());
    const offStatus = s.onStatus(setSync);
    // Stand der Gruppe übernehmen, den jemand gesetzt hat, während dieses Handy zu war.
    s.getHere().then(h => { if (h && stands.some(x => x.id === h.standId)) { setCurrent(h.standId); saveCurrent(h.standId); setSelected(h.standId); } }, () => {});
    const offHere = s.onHere((id, by) => {
      if (!stands.some(x => x.id === id)) return;
      setCurrent(id); saveCurrent(id); setSelected(id);
      notify(`${by || 'Jemand'}: Wir sind jetzt bei ${standById(id).name}.`);
    });
    unsubscribeRef.current = () => { offChange(); offHere(); offStatus(); offStands(); offEvent(); offMeta(); };
  }, [refresh, loadStands]);

  useEffect(() => {
    (async () => {
      const p = await loadProfile();
      setProfile(p); profileRef.current = p;
      // Neu hier: Einrichtung (Home-Bildschirm, Name, Gruppe) statt Start-Animation und Namensdialog.
      const isNew = !p.name.trim();
      // Einladung kommt als #g=CODE (geteilter Link) oder ?g=CODE (erster Start vom Home-Bildschirm auf dem iPhone).
      // ?g= zählt nur bei der Einrichtung: Die Start-Adresse bleibt für immer, ein späterer Gruppenwechsel soll halten.
      const fromLink = new URLSearchParams(location.hash.slice(1)).get('g') || new URLSearchParams(location.search).get('g');
      if (isNew) setOnboard(true);
      try {
        const t = localStorage.getItem(THEME_KEY);
        setTheme(themeById(t).id); applyTheme(themeById(t));
        const cp = localStorage.getItem(CUP_KEY);
        if (isCupChoice(cp)) setCup(cp);
        if (localStorage.getItem(MAP_KEY) === 'zu') setMapOpen(false);
        if (p.name.trim() && !localStorage.getItem(GUIDE_KEY)) setGuide(true);
      } catch {}
      const c = loadCurrent();
      if (c && stands.some(s => s.id === c)) { setCurrent(c); setSelected(c); }
      let code = loadGroupCode();
      if (isNew) {
        // Gruppe wählt man erst in der Einrichtung. Bis dahin vorläufig verbinden (für den Admin-Code im Namensfeld).
        setInvited(fromLink ? normalizeCode(fromLink) : '');
        code = code || HOME_GROUP;
      } else if (!code) {
        // Wer schon dabei war, bleibt in Levis Runde.
        code = HOME_GROUP; saveGroupCode(code);
      }
      setGroup(code);
      await connect(code);
    })();
    return () => { unsubscribeRef.current(); clearTimeout(toastTimer.current); };
  }, [connect]);

  async function joinGroup(code: string) {
    const c = normalizeCode(code);
    if (c.length < 6) return;
    if (await groupExists(c) === false) return notify('Diese Gruppe gibt es nicht. Prüf den Code nochmal.');
    saveGroupCode(c); setGroup(c); setGate(false);
    await connect(c);
  }

  async function foundGroup() {
    const r = await createGroup();
    if (typeof r === 'string') return notify(r);
    setGate(false);
    notify(`Gruppe ${r.code} steht. Dein Admin-Code: ${r.adminCode}`);
    shareInvite(r.code);
  }
  /** Neue Gruppe anlegen: wer sie erstellt, wird mit einem zufälligen Admin-Code ihr Admin. */
  async function createGroup(): Promise<NewGroup | string> {
    const code = newGroupCode();
    const adminCode = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    try { await createGroupRecord(code, adminCode); }
    catch (e) { return e instanceof Error ? e.message : 'Hat nicht geklappt.'; }
    saveGroupCode(code); saveAdminKey(code, adminCode); setGroup(code);
    await connect(code);
    return { code, adminCode };
  }
  /** Bestehender Gruppe beitreten. Gibt es den Code nicht, kommt ein Hinweis statt einer leeren Gruppe. */
  async function joinFromOnboarding(raw: string): Promise<string | void> {
    const c = normalizeCode(raw);
    if (c.length < 6) return 'Der Gruppencode ist zu kurz.';
    if (await groupExists(c) === false) return 'Diese Gruppe gibt es nicht. Prüf den Code nochmal.';
    saveGroupCode(c); setGroup(c);
    await connect(c);
  }

  useEffect(() => { if (askName) nameDialog.current?.showModal(); else nameDialog.current?.close(); }, [askName]);
  // Verbindung nur kurz bestätigen; dauerhaft sichtbar ist nur ein Problem (offline oder wartende Uploads).
  useEffect(() => {
    const online = store?.mode === 'live' && sync.online;
    if (online && !wasOnline.current) { setFlashLive(true); const t = setTimeout(() => setFlashLive(false), 2600); wasOnline.current = true; return () => clearTimeout(t); }
    if (!online) wasOnline.current = false;
  }, [store, sync.online]);

  // Hat der Admin deinen Namen korrigiert, übernimmt dieses Handy ihn, damit neue Bewertungen nicht wieder den alten tragen.
  useEffect(() => {
    if (store?.mode !== 'live' || sync.pending || !profile.name) return;
    const mine = allReviews.filter(r => r.authorId === profile.id);
    const fixed = mine[0]?.author;
    if (fixed && fixed !== profile.name && mine.every(r => r.author === fixed)) {
      const p = { ...profile, name: fixed };
      setProfile(p); profileRef.current = p; saveProfile(p);
    }
  }, [allReviews, store, sync.pending, profile]);

  // Beim Öffnen in der Gruppe eintragen (auch wer schon länger dabei ist), und nach jedem Namenswechsel.
  useEffect(() => {
    if (store?.mode !== 'live' || onboard || !profile.name.trim()) return;
    store.registerMember(profile.name).then(() => store.listMembers().then(setMembers, () => {}));
  }, [store, onboard, profile.name]);

  const byStand = useMemo(() => {
    const m: Record<string, Review[]> = {};
    for (const s of stands) m[s.id] = [];
    for (const r of reviews) (m[r.standId] ||= []).push(r);
    return m;
  }, [reviews, standsVersion]);
  const standAvg = (id: string) => average((byStand[id] || []).map(r => average(r.values)));
  const people = useMemo(() => {
    const m: Record<string, { name: string; count: number; sum: number }> = {};
    for (const r of reviews) { const e = (m[r.authorId] ||= { name: r.author, count: 0, sum: 0 }); e.count++; e.sum += average(r.values); }
    return Object.entries(m).map(([id, e]) => ({ id, ...e, avg: e.sum / e.count })).sort((a, b) => b.count - a.count);
  }, [reviews]);
  // Tab „Gruppe“: alle Mitglieder, auch ohne Bewertung. Ohne Mitgliederliste in Supabase wie bisher nur, wer bewertet hat.
  const crew = useMemo(() => {
    if (!members) return people;
    type Person = (typeof people)[number];
    const rated: Record<string, Person> = Object.fromEntries(people.map(p => [p.id, p]));
    const all: Record<string, Person> = {};
    for (const m of members) all[m.id] = rated[m.id] ? { ...rated[m.id], name: m.name || rated[m.id].name } : { id: m.id, name: m.name, count: 0, sum: 0, avg: 0 };
    for (const p of people) all[p.id] ||= p;
    if (profile.name.trim()) all[profile.id] ||= { id: profile.id, name: profile.name, count: 0, sum: 0, avg: 0 };
    return Object.values(all).filter(p => p.name.trim()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));
  }, [members, people, profile.id, profile.name]);
  // Wer hat welchen Stand noch nicht bewertet? Nur mit Mitgliederliste, Foto-Einträge ohne Werte zählen nicht.
  const missingAt = useCallback((standId: string) => {
    if (!members) return null;
    const done = new Set((byStand[standId] || []).map(r => r.authorId));
    return crew.filter(p => !done.has(p.id)).map(p => ({ id: p.id, name: p.name }));
  }, [members, crew, byStand]);
  const ownRated = useMemo(() => new Set(reviews.filter(r => r.authorId === profile.id).map(r => r.standId)), [reviews, profile.id]);
  const ranked = useMemo(() => stands.filter(s => byStand[s.id].length).sort((a, b) => standAvg(b.id) - standAvg(a.id) || byStand[b.id].length - byStand[a.id].length), [byStand]); // eslint-disable-line react-hooks/exhaustive-deps
  // Fotos kommen aus allen Einträgen, auch aus Foto-Einträgen ohne Bewertung.
  // Tour-Fotos (ohne Stand) heißen einfach „Tour“. Neueste Einträge zuerst.
  const photos = useMemo(() => [...allReviews].sort((a, b) => b.updated.localeCompare(a.updated)).flatMap(r => {
    const place = r.standId === TOUR_ID ? 'Tour' : stands.find(s => s.id === r.standId)?.name;
    return place ? r.photos.map(p => ({ ...p, author: r.author, place })) : [];
  }), [allReviews, standsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const likeInfo = useMemo(() => {
    const m: Record<string, { count: number; mine: boolean }> = {};
    for (const l of likes || []) { const e = (m[l.photoId] ||= { count: 0, mine: false }); e.count++; if (l.memberId === profile.id) e.mine = true; }
    return m;
  }, [likes, profile.id]);
  async function toggleLike(photoId: string) {
    if (!store || !likes) return;
    const on = !likeInfo[photoId]?.mine, me = profile.id;
    const without = (l: PhotoLike[] | null) => l && l.filter(x => !(x.photoId === photoId && x.memberId === me));
    setLikes(l => on ? [...(without(l) || []), { photoId, memberId: me }] : without(l));
    try { await store.setLike(photoId, on); }
    catch { setLikes(l => on ? without(l) : [...(l || []), { photoId, memberId: me }]); notify('Das Herz ging gerade nicht durch. Bitte gleich nochmal.'); }
  }
  const heart = (id?: string) => likes && id ? <HeartButton count={likeInfo[id]?.count || 0} mine={!!likeInfo[id]?.mine} onToggle={() => toggleLike(id)} /> : null;
  const tourStand: Stand = { ...stands[0], id: TOUR_ID, name: 'Tour-Fotos', place: 'Ohne Stand', wine: '' };
  const photoOnly = useMemo(() => allReviews.filter(r => !isRated(r) && r.photos.length), [allReviews]);
  const now = (current && stands.some(s => s.id === current) ? current : '') || stands.find(s => !ownRated.has(s.id))?.id || stands[0].id;
  const nowStand = standById(now);
  // Gespeicherte Auswahl kann auf einen inzwischen gelöschten Stand zeigen: dann auf den aktuellen Stand fallen.
  const sel = stands.some(s => s.id === selected) ? selected : now;
  const nowIndex = stands.findIndex(s => s.id === now);
  const after = [...stands.slice(nowIndex + 1), ...stands.slice(0, nowIndex)];
  const nextStand = after.find(s => !ownRated.has(s.id)) || after[0];
  const allDone = ownRated.size === stands.length;
  const live = store?.mode === 'live';
  const isAdmin = !!adminKey;
  // Admin benennt einen Stand um. Bewertungen hängen an der Stand-ID, nicht am Namen.
  async function renameStand(id: string, name: string) {
    if (!store) return false;
    try {
      await store.saveStands(stands.map(x => x.id === id ? { ...x, name } : x));
      await loadStands(store, group);
      notify(`Stand heißt jetzt „${name}“.`);
      return true;
    } catch (e) { notify(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'); return false; }
  }
  const syncProblem = live && (!sync.online || sync.pending > 0);
  const isNose = live && !!meta.nasenmeisterId && meta.nasenmeisterId === profile.id;
  const activeEvent = events.find(e => new Date(e.expiresAt).getTime() > Date.now() && !seen.includes(e.id));
  const podium = ranked.map(st => ({ stand: st, avg: standAvg(st.id), count: byStand[st.id].length }));
  const tabs = isAdmin ? [...nav, { id: 'admin' as View, label: 'Admin', icon: Shield }] : nav;
  const hint = live ? 'Deine Bewertung und Fotos sieht die ganze Gruppe.' : 'Noch nicht verbunden: Bewertung und Fotos bleiben vorerst auf diesem Gerät.';

  function withName(next: () => void) {
    if (profile.name.trim()) next();
    else { setNameDraft(''); setAskName(() => next); }
  }
  function chooseTheme(id: string) {
    const t = themeById(id);
    setTheme(t.id); applyTheme(t);
    try { localStorage.setItem(THEME_KEY, t.id); } catch {}
  }
  function chooseCup(c: CupChoice) {
    setCup(c);
    try { localStorage.setItem(CUP_KEY, c); } catch {}
  }
  function toggleMap(open = !mapOpen) {
    setMapOpen(open);
    try { localStorage.setItem(MAP_KEY, open ? 'auf' : 'zu'); } catch {}
  }
  function dismissEvent(id: string) {
    const next = [...seen, id].slice(-50);
    setSeen(next);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch {}
  }
  /** Admin-Code prüfen und als Levi anmelden. Hat die Gruppe noch keinen Admin, richtet der erste Code sie ein. */
  async function loginAdmin(raw: string, openAdmin = true): Promise<string | void> {
    if (!store || store.mode !== 'live') return 'Noch nicht mit der Gruppe verbunden. Versuch es gleich nochmal.';
    const key = raw.trim().toUpperCase();
    let ok = await store.checkAdmin(key).catch(() => false);
    if (!ok && !(await store.hasAdmin().catch(() => true))) {
      try { await store.claimAdmin(key); ok = true; } catch (e) { return e instanceof Error ? e.message : 'Hat nicht geklappt.'; }
    }
    if (!ok) return 'Dieser Admin-Code passt nicht.';
    // In Levis Runde ist der Admin immer „Levi“, in eigenen Gruppen bleibt der eigene Name.
    const p = group === HOME_GROUP ? ADMIN_PROFILE : { ...profileRef.current, name: profileRef.current.name.trim() || 'Admin' };
    setProfile(p); profileRef.current = p; saveProfile(p);
    saveAdminKey(group, key); setAdminDraft('');
    try { localStorage.setItem(GUIDE_KEY, '1'); } catch {}
    await connect(group);
    if (openAdmin) { setView('admin'); notify(`Hallo ${p.name}, du bist als Admin angemeldet.`); }
  }
  async function enterAdmin(e: React.FormEvent) {
    e.preventDefault();
    const problem = await loginAdmin(adminDraft);
    if (problem) notify(problem);
  }
  function leaveAdmin() { saveAdminKey(group, ''); setAdminKey(''); setView('group'); connect(group); }
  function closeGuide() { setGuide(false); try { localStorage.setItem(GUIDE_KEY, '1'); } catch {} }
  function startRating(stand: Stand) { withName(() => { setPhotoMode(false); setRateStand(stand); }); }
  function startPhotos(stand: Stand) { withName(() => { setPhotoMode(true); setRateStand(stand); }); }
  function moveHere(id: string) {
    setCurrent(id); saveCurrent(id); setSelected(id);
    store?.shareHere(id, profile.name.trim());
    notify(live ? `Alle sehen jetzt: ${standById(id).name}.` : `Jetzt hier: ${standById(id).name}.`);
  }
  function startRoute(id: string) {
    setOpenStand(null); setView('tour'); setSelected(id);
    setRoute({ to: id, from: now, n: Date.now() });
    if (!mapOpen) toggleMap(true);
    setTimeout(() => document.getElementById('map-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  }
  async function saveRating(r: Rating) {
    if (!store || !rateStand) return;
    const review: Review = { id: reviewId(rateStand.id, profile.id), standId: rateStand.id, authorId: profile.id, author: profile.name.trim(), ...r };
    // Alle Fotos eines reinen Foto-Eintrags entfernt: Eintrag löschen.
    if (photoMode && !isRated(review) && !review.photos.length) {
      const removed = await store.remove(review);
      await refresh(store);
      notify(removed === 'synced' ? 'Fotos gelöscht.' : 'Gelöscht. Die Gruppe sieht es, sobald wieder Verbindung da ist.');
      return;
    }
    const result = await store.save(review);
    if (photoMode) {
      await refresh(store);
      notify(result === 'synced' ? 'Fotos gespeichert.' : 'Auf dem Handy gespeichert. Wird hochgeladen, sobald es klappt.');
      return;
    }
    // Der Stand bleibt "Jetzt hier", bis jemand auf "Weiter" tippt.
    if (!current) { setCurrent(rateStand.id); saveCurrent(rateStand.id); }
    // Aktuellen Stand fertig bewertet: gleich fragen, wohin es weitergeht.
    const open = stands.filter(x => x.id !== rateStand.id && !ownRated.has(x.id)).length;
    if (rateStand.id === now && open > 0) {
      setSelected(nextStand.id); // Karte springt schon zum vorgeschlagenen nächsten Stand
      setTimeout(() => setPickNext(true), 900);
    }
    await refresh(store);
    notify(result === 'synced' ? 'Bewertung gespeichert. Prost!' : 'Auf dem Handy gespeichert. Wird hochgeladen, sobald es klappt.');
  }
  async function deleteRating(review: Review) {
    if (!store) return;
    try { const result = await store.remove(review); await refresh(store); notify(result === 'synced' ? (isRated(review) ? 'Bewertung gelöscht.' : 'Fotos gelöscht.') : 'Gelöscht. Die Gruppe sieht es, sobald wieder Verbindung da ist.'); }
    catch { notify('Löschen hat nicht geklappt. Bitte erneut versuchen.'); }
  }
  function saveName(e: React.FormEvent) {
    e.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    const changed = name !== profile.name;
    const p = { ...profile, name };
    setProfile(p); profileRef.current = p; saveProfile(p);
    const next = askName; setAskName(null);
    // Umbenennen: auch die schon abgegebenen Bewertungen bekommen den neuen Namen.
    if (renaming && changed && store?.mode === 'live' && profile.name) {
      const before = profile;
      store.renameAuthor(p.id, name).then(() => { refresh(store); notify(`Du heißt jetzt ${name}.`); }, () => {
        setProfile(before); profileRef.current = before; saveProfile(before);
        notify('Umbenennen geht nur mit Verbindung. Versuch es gleich nochmal.');
      });
    }
    setRenaming(false);
    if (firstName) { setFirstName(false); setGuide(true); }
    next?.();
  }
  /** Name aus der Einrichtung. Eine Zahl statt Name ist der Admin-Code. */
  async function nameFromOnboarding(name: string): Promise<'admin' | string | void> {
    if (/^\d{4,}$/.test(name)) {
      // Admin-Code (Levi): die Gruppe, mit der die App gerade verbunden ist, steht damit fest.
      const problem = await loginAdmin(name, false);
      if (problem) return problem;
      saveGroupCode(group);
      return 'admin';
    }
    const p = { ...profileRef.current, name };
    setProfile(p); profileRef.current = p; saveProfile(p);
  }
  function finishOnboarding() {
    setOnboard(false);
    try { localStorage.setItem(GUIDE_KEY, '1'); } catch {}
    const admin = profileRef.current.id === ADMIN_PROFILE.id;
    if (admin) setView('admin');
    notify(admin ? 'Alles bereit. Unter „Admin“ kannst du die Gruppe vorbereiten.' : `Willkommen in der Runde, ${profileRef.current.name}!`);
  }
  function changeView(v: View) { setView(v); window.scrollTo({ top: 0, behavior: 'instant' }); }
  const share = () => shareInvite(group);
  async function shareInvite(code: string) {
    const url = code ? inviteLink(code) : location.href.split('#')[0];
    try {
      if (navigator.share) await navigator.share({ title: 'Tour de Glüh', url });
      else { await navigator.clipboard.writeText(url); notify('Link kopiert.'); }
    } catch {}
  }
  const ownRating = (s: Stand): Rating | undefined => { const r = allReviews.find(x => x.standId === s.id && x.authorId === profile.id); return r && { values: r.values, comment: r.comment, photos: r.photos, updated: r.updated }; };

  return (
    <div className={`app${view === 'ranking' ? ' no-now' : ''}`}>
      <a className="skip-link" href="#inhalt">Zum Inhalt springen</a>
      <BackgroundScene palette={themeById(theme).scene} />
      {onboard && <Onboarding invited={invited} suggested="" onName={nameFromOnboarding} onJoin={joinFromOnboarding} onCreate={createGroup} onShare={shareInvite} onDone={finishOnboarding} />}
      {(syncProblem || flashLive) && !gate && (
        <button type="button" className={`status-pill ${syncProblem ? 'warn' : 'ok'}`} onClick={() => changeView('group')} role="status">
          {syncProblem ? <WifiOff size={14} /> : <Wifi size={14} />}
          {!sync.online ? (sync.pending ? `Offline · ${sync.pending} wartet` : 'Offline') : sync.pending ? `${sync.pending} wartet auf Upload` : 'Live verbunden'}
        </button>
      )}

      <main className="content" id="inhalt">
        {gate && <section className="gate">
          <ShinyText>Willkommen</ShinyText>
          <h1>Eure Runde<br />beitreten.</h1>
          <p>Gib den Gruppencode ein, den du per Link oder Nachricht bekommen hast. Oder gründe eine neue Gruppe und lade deine Leute ein.</p>
          <form className="card gate-form" onSubmit={e => { e.preventDefault(); joinGroup(codeDraft); }}>
            <label htmlFor="code-input">Gruppencode</label>
            <input id="code-input" value={codeDraft} onChange={e => setCodeDraft(e.target.value.toUpperCase())} placeholder="GLUEH-XXXXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <button type="submit" className="btn primary wide" disabled={normalizeCode(codeDraft).length < 6}>Beitreten</button>
          </form>
          <button type="button" className="btn ghost wide" onClick={foundGroup}>Neue Gruppe gründen & Link teilen</button>
          {group && <button type="button" className="btn ghost wide" onClick={() => setGate(false)}>Abbrechen</button>}
        </section>}
        {!gate && loadError && <p className="notice" role="alert">{loadError}</p>}

        {!gate && view === 'tour' && <>
          <section className="hero">
            <div className="hero-copy">
              <button type="button" className="how-link" onClick={() => setGuide(true)}><BookOpen size={15} /> So funktioniert's</button>
              <h1>Tour de<br />Glüh <em>26</em></h1>
              <button type="button" className="style-chip" onClick={() => setStyleOpen(true)}><Palette size={15} aria-hidden="true" /> Design</button>
              {isNose && <button type="button" className="nose-btn" onClick={() => setNoseOpen(true)}><span aria-hidden="true">👃</span> Nasenmeister-Ansage</button>}
            </div>
            <div className="hero-cup">
              <PaperArch theme={theme} cup={cup === 'auto' ? themeById(theme).cup : cup} />
            </div>
          </section>

          <section className="progress-card" aria-label="Fortschritt der Tour">
            <div className="progress-top">
              <p><strong><CountUp value={ownRated.size} /></strong> von {stands.length} Stopps bewertet</p>
              <span>{plural(reviews.length, 'Bewertung', 'Bewertungen')} von {plural(people.length, 'Person', 'Leuten')}</span>
            </div>
            <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={stands.length} aria-valuenow={ownRated.size}>
              {stands.map(st => <i key={st.id} className={ownRated.has(st.id) ? 'on' : st.id === now ? 'now' : ''} />)}
            </div>
          </section>

          <section className={`card map-card${mapOpen ? '' : ' is-closed'}`} id="map-card">
            <button type="button" className="card-head map-toggle" aria-expanded={mapOpen} aria-controls="tour-map" onClick={() => toggleMap()}>
              <h2>Durch die Altstadt</h2>
              <span className="map-toggle-hint">{mapOpen ? 'Zuklappen' : 'Karte zeigen'}<ChevronDown size={18} aria-hidden="true" /></span>
            </button>
            {mapOpen && <div id="tour-map" className="map-body"><TourMap key={standsVersion} selected={sel} current={now} ratedIds={[...ownRated]} route={route} onSelect={id => { setSelected(id); }} onRouteClose={() => setRoute(null)} /></div>}
            <div className="map-selected">
              <button type="button" className="map-selected-main" onClick={() => setOpenStand(standById(sel))}>
                <span className="num">{stopNumber(sel)}</span>
                <span><strong>{standById(sel).name}{sel === now && <em className="here-tag">Jetzt hier</em>}</strong><small>{plural((byStand[sel] || []).length, 'Bewertung', 'Bewertungen')} · ansehen</small></span>
              </button>
              <button type="button" className="btn ghost small route-btn" onClick={() => startRoute(sel)} aria-label={`Route zu ${standById(sel).name}`}><Navigation size={15} /> Route</button>
            </div>
          </section>

          <section>
            <div className="section-head"><h2>Alle Stände</h2></div>
            <div className="stand-list">
              {stands.map(s => {
                const rs = byStand[s.id], avg = standAvg(s.id), done = ownRated.has(s.id);
                return (
                  <SpotlightCard key={s.id} className={`stand-card${done ? ' is-done' : ''}${s.id === now ? ' is-now' : ''}`} onClick={() => setOpenStand(s)} label={`${s.name}, ${plural(rs.length, 'Bewertung', 'Bewertungen')}`}>
                    <span className="stand-thumb"><img src={s.thumb || s.image} alt="" width={64} height={76} loading="lazy" decoding="async" />{done && <span className="tick" aria-hidden="true"><Check size={22} strokeWidth={3} /></span>}</span>
                    <span className="stand-main">
                      <span className="stand-num">{stopNumber(s.id)}{s.id === now && <span className="here-tag">Jetzt hier</span>}{done && <span className="done"><Check size={11} /> abgehakt</span>}</span>
                      <strong>{s.name}</strong>
                      <small>{s.place} · {s.wine}</small>
                      <span className="stand-meta">
                        {(() => { const miss = missingAt(s.id); return miss && (miss.length
                          ? <span className="stand-missing">Fehlt noch: {crewLine(miss.map(p => p.id === profile.id ? 'Du' : p.name))}</span>
                          : rs.length > 0 && <span className="stand-missing all-done"><Check size={12} /> Alle haben bewertet</span>); })()}
                        {rs.length ? <><Stars value={avg} size={13} /><b>{formatScore(avg)}</b><span className="raters"><span className="stack">{rs.slice(0, 3).map(r => <Avatar key={r.id} name={r.author} size={18} />)}</span><span className="count">von {rs[0].author}{rs.length > 1 && ` + ${rs.length - 1}`}</span></span></> : <span className="count">Noch keine Bewertung</span>}
                      </span>
                    </span>
                  </SpotlightCard>
                );
              })}
            </div>
          </section>
        </>}

        {!gate && view === 'ranking' && <>
          <PageHead label="Gruppenwertung" title="Ranking" sub="Durchschnitt aller Bewertungen der Gruppe." />
          {ranked.length === 0 ? (
            <div className="card empty-card"><Trophy size={30} /><h2>Noch kein Favorit</h2><p>Sobald jemand bewertet, entsteht hier das Ranking.</p><button type="button" className="btn primary" onClick={() => changeView('tour')}>Zu den Ständen</button></div>
          ) : <>
            <ol className="podium">
              {ranked.slice(0, 3).map((s, i) => (
                <li key={s.id} className={`place-${i + 1}`}>
                  <button type="button" onClick={() => setOpenStand(s)}>
                    <img src={s.thumb || s.image} alt="" width={96} height={96} />
                    {i === 0 && <span className="crown" aria-hidden="true"><Crown size={22} /></span>}
                    <span className="medal">{i + 1}</span>
                    <strong>{softName(s.name)}</strong>
                    <span className="podium-score"><CountUp value={standAvg(s.id)} decimals={1} /></span>
                    <small>{plural(byStand[s.id].length, 'Bewertung', 'Bewertungen')}</small>
                  </button>
                  <span className="pedestal" aria-hidden="true">{i + 1}</span>
                </li>
              ))}
            </ol>
            {ranked.slice(0, 3).some(s => byStand[s.id].length < 3) && <p className="fine rank-hint">Noch wenige Stimmen, das Ranking kann sich noch drehen.</p>}
            {ranked.length > 3 && <ol className="rank-bars" aria-label="Weitere Plätze">
              {ranked.slice(3).map((s, i) => (
                <li key={s.id}><button type="button" onClick={() => setOpenStand(s)}>
                  <span className="rank">{i + 4}</span>
                  <span className="rank-bar-main"><strong>{s.name}</strong><i><b style={{ width: `${(standAvg(s.id) / 5) * 100}%` }} /></i></span>
                  <b>{formatScore(standAvg(s.id))}</b>
                </button></li>
              ))}
            </ol>}
            <ol className="rank-list" start={4}>
              {ranked.slice(3).map((s, i) => (
                <li key={s.id}><button type="button" onClick={() => setOpenStand(s)}><span className="rank">{i + 4}</span><span><strong>{s.name}</strong><small>{plural(byStand[s.id].length, 'Bewertung', 'Bewertungen')}</small></span><b>{formatScore(standAvg(s.id))}</b></button></li>
              ))}
            </ol>
          </>}
          {stands.length > ranked.length && <p className="fine">Noch ohne Bewertung: {stands.filter(s => !byStand[s.id].length).map(s => s.name).join(', ')}.</p>}
        </>}

        {!gate && view === 'photos' && <>
          <PageHead label="Winter 2026" title="Momente" sub={photos.length ? plural(photos.length, 'Foto', 'Fotos') + ' aus der Gruppe' : 'Fotos aus der Gruppe erscheinen hier.'} />
          <div className="photo-add">
            <button type="button" className="btn ghost" onClick={() => startPhotos(nowStand)} aria-label={`Foto bei ${nowStand.name}, ohne Bewertung`}><Camera size={17} /> <span>Foto am Stand</span></button>
            <button type="button" className="btn ghost" onClick={() => startPhotos(tourStand)}><ImagePlus size={17} /> <span>Foto ohne Stand</span></button>
          </div>
          <PhotoExport photos={photos} group={group || 'lokal'} notify={notify} />
          {photos.length === 0 && <div className="card empty-card"><Camera size={30} /><h2>Noch keine Fotos</h2><p>Mach ein Foto, mit oder ohne Bewertung, oder einfach so von unterwegs.</p></div>}
          <div className="masonry">
            {photos.map((p, i) => (
              <div key={p.id} className="photo">
                <button type="button" className="photo-open" onClick={() => setLightbox({ items: photos.map(q => ({ id: q.id, src: q.src, label: `${q.place} · ${q.author}` })), index: i })}>
                  <img src={p.thumb || p.src} alt={`${p.place}, Foto von ${p.author}`} width={360} height={270} loading="lazy" decoding="async" /><span><strong>{p.place}</strong><small>{p.author}</small></span>
                </button>
                {heart(p.id)}
              </div>
            ))}
          </div>
        </>}

        {!gate && view === 'group' && <>
          <PageHead label="Eure Runde" title="Gruppe" sub={members
            ? `${plural(crew.length, 'Person', 'Leute')} dabei · ${people.length ? `${people.length} ${people.length === 1 ? 'hat' : 'haben'} schon bewertet` : 'noch keine Bewertung'}.`
            : people.length ? `${plural(people.length, 'Person hat', 'Leute haben')} schon bewertet.` : 'Noch hat niemand bewertet.'} />
          {(!live || syncProblem) && <section className="card sync-card">
            <WifiOff size={20} />
            <div>
              <strong>{!live ? 'Nur auf diesem Gerät' : sync.pending ? plural(sync.pending, 'Änderung wartet', 'Änderungen warten') + ' auf Upload' : 'Gerade offline'}</strong>
              <p>{!live ? 'Die gemeinsame Datenbank ist noch nicht eingerichtet. Bis dahin siehst du nur deine eigenen Bewertungen.'
                : sync.pending ? 'Alles ist auf deinem Handy gespeichert und wird automatisch nachgeschickt.'
                : 'Du siehst den letzten Stand. Neue Bewertungen werden nachgeschickt.'}</p>
              {live && sync.error && <p className="sync-error">Grund: {sync.error}</p>}
              {live && sync.pending > 0 && <button type="button" className="btn ghost small" onClick={() => store?.flush()}>Jetzt erneut senden</button>}
            </div>
          </section>}
          {crew.length > 0 && <details className="card crew" open>
            <summary>
              <span className="crew-faces" aria-hidden="true">{crew.slice(0, 5).map(p => <Avatar key={p.id} name={p.name} size={30} />)}</span>
              <span className="crew-names">{crewLine(crew.map(p => p.id === profile.id ? 'Du' : p.name))}</span>
              <ChevronDown size={18} className="crew-chevron" />
            </summary>
            <ul className="people">
              {crew.map(p => <li key={p.id}><Avatar name={p.name} size={34} /><span className="person"><strong>{p.name}{p.id === meta.nasenmeisterId && <NoseBadge compact />}{p.id === profile.id && <span className="you">Du</span>}</strong><small>{p.count ? `${plural(p.count, 'Stand', 'Stände')} bewertet · im Schnitt ${formatScore(p.avg)}` : 'Noch nichts bewertet'}</small></span><span className="progress"><i style={{ width: `${(p.count / stands.length) * 100}%` }} /></span></li>)}
            </ul>
          </details>}
          <button type="button" className="btn primary wide" onClick={share}><Copy size={17} /> Freunde einladen</button>
          {live && group && <p className="fine">Gruppencode <span className="code-inline tabular">{group}</span> · Wer den Link hat, kann mitbewerten.</p>}
          <button type="button" className="btn ghost wide" onClick={() => setStyleOpen(true)}><Palette size={17} /> Design & Tasse ändern</button>
          <button type="button" className="btn ghost wide" onClick={() => setGuide(true)}><BookOpen size={17} /> Anleitung & Handy-Check</button>
          <section className="card export-card">
            <div className="card-head"><h2>Sichern</h2><span className="pill">{plural(reviews.length, 'Bewertung', 'Bewertungen')}</span></div>
            <div className="admin-body">
              <p className="muted">Alle Bewertungen der Gruppe als Tabelle, mit Ranking. Öffnet sich in Excel, Numbers oder Google Sheets.</p>
              <button type="button" className="btn ghost wide" disabled={!reviews.length} onClick={() => exportCsv(group || 'lokal', stands, reviews)}><Download size={17} /> Als Tabelle speichern (CSV)</button>
              {isAdmin && <button type="button" className="btn ghost wide" onClick={() => exportBackup(group, stands, allReviews, meta)}><Download size={17} /> Komplett-Backup (JSON)</button>}
            </div>
          </section>
          <div className="group-links">
            <button type="button" className="link-btn" onClick={() => { setNameDraft(profile.name); setRenaming(true); setAskName(() => () => {}); }}>Du bist als {profile.name || 'Gast'} dabei · Namen ändern</button>
            {live && <button type="button" className="link-btn" onClick={() => { setCodeDraft(''); setGate(true); window.scrollTo({ top: 0 }); }}>Andere Gruppe beitreten oder erstellen</button>}
            {live && group && !isAdmin && (adminOpen
              ? <form className="admin-login" onSubmit={enterAdmin}><input value={adminDraft} onChange={e => setAdminDraft(e.target.value.toUpperCase())} placeholder={hasAdmin === false ? 'Code festlegen' : 'Admin-Code'} inputMode="numeric" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-label="Admin-Code" autoFocus /><button type="submit" className="btn ghost small" disabled={adminDraft.trim().length < 4}>Freischalten</button></form>
              : <button type="button" className="link-btn" onClick={() => setAdminOpen(true)}><KeyRound size={13} /> Admin-Login</button>)}
          </div>
          <details className="sources">
            <summary>Standliste 2026 & Quellen</summary>
            <p>Die Glühweinstände der Standliste 2026 für die Innenstadt. Markt vom 19.11. bis 30.12.2026, So bis Do 12 bis 21 Uhr, Fr/Sa 12 bis 22 Uhr. Preise und genaue Standpositionen sind nicht gesichert.</p>
            {stands.map(s => <div key={s.id}><strong>{s.name} · {s.place}</strong>{s.sources.map(src => <a key={src.url} href={src.url} target="_blank" rel="noreferrer">{src.title}<ArrowUpRight size={12} /></a>)}</div>)}
            <p>Karte: MapLibre, OpenFreeMap, OpenStreetMap. Bilder: eigene Illustrationen.</p>
          </details>
        </>}

        {!gate && view === 'admin' && isAdmin && store && <>
          <PageHead label="Nur für Admins" title="Admin" sub="Events erscheinen sofort bei allen in der Gruppe. Änderungen an Ständen sehen alle beim nächsten Laden." />
          <AdminView group={group} store={store} stands={stands} adminKey={adminKey} adminName={profile.name} selfId={profile.id} currentId={now} events={events} people={crew.some(x => x.id === profile.id) ? crew : [{ id: profile.id, name: profile.name }, ...crew]} meta={meta} reviews={allReviews}
            onStandsSaved={() => loadStands(store, group)} onReviewsChanged={() => { refresh(store); store.getMeta().then(setMeta, () => {}); store.listEvents().then(setEvents, () => {}); }} notify={notify} />
          <button type="button" className="link-btn" onClick={leaveAdmin}>Admin auf diesem Handy abmelden</button>
        </>}
      </main>

      {!gate && <div className="bottom-ui">
      {view !== 'ranking' && <div className="now-bar" aria-label="Aktueller Stand">
        <button type="button" className="now-info" onClick={() => setPickNext(true)} aria-label={`Jetzt hier: ${nowStand.name}. Stand wechseln`}>
          <span className="now-num">{stopNumber(now)}</span>
          <span><small>Jetzt hier · <u>wechseln</u></small><strong>{nowStand.name}</strong></span>
        </button>
        {!ownRated.has(now)
          ? <button type="button" className="btn primary small" onClick={() => startRating(nowStand)}><Star size={15} /> Bewerten</button>
          : allDone
            ? <button type="button" className="btn ghost small" onClick={() => changeView('ranking')}><PartyPopper size={15} /> Ranking</button>
            : <button type="button" className="btn ghost small" onClick={() => setPickNext(true)}>Nächster Stand <ChevronRight size={15} /></button>}
      </div>}

      <nav className={`dock${isAdmin ? ' five' : ''}`} aria-label="Hauptnavigation">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => changeView(id)}><Icon size={20} /><span>{label}</span></button>
        ))}
      </nav>
      </div>}

      {openStand && <StandSheet key={openStand.id} stand={stands.find(x => x.id === openStand.id) ?? openStand} missing={missingAt(openStand.id)} onRename={isAdmin && live && store ? name => renameStand(openStand.id, name) : undefined} reviews={byStand[openStand.id] || []} photoOnly={photoOnly.filter(r => r.standId === openStand.id)} onPhotos={() => { const s = openStand; setOpenStand(null); startPhotos(s); }} ownId={profile.id} nasenId={meta.nasenmeisterId} isCurrent={openStand.id === now} onHere={() => moveHere(openStand.id)} onRoute={() => startRoute(openStand.id)} onClose={() => setOpenStand(null)} onRate={() => { const s = openStand; setOpenStand(null); startRating(s); }} onDelete={deleteRating} onPhoto={(items, index) => setLightbox({ items, index })} />}
      {activeEvent && !gate && <EventBanner key={activeEvent.id} event={activeEvent} stand={activeEvent.standId ? stands.find(x => x.id === activeEvent.standId) : undefined} podium={podium}
        onRoute={id => startRoute(id)} onClose={() => dismissEvent(activeEvent.id)} />}
      {styleOpen && <StyleSheet theme={theme} cup={cup} onTheme={chooseTheme} onCup={chooseCup} onClose={() => setStyleOpen(false)} />}
      {noseOpen && store && <NoseSheet onClose={() => setNoseOpen(false)} onSend={async (title, body) => {
        try { await store.sendEvent({ kind: 'nase', title, body, standId: null, endsAt: null }); notify('Ansage an alle geschickt.'); }
        catch (e) { notify(e instanceof Error ? e.message : 'Senden hat nicht geklappt.'); throw e; }
      }} />}
      {pickNext && <NextPicker stands={stands} current={nowStand} suggestion={nextStand.id} ownRated={ownRated} byStand={byStand}
        onPick={id => { setPickNext(false); moveHere(id); }} onClose={() => setPickNext(false)} />}
      {guide && !askName && <Guide theme={theme} onTheme={chooseTheme} onClose={closeGuide} />}
      {rateStand && <RatingSheet key={`${rateStand.id}:${photoMode}`} photoOnly={photoMode} stand={rateStand} rating={ownRating(rateStand)} hint={hint} current={rateStand.id === now || rateStand.id === TOUR_ID ? undefined : nowStand} onSwitch={() => { setRateStand(null); (photoMode ? startPhotos : startRating)(nowStand); }} onClose={() => setRateStand(null)} onSave={saveRating} />}

      <dialog ref={nameDialog} className="sheet name-dialog" aria-labelledby="name-title" onCancel={e => { if (firstName) e.preventDefault(); else { setAskName(null); setRenaming(false); } }}>
        <form onSubmit={saveName}>
          <div className="sheet-top"><h2 id="name-title">{firstName ? 'Hi! Wie heißt du?' : renaming ? 'Namen ändern' : 'Wie heißt du?'}</h2>{!firstName && <button type="button" className="icon-btn" aria-label="Schließen" onClick={() => { setAskName(null); setRenaming(false); }}><X size={20} /></button>}</div>
          {renaming && profile.name
            ? <p className="muted rename-warn">Die Gruppe kennt dich als <strong>{profile.name}</strong>. Bitte nur ändern, wenn der Name falsch ist, damit alle wissen, wer was bewertet hat. Deine bisherigen Bewertungen bekommen den neuen Namen.</p>
            : <p className="muted">So sieht die Gruppe, wer bewertet hat. Wähl ihn mit Bedacht, ändern geht später nur über „Gruppe“.</p>}
          <label htmlFor="name-input">Dein Name</label>
          <input id="name-input" value={nameDraft} onChange={e => setNameDraft(e.target.value)} maxLength={30} required autoComplete="given-name" />
          <button className="btn primary wide" type="submit"><Check size={18} /> Speichern</button>
        </form>
      </dialog>
      <PhotoViewer state={lightbox} onIndex={showPhoto} onClose={closePhoto} extra={p => heart(p.id)} />
      {toast && <div className="toast" role="status"><Check size={17} />{toast}</div>}
    </div>
  );
}

function PageHead({ label, title, sub }: { label: string; title: string; sub: string }) {
  return <div className="page-head"><ShinyText>{label}</ShinyText><h1>{title}</h1><p>{sub}</p></div>;
}
