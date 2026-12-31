import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { mergeStates } from '../src/state.mjs';

async function android(storage) {
  const window = { NativeBridge: {
    readState: () => storage.raw || '',
    writeState: raw => { storage.raw = raw; return true; },
  } };
  for (const file of ['core', 'lookup']) {
    const script = new URL('../public/js/' + file + '.js', import.meta.url);
    runInNewContext(readFileSync(script, 'utf8'), { window, setTimeout, clearTimeout });
  }
  await window.App.store.load();
  return window.App;
}

test('安卓初次安装时有可写的默认词库，重新打开后保留单词和收藏', async () => {
  const storage = {};
  const app = await android(storage);
  assert.equal(app.store.data.settings.activeDeck, app.deck.activeId());
  const w = app.words.create('glimpse');
  w.starred = true;
  w.starredAt = app.util.now();
  await app.store.flush();
  const next = await android(storage);
  assert.equal(next.words.get('glimpse').starred, true);
  next.deck.create('另一本');
  assert.equal(next.words.get('glimpse'), null);
});

test('旧备份的异常例句与空释义不会阻断词条预览', async () => {
  const app = await android({});
  const w = app.normalizeWord({ lemma: 'glimpse', examples: '旧格式', senses: [null, { cn: '一瞥' }] });
  assert.equal(w.examples.length, 0);
  assert.equal(w.senses[0].cn, '一瞥');
});

test('网络查词尚未返回时切换词库，不向新词库写入旧请求', async () => {
  const app = await android({});
  let resolve;
  app.lookup.fetch = () => new Promise(r => { resolve = r; });
  const pending = app.lookup.query('glimpse');
  app.deck.create('另一本');
  resolve({ lemma: 'glimpse' });
  await assert.rejects(pending, /词库已变更/);
  assert.equal(app.words.get('glimpse'), null);
  assert.equal(app.store.data.logs.lookups.length, 0);
});

test('合并时按最后一次收藏操作决定星标，保留更完整的释义', () => {
  function state(fields) {
    return { decks: { d: { id: 'd', words: { dew: { lemma: 'dew', ...fields } } } } };
  }
  const first = state({ starred: true, starredAt: '2026-01-01T01:00:00Z', senses: [{ cn: '露水' }] });
  const last = state({ starred: false, starredAt: '2026-01-02T01:00:00Z' });
  for (const [a, b] of [[first, last], [last, first]]) {
    const w = mergeStates(a, b).decks.d.words.dew;
    assert.equal(w.starred, false);
    assert.equal(w.starredAt, '2026-01-02T01:00:00Z');
    assert.equal(w.senses[0].cn, '露水');
  }
  assert.equal(mergeStates(state({}), first).decks.d.words.dew.starred, true);
});

test('六种词库排序只改变展示顺序，编辑时间不会顶替最近查询', async () => {
  const app = await android({});
  const deck = app.deck.active();
  for (const [lemma, weight, createdAt, lastLookupAt] of [
    ['map', 2, '2025-03-03', '2025-03-05'],
    ['ask', 1, '2025-03-02', '2025-03-06'],
    ['bag', 2, '2025-03-01', null],
  ]) {
    deck.words[lemma] = { lemma, weight, createdAt, lastLookupAt, updatedAt: '2025-05-01' };
  }
  function sorted(key) { return app.words.sorted(key).map(w => w.lemma).join(' '); }
  assert.equal(sorted('weight'), 'bag map ask');
  assert.equal(sorted('weightAsc'), 'ask bag map');
  assert.equal(sorted('alpha'), 'ask bag map');
  assert.equal(sorted('alphaDesc'), 'map bag ask');
  assert.equal(sorted('recent'), 'ask map bag');
  assert.equal(sorted('new'), 'map ask bag');
  assert.equal(Object.keys(deck.words).join(' '), 'map ask bag');
});
