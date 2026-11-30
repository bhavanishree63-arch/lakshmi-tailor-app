// BHAVANISHREE TAILORING SHOP — local database layer (IndexedDB).
// All data lives in this browser on this device. No server, no internet needed.
//
// Object stores:
//   customers     key: id   indexes: updatedAt, createdAt
//   measurements  key: id   indexes: customerId, createdAt
//   patterns      key: id   indexes: updatedAt, createdAt
//
// Records are stored in exactly the same shape the UI already uses
// (camelCase: createdAt, updatedAt, deleted, cuttingType, ...), so the backup
// JSON written by the previous (Supabase) version restores here unchanged.

const DB_NAME = 'bhavanishree-tailoring';
const DB_VERSION = 1;
const SETTINGS_KEY = 'bhavanishree.settings';

let dbPromise = null; // one shared connection — the database is opened only once

// ---------------- helpers ----------------

function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// Tamil can be encoded in more than one equivalent way depending on the
// keyboard. Normalising to NFC keeps saved text consistent and makes search
// match regardless of which keyboard typed it. Characters are never removed.
function nfc(v) {
  return v == null ? '' : String(v).normalize('NFC');
}
function fold(v) {
  return nfc(v).toLocaleLowerCase();
}

function reqP(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('indexeddb-request-failed'));
  });
}
function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('indexeddb-transaction-failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb-transaction-aborted'));
  });
}

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('indexeddb-not-supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('customers')) {
        const s = db.createObjectStore('customers', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
        s.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('measurements')) {
        const s = db.createObjectStore('measurements', { keyPath: 'id' });
        s.createIndex('customerId', 'customerId');
        s.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('patterns')) {
        const s = db.createObjectStore('patterns', { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
        s.createIndex('createdAt', 'createdAt');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // If a newer version of the app needs to upgrade the schema, let it.
      db.onversionchange = () => { db.close(); dbPromise = null; };
      // Ask the browser not to evict this data when storage runs low.
      try {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      } catch (e) { /* best effort */ }
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('indexeddb-open-failed')); };
    req.onblocked = () => { dbPromise = null; reject(new Error('indexeddb-blocked')); };
  });
  return dbPromise;
}

// Run fn(stores) inside one transaction; resolves with fn's result once committed.
async function withTx(storeNames, mode, fn) {
  const db = await openDb();
  const tx = db.transaction(storeNames, mode);
  const stores = {};
  storeNames.forEach((n) => { stores[n] = tx.objectStore(n); });
  const done = txDone(tx);
  let result;
  try {
    result = await fn(stores, tx);
  } catch (err) {
    try { tx.abort(); } catch (e) { /* already finished */ }
    done.catch(() => {});
    throw err;
  }
  await done;
  return result;
}

