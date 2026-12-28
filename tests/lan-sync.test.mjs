import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { advertise, createPairing, isConsole } from '../src/pairing.mjs';
import { createSync, library } from '../src/sync.mjs';
import { normalize } from '../src/state.mjs';

const window = { App: {} };
runInNewContext(readFileSync(new URL('../public/js/sync.js', import.meta.url), 'utf8'), { window });

function data(words, seq = 0) {
  return normalize({
    meta: { replaceSeq: seq, rev: 5 }, settings: { aiKey: 'local-only' },
    decks: { mine: { id: 'mine', words: Object.fromEntries(words.map(lemma => [lemma, { lemma }])) } },
    passages: [{ id: 'passage' }], logs: { lookups: [], reviews: [{ id: 'review' }] },
    notes: [{ id: 'n1' }], attachments: { pic: 'on-device' }
  });
}

test('配对码限制尝试次数、单次使用、记住设备和撤销授权', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cixia-pair-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pc = createPairing(dir, 5178);
  const input = { serverId: pc.info.id, kind: 'android' };
  const expired = pc.issueCode();
  for (let i = 0; i < 5; i++) assert.equal(pc.pair({ ...input, code: 'invalid' }), null);
  assert.equal(pc.pair({ ...input, code: expired.code }), null);
  input.code = pc.issueCode().code;
  const device = pc.pair(input);
  assert.equal(pc.pair(input), null);
  const restarted = createPairing(dir, 5180);
  assert.equal(restarted.info.id, pc.info.id);
  const req = { headers: { authorization: 'Bearer ' + device.token } };
  assert.equal(restarted.identify(req, 'android').id, device.id);
  assert.ok(!restarted.identify(req, 'browser'));
  assert.ok(!JSON.stringify(restarted.list()).includes(device.token));
  restarted.revoke(device.id);
  assert.ok(!restarted.identify(req, 'android'));
});

