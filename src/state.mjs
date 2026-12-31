import fs from 'node:fs';
import path from 'node:path';

const SCHEMA_VERSION = 2;

/* 一个词库（deck）= 一套独立的单词表 + 各自的关注度/熟练度。
   结构：decks[id] = { id, name, kind: 'builtin'|'custom', note, createdAt, updatedAt, words: {lemma: word} } */
function blankDeck(id, name, kind, note) {
  const now = new Date().toISOString();
  return { id, name: name || id, kind: kind || 'custom', note: note || '', createdAt: now, updatedAt: now, words: {} };
}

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
      activeDeck: '',
    },
    decks: {},
    words: {}, // 仅用于兼容 v1 数据，迁移后恒为空
    passages: [],
    logs: { lookups: [], reviews: [] },
  };
}

export function stateFile(dataDir) {
  return path.join(dataDir, 'vocab-state.json');
}

export function loadState(dataDir, { strict = false } = {}) {
  const file = stateFile(dataDir);
  if (!fs.existsSync(file)) return emptyState();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return normalize(raw);
  } catch (e) {
    if (strict) throw e;
    console.error('[state] load failed:', e.message);
    const bak = file + '.broken-' + Date.now();
    try { fs.copyFileSync(file, bak); } catch {}
    return emptyState();
  }
}

export function normalize(s) {
  const base = emptyState();
  s = s && typeof s === 'object' ? s : {};
  const out = {
    ...base,
    ...s,
    schemaVersion: SCHEMA_VERSION,
    meta: { ...base.meta, ...(s.meta || {}) },
    settings: { ...base.settings, ...(s.settings || {}) },
    decks: {},
    words: {},
    passages: Array.isArray(s.passages) ? s.passages : [],
    logs: {
      lookups: Array.isArray(s.logs?.lookups) ? s.logs.lookups : [],
      reviews: Array.isArray(s.logs?.reviews) ? s.logs.reviews : [],
    },
  };

  if (s.decks && typeof s.decks === 'object') {
    for (const [id, d] of Object.entries(s.decks)) {
      if (!d || typeof d !== 'object') continue;
      const deck = blankDeck(String(d.id || id), d.name, d.kind, d.note);
      deck.createdAt = d.createdAt || deck.createdAt;
      deck.updatedAt = d.updatedAt || deck.updatedAt;
      deck.words = (d.words && typeof d.words === 'object') ? d.words : {};
      out.decks[id] = deck;
    }
  }

  // v1 → v2：整库塞进一个"我的词库"
  const legacyWords = (s.words && typeof s.words === 'object') ? s.words : {};
  if (!out.decks.mine && Object.keys(legacyWords).length) {
    const deck = blankDeck('mine', s.meta?.legacyDeckName || '我的词库', 'custom', '从旧版升级');
    deck.words = legacyWords;
    out.decks.mine = deck;
  }

  // 短文归属：没有 deck 的归到第一个词库（通常是"我的词库"）
  const fallbackDeck = out.decks.mine ? 'mine' : (Object.keys(out.decks)[0] || '');
  out.passages = out.passages.map((p) => (p && typeof p === 'object' ? { ...p, deck: p.deck || fallbackDeck } : p));

  // 当前词库：无效就落到第一个
  const ids = Object.keys(out.decks);
  if (!out.settings.activeDeck || !out.decks[out.settings.activeDeck]) {
    out.settings.activeDeck = ids[0] || '';
  }
  return out;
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

/** 词库里的词数（各库求和），给接口返回用 */
export function countWords(state) {
  let n = 0;
  for (const d of Object.values(state?.decks || {})) n += Object.keys(d.words || {}).length;
  return n;
}

export function activeDeck(state) {
  const id = state?.settings?.activeDeck;
  return (id && state.decks?.[id]) || null;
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
  // 收藏独立于释义丰富度、查询和复习进度，取消收藏也需要传播。
  const star = String(wa.starredAt || '') >= String(wb.starredAt || '') ? wa : wb;
  return {
    ...other,
    ...base,
    ...(star.starredAt ? { starred: !!star.starred, starredAt: star.starredAt } : {}),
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

function mergeDeck(da, db) {
  const base = ts(da) >= ts(db) ? da : db;
  const other = base === da ? db : da;
  const words = { ...da.words };
  for (const [k, wb] of Object.entries(db.words || {})) {
    const wa = Object.hasOwn(words, k) ? words[k] : null;
    if (!wa) { words[k] = wb; continue; }
    words[k] = mergeWord(wa, wb);
  }
  return {
    ...other,
    ...base,
    words,
    createdAt: [da.createdAt, db.createdAt].filter(Boolean).sort()[0] || base.createdAt,
    updatedAt: new Date().toISOString(),
  };
}

export function mergeStates(a, b) {
  a = normalize(a);
  b = normalize(b);

  const decks = { ...a.decks };
  for (const [id, db] of Object.entries(b.decks)) {
    const da = Object.hasOwn(decks, id) ? decks[id] : null;
    decks[id] = da ? mergeDeck(da, db) : db;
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

  const merged = normalize({
    ...a,
    settings: { ...b.settings, ...a.settings },
    decks,
    passages,
    logs: { lookups: lookups.slice(0, 5000), reviews: reviews.slice(0, 5000) },
    meta: { ...a.meta, updatedAt: new Date().toISOString() },
  });
  // 本地（a）当前选中的词库优先保留
  if (a.settings.activeDeck && merged.decks[a.settings.activeDeck]) {
    merged.settings.activeDeck = a.settings.activeDeck;
  }
  return merged;
}