// Read every record, newest first by the given index.
function allByIndex(store, indexName, limit, filter) {
  return new Promise((resolve, reject) => {
    const out = [];
    const req = store.index(indexName).openCursor(null, 'prev');
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) { resolve(out); return; }
      if (!filter || filter(cur.value)) {
        out.push(cur.value);
        if (limit && out.length >= limit) { resolve(out); return; }
      }
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

// ---------------- record normalisers ----------------
// Accept both the app's camelCase shape and snake_case rows (older exports).

// Extra measurements typed in the "+ அளவுகள் சேர்" section of the customer form:
// [{ id, name, value }]. They are stored on the customer record itself, so they
// can never end up attached to the wrong customer or left behind when a customer
// is deleted, and they travel with the JSON backup automatically.
function normalizeExtras(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => ({
      id: x && x.id != null ? String(x.id) : uid(),
      name: nfc(x && x.name).trim(),
      value: nfc(x && x.value).trim()
    }))
    .filter((x) => x.name && x.value);
}

function toCustomer(r) {
  const now = Date.now();
  const created = Number(r.createdAt != null ? r.createdAt : r.created_at) || now;
  const updated = Number(r.updatedAt != null ? r.updatedAt : r.updated_at) || created;
  const delAt = r.deletedAt != null ? r.deletedAt : r.deleted_at;
  return {
    id: String(r.id),
    name: nfc(r.name).trim(),
    phone: nfc(r.phone).trim(),
    model: r.model,
    cuttingType: (r.cuttingType != null ? r.cuttingType : r.cutting_type) || null,
    notes: nfc(r.notes),
    extraMeasurements: normalizeExtras(r.extraMeasurements != null ? r.extraMeasurements : r.extra_measurements),
    pinned: !!r.pinned,
    deleted: !!r.deleted,
    createdAt: created,
    updatedAt: updated,
    deletedAt: delAt != null ? Number(delAt) : null
  };
}
function toMeasurement(r) {
  return {
    id: String(r.id),
    customerId: String(r.customerId != null ? r.customerId : r.customer_id),
    model: r.model,
    fields: r.fields || {},
    createdAt: Number(r.createdAt != null ? r.createdAt : r.created_at) || Date.now()
  };
}
function toPattern(r) {
  const created = Number(r.createdAt != null ? r.createdAt : r.created_at) || Date.now();
  const updated = Number(r.updatedAt != null ? r.updatedAt : r.updated_at) || created;
  const delAt = r.deletedAt != null ? r.deletedAt : r.deleted_at;
  return {
    id: String(r.id),
    label: nfc(r.label).trim(),
    fields: r.fields || {},
    deleted: !!r.deleted,
    createdAt: created,
    updatedAt: updated,
    deletedAt: delAt != null ? Number(delAt) : null
  };
}

// ---------------- Customers ----------------

const Customers = {
  async add(data) {
    const now = Date.now();
    const record = toCustomer({
      id: uid(),
      name: data.name,
      phone: data.phone,
      model: data.model, // 'blouse' | 'chudithar'
      cuttingType: data.cuttingType || null, // 'neer' | 'cross' (blouse only)
      notes: data.notes || '',
      extraMeasurements: data.extraMeasurements || [],
      pinned: false,
      deleted: false,
      createdAt: now,
      updatedAt: now
    });
    await withTx(['customers'], 'readwrite', (s) => reqP(s.customers.add(record)));
    return record;
  },

  async update(id, changes) {
    return withTx(['customers'], 'readwrite', async (s) => {
      const existing = await reqP(s.customers.get(id));
      if (!existing) throw new Error('customer-not-found');
      const updated = toCustomer({ ...existing, ...changes, id, updatedAt: Date.now() });
      await reqP(s.customers.put(updated));
      return updated;
    });
  },

  async get(id) {
    return withTx(['customers'], 'readonly', async (s) => (await reqP(s.customers.get(id))) || null);
  },

  async getAll({ includeDeleted = false } = {}) {
    return withTx(['customers'], 'readonly', (s) =>
      allByIndex(s.customers, 'updatedAt', 0, includeDeleted ? null : (c) => !c.deleted));
  },

  async setPinned(id, pinned) {
    return this.update(id, { pinned: !!pinned });
  },

  async softDelete(id) {
    return this.update(id, { deleted: true, deletedAt: Date.now() });
  },

  async restore(id) {
    return this.update(id, { deleted: false, deletedAt: null });
  },

  // Permanent removal: the customer and all of their measurements, together.
  async hardDelete(id) {
    return withTx(['customers', 'measurements'], 'readwrite', async (s) => {
      const keys = await reqP(s.measurements.index('customerId').getAllKeys(id));
      keys.forEach((k) => s.measurements.delete(k));
      s.customers.delete(id);
    });
  },

  // Matches name or phone, anywhere in the text, Tamil or English.
  async search(query) {
    const q = fold(query).trim();
    if (!q) return this.getAll();
    return withTx(['customers'], 'readonly', (s) =>
      allByIndex(s.customers, 'updatedAt', 0, (c) =>
        !c.deleted && (fold(c.name).includes(q) || fold(c.phone).includes(q))));
  },

  async pinnedList() {
    return withTx(['customers'], 'readonly', (s) =>
      allByIndex(s.customers, 'updatedAt', 0, (c) => !c.deleted && c.pinned));
  },

  async countAll() {
    return withTx(['customers'], 'readonly', async (s) => {
      let n = 0;
      await new Promise((resolve, reject) => {
        const req = s.customers.openCursor();
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur) { resolve(); return; }
          if (!cur.value.deleted) n++;
          cur.continue();
        };
        req.onerror = () => reject(req.error);
      });
      return n;
    });
  },

  async recentList(limit = 8) {
    return withTx(['customers'], 'readonly', (s) =>
      allByIndex(s.customers, 'updatedAt', limit, (c) => !c.deleted));
  }
};

