import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const core = readFileSync(new URL('../public/js/core.js', import.meta.url), 'utf8');

function browser(origin, status, body = {}) {
  const redirects = [], requests = [];
  const location = new URL(origin);
  location.replace = url => redirects.push(url);
  const window = { App: { sync: { showLogin() {} } } };
  const fetch = async (url, options) => {
    requests.push([options.method || 'GET', url]);
    return Response.json(body, { status });
  };
  runInNewContext(core, { window, location, URL, fetch });
  return { store: window.App.store, redirects, requests };
}

test('桌面入口读取遭拒时仅跳转一次，保留端口，不转发参数或写入空库', async () => {
  const pc = browser('http://127.0.0.1:5179/?ai=1#/me', 403);
  await assert.rejects(pc.store.load(), /localhost/);
  assert.deepEqual(pc.redirects, ['http://localhost:5179/#/lib']);
  assert.equal(pc.store.data, null);
  assert.deepEqual(pc.requests, [['GET', '/api/state']]);

  const retry = browser(pc.redirects[0], 403, { error: '请从词匣页面访问' });
  await assert.rejects(retry.store.load(), /HTTP 403.*来源/);
  assert.deepEqual(retry.redirects, []);
  assert.equal(retry.store.data, null);
});

test('正常本机读取、局域网拒绝、配对和服务错误不切换地址', async () => {
  const pc = browser('http://127.0.0.1:5178', 200, { meta: { rev: 7 } });
  await pc.store.load();
  assert.equal(pc.store.baseRev, 7);
  assert.deepEqual(pc.redirects, []);
  for (const [host, status] of [['192.168.1.2', 403], ['127.0.0.1', 401], ['127.0.0.1', 500]]) {
    const page = browser('http://' + host + ':5178', status);
    await assert.rejects(page.store.load(), status === 401 ? /配对/ : new RegExp('HTTP ' + status));
    assert.equal(page.store.frozen, status === 401);
    assert.equal(page.store.data, null);
    assert.deepEqual(page.redirects, []);
  }
});
