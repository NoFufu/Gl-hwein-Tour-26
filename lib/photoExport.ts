/** Alle Gruppenfotos in voller gespeicherter Größe holen, teilen oder als ZIP speichern. */
export type ExportPhoto = { id: string; src: string; place: string; author: string };

const clean = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Foto';

/** Fotos laden (älteste zuerst), Dateinamen mit laufender Nummer, damit die Reihenfolge erhalten bleibt. */
export async function loadPhotoFiles(photos: ExportPhoto[], onProgress: (done: number) => void): Promise<{ files: File[]; failed: number }> {
  const width = String(photos.length).length < 2 ? 2 : String(photos.length).length;
  const files: (File | null)[] = new Array(photos.length).fill(null);
  let done = 0, next = 0;
  const worker = async () => {
    while (next < photos.length) {
      const i = next++, p = photos[i];
      try {
        const res = await fetch(p.src);
        if (!res.ok) throw Error(String(res.status));
        const blob = await res.blob();
        const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        files[i] = new File([blob], `${String(i + 1).padStart(width, '0')} ${clean(p.place)} - ${clean(p.author)}.${ext}`, { type: blob.type || 'image/jpeg' });
      } catch { /* einzelnes Foto fehlt: weiter mit den anderen */ }
      onProgress(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, photos.length) }, worker));
  const ok = files.filter((f): f is File => !!f);
  return { files: ok, failed: photos.length - ok.length };
}

/** Kann dieses Gerät die Dateien direkt teilen (z. B. iPhone: WhatsApp, „Bilder sichern“)? */
export const canShareFiles = (files: File[]) => {
  try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files }); }
  catch { return false; }
};

/** Teilen-Menü öffnen. Gibt false zurück, wenn der Nutzer abgebrochen hat. */
export async function shareFiles(files: File[], title: string) {
  try { await navigator.share({ files, title }); return true; }
  catch (e) { if ((e as Error)?.name === 'AbortError') return false; throw e; }
}

// ---- ZIP ohne Kompression (JPGs sind schon komprimiert), mit UTF-8-Dateinamen ----
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (d: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = crcTable[(c ^ d[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export async function buildZip(files: File[]): Promise<Blob> {
  const enc = new TextEncoder(), parts: BlobPart[] = [], central: Uint8Array<ArrayBuffer>[] = [];
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer()), name = enc.encode(f.name), crc = crc32(data);
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
    lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
    local.set(name, 30);
    const head = new Uint8Array(46 + name.length), cv = new DataView(head.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true); head.set(name, 46);
    parts.push(local, data); central.push(head);
    offset += local.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