// ---------------- Measurements ----------------

const Measurements = {
  async add(customerId, model, fields) {
    const record = toMeasurement({ id: uid(), customerId, model, fields, createdAt: Date.now() });
    await withTx(['measurements'], 'readwrite', (s) => reqP(s.measurements.add(record)));
    return record;
  },

  async getByCustomer(customerId) {
    return withTx(['measurements'], 'readonly', async (s) => {
      const list = await reqP(s.measurements.index('customerId').getAll(customerId));
      return list.sort((a, b) => b.createdAt - a.createdAt);
    });
  },

  async getLatest(customerId) {
    const list = await this.getByCustomer(customerId);
    return list.length ? list[0] : null;
  },

  async get(id) {
    return withTx(['measurements'], 'readonly', async (s) => (await reqP(s.measurements.get(id))) || null);
  },

  async remove(id) {
    return withTx(['measurements'], 'readwrite', (s) => reqP(s.measurements.delete(id)));
  }
};

// ---------------- Patterns (standalone body-measurement tab) ----------------

const Patterns = {
  async add(label, fields) {
    const now = Date.now();
    const record = toPattern({ id: uid(), label, fields, deleted: false, createdAt: now, updatedAt: now });
    await withTx(['patterns'], 'readwrite', (s) => reqP(s.patterns.add(record)));
    return record;
  },

  async update(id, label, fields) {
    return withTx(['patterns'], 'readwrite', async (s) => {
      const existing = await reqP(s.patterns.get(id));
      if (!existing) throw new Error('pattern-not-found');
      const updated = toPattern({ ...existing, label, fields, updatedAt: Date.now() });
      await reqP(s.patterns.put(updated));
      return updated;
    });
  },

  async get(id) {
    return withTx(['patterns'], 'readonly', async (s) => (await reqP(s.patterns.get(id))) || null);
  },

  async getAll({ includeDeleted = false } = {}) {
    return withTx(['patterns'], 'readonly', (s) =>
      allByIndex(s.patterns, 'createdAt', 0, includeDeleted ? null : (p) => !p.deleted));
  },

  async search(query) {
    const q = fold(query).trim();
    if (!q) return this.getAll();
    return withTx(['patterns'], 'readonly', (s) =>
      allByIndex(s.patterns, 'createdAt', 0, (p) => !p.deleted && fold(p.label).includes(q)));
  },

  async _setDeleted(id, deleted) {
    return withTx(['patterns'], 'readwrite', async (s) => {
      const existing = await reqP(s.patterns.get(id));
      if (!existing) throw new Error('pattern-not-found');
      const updated = toPattern({ ...existing, deleted, deletedAt: deleted ? Date.now() : null });
      await reqP(s.patterns.put(updated));
      return updated;
    });
  },

  async softDelete(id) { return this._setDeleted(id, true); },
  async restore(id) { return this._setDeleted(id, false); },

  async hardDelete(id) {
    return withTx(['patterns'], 'readwrite', (s) => reqP(s.patterns.delete(id)));
  },

  async remove(id) { return this.softDelete(id); }
};

// ---------------- Settings (small values, localStorage) ----------------

const Settings = {
  get(key, fallback = null) {
    try {
      const all = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return key in all ? all[key] : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try {
      const all = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      all[key] = value;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(all));
    } catch (e) { /* settings are optional; never block the app */ }
  }
};

// ---------------- Backup / Restore / Import ----------------

function dupKey(c) {
  return fold(c.name) + '|' + String(c.phone || '').replace(/\D/g, '') + '|' + c.model;
}

