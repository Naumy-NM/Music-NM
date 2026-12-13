/*
 * MUSIC NM Production Proof — one-download evidence package (prototype v2)
 *
 * Captures safe metadata from MUSIC NM Library, hashes cached/output audio with
 * SHA-256, records user-declared human contributions, and exports JSON/PDF.
 *
 * IMPORTANT: this version stores records locally in the browser's IndexedDB.
 * It is NOT an independent server timestamp, copyright registration, license,
 * or proof that AI-only output is human-authored. Server-signed receipts are
 * intentionally disabled until the new Cloudflare account, D1 database, and
 * authenticated member backend have been configured.
 */
(() => {
  "use strict";
  if (window.__SONGNMFY_PRODUCTION_PROOF_V2__) return;
  window.__SONGNMFY_PRODUCTION_PROOF_V2__ = true;

  const LIBRARY_KEY = "SONGNMFY_library";
  const AUDIO_DB = "SONGNMFY_audio_v1";
  const AUDIO_STORE = "blobs";
  const PROOF_DB = "SONGNMFY_proofs_v1";
  const PROOF_DB_VERSION = 1;
  const STORE_PROOFS = "proofs";
  const STORE_EVENTS = "events";
  const STORE_ATTACHMENTS = "attachments";
  const MAX_HASH_BYTES = 100 * 1024 * 1024;
  const MAX_TEXT = 10000;
  const appRoot = document.getElementById("root");
  let modal = null;
  let activeProofId = null;
  let proofCache = [];
  let scanTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const asText = (value, max = MAX_TEXT) => typeof value === "string" ? value.slice(0, max) : "";
  const iso = (value) => {
    const date = new Date(Number(value) || value || Date.now());
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  };
  const providerName = (track) => {
    const route = String(track.apiRoute || "").toLowerCase();
    const base = String(track.apiBase || "").toLowerCase();
    if (route.includes("apiframe") || base.includes("apiframe")) return "Apiframe";
    if (route.includes("sunoapi") || base.includes("sunoapi.org")) return "SunoAPI.org";
    if (route.includes("kie") || base.includes("kie.ai")) return "Kie.ai";
    return "Tidak terdeteksi";
  };
  const recordKind = (track) => {
    const kind = String(track.recordInfoKind || "").toLowerCase();
    if (String(track.version || "").toLowerCase() === "upload") return "uploaded-source";
    return kind === "cover" ? "cover" : kind === "generate" ? "generate" : "other";
  };

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB tidak tersedia di browser ini."));
      const request = indexedDB.open(PROOF_DB, PROOF_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PROOFS)) db.createObjectStore(STORE_PROOFS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_EVENTS)) db.createObjectStore(STORE_EVENTS, { keyPath: "eventId" });
        if (!db.objectStoreNames.contains(STORE_ATTACHMENTS)) db.createObjectStore(STORE_ATTACHMENTS, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Gagal membuka database bukti."));
    });
  }

  async function dbRequest(storeName, mode, action) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const request = action(store);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Operasi database gagal."));
        tx.onabort = () => reject(tx.error || new Error("Transaksi database dibatalkan."));
      });
    } finally { db.close(); }
  }
  const getAll = (store) => dbRequest(store, "readonly", (s) => s.getAll());
  const getOne = (store, key) => dbRequest(store, "readonly", (s) => s.get(key));
  const putOne = (store, value) => dbRequest(store, "readwrite", (s) => s.put(value));
  const deleteOne = (store, key) => dbRequest(store, "readwrite", (s) => s.delete(key));

  async function sha256Blob(blob) {
    if (!(blob instanceof Blob)) throw new Error("File yang akan di-hash tidak valid.");
    if (blob.size <= 0 || blob.size > MAX_HASH_BYTES) throw new Error("Ukuran file kosong atau lebih dari 100 MB.");
    if (!window.crypto?.subtle) throw new Error("SHA-256 memerlukan HTTPS atau localhost dan browser modern.");
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function canonical(value) {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  async function sha256Text(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function safePromptMetadata(body) {
    let value = body;
    if (typeof value === "string") {
      try { value = JSON.parse(value); } catch { return { rawText: value.slice(0, 3000) }; }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    // Explicit allow-list: never copy Authorization, API keys, secrets, callbacks, or arbitrary payload fields.
    const allow = new Set([
      "title", "prompt", "lyrics", "style", "styleTags", "negativeTags", "instrumental",
      "model", "modelName", "model_name", "customMode", "vocalGender", "vocal_gender",
      "styleWeight", "weirdnessConstraint", "audioWeight", "personaModel", "seed", "tags", "mv"
    ]);
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (!allow.has(key)) continue;
      if (typeof item === "string") out[key] = item.slice(0, key === "lyrics" || key === "prompt" ? 12000 : 1000);
      else if (typeof item === "number" || typeof item === "boolean") out[key] = item;
      else if (Array.isArray(item)) out[key] = item.filter((v) => typeof v === "string" || typeof v === "number").slice(0, 50);
    }
    return out;
  }

  function readLibrary() {
    try {
      const raw = localStorage.getItem(LIBRARY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === "object" && item.id) : [];
    } catch { return []; }
  }

  async function readCachedAudio(trackId) {
    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(AUDIO_DB);
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(AUDIO_STORE)) { db.close(); return resolve(null); }
          try {
            const tx = db.transaction(AUDIO_STORE, "readonly");
            const get = tx.objectStore(AUDIO_STORE).get(String(trackId));
            get.onsuccess = () => {
              const row = get.result;
              db.close();
              resolve(row?.blob instanceof Blob ? row.blob : null);
            };
            get.onerror = () => { db.close(); resolve(null); };
          } catch { db.close(); resolve(null); }
        };
      } catch { resolve(null); }
    });
  }

  function makeProofId(track) {
    const seed = `${track.id}|${track.taskId || ""}|${track.createdAt || ""}`;
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    const suffix = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
    const date = new Date(Number(track.createdAt) || Date.now());
    const datePart = Number.isNaN(date.getTime()) ? "UNDATED" : date.toISOString().slice(0, 10).replace(/-/g, "");
    return `SNF-${datePart}-${suffix}`;
  }

  async function appendEvent(proof, type, details = {}) {
    const event = {
      eventId: `${proof.id}:${Date.now()}:${Math.random().toString(16).slice(2, 8)}`,
      proofId: proof.id,
      sequence: (Number(proof.localEventCount) || 0) + 1,
      eventType: type,
      clientTime: new Date().toISOString(),
      details,
      previousEventHash: proof.localEventHead || null,
    };
    event.eventHash = await sha256Text(canonical(event));
    proof.localEventCount = event.sequence;
    proof.localEventHead = event.eventHash;
    await putOne(STORE_EVENTS, event);
  }

  function safeTrackSnapshot(track) {
    const base = String(track.apiBase || "");
    let providerHost = "";
    try { providerHost = base ? new URL(base).host : ""; } catch { providerHost = ""; }
    return {
      trackId: String(track.id),
      taskId: asText(track.taskId, 200),
      title: asText(track.title, 300),
      provider: providerName(track),
      providerHost,
      model: asText(track.version, 200),
      style: asText(track.style, 2000),
      instrumental: !!track.instrumental,
      durationSeconds: Number(track.duration) > 0 ? Number(track.duration) : null,
      recordKind: recordKind(track),
      status: asText(track.status || track.taskStatus, 80),
      clientCreatedAt: iso(track.createdAt),
      promptMetadata: safePromptMetadata(track.generateBodyJson),
      audioCachedInLibrary: !!track.audioCached,
    };
  }

  async function syncLibrary() {
    const tracks = readLibrary();
    const existing = await getAll(STORE_PROOFS).catch(() => []);
    const byTrack = new Map(existing.map((proof) => [proof.trackId, proof]));
    let changed = false;
    for (const track of tracks) {
      const kind = recordKind(track);
      if (!["generate", "cover", "uploaded-source"].includes(kind)) continue;
      const trackId = String(track.id);
      const snapshot = safeTrackSnapshot(track);
      let proof = byTrack.get(trackId);
      if (!proof) {
        proof = {
          schema: "songnmfy-production-proof-v1",
          id: makeProofId(track),
          trackId,
          taskId: snapshot.taskId,
          snapshot,
          userDeclaration: {
            creatorName: "",
            providerAccountLabel: "",
            workType: kind === "cover" ? "cover" : kind === "uploaded-source" ? "uploaded-source" : "undetermined",
            creditSource: "unknown",
            lyricsContribution: "",
            musicContribution: "",
            humanCreativeWork: "",
            thirdPartyMaterials: "",
            sourceWorkTitle: "",
            sourceWorkPermission: "not-confirmed",
            providerLicenseStatus: "not-confirmed",
            providerLicenseEvidence: "",
            youtubeUrl: "",
            youtubeClaimStatus: "not-uploaded",
            youtubeClaimId: "",
            youtubeClaimDate: "",
            statementConfirmed: false,
          },
          audioEvidence: null,
          attachments: [],
          createdAtClient: new Date().toISOString(),
          lastUpdatedClient: new Date().toISOString(),
          serverReceipt: null,
          evidenceLevel: "local-only",
          localEventHead: null,
        };
        await appendEvent(proof, "library_item_detected", { snapshot });
        changed = true;
      } else {
        const previousStatus = proof.snapshot?.status;
        const previousPrompt = canonical(proof.snapshot?.promptMetadata || {});
        proof.snapshot = snapshot;
        proof.lastUpdatedClient = new Date().toISOString();
        if (previousStatus !== snapshot.status) {
          await appendEvent(proof, "generation_status_changed", { from: previousStatus || "unknown", to: snapshot.status });
          changed = true;
        }
        if (previousPrompt !== canonical(snapshot.promptMetadata || {})) {
          await appendEvent(proof, "library_prompt_metadata_updated", { promptMetadata: snapshot.promptMetadata });
          changed = true;
        }
      }

      if (!proof.audioEvidence && (track.audioCached || snapshot.status.toUpperCase() === "SUCCESS")) {
        const blob = await readCachedAudio(trackId);
        if (blob) {
          try {
            const audioSha256 = await sha256Blob(blob);
            proof.audioEvidence = {
              fileName: `${snapshot.title || "audio"}.mp3`,
              mimeType: blob.type || "audio/mpeg",
              byteSize: blob.size,
              sha256: audioSha256,
              hashAlgorithm: "SHA-256",
              capturedAtClient: new Date().toISOString(),
              source: "MUSIC NM local Library IndexedDB cache",
            };
            await appendEvent(proof, "audio_sha256_recorded", { sha256: audioSha256, byteSize: blob.size, mimeType: blob.type || "audio/mpeg" });
            changed = true;
          } catch (error) {
            proof.audioHashError = error instanceof Error ? error.message : String(error);
          }
        }
      }
      if (changed || !byTrack.has(trackId)) await putOne(STORE_PROOFS, proof);
      else await putOne(STORE_PROOFS, proof);
      byTrack.set(trackId, proof);
    }
    proofCache = await getAll(STORE_PROOFS).catch(() => []);
    if (modal && modal.style.display !== "none") renderList();
    return proofCache.length;
  }

  async function refreshProofManifest(proof) {
    const events = (await getAll(STORE_EVENTS).catch(() => [])).filter((event) => event.proofId === proof.id).sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
    const manifest = {
      schema: proof.schema,
      proofId: proof.id,
      evidenceLevel: proof.evidenceLevel,
      track: proof.snapshot,
      userDeclaration: proof.userDeclaration,
      audioEvidence: proof.audioEvidence,
      attachments: proof.attachments,
      eventLog: events,
      clientCreatedAt: proof.createdAtClient,
      clientUpdatedAt: proof.lastUpdatedClient,
      serverReceipt: proof.serverReceipt,
      limitations: [
        "Catatan lokal dibuat oleh browser dan dapat terhapus atau diubah oleh pihak yang menguasai perangkat/browser.",
        "Waktu client bukan cap waktu independen dari server.",
        "SHA-256 mengidentifikasi file yang di-hash, tetapi tidak membuktikan siapa pencipta atau pemegang haknya.",
        "Dokumen ini bukan sertifikat pencatatan hak cipta dan bukan lisensi komersial dari penyedia AI.",
      ],
    };
    const manifestSha256 = await sha256Text(canonical(manifest));
    return { ...manifest, manifestSha256, manifestHashAlgorithm: "SHA-256" };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // ZIP writer (STORE method, UTF-8 names, CRC32). No external library/CDN required.
  const ZIP_MAX_TOTAL_BYTES = 180 * 1024 * 1024;
  const ZIP_ENCODER = new TextEncoder();
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getFullYear());
    return {
      time: ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((Math.floor(date.getSeconds() / 2)) & 31),
      date: (((year - 1980) & 127) << 9) | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31),
    };
  }

  function safeFileName(value, fallback = 'file') {
    const cleaned = String(value || fallback).replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').replace(/\.\.+/g, '_').trim();
    return (cleaned || fallback).slice(0, 160);
  }

  function concatBytes(parts) {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) { result.set(part, offset); offset += part.length; }
    return result;
  }

  async function zipBlob(entries) {
    const localParts = [];
    const centralParts = [];
    let localOffset = 0;
    let totalBytes = 0;
    const stamp = dosDateTime();
    if (entries.length > 65535) throw new Error('Terlalu banyak berkas untuk satu paket ZIP.');

    for (const entry of entries) {
      const path = String(entry.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!path || path.split('/').some((part) => part === '..')) throw new Error('Nama/path berkas bukti tidak aman.');
      const nameBytes = ZIP_ENCODER.encode(path);
      const data = entry.data instanceof Uint8Array
        ? entry.data
        : entry.data instanceof Blob
          ? new Uint8Array(await entry.data.arrayBuffer())
          : ZIP_ENCODER.encode(String(entry.data ?? ''));
      if (data.length > 0xFFFFFFFF || nameBytes.length > 65535) throw new Error(`Berkas terlalu besar atau nama terlalu panjang: ${path}`);
      totalBytes += data.length;
      if (totalBytes > ZIP_MAX_TOTAL_BYTES) throw new Error('Total paket bukti melebihi 180 MB. Kecilkan lampiran atau unduh audio secara terpisah.');
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034B50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename
      lv.setUint16(8, 0, true); // STORE, no compression
      lv.setUint16(10, stamp.time, true);
      lv.setUint16(12, stamp.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, data);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 0x0314, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, stamp.time, true);
      cv.setUint16(14, stamp.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, localOffset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      localOffset += local.length + data.length;
      if (localOffset > 0xFFFFFFFF) throw new Error('Paket terlalu besar untuk format ZIP standar.');
    }

    const centralBytes = concatBytes(centralParts);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralBytes.length, true);
    ev.setUint32(16, localOffset, true);
    ev.setUint16(20, 0, true);
    return new Blob([...localParts, centralBytes, end], { type: 'application/zip' });
  }

  function buildEvidenceReportHtml(proof, manifest, includedFiles) {
    const d = proof.userDeclaration || {};
    const t = proof.snapshot || {};
    const rows = [
      ['ID bukti', proof.id], ['Judul', t.title], ['Nama pencipta (pernyataan pengguna)', d.creatorName],
      ['Jenis karya', d.workType], ['Jenis proses', t.recordKind], ['Provider', t.provider],
      ['Host provider', t.providerHost], ['Model/versi', t.model], ['Label akun provider', d.providerAccountLabel],
      ['Sumber kredit', d.creditSource], ['Tanggal pada Library (perangkat)', t.clientCreatedAt],
      ['ID Job', t.taskId], ['ID Track', t.trackId], ['Status proses', t.status],
      ['Durasi', t.durationSeconds ? `${t.durationSeconds} detik` : 'Tidak tersedia'],
      ['Mode instrumental', t.instrumental ? 'Ya' : 'Tidak / tidak diketahui'],
      ['SHA-256 audio', proof.audioEvidence?.sha256 || 'Belum tersedia'],
      ['Nama file audio', proof.audioEvidence?.fileName || 'Belum dilampirkan'],
      ['Ukuran audio', proof.audioEvidence?.byteSize ? `${proof.audioEvidence.byteSize} byte` : 'Tidak tersedia'],
      ['Status lisensi provider', d.providerLicenseStatus], ['Bukti/rujukan lisensi', d.providerLicenseEvidence],
      ['Status YouTube/Content ID', d.youtubeClaimStatus], ['URL YouTube', d.youtubeUrl],
      ['ID klaim/nama pengklaim', d.youtubeClaimId], ['Tanggal klaim', d.youtubeClaimDate],
      ['Status tanda terima server', proof.serverReceipt ? 'Ada tanda terima server (perlu verifikasi tanda tangan)' : 'Belum ada; catatan lokal'],
      ['SHA-256 manifest', manifest.manifestSha256],
    ];
    const tableRows = rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || 'Belum diisi / tidak tersedia')}</td></tr>`).join('');
    const contribRows = [
      ['Kontribusi lirik', d.lyricsContribution], ['Kontribusi melodi/musik', d.musicContribution],
      ['Kontribusi kreatif lain', d.humanCreativeWork], ['Materi pihak ketiga', d.thirdPartyMaterials],
      ['Judul/karya sumber untuk Cover atau adaptasi', d.sourceWorkTitle], ['Status izin atas karya sumber', d.sourceWorkPermission],
    ].map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || 'Belum diisi')}</td></tr>`).join('');
    const prompt = esc(JSON.stringify(t.promptMetadata || {}, null, 2));
    const attachments = (proof.attachments || []).map((a) => `<tr><td>${esc(a.role)}</td><td>${esc(a.fileName)}</td><td>${esc(a.byteSize)} byte</td><td><code>${esc(a.sha256)}</code></td><td>${esc(includedFiles.some((path) => path.endsWith(`-${safeFileName(a.fileName)}`)) ? 'Ada di paket' : 'Metadata saja / file tidak ditemukan')}</td></tr>`).join('');
    const events = (manifest.eventLog || []).map((e) => `<tr><td>${esc(e.sequence)}</td><td>${esc(e.clientTime)}</td><td>${esc(e.eventType)}</td><td><code>${esc(e.eventHash)}</code></td></tr>`).join('');
    const included = [...includedFiles, '00-BACA-DULU.txt', '01-LAPORAN-BUKTI.html', '02-MANIFEST.json', '03-RIWAYAT-KEJADIAN.json', 'CHECKSUMS.sha256'].map((p) => `<li><code>${esc(p)}</code></li>`).join('');
    const declaration = d.statementConfirmed
      ? 'Pengguna telah mencentang pernyataan bahwa keterangan kontribusi dan materi sumber yang dimasukkan benar menurut pengetahuannya.'
      : 'Pernyataan pengguna belum dikonfirmasi. Lengkapi dan simpan keterangan sebelum menggunakan dokumen ini sebagai dokumentasi.';
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(proof.id)} - MUSIC NM Production Proof</title><style>
      :root{color-scheme:light}body{font:13px/1.58 Arial,Helvetica,sans-serif;color:#1a2433;margin:32px auto;max-width:900px;padding:0 26px}h1{font-size:25px;margin:0 0 5px;color:#101b2e}h2{font-size:16px;margin:26px 0 9px;padding-bottom:6px;border-bottom:2px solid #dbe3ee;color:#162d4a}h3{font-size:13px;margin:18px 0 6px;color:#263c59}.sub{color:#56677e;margin-bottom:18px}.notice{border:1px solid #d9a441;background:#fff7e5;padding:12px 14px;border-radius:8px;margin:15px 0}.good{border:1px solid #9bc8ab;background:#effaf2;padding:10px 12px;border-radius:8px;margin:12px 0}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:8px 0 14px}th,td{border:1px solid #dce3ec;padding:7px 8px;vertical-align:top;overflow-wrap:anywhere}th{width:30%;text-align:left;background:#f3f6fa}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f6f8fb;border:1px solid #dfe6ef;padding:11px;border-radius:7px;font:11px/1.5 Consolas,monospace}code{overflow-wrap:anywhere;font-size:10px}.small{font-size:11px;color:#52647a}.signature{border:1px dashed #9aa9bc;padding:10px;border-radius:7px}.footer{font-size:10px;color:#5a687a;margin-top:26px;border-top:1px solid #dce3ec;padding-top:12px}.no-print{margin:10px 0;padding:9px 14px;background:#173b61;color:white;border:0;border-radius:7px;font-weight:bold;cursor:pointer}@media print{body{margin:14mm auto;padding:0;max-width:none}.no-print{display:none}h2{break-after:avoid}tr{break-inside:avoid}}
      </style></head><body>
      <h1>MUSIC NM - DOKUMEN BUKTI PRODUKSI MUSIK</h1><div class="sub">Nomor bukti: <b>${esc(proof.id)}</b> · Versi format: Production Proof V2 · Dibuat dari data Library MUSIC NM</div>
      <div class="notice"><b>Batas penggunaan dokumen:</b> Dokumen ini merupakan rangkuman dokumentasi produksi yang dikumpulkan dari aplikasi dan pernyataan pengguna. Dokumen ini bukan sertifikat hak cipta, bukan penetapan hukum tentang pencipta/pemegang hak, bukan lisensi komersial provider, dan bukan jaminan keberhasilan sengketa atau banding. Catatan waktu lokal berasal dari browser kecuali terdapat tanda terima server yang terverifikasi secara terpisah.</div>
      <h2>1. Identitas dan metadata produksi</h2><table>${tableRows}</table>
      <h2>2. Kontribusi manusia dan asal materi</h2><table>${contribRows}</table>
      <div class="signature"><b>Pernyataan pengguna</b><p>${esc(declaration)}</p><p class="small">Nama yang dinyatakan: ${esc(d.creatorName || 'Belum diisi')} · Konfirmasi tersimpan: ${d.statementConfirmed ? 'Ya' : 'Belum'}</p></div>
      <h2>3. Prompt dan pengaturan produksi yang terekam</h2><pre>${prompt || 'Tidak tersedia di metadata Library.'}</pre>
      <h2>4. File audio dan sidik digital</h2><table><tr><th>Nama file</th><td>${esc(proof.audioEvidence?.fileName || 'Belum tersedia')}</td></tr><tr><th>SHA-256</th><td><code>${esc(proof.audioEvidence?.sha256 || 'Belum dihitung')}</code></td></tr><tr><th>Ukuran</th><td>${esc(proof.audioEvidence?.byteSize || 'Tidak tersedia')} byte</td></tr><tr><th>Disertakan dalam paket</th><td>${includedFiles.some((p) => p.startsWith('03-AUDIO/')) ? 'Ya' : 'Tidak - file tidak ditemukan di cache/lampiran saat paket dibuat'}</td></tr></table>
      <h2>5. Lampiran pendukung</h2><table><tr><th>Peran</th><th>Nama</th><th>Ukuran</th><th>SHA-256</th><th>Isi paket</th></tr>${attachments || '<tr><td colspan="5">Tidak ada lampiran pendukung.</td></tr>'}</table>
      <h2>6. Riwayat kejadian pencatatan</h2><table><tr><th>No.</th><th>Waktu perangkat</th><th>Kejadian</th><th>Hash kejadian lokal</th></tr>${events || '<tr><td colspan="4">Belum ada riwayat.</td></tr>'}</table>
      <h2>7. Daftar isi paket unduhan</h2><ul>${included}</ul>
      <h2>8. Cara membaca dan menggunakan bukti</h2><ol><li>Simpan ZIP asli tanpa mengubah isinya. Buat salinan cadangan pada dua lokasi terpisah.</li><li>Periksa nilai SHA-256 audio dengan file audio yang disertakan. Nilai yang sama menunjukkan file yang sama persis pada tingkat byte.</li><li>Simpan draft lirik, rekaman ide/melodi, file DAW, stems, invoice, email lisensi, dan bukti izin sebagai lampiran.</li><li>Untuk Cover/adaptasi, bukti produksi AI tidak menggantikan izin atas komposisi/lirik pihak ketiga.</li><li>Untuk pengajuan YouTube, baca status klaim dan gunakan prosedur dispute/counter notification yang sesuai; jangan mengajukan pernyataan hak yang tidak benar.</li></ol>
      <h2>9. Batas teknis dan hukum</h2><ul><li>Catatan versi ini disimpan secara lokal di browser/IndexedDB. Pengguna yang menguasai perangkat/browser dapat mengubah atau menghapusnya.</li><li>Hash SHA-256 mengidentifikasi file, bukan membuktikan pencipta, pemilik hak, tanggal penciptaan, lisensi, atau keaslian pernyataan.</li><li>Log kejadian pada versi lokal membantu melacak perubahan, tetapi bukan audit log server independen yang anti-perubahan.</li><li>Hak komersial bergantung pada syarat provider, model, jenis kredit/akun, tanggal penggunaan, serta hak atas materi pihak ketiga.</li><li>Kontribusi yang dinyatakan harus akurat dan didukung bahan kerja asli. Hasil yang seluruhnya AI tidak boleh digambarkan sebagai ciptaan manusia tanpa dasar.</li></ul>
      <div class="footer">MUSIC NM Production Proof V2 · Laporan ini dibuat dari catatan lokal aplikasi pada saat paket diunduh. SHA-256 manifest: <code>${esc(manifest.manifestSha256)}</code><br>Waktu pembuatan paket pada perangkat: ${esc(new Date().toISOString())}</div>
      <button class="no-print" onclick="window.print()">Cetak / Simpan sebagai PDF</button></body></html>`;
  }

  async function exportEvidencePackage(proof) {
    if (!proof) throw new Error('Catatan bukti tidak ditemukan.');
    const entries = [];
    const includedFiles = [];
    const packageNotes = [];
    const audioCandidates = [];

    // Prefer the user-confirmed audio attachment; otherwise use the Library's cached output.
    if (proof.audioEvidence?.attachmentId) {
      const audioAttachment = await getOne(STORE_ATTACHMENTS, proof.audioEvidence.attachmentId).catch(() => null);
      if (audioAttachment?.blob instanceof Blob) audioCandidates.push({ blob: audioAttachment.blob, name: audioAttachment.fileName || proof.audioEvidence.fileName || 'audio-original.bin', source: 'proof-attachment' });
    }
    if (!audioCandidates.length) {
      const cached = await readCachedAudio(proof.trackId);
      if (cached) audioCandidates.push({ blob: cached, name: proof.audioEvidence?.fileName || `${proof.snapshot?.title || 'audio-original'}.mp3`, source: 'library-cache' });
    }

    let audioPath = null;
    if (audioCandidates.length) {
      const candidate = audioCandidates[0];
      const name = safeFileName(candidate.name, 'audio-original.bin');
      if (candidate.blob.size > MAX_HASH_BYTES) {
        packageNotes.push('Audio ditemukan tetapi tidak dimasukkan karena melebihi batas hash 100 MB. Simpan file audio asli secara terpisah.');
      } else {
        const hash = await sha256Blob(candidate.blob);
        audioPath = `03-AUDIO/${name}`;
        entries.push({ path: audioPath, data: candidate.blob });
        includedFiles.push(audioPath);
        proof.audioEvidence = {
          ...(proof.audioEvidence || {}), fileName: name, mimeType: candidate.blob.type || proof.audioEvidence?.mimeType || 'application/octet-stream',
          byteSize: candidate.blob.size, sha256: hash, hashAlgorithm: 'SHA-256',
          capturedAtClient: proof.audioEvidence?.capturedAtClient || new Date().toISOString(), source: candidate.source,
        };
        await appendEvent(proof, 'complete_evidence_package_audio_included', { fileName: name, sha256: hash, byteSize: candidate.blob.size });
        await putOne(STORE_PROOFS, proof);
      }
    } else {
      packageNotes.push('File audio asli tidak ditemukan di cache Library atau lampiran bukti pada browser ini. Paket tetap berisi metadata dan dokumen; tambahkan audio asli secara terpisah atau gunakan Hash file audio sebelum mengunduh ulang.');
    }

    // Include all stored supporting documents; skip audio attachment if already packaged above.
    const attachmentRows = [];
    for (const metadata of (proof.attachments || [])) {
      if (metadata.id === proof.audioEvidence?.attachmentId && audioPath) continue;
      const stored = await getOne(STORE_ATTACHMENTS, metadata.id).catch(() => null);
      const path = `04-LAMPIRAN/${safeFileName(metadata.fileName, 'lampiran.bin')}`;
      if (stored?.blob instanceof Blob) {
        if (stored.blob.size + entries.reduce((sum, item) => sum + (item.data instanceof Blob ? item.data.size : item.data?.length || 0), 0) > ZIP_MAX_TOTAL_BYTES) {
          packageNotes.push(`Lampiran ${metadata.fileName} tidak dimasukkan karena batas ukuran paket akan terlampaui.`);
          attachmentRows.push({ ...metadata, included: false, packagePath: null });
          continue;
        }
        // Avoid path collisions by prefixing a stable short index.
        const uniquePath = `04-LAMPIRAN/${String(attachmentRows.length + 1).padStart(2, '0')}-${safeFileName(metadata.fileName, 'lampiran.bin')}`;
        entries.push({ path: uniquePath, data: stored.blob });
        includedFiles.push(uniquePath);
        attachmentRows.push({ ...metadata, included: true, packagePath: uniquePath });
      } else {
        attachmentRows.push({ ...metadata, included: false, packagePath: null });
        packageNotes.push(`Isi lampiran ${metadata.fileName} tidak ditemukan pada IndexedDB browser ini; hanya metadata lampiran yang tercatat.`);
      }
    }

    const manifestBase = await refreshProofManifest(proof);
    const manifest = {
      ...manifestBase,
      packageFormat: 'SONGNMFY-COMPLETE-EVIDENCE-PACKAGE-V2',
      packageCreatedAtClient: new Date().toISOString(),
      audioPackagePath: audioPath,
      attachments: attachmentRows,
      packageNotes,
      includedFiles: [...includedFiles, '00-BACA-DULU.txt', '01-LAPORAN-BUKTI.html', '02-MANIFEST.json', '03-RIWAYAT-KEJADIAN.json', 'CHECKSUMS.sha256'],
      evidenceIntegrity: {
        localOnly: !proof.serverReceipt,
        serverReceiptPresent: !!proof.serverReceipt,
        serverReceiptStatus: proof.serverReceipt ? 'present-not-verified-by-this-exporter' : 'not-available',
        eventLogHashChain: 'local hash chain; not an independent server audit log',
      },
    };
    delete manifest.manifestSha256;
    const manifestSha256 = await sha256Text(canonical(manifest));
    manifest.manifestSha256 = manifestSha256;
    manifest.manifestHashAlgorithm = 'SHA-256';

    const events = (manifest.eventLog || []).slice().sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
    const report = buildEvidenceReportHtml(proof, manifest, includedFiles);
    const readme = [
      'MUSIC NM - PAKET BUKTI PRODUKSI LENGKAP',
      `ID Bukti: ${proof.id}`,
      `Judul: ${proof.snapshot?.title || 'Tanpa judul'}`,
      '',
      'ISI PAKET:',
      '- 01-LAPORAN-BUKTI.html: laporan lengkap; buka di browser, lalu Ctrl+P > Simpan sebagai PDF.',
      '- 02-MANIFEST.json: data produksi, metadata, kontribusi, hash dan batas bukti.',
      '- 03-RIWAYAT-KEJADIAN.json: daftar peristiwa pencatatan.',
      '- 03-AUDIO/: salinan audio asli bila ditemukan di cache/lampiran.',
      '- 04-LAMPIRAN/: draft lirik, proyek DAW, stems, invoice, izin, dan file pendukung bila tersedia.',
      '- CHECKSUMS.sha256: hash file dalam paket (tidak mencakup file checksum itu sendiri).',
      '',
      'PENTING:',
      '- Simpan ZIP asli dan buat minimal dua salinan cadangan.',
      '- SHA-256 hanya mengidentifikasi file; bukan bukti tunggal pencipta atau pemilik hak.',
      '- Catatan lokal dapat diubah/dihapus oleh orang yang menguasai browser/perangkat.',
      '- Paket ini bukan sertifikat hak cipta, lisensi provider, jaminan monetisasi, atau jaminan menang banding.',
      '- Untuk Cover/adaptasi, izin atas lagu sumber tetap diperlukan sesuai hukum dan platform.',
      '- Jangan memasukkan API Key, password, Firebase token, service-account key, atau data identitas sensitif ke lampiran.',
      '',
      `SHA-256 manifest: ${manifestSha256}`,
      `Waktu paket pada perangkat: ${manifest.packageCreatedAtClient}`,
      ...packageNotes.map((note) => `CATATAN: ${note}`),
      '',
      'MUSIC NM Production Proof V2',
    ].join('\n');

    entries.unshift({ path: '00-BACA-DULU.txt', data: readme });
    entries.push({ path: '01-LAPORAN-BUKTI.html', data: report });
    entries.push({ path: '03-RIWAYAT-KEJADIAN.json', data: JSON.stringify(events, null, 2) });
    entries.push({ path: '02-MANIFEST.json', data: JSON.stringify(manifest, null, 2) });

    const checksumLines = [];
    for (const entry of entries) {
      const data = entry.data instanceof Blob ? new Uint8Array(await entry.data.arrayBuffer()) : entry.data instanceof Uint8Array ? entry.data : ZIP_ENCODER.encode(String(entry.data));
      checksumLines.push(`${await sha256TextBytes(data)}  ${entry.path}`);
    }
    checksumLines.push(`${manifestSha256}  02-MANIFEST.json (manifest canonical hash; lihat field manifestSha256)`);
    entries.push({ path: 'CHECKSUMS.sha256', data: checksumLines.join('\n') + '\n' });

    const archive = await zipBlob(entries);
    const archiveName = `${safeFileName(proof.id, 'MUSIC-NM-PROOF')}-PAKET-LENGKAP.zip`;
    downloadBlob(archive, archiveName);
    await appendEvent(proof, 'complete_evidence_package_downloaded', { archiveName, entryCount: entries.length, manifestSha256 });
    await putOne(STORE_PROOFS, proof);
    proofCache = await getAll(STORE_PROOFS).catch(() => []);
    return { archiveName, entryCount: entries.length };
  }

  async function sha256TextBytes(bytes) {
    if (!window.crypto?.subtle) throw new Error('SHA-256 membutuhkan HTTPS atau localhost.');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function addAttachment(proof, file, role) {
    if (!(file instanceof File)) throw new Error("Lampiran tidak valid.");
    const sha256 = await sha256Blob(file);
    const attachmentId = `${proof.id}:${Date.now()}:${Math.random().toString(16).slice(2, 8)}`;
    const metadata = {
      id: attachmentId,
      proofId: proof.id,
      fileName: file.name.slice(0, 250),
      mimeType: file.type || "application/octet-stream",
      byteSize: file.size,
      sha256,
      hashAlgorithm: "SHA-256",
      role,
      capturedAtClient: new Date().toISOString(),
    };
    await putOne(STORE_ATTACHMENTS, { ...metadata, blob: file });
    proof.attachments = [...(proof.attachments || []), metadata];
    proof.lastUpdatedClient = new Date().toISOString();
    await appendEvent(proof, "supporting_file_hashed_and_attached", { attachment: metadata });
    await putOne(STORE_PROOFS, proof);
    return metadata;
  }

  async function rehashOutputAudio(proof, file) {
    const sha256 = await sha256Blob(file);
    const attachment = await addAttachment(proof, file, "output-audio-copy");
    proof.audioEvidence = {
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      byteSize: file.size,
      sha256,
      hashAlgorithm: "SHA-256",
      capturedAtClient: new Date().toISOString(),
      source: "File audio yang dipilih pengguna untuk diverifikasi",
      attachmentId: attachment.id,
    };
    await appendEvent(proof, "output_audio_hash_updated_from_user_file", { sha256, byteSize: file.size });
    await putOne(STORE_PROOFS, proof);
  }

  function formField(label, name, value, type = "textarea", options = []) {
    const id = `sn-proof-${name}`;
    let input;
    if (type === "select") {
      input = `<select id="${id}" name="${name}">${options.map(([v, t]) => `<option value="${esc(v)}" ${String(value) === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
    } else if (type === "text") {
      input = `<input id="${id}" name="${name}" type="text" maxlength="1000" value="${esc(value || "")}">`;
    } else if (type === "url") {
      input = `<input id="${id}" name="${name}" type="url" maxlength="1500" value="${esc(value || "")}" placeholder="https://...">`;
    } else {
      input = `<textarea id="${id}" name="${name}" rows="3" maxlength="5000">${esc(value || "")}</textarea>`;
    }
    return `<label class="sn-proof-field" for="${id}"><span>${esc(label)}</span>${input}</label>`;
  }

  function openDetail(proofId) {
    activeProofId = proofId;
    const proof = proofCache.find((item) => item.id === proofId);
    if (!proof) return;
    const t = proof.snapshot || {};
    const d = proof.userDeclaration || {};
    const audio = proof.audioEvidence;
    const detail = $("#sn-proof-detail", modal);
    detail.innerHTML = `
      <div class="sn-proof-detail-head"><div><div class="sn-proof-kicker">PRODUCTION RECORD</div><h2>${esc(t.title || "Tanpa judul")}</h2><small>${esc(proof.id)} · ${esc(t.provider)}</small></div><button class="sn-proof-iconbtn" data-action="back" aria-label="Kembali">←</button></div>
      <div class="sn-proof-alert">Catatan lokal pada perangkat ini. Belum ada tanda terima server. Isi keterangan secara jujur; jangan menyatakan memiliki hak atas lagu pihak ketiga atau output AI tanpa dasar lisensi.</div>
      <div class="sn-proof-summary"><div><small>Jenis proses</small><b>${esc(t.recordKind)}</b></div><div><small>Status</small><b>${esc(t.status || "Tidak diketahui")}</b></div><div><small>Waktu pada Library</small><b>${esc(t.clientCreatedAt)}</b></div><div><small>SHA-256 audio</small><b class="sn-proof-hash">${esc(audio?.sha256 || "Belum dihitung")}</b></div></div>
      <div class="sn-proof-actions">${proof.audioEvidence?.attachmentId ? `<button type="button" class="sn-proof-secondary" data-action="download-attachment" data-id="${esc(proof.audioEvidence.attachmentId)}">Unduh salinan audio</button>` : `<button type="button" class="sn-proof-secondary" data-action="download-cached-audio" data-id="${esc(proof.trackId)}">Unduh audio dari cache jika tersedia</button>`}</div>
      <form id="sn-proof-form">
        ${formField("Nama pencipta / nama yang ingin dicantumkan", "creatorName", d.creatorName, "text")}
        ${formField("Label akun provider (opsional; jangan tulis API Key/password)", "providerAccountLabel", d.providerAccountLabel, "text")}
        ${formField("Jenis karya", "workType", d.workType, "select", [["original-candidate","Original — saya membuat materi utama sendiri"],["ai-assisted-original","Original dengan bantuan AI"],["ai-generated-from-prompt","Dihasilkan AI dari prompt; kontribusi manusia perlu dijelaskan"],["cover","Cover lagu pihak ketiga"],["adaptation","Adaptasi / aransemen dari karya yang sudah ada"],["instrumental","Instrumental"],["uploaded-source","Audio unggahan / sumber eksternal"],["other","Lainnya"]])}
        ${formField("Sumber kredit API", "creditSource", d.creditSource, "select", [["unknown","Belum diketahui"],["promotional","Bonus / kredit promosi gratis"],["paid","Kredit dibeli / pay-as-you-go"],["subscription","Paket berlangganan berbayar"],["other","Lainnya"]])}
        ${formField("Kontribusi Anda pada lirik", "lyricsContribution", d.lyricsContribution)}
        ${formField("Kontribusi Anda pada melodi, musik, atau aransemen", "musicContribution", d.musicContribution)}
        ${formField("Pilihan kreatif, revisi, seleksi hasil, editing, rekaman atau proses manusia lainnya", "humanCreativeWork", d.humanCreativeWork)}
        ${formField("Materi pihak ketiga yang digunakan (jika ada)", "thirdPartyMaterials", d.thirdPartyMaterials)}
        ${formField("Judul/pencipta lagu sumber (khusus Cover/Adaptasi)", "sourceWorkTitle", d.sourceWorkTitle, "text")}
        ${formField("Status izin penggunaan lagu sumber", "sourceWorkPermission", d.sourceWorkPermission, "select", [["not-confirmed","Belum ada / belum dikonfirmasi"],["written-permission","Izin tertulis tersedia"],["licensed","Lisensi tersedia"],["public-domain-verified","Diyakini domain publik — perlu verifikasi"],["not-applicable","Tidak berlaku / karya sendiri"]])}
        ${formField("Status izin komersial provider", "providerLicenseStatus", d.providerLicenseStatus, "select", [["not-confirmed","Belum dikonfirmasi"],["provider-doc-only","Hanya ada pernyataan di dokumentasi"],["written-provider-confirmation","Konfirmasi tertulis provider tersedia"],["paid-license-evidence","Lisensi/paket berbayar dengan bukti"],["not-commercial","Tidak untuk komersial"]])}
        ${formField("Referensi bukti lisensi / email konfirmasi / invoice", "providerLicenseEvidence", d.providerLicenseEvidence)}
        ${formField("URL video YouTube (jika sudah diunggah)", "youtubeUrl", d.youtubeUrl, "url")}
        ${formField("Status klaim YouTube", "youtubeClaimStatus", d.youtubeClaimStatus, "select", [["not-uploaded","Belum diunggah"],["no-claim","Tidak ada klaim yang terlihat"],["sharing-ad-earnings","Sharing ad earnings"],["claimed-monetized-by-owner","Diklaim / dimonetisasi pemegang hak"],["blocked","Diblokir"],["disputed","Sedang disengketakan"],["strike","Copyright takedown / strike"]])}
        ${formField("ID klaim / nama claimant / tanggal klaim", "youtubeClaimId", d.youtubeClaimId, "text")}
        ${formField("Tanggal klaim", "youtubeClaimDate", d.youtubeClaimDate, "text")}
        <label class="sn-proof-check"><input name="statementConfirmed" type="checkbox" ${d.statementConfirmed ? "checked" : ""}> Saya menyatakan keterangan tentang kontribusi manusia dan materi sumber yang saya masukkan benar menurut pengetahuan saya.</label>
        <div class="sn-proof-section-title">Lampirkan bukti pendukung</div>
        <p class="sn-proof-help">Contoh: draft lirik bertanggal, rekaman humming/melodi, project DAW, stems, catatan revisi, bukti transaksi kredit, email izin atau lisensi. File dihitung SHA-256 dan disimpan di browser ini; simpan salinan asli di komputer/drive Anda.</p>
        <label class="sn-proof-field"><span>Pilih file pendukung</span><input id="sn-proof-attachments" type="file" multiple></label>
        <div class="sn-proof-help">Lampiran tersimpan di IndexedDB browser. Jangan mengunggah KTP, password, API Key, token, atau informasi sangat pribadi.</div>
        <div class="sn-proof-actions"><button type="submit" class="sn-proof-primary">Simpan catatan</button><button type="button" data-action="hash-audio" class="sn-proof-secondary">Hitung / cocokkan hash audio</button><button type="button" data-action="download-package" class="sn-proof-primary">Unduh SATU PAKET BUKTI LENGKAP (ZIP)</button></div>
      </form>
      <div class="sn-proof-attachments-list"><b>Lampiran tersimpan</b><div id="sn-proof-attachment-list">${(proof.attachments || []).map((a) => `<div class="sn-proof-attachment"><span>${esc(a.fileName)} · ${esc(a.role)}</span><code>${esc(a.sha256)}</code><button type="button" class="sn-proof-secondary" data-action="download-attachment" data-id="${esc(a.id)}">Unduh file</button></div>`).join("") || "<small>Belum ada lampiran.</small>"}</div></div>
      <div class="sn-proof-footnote">Manifest lokal memiliki hash SHA-256 dan log perubahan sederhana. Ini membantu konsistensi dokumentasi, tetapi bukan log anti-perubahan yang independen. Tanda terima server yang ditandatangani baru akan diaktifkan setelah migrasi akun dan backend baru selesai.</div>`;
    $("#sn-proof-list", modal).hidden = true;
    detail.hidden = false;
  }

  async function saveDetail(form) {
    const proof = proofCache.find((item) => item.id === activeProofId);
    if (!proof) throw new Error("Catatan bukti tidak ditemukan.");
    const data = new FormData(form);
    const next = { ...proof.userDeclaration };
    for (const key of ["creatorName", "providerAccountLabel", "workType", "creditSource", "lyricsContribution", "musicContribution", "humanCreativeWork", "thirdPartyMaterials", "sourceWorkTitle", "sourceWorkPermission", "providerLicenseStatus", "providerLicenseEvidence", "youtubeUrl", "youtubeClaimStatus", "youtubeClaimId", "youtubeClaimDate"]) {
      next[key] = String(data.get(key) || "").slice(0, 12000);
    }
    next.statementConfirmed = data.get("statementConfirmed") === "on";
    if ((next.workType === "cover" || next.workType === "adaptation") && !next.sourceWorkTitle.trim()) {
      throw new Error("Untuk Cover/Adaptasi, isi judul atau identitas lagu sumber terlebih dahulu.");
    }
    proof.userDeclaration = next;
    proof.lastUpdatedClient = new Date().toISOString();
    await appendEvent(proof, "user_declaration_saved", { declaration: next });
    const files = Array.from($("#sn-proof-attachments", form)?.files || []);
    for (const file of files) {
      const role = /lyric|lirik/i.test(file.name) ? "lyric-draft" : /project|daw|stem|track/i.test(file.name) ? "project-or-stems" : /invoice|receipt|payment|bukti|license|lisensi/i.test(file.name) ? "license-or-payment-evidence" : "supporting-material";
      await addAttachment(proof, file, role);
    }
    await putOne(STORE_PROOFS, proof);
    proofCache = await getAll(STORE_PROOFS);
    openDetail(proof.id);
    return proof;
  }

  async function handleDetailAction(action, actionId = "") {
    const proof = proofCache.find((item) => item.id === activeProofId);
    if (!proof) return;
    if (action === "back") {
      $("#sn-proof-detail", modal).hidden = true;
      $("#sn-proof-list", modal).hidden = false;
      renderList();
      return;
    }
    if (action === "download-package") {
      const result = await exportEvidencePackage(proof);
      alert(`Paket bukti lengkap berhasil diunduh: ${result.archiveName}\nIsi paket: ${result.entryCount} berkas.`);
      return;
    }
    if (action === "download-attachment") {
      const attachment = await getOne(STORE_ATTACHMENTS, actionId);
      if (!attachment || !(attachment.blob instanceof Blob)) throw new Error("File lampiran tidak ditemukan di browser ini. Pastikan memakai perangkat/browser yang sama.");
      return downloadBlob(attachment.blob, attachment.fileName || "music-nm-evidence-file");
    }
    if (action === "download-cached-audio") {
      const blob = await readCachedAudio(actionId);
      if (!blob) throw new Error("Audio tidak ditemukan di cache Library. Gunakan tombol Hash file audio untuk memilih salinan audio dari komputer.");
      return downloadBlob(blob, `${proof.snapshot?.title || "music-nm-audio"}.mp3`);
    }
    if (action === "hash-audio") {
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = "audio/*,.mp3,.wav,.flac,.m4a,.ogg";
      picker.onchange = async () => {
        const file = picker.files?.[0];
        if (!file) return;
        try {
          await rehashOutputAudio(proof, file);
          proofCache = await getAll(STORE_PROOFS);
          openDetail(proof.id);
          alert(`SHA-256 audio berhasil dihitung: ${proof.audioEvidence.sha256}`);
        } catch (error) { alert(error instanceof Error ? error.message : String(error)); }
      };
      picker.click();
    }
  }

  async function renderList() {
    const list = $("#sn-proof-list-items", modal);
    if (!list) return;
    proofCache = await getAll(STORE_PROOFS).catch(() => []);
    proofCache.sort((a, b) => String(b.createdAtClient).localeCompare(String(a.createdAtClient)));
    if (!proofCache.length) {
      list.innerHTML = `<div class="sn-proof-empty"><b>Belum ada catatan produksi.</b><p>Setelah lagu muncul di Library, MUSIC NM akan mendeteksi track dan membuat draft bukti otomatis.</p></div>`;
      return;
    }
    list.innerHTML = proofCache.map((proof) => {
      const t = proof.snapshot || {};
      const d = proof.userDeclaration || {};
      const state = proof.audioEvidence?.sha256 ? "Hash audio tersedia" : "Hash audio belum ada";
      return `<article class="sn-proof-card"><div class="sn-proof-card-main"><div class="sn-proof-kicker">${esc(proof.id)}</div><h3>${esc(t.title || "Tanpa judul")}</h3><div class="sn-proof-meta">${esc(t.provider)} · ${esc(t.recordKind)} · ${esc(t.status || "status tidak diketahui")}</div><div class="sn-proof-meta">${esc(d.creditSource || "Sumber kredit belum diisi")} · ${esc(state)}</div><div class="sn-proof-badge ${proof.serverReceipt ? "is-server" : "is-local"}">${proof.serverReceipt ? "Tanda terima server tersedia" : "Catatan lokal saja"}</div></div><div class="sn-proof-card-actions"><button data-action="detail" data-id="${esc(proof.id)}">Lengkapi bukti</button><button data-action="download-package" data-id="${esc(proof.id)}">Unduh satu paket lengkap (ZIP)</button></div></article>`;
    }).join("");
  }

  function buildUi() {
    const launcher = document.createElement("button");
    launcher.id = "sn-proof-launcher";
    launcher.type = "button";
    launcher.innerHTML = `<span aria-hidden="true">▤</span> Bukti Produksi`;
    launcher.title = "Buka MUSIC NM Production Proof";
    document.body.appendChild(launcher);

    modal = document.createElement("div");
    modal.id = "sn-proof-modal";
    modal.style.display = "none";
    modal.innerHTML = `<div class="sn-proof-backdrop" data-action="close"></div><section class="sn-proof-dialog" role="dialog" aria-modal="true" aria-labelledby="sn-proof-title"><header class="sn-proof-header"><div><div class="sn-proof-kicker">MUSIC NM EVIDENCE VAULT</div><h1 id="sn-proof-title">Production Proof</h1><p>Simpan semua bukti satu lagu dalam satu file ZIP yang lengkap dan mudah diperiksa.</p></div><button class="sn-proof-iconbtn" data-action="close" aria-label="Tutup">×</button></header><div class="sn-proof-global-notice"><b>Mode lokal:</b> data bukti saat ini disimpan di browser/perangkat ini. Belum ada cap waktu server independen. Jangan menganggapnya sertifikat hak cipta atau jaminan lisensi/monetisasi.</div><div id="sn-proof-list"><div class="sn-proof-toolbar"><span>Setiap lagu memiliki satu paket unduhan lengkap</span><button data-action="refresh">Perbarui daftar</button></div><div id="sn-proof-list-items"></div></div><div id="sn-proof-detail" hidden></div></section>`;
    document.body.appendChild(modal);

    launcher.addEventListener("click", async () => {
      modal.style.display = "grid";
      document.body.classList.add("sn-proof-open");
      await syncLibrary();
      renderList();
    });
    modal.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      try {
        if (action === "close") {
          modal.style.display = "none";
          document.body.classList.remove("sn-proof-open");
          activeProofId = null;
        } else if (action === "refresh") {
          await syncLibrary();
          await renderList();
        } else if (action === "detail") openDetail(button.dataset.id);
        else if (action === "download-package" && button.dataset.id) {
          const selectedProof = proofCache.find((item) => item.id === button.dataset.id);
          if (selectedProof) {
            button.disabled = true;
            button.textContent = "Menyiapkan paket...";
            try {
              const result = await exportEvidencePackage(selectedProof);
              alert(`Paket bukti lengkap berhasil diunduh: ${result.archiveName}\nIsi paket: ${result.entryCount} berkas.`);
            } finally { button.disabled = false; button.textContent = "Unduh satu paket lengkap (ZIP)"; }
          }
        } else await handleDetailAction(action, button.dataset.id || "");
      } catch (error) { alert(error instanceof Error ? error.message : String(error)); }
    });
    modal.addEventListener("submit", async (event) => {
      if (event.target.id !== "sn-proof-form") return;
      event.preventDefault();
      const submit = $("button[type='submit']", event.target);
      submit.disabled = true;
      try {
        await saveDetail(event.target);
        alert("Catatan Production Proof berhasil disimpan di browser ini.");
      } catch (error) { alert(error instanceof Error ? error.message : String(error)); }
      finally { submit.disabled = false; }
    });
  }

  function init() {
    if (!appRoot) return;
    buildUi();
    const safeSync = () => { clearTimeout(scanTimer); scanTimer = setTimeout(() => syncLibrary().catch(() => {}), 350); };
    window.addEventListener("SONGNMFY:library-updated", safeSync);
    window.addEventListener("storage", (event) => { if (event.key === LIBRARY_KEY) safeSync(); });
    // Event-driven sync only; the application dispatches SONGNMFY:library-updated.
    // Avoid recurring full-library scans that can make the interface feel slow.
    syncLibrary().catch(() => {});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
