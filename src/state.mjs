import fs from 'node:fs';
import path from 'node:path';

const SCHEMA_VERSION = 1;

export function emptyState() {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: { createdAt: now, updatedAt: now, deviceId: 'pc' },
    settings: {
      dailyWords: 15,
      dailyPassages: 1,
      highlightMode: 'all', // all | new | off
      aiEndpoint: '',
      syncUrl: '',
      theme: 'light',
    },
    words: {},
    passages: [],
    logs: { lookups: [], reviews: [] },
  };
}

export function stateFile(dataDir) {
  return path.join(dataDir, 'vocab-state.json');
}

export function loadState(dataDir) {
  const file = stateFile(dataDir);
  if (!fs.existsSync(file)) return emptyState();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return normalize(raw);
  } catch (e) {
    console.error('[state] load failed:', e.message);
    const bak = file + '.broken-' + Date.now();
    try { fs.copyFileSync(file, bak); } catch {}
    return emptyState();
  }
}

export function normalize(s) {
  const base = emptyState();
  s = s && typeof s === 'object' ? s : {};
  return {
    ...base,
    ...s,
    schemaVersion: SCHEMA_VERSION,
    meta: { ...base.meta, ...(s.meta || {}) },
    settings: { ...base.settings, ...(s.settings || {}) },
    words: s.words && typeof s.words === 'object' ? s.words : {},
    passages: Array.isArray(s.passages) ? s.passages : [],
    logs: {
      lookups: Array.isArray(s.logs?.lookups) ? s.logs.lookups : [],
      reviews: Array.isArray(s.logs?.reviews) ? s.logs.reviews : [],
    },
  };
}

let lastBackupDay = '';

export function saveState(dataDir, state) {
  const file = stateFile(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  state = normalize(state);
  state.meta.updatedAt = new Date().toISOString();

  // daily backup of the previous version
  const day = new Date().toISOString().slice(0, 10);
  if (lastBackupDay !== day && fs.existsSync(file)) {
    const dir = path.join(dataDir, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const bak = path.join(dir, `vocab-${lastBackupDay || day}.json`);
    try { if (!fs.existsSync(bak)) fs.copyFileSync(file, bak); } catch {}
    lastBackupDay = day;
  }

  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
  fs.renameSync(tmp, file);
  return state;
}

function newer(a, b) {
  const ta = Date.parse(a?.updatedAt || 0) || 0;
  const tb = Date.parse(b?.updatedAt || 0) || 0;
  return tb > ta ? b : a;
}

function ts(x) {
  return Date.parse(x?.updatedAt || 0) || 0;
}

// 内容厚度：用来决定两条同名词条谁当"底本"。
// 手机首启只装了简版词包（无例句/词源/辨析），不能因为 updatedAt 更新就把电脑端的富数据盖掉。
function richness(w) {
  if (!w) return 0;
  return (w.senses?.length || 0) * 2
    + (w.examples?.length || 0) * 2
    + (w.relations?.length || 0)
    + (w.forms?.length || 0)
    + (w.phrases?.length || 0)
    + (w.confusables?.length || 0)
    + (w.etymology ? 3 : 0)
    + (w.mnemonic ? 2 : 0)
    + (w.aiNote ? 2 : 0)
    + ((w.phonetic?.uk || w.phonetic?.us) ? 1 : 0)
    + (w.notes ? 1 : 0);
}

function pickList(a, b) {
  const la = Array.isArray(a) ? a : [];
  const lb = Array.isArray(b) ? b : [];
  if (!la.length) return lb;
  if (!lb.length) return la;
  return lb.length > la.length ? lb : la;
}

function mergeWord(wa, wb) {
  const base = richness(wa) >= richness(wb) ? wa : wb;
  const other = base === wa ? wb : wa;
  const fresh = ts(wa) >= ts(wb) ? wa : wb;
  return {
    ...other,
    ...base,
    phonetic: (base.phonetic && (base.phonetic.uk || base.phonetic.us)) ? base.phonetic : (other.phonetic || base.phonetic),
    senses: pickList(base.senses, other.senses),
    examples: pickList(base.examples, other.examples),
    relations: pickList(base.relations, other.relations),
    forms: pickList(base.forms, other.forms),
    phrases: pickList(base.phrases, other.phrases),
    confusables: pickList(base.confusables, other.confusables),
    etymology: base.etymology || other.etymology || '',
    mnemonic: base.mnemonic || other.mnemonic || '',
    aiNote: base.aiNote || other.aiNote || '',
    weight: Math.max(wa.weight || 1, wb.weight || 1),
    lookupCount: Math.max(wa.lookupCount || 0, wb.lookupCount || 0),
    mastery: fresh.mastery ?? base.mastery ?? 0,
    nextReview: fresh.nextReview || base.nextReview || '',
    lastLookupAt: [wa.lastLookupAt, wb.lastLookupAt].filter(Boolean).sort().pop() || '',
    notes: (fresh.notes && fresh.notes.trim()) ? fresh.notes : (base.notes || ''),
    source: base.source || other.source || '',
    updatedAt: new Date().toISOString(),
  };
}

export function mergeStates(a, b) {
  a = normalize(a);
  b = normalize(b);
  const words = { ...a.words };
  for (const [k, wb] of Object.entries(b.words)) {
    const wa = words[k];
    if (!wa) { words[k] = wb; continue; }
    words[k] = mergeWord(wa, wb);
  }

  const byId = new Map();
  for (const p of [...a.passages, ...b.passages]) {
    if (!p || !p.id) continue;
    byId.set(p.id, byId.get(p.id) || p);
  }
  const passages = [...byId.values()].sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));

  const seen = new Set();
  const lookups = [];
  for (const l of [...a.logs.lookups, ...b.logs.lookups]) {
    const key = l.id || `${l.word}|${l.at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lookups.push({ ...l, id: key });
  }
  lookups.sort((x, y) => String(y.at).localeCompare(String(x.at)));

  const seenR = new Set();
  const reviews = [];
  for (const r of [...a.logs.reviews, ...b.logs.reviews]) {
    const key = r.id || `${r.word}|${r.at}|${r.grade}`;
    if (seenR.has(key)) continue;
    seenR.add(key);
    reviews.push({ ...r, id: key });
  }
  reviews.sort((x, y) => String(y.at).localeCompare(String(x.at)));

  return normalize({
    ...a,
    settings: { ...b.settings, ...a.settings },
    words,
    passages,
    logs: { lookups: lookups.slice(0, 5000), reviews: reviews.slice(0, 5000) },
    meta: { ...a.meta, updatedAt: new Date().toISOString() },
  });
}