test('仅电脑本机能管理配对，浏览器授权与安卓分开', t => {
  const req = { headers: { host: 'localhost:5178' }, socket: { remoteAddress: '::ffff:127.0.0.1' } };
  assert.equal(isConsole(req), true);
  req.socket.remoteAddress = '192.168.2.3';
  assert.equal(isConsole(req), false);
  req.socket.remoteAddress = '127.0.0.1';
  req.headers.host = 'example.test';
  assert.equal(isConsole(req), false);
  const dir = mkdtempSync(join(tmpdir(), 'cixia-web-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pc = createPairing(dir, 5178);
  const device = pc.pair({ serverId: pc.info.id, kind: 'browser', code: pc.issueCode().code });
  req.headers.cookie = 'cixia=' + device.token;
  assert.equal(pc.identify(req, 'browser').id, device.id);
  assert.ok(!pc.identify(req, 'android'));
});

test('本机 UDP 发现只返回词匣连接信息', { timeout: 3500 }, async t => {
  const info = { app: 'cixia', protocol: 1, id: 'sample', name: '测试电脑', port: 5180 };
  const pc = advertise(info, 0, '127.0.0.1');
  const phone = createSocket('udp4');
  t.after(() => { phone.close(); pc.close(); });
  await once(pc, 'listening');
  const reply = once(phone, 'message');
  phone.send('CIXIA_DISCOVER_V1', pc.address().port, '127.0.0.1');
  const [msg] = await reply;
  assert.deepEqual(JSON.parse(msg), info);
});

function fixture(mode, local = data(['first', 'both']), state = data(['second', 'both'])) {
  const sync = createSync();
  const device = { id: 'test-phone' };
  const body = { mode, protocol: 1, types: ['library'], state: library(state) };
  let writes = 0;
  function run(preview, overrides = {}, caller = device) {
    return sync({ local, device: caller, preview, body: { ...body, ...overrides },
      commit(next) {
        writes++;
        next.meta.rev = local.meta.rev + 1;
        local = next;
        return local;
      }
    });
  }
  function plan() {
    const hash = mode === 'pull' ? undefined : createHash('sha256').update(JSON.stringify(body.state)).digest('hex');
    const res = run(true, { hash, state: undefined });
    assert.equal(res.status, 200);
    body.ticket = res.data.ticket;
    return res.data;
  }
  return { body, run, plan, local: () => local, writes: () => writes };
}

test('两端词数相等仍准确显示新增和移除，预览与取消均不写入', () => {
  const f = fixture('push');
  const preview = window.App.sync.compare('push', f.plan(), f.body.state);
  assert.equal(preview.pc.words, preview.phone.words);
  assert.equal(preview.added, 1);
  assert.equal(preview.removed, 1);
  assert.equal(f.writes(), 0);
  assert.equal(f.run(false, { ticket: null }).status, 409);
  assert.equal(f.writes(), 0);
});

test('预览只对同一设备、方向和两端数据有效', () => {
  const f = fixture('push');
  f.plan();
  assert.equal(f.run(false, {}, { id: 'other' }).status, 409);
  assert.equal(f.run(false, { mode: 'pull' }).status, 409);
  assert.equal(f.run(false, { state: library(data(['changed'])) }).status, 409);
  f.local().meta.rev++;
  assert.equal(f.run(false).status, 409);
  assert.equal(f.writes(), 0);
});

test('单向同步保留本机设置、独立笔记与附件，返回值不包含这些内容', () => {
  for (const mode of ['pull', 'push']) {
    const f = fixture(mode);
    f.plan();
    const result = f.run(false, mode === 'pull' ? { state: undefined } : {});
    assert.equal(result.status, 200);
    assert.equal(f.writes(), mode === 'push' ? 1 : 0);
    assert.equal(result.data.state.meta.replaceSeq, mode === 'push' ? 1 : 0);
    assert.equal(f.local().settings.aiKey, 'local-only');
    assert.equal(f.local().notes[0].id, 'n1');
    assert.equal(f.local().attachments.pic, 'on-device');
    assert.deepEqual(Object.keys(result.data.state).sort(), ['decks', 'logs', 'meta', 'passages']);
    assert.ok(result.data.state.decks.mine.words[mode === 'push' ? 'second' : 'first']);
    assert.equal(f.run(false).status, 409);
  }
});

test('替换过的词库需要额外确认，合并和重试保留多词库并去重', () => {
  const pc = data(['first', 'both'], 3);
  pc.decks.extra = { id: 'extra', words: { third: { lemma: 'third' } } };
  const f = fixture('merge', pc);
  assert.notEqual(f.plan().replaceSeq, f.body.state.meta.replaceSeq);
  for (let i = 0; i < 2; i++) {
    const { data: result } = f.run(false);
    assert.equal(result.words, 4);
    assert.equal(result.state.logs.reviews.length, 1);
    assert.equal(result.state.passages.length, 1);
    assert.equal(result.state.meta.replaceSeq, 3);
    f.body.state = result.state;
    assert.equal(f.plan().replaceSeq, f.body.state.meta.replaceSeq);
  }
});

test('拒绝旧协议、未知方向、残缺词库，忽略未协商的扩展类型', () => {
  const f = fixture('push');
  assert.equal(f.run(true, { protocol: 0 }).status, 426);
  assert.equal(f.run(true, { types: ['attachments'] }).status, 426);
  assert.equal(f.run(true, { mode: 'invalid' }).status, 400);
  assert.equal(f.run(false, { state: {} }).status, 400);
  assert.equal(f.run(false, { state: { ...f.body.state, decks: [] } }).status, 400);
  assert.equal(f.writes(), 0);
  f.body.types.push('notes');
  f.body.state.notes = [{ id: 'other' }];
  f.plan();
  assert.equal(f.run(false).status, 200);
  assert.equal(f.local().notes[0].id, 'n1');
});
