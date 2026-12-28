import { createHash, randomUUID } from 'node:crypto';
import { countWords, mergeStates, normalize } from './state.mjs';

const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const entries = v => record(v) && Object.entries(v).every(([k, d]) =>
  k && k !== '__proto__' && record(d));

export function validLibrary(s) {
  return record(s) && entries(s.decks) &&
    Object.entries(s.decks).every(([id, d]) => d.id === id && entries(d.words) &&
      Object.values(d.words).every(w => typeof w.lemma === 'string' && w.lemma.trim())) &&
    Array.isArray(s.passages) && s.passages.every(record) &&
    record(s.logs) && Array.isArray(s.logs.lookups) && Array.isArray(s.logs.reviews) &&
    s.logs.lookups.every(record) && s.logs.reviews.every(record) &&
    Number.isSafeInteger(s.meta?.replaceSeq) && s.meta.replaceSeq >= 0;
}

// 只同步 library。独立笔记、附件、设备设置和凭据都不在该数据类型内。
export function library(s) {
  return { decks: s.decks, passages: s.passages, logs: { lookups: s.logs.lookups, reviews: s.logs.reviews },
    meta: { replaceSeq: Number(s.meta?.replaceSeq) || 0 } };
}

function summary(s) {
  return { decks: Object.keys(s.decks).length, words: countWords(s), passages: s.passages.length,
    reviews: s.logs.reviews.length, lookups: s.logs.lookups.length };
}

const failure = (status, error) => ({ status, data: { ok: false, error } });

// 每台手机最多保留一份短时预览。提交前重新核对预览时的两端数据。
export function createSync() {
  const pending = new Map();
  return function sync({ device, body, preview, local, commit }) {
    if (!record(body)) return failure(400, '请求格式有误');
    const { mode, state, ticket } = body;
    if (body.protocol !== 1 || !Array.isArray(body.types) || !body.types.includes('library')) {
      return failure(426, '同步协议不兼容，请更新两端的词匣');
    }
    if (!['pull', 'push', 'merge'].includes(mode)) return failure(400, '请选择同步方式');
    const pc = library(local);
    if (!validLibrary(pc)) return failure(409, '电脑词库数据不完整，已停止同步');
    const rev = Number(local.meta.rev) || 0;
    if (preview) {
      if (mode !== 'pull' && !/^[0-9a-f]{64}$/.test(body.hash)) return failure(400, '缺少词库摘要');
      for (const [id, item] of pending) if (item.until < Date.now()) pending.delete(id);
      const key = randomUUID();
      pending.set(device.id, { key, mode, rev, hash: body.hash, until: Date.now() + 120_000 });
      // 仅单向覆盖需要比对词条清单。手机在本地计算变化，取消预览不上传词库。
      const index = mode === 'merge' ? undefined :
        Object.fromEntries(Object.entries(pc.decks).map(([id, deck]) => [id, Object.keys(deck.words)]));
      return { status: 200, data: { ok: true, ticket: key, pc: summary(pc), replaceSeq: pc.meta.replaceSeq, index } };
    }
    if (mode !== 'pull' && !validLibrary(state)) return failure(400, '词库数据不完整，已停止同步');
    const hash = mode === 'pull' ? undefined : createHash('sha256').update(JSON.stringify(state)).digest('hex');
    const plan = pending.get(device.id);
    if (!plan || plan.key !== ticket || plan.mode !== mode || plan.rev !== rev ||
        plan.hash !== hash || plan.until < Date.now()) {
      return failure(409, '预览已过期或词库有变化，请重新同步并核对');
    }
    pending.delete(device.id);

    const phone = mode === 'pull' ? null : library(state);
    let result = local;
    if (mode === 'push') {
      result = commit(normalize({
        ...local, decks: phone.decks, passages: phone.passages, logs: phone.logs,
        meta: { ...local.meta, replaceSeq: Math.max(pc.meta.replaceSeq, phone.meta.replaceSeq) + 1 }
      }));
    } else if (mode === 'merge') {
      const merged = mergeStates(local, phone);
      merged.meta.replaceSeq = Math.max(pc.meta.replaceSeq, phone.meta.replaceSeq);
      result = commit(merged);
    }
    return { status: 200, data: { ok: true, mode, protocol: 1, types: ['library'],
      rev: Number(result.meta.rev) || 0, words: countWords(result), state: library(result) } };
  };
}
