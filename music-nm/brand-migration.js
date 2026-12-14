/* MUSIC NM — migrasi penyimpanan browser dari namespace aplikasi sebelumnya. */
(() => {
  "use strict";
  const legacyPrefix = String.fromCharCode(83, 79, 78, 71, 78, 77, 70, 89);
  const currentPrefix = "MUSIC_NM";

  function migrateLocalStorage() {
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith(legacyPrefix)) keys.push(key);
      }
      for (const oldKey of keys) {
        const newKey = currentPrefix + oldKey.slice(legacyPrefix.length);
        const value = localStorage.getItem(oldKey);
        if (localStorage.getItem(newKey) === null && value !== null) {
          localStorage.setItem(newKey, value);
        }
        localStorage.removeItem(oldKey);
      }
    } catch (error) {
      console.warn("MUSIC NM: migrasi pengaturan browser tidak dapat diselesaikan.", error);
    }
  }

  function openExistingDatabase(name) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Tidak dapat membuka database lama."));
      request.onblocked = () => reject(new Error("Database lama masih digunakan tab lain."));
    });
  }

  function readDatabase(db) {
    const names = Array.from(db.objectStoreNames);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, "readonly");
      const rows = [];
      for (const name of names) {
        const store = tx.objectStore(name);
        const indexes = Array.from(store.indexNames).map(indexName => {
          const index = store.index(indexName);
          return {
            name: index.name,
            keyPath: index.keyPath,
            unique: index.unique,
            multiEntry: index.multiEntry
          };
        });
        const item = {
          name,
          keyPath: store.keyPath,
          autoIncrement: store.autoIncrement,
          indexes,
          values: [],
          keys: []
        };
        rows.push(item);
        const valuesRequest = store.getAll();
        const keysRequest = store.getAllKeys();
        valuesRequest.onsuccess = () => { item.values = valuesRequest.result || []; };
        keysRequest.onsuccess = () => { item.keys = keysRequest.result || []; };
        valuesRequest.onerror = () => reject(valuesRequest.error || new Error("Gagal membaca data lama."));
        keysRequest.onerror = () => reject(keysRequest.error || new Error("Gagal membaca kunci data lama."));
      }
      tx.oncomplete = () => resolve(rows);
      tx.onerror = () => reject(tx.error || new Error("Transaksi baca gagal."));
      tx.onabort = () => reject(tx.error || new Error("Transaksi baca dibatalkan."));
    });
  }

  function createAndFillDatabase(name, stores) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const def of stores) {
          if (db.objectStoreNames.contains(def.name)) continue;
          const store = db.createObjectStore(def.name, {
            keyPath: def.keyPath,
            autoIncrement: def.autoIncrement
          });
          for (const index of def.indexes) {
            store.createIndex(index.name, index.keyPath, {
              unique: index.unique,
              multiEntry: index.multiEntry
            });
          }
        }
      };
      request.onerror = () => reject(request.error || new Error("Gagal menyiapkan database baru."));
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction(stores.map(store => store.name), "readwrite");
          for (const def of stores) {
            const target = tx.objectStore(def.name);
            for (let i = 0; i < def.values.length; i += 1) {
              if (def.keyPath === null) target.put(def.values[i], def.keys[i]);
              else target.put(def.values[i]);
            }
          }
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { const error = tx.error; db.close(); reject(error || new Error("Gagal menyalin data browser.")); };
          tx.onabort = () => { const error = tx.error; db.close(); reject(error || new Error("Penyalinan database dibatalkan.")); };
        } catch (error) {
          db.close();
          reject(error);
        }
      };
    });
  }

  async function migrateIndexedDb() {
    if (!window.indexedDB || typeof indexedDB.databases !== "function") return;
    const known = ["_audio_v1", "_library_meta_v1", "_proofs_v1"];
    const existing = await indexedDB.databases();
    const names = new Set(existing.map(item => item.name).filter(Boolean));
    for (const suffix of known) {
      const oldName = legacyPrefix + suffix;
      const newName = currentPrefix + suffix;
      if (!names.has(oldName) || names.has(newName)) continue;
      const source = await openExistingDatabase(oldName);
      try {
        const stores = await readDatabase(source);
        source.close();
        if (!stores.length) continue;
        await createAndFillDatabase(newName, stores);
        await new Promise(resolve => {
          const deletion = indexedDB.deleteDatabase(oldName);
          deletion.onsuccess = deletion.onerror = deletion.onblocked = () => resolve();
        });
      } catch (error) {
        try { source.close(); } catch {}
        console.warn("MUSIC NM: database lama dipertahankan karena migrasi belum lengkap.", oldName, error);
      }
    }
  }

  migrateLocalStorage();
  window.MUSIC_NM_BRAND_MIGRATION_READY = migrateIndexedDb().catch(error => {
    console.warn("MUSIC NM: migrasi database browser dilewati; data lama tidak dihapus.", error);
  });
})();