const Backup = {
  async exportAll() {
    const data = await withTx(['customers', 'measurements', 'patterns'], 'readonly', async (s) => ({
      customers: await reqP(s.customers.getAll()),
      measurements: await reqP(s.measurements.getAll()),
      patterns: await reqP(s.patterns.getAll())
    }));
    Settings.set('lastBackupAt', Date.now());
    return {
      app: 'bhavanishree-tailoring-shop',
      version: 3,
      exportedAt: new Date().toISOString(),
      counts: {
        customers: data.customers.length,
        measurements: data.measurements.length,
        patterns: data.patterns.length
      },
      data
    };
  },

  // merge = true : add to existing data. Records with the same id are updated in
  //                place, never duplicated.
  // merge = false: replace everything with the file's contents.
  // dedupe = true: (Excel/CSV import) also skip customers whose name + phone +
  //                model already exist, so importing the same sheet twice is safe.
  // The whole operation is ONE transaction — if anything fails, nothing changes.
  // Returns record counts, checked against the database after saving.
  async importAll(payload, { merge = false, dedupe = false } = {}) {
    if (!payload || !payload.data || !Array.isArray(payload.data.customers)) {
      throw new Error('invalid-backup-file');
    }
    const inCustomers = payload.data.customers.filter((c) => c && c.id != null && (c.model === 'blouse' || c.model === 'chudithar')).map(toCustomer);
    const inMeasurements = (payload.data.measurements || []).filter((m) => m && m.id != null && (m.customerId != null || m.customer_id != null)).map(toMeasurement);
    const inPatterns = (payload.data.patterns || []).filter((p) => p && p.id != null).map(toPattern);

    const result = await withTx(['customers', 'measurements', 'patterns'], 'readwrite', async (s) => {
      if (!merge) {
        s.customers.clear();
        s.measurements.clear();
        s.patterns.clear();
      }
      const existing = merge ? await reqP(s.customers.getAll()) : [];
      const existingIds = new Set(existing.map((c) => c.id));
      const keyToId = new Map(); // name+phone+model -> id of the customer that is kept
      if (dedupe) existing.filter((c) => !c.deleted).forEach((c) => keyToId.set(dupKey(c), c.id));
      const remap = new Map(); // skipped duplicate id -> id of the customer that is kept

      const savedCustomerIds = new Set(existingIds);
      let skippedDuplicates = 0;
      const customersToSave = [];
      for (const c of inCustomers) {
        if (dedupe && !existingIds.has(c.id)) {
          const k = dupKey(c);
          if (keyToId.has(k)) {
            skippedDuplicates++;
            remap.set(c.id, keyToId.get(k));
            continue;
          }
          keyToId.set(k, c.id);
        }
        customersToSave.push(c);
        savedCustomerIds.add(c.id);
      }
      customersToSave.forEach((c) => s.customers.put(c));

      let orphaned = 0;
      const measurementsToSave = [];
      for (const m of inMeasurements) {
        if (remap.has(m.customerId)) continue; // belongs to a skipped duplicate
        if (!savedCustomerIds.has(m.customerId)) { orphaned++; continue; }
        measurementsToSave.push(m);
        s.measurements.put(m);
      }
      inPatterns.forEach((p) => s.patterns.put(p));

      return {
        customers: customersToSave.map((c) => c.id),
        measurements: measurementsToSave.map((m) => m.id),
        patterns: inPatterns.map((p) => p.id),
        skippedDuplicates,
        orphaned
      };
    });

    // Verify: confirm every imported id can be read back.
    const verified = await withTx(['customers', 'measurements', 'patterns'], 'readonly', async (s) => {
      const count = async (store, ids) => {
        let found = 0;
        for (const id of ids) { if (await reqP(store.getKey(id)) !== undefined) found++; }
        return found;
      };
      return {
        customers: await count(s.customers, result.customers),
        measurements: await count(s.measurements, result.measurements),
        patterns: await count(s.patterns, result.patterns)
      };
    });

    return {
      expected: {
        customers: result.customers.length,
        measurements: result.measurements.length,
        patterns: result.patterns.length
      },
      saved: verified,
      skippedDuplicates: result.skippedDuplicates,
      skippedOrphanMeasurements: result.orphaned,
      ok: verified.customers === result.customers.length &&
          verified.measurements === result.measurements.length &&
          verified.patterns === result.patterns.length
    };
  },

  async wipeAll() {
    return withTx(['customers', 'measurements', 'patterns'], 'readwrite', async (s) => {
      s.customers.clear();
      s.measurements.clear();
      s.patterns.clear();
    });
  }
};

// Everything is local, so the database is always "configured".
function isConfigured() { return true; }

window.DB = { openDb, Customers, Measurements, Patterns, Backup, Settings, uid, isConfigured, nfc };
