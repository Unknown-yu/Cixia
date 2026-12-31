import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function phone(id, words, seq = 0) {
  let payload, reply, writes = 0, fail = false;
  const window = { NativeBridge: {
    peerStatus: () => '{}', peerRead: () => payload, peerReply: (_, text) => { reply = text; },
    readState: () => JSON.stringify({
      settings: { aiKey: 'private-' + id, activeDeck: 'mine' }, meta: { replaceSeq: seq },
      decks: { mine: { name: '学习', words } }, notes: [{ id }], attachments: { id },
      logs: { lookups: [{ id: 'same' }], reviews: [{ id }] },
      passages: [{ id }]
    }),
    writeState: () => { writes++; return !fail; }
  } };
  const document = { hidden: false, activeElement: { tagName: 'BODY' }, querySelector: () => null, querySelectorAll: () => [] };
  for (const name of ['core', 'sync', 'android-peers']) {
    runInNewContext(readFileSync(new URL('../public/js/' + name + '.js', import.meta.url), 'utf8'), {
      window, document, clearTimeout, setTimeout: (fn, ms) => setTimeout(fn, ms).unref()
    });
  }
  const app = window.App;
  app.router.current = '/me';
  app.store.load();
  return { app, document, writes: () => writes, fail: () => { fail = true; },
    call(op, data = '', tx = 'test') {
      payload = data;
      reply = null;
      app.peers.handle('key', 'peer', tx, op);
      return reply;
    } };
}

function prepare(a, b) {
  const x = a.call('snapshot'), y = b.call('snapshot');
  assert.doesNotMatch(x + y, /private-|attachments|settings/);
  assert.equal(a.call('first', y), 'ok');
  assert.equal(b.call('second', x), 'ok');
}
function sync(a, b) {
  prepare(a, b);
  assert.equal(a.call('commit'), 'ok');
  assert.equal(b.call('commit'), 'ok');
}

test('安卓双向合并独有词、较新复习、丰富释义和去重记录，重试不重复写入', () => {
  const a = phone('phone', { one: { lemma: 'one' }, both: { lemma: 'both', senses: [{ cn: '两者' }] } });
  const b = phone('tablet', { two: { lemma: 'two' },
    both: { lemma: 'both', mastery: 4, lastReviewAt: '2026-11-22', nextReview: '2026-12-01' } });
  sync(a, b);
  assert.equal(a.app.sync.snapshot(), b.app.sync.snapshot());
  const s = a.app.store.data;
  assert.deepEqual(Object.keys(s.decks.mine.words).sort(), ['both', 'one', 'two']);
  assert.equal(s.decks.mine.words.both.mastery, 4);
  assert.equal(s.decks.mine.words.both.senses[0].cn, '两者');
  assert.equal(s.passages.length, 2);
  assert.equal(s.logs.reviews.length, 2);
  assert.equal(s.logs.lookups.length, 1);
  assert.equal(s.settings.aiKey, 'private-phone');
  assert.equal(b.app.store.data.attachments.id, 'tablet');
  sync(a, b);
  assert.deepEqual([a.writes(), b.writes()], [1, 1]);
});

test('取消、并发编辑、后台、复习和不完整回复不会覆盖本地词库', () => {
  const a = phone('a', {}), b = phone('b', { x: { lemma: 'x' } });
  prepare(a, b);
  assert.equal(a.call('commit', '', 'expired'), '');
  prepare(a, b);
  a.app.store.data.decks.mine.words.new = { lemma: 'new' };
  assert.equal(a.call('commit'), '');
  a.call('snapshot');
  assert.equal(a.call('first', '{}'), '');
  a.document.hidden = true;
  assert.equal(a.call('snapshot'), '');
  a.document.hidden = false;
  a.app.router.current = '/review';
  assert.equal(a.call('snapshot'), '');
  assert.equal(a.writes(), 0);
});

test('检测到词库替换时暂停，存储失败保留原内容，传输中断可重试', () => {
  const a = phone('a', {}), b = phone('b', { x: { lemma: 'x' } });
  const c = phone('c', {}, 1);
  a.call('snapshot');
  assert.equal(a.call('first', c.call('snapshot')), '');
  assert.equal(a.writes(), 0);
  prepare(a, b);
  assert.equal(b.call('commit'), 'ok');
  sync(a, b);
  assert.equal(a.app.sync.snapshot(), b.app.sync.snapshot());
  const d = phone('d', {});
  prepare(d, b);
  const before = d.app.sync.snapshot();
  d.fail();
  assert.equal(d.call('commit'), '');
  assert.equal(d.app.sync.snapshot(), before);
});
