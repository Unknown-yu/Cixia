import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countWords, loadState, saveState, mergeStates, normalize } from './src/state.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 5178);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
};

const PROXY_ALLOW = new Set(['dict.youdao.com', 'api.dictionaryapi.dev']);

/* ---------- 版本检查缓存 ---------- */
let updateCache = { repo: '', at: 0, data: null };

/* ---------- 同步记录（最近 40 次，供「我」页显示手机有没有连进来） ---------- */
const SYNC_LOG = [];
function noteSync(req, mode, out, words) {
  const item = {
    at: new Date().toISOString(),
    ip: String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, ''),
    mode: mode,
    ok: !!out.ok,
    words: Number(words || 0),
    reset: !!out.reset,
  };
  SYNC_LOG.push(item);
  if (SYNC_LOG.length > 40) SYNC_LOG.shift();
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.appendFileSync(path.join(DATA, 'sync.log'), JSON.stringify(item) + '\n');
  } catch (e) { /* ignore */ }
}

/* ---------- AI ---------- */
function resolveKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  try {
    const st = loadState(DATA);
    if (st.settings && st.settings.aiKey) return st.settings.aiKey;
  } catch (e) { /* ignore */ }
  try {
    const y = fs.readFileSync(path.join(process.env.USERPROFILE || '', '.dsh', '.credentials.yaml'), 'utf8');
    const m = y.match(/^\s*DEEPSEEK_API_KEY:\s*(\S+)\s*$/m);
    if (m) return m[1];
  } catch (e) { /* ignore */ }
  return '';
}

async function aiChat(payload) {
  const key = payload.key || resolveKey();
  if (!key) {
    const err = new Error('还没有配置 AI 密钥：可以在「我 → AI 助手」里填入 DeepSeek API Key');
    err.code = 'NO_KEY';
    throw err;
  }
  const body = {
    model: payload.model || 'deepseek-chat',
    messages: payload.messages,
    temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.6,
    stream: false,
  };
  if (payload.json) body.response_format = { type: 'json_object' };
  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  const text = await r.text();
  if (r.status !== 200) {
    let msg = text.slice(0, 300);
    try { msg = JSON.parse(text).error?.message || msg; } catch (e) { /* keep raw */ }
    throw new Error('AI 接口返回 ' + r.status + '：' + msg);
  }
  const j = JSON.parse(text);
  return {
    text: j.choices?.[0]?.message?.content || '',
    usage: j.usage || null,
    model: j.model || body.model,
  };
}


function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'content-type': type,
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function proxyGet(urlStr) {
  const u = new URL(urlStr);
  if (!PROXY_ALLOW.has(u.hostname)) throw new Error('host not allowed: ' + u.hostname);
  const r = await fetch(u, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      referer: u.hostname.includes('youdao') ? 'https://dict.youdao.com/' : 'https://api.dictionaryapi.dev/',
      accept: 'application/json,text/plain,*/*',
    },
  });
  const text = await r.text();
  return { status: r.status, body: text };
}

async function api(req, res, url) {
  const p = url.pathname;

  /* 每次写入都把 rev +1，客户端拿旧 rev 写入会被拒，避免旧页面覆盖新数据 */
  const commit = (st) => {
    const cur = loadState(DATA);
    const rev = Number((cur.meta && cur.meta.rev) || 0) + 1;
    st.meta = st.meta || {};
    st.meta.rev = rev;
    st.meta.updatedAt = new Date().toISOString();
    return saveState(DATA, st);
  };

  if (p === '/api/health') return send(res, 200, { ok: true, at: new Date().toISOString() });

  if (p === '/api/lan' && req.method === 'GET') {
    const nets = os.networkInterfaces();
    const out = [];
    const skipName = /(vEthernet|WSL|Docker|Hyper-V|VMware|VirtualBox|Loopback|Tailscale|ZeroTier)/i;
    for (const name of Object.keys(nets)) {
      if (skipName.test(name)) continue;
      for (const n of nets[name] || []) {
        if (n.family !== 'IPv4' || n.internal) continue;
        // 只保留像局域网/家庭网的地址，虚拟网卡（172.17.x 这类 docker 网段）排后面
        const a = n.address;
        let score = 9;
        if (/^192\.168\./.test(a)) score = 0;
        else if (/^10\./.test(a)) score = 1;
        else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a)) score = 5;
        out.push({ name, address: a, score });
      }
    }
    out.sort((x, y) => x.score - y.score);
    return send(res, 200, {
      ok: true,
      port: PORT,
      addresses: out.map((x) => ({ name: x.name, address: x.address })),
    });
  }

  if (p === '/api/state' && req.method === 'GET') {
    return send(res, 200, loadState(DATA));
  }

  if (p === '/api/state' && req.method === 'PUT') {
    const body = JSON.parse(await readBody(req));
    const cur = loadState(DATA);
    const curRev = Number((cur.meta && cur.meta.rev) || 0);
    const baseRev = Number(req.headers['x-base-rev']);
    // 带着旧版本号写入 = 这个页面看到的是过期数据，拒绝，免得把别处的改动冲掉
    if (curRev > 0 && (!Number.isFinite(baseRev) || baseRev !== curRev)) {
      return send(res, 409, {
        ok: false,
        stale: true,
        rev: curRev,
        message: '数据已被其他地方更新，请刷新页面',
      });
    }
    const saved = commit(normalize(body));
    return send(res, 200, { ok: true, rev: saved.meta.rev, updatedAt: saved.meta.updatedAt });
  }

  if (p === '/api/backup' && req.method === 'POST') {
    try {
      const st = loadState(DATA);
      const dir = path.join(DATA, 'backups');
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const label = String((url.searchParams.get('label') || 'manual')).replace(/[^\w\-]/g, '');
      const file = path.join(dir, `${label}-${stamp}.json`);
      fs.writeFileSync(file, JSON.stringify(st, null, 1));
      const keep = fs.readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t);
      for (const old of keep.slice(40)) {
        try { fs.unlinkSync(path.join(dir, old.f)); } catch (e) { /* ignore */ }
      }
      return send(res, 200, { ok: true, file: path.basename(file), words: countWords(st), decks: Object.keys(st.decks || {}).length });
    } catch (e) {
      return send(res, 500, { error: String(e.message || e) });
    }
  }

  if (p === '/api/backups' && req.method === 'GET') {
    try {
      const dir = path.join(DATA, 'backups');
      if (!fs.existsSync(dir)) return send(res, 200, { ok: true, items: [] });
      const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit') || 12)));
      const items = fs.readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          const s = fs.statSync(path.join(dir, f));
          return { file: f, size: s.size, at: new Date(s.mtimeMs).toISOString() };
        })
        .sort((a, b) => (a.at < b.at ? 1 : -1))
        .slice(0, limit);
      return send(res, 200, { ok: true, items });
    } catch (e) {
      return send(res, 500, { error: String(e.message || e) });
    }
  }

  if (p === '/api/restore' && req.method === 'POST') {
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      const name = path.basename(String(body.file || ''));
      if (!name || !name.endsWith('.json')) return send(res, 400, { error: '备份文件名不合法' });
      const full = path.join(DATA, 'backups', name);
      if (!fs.existsSync(full)) return send(res, 404, { error: '备份文件不存在' });
      const st = normalize(JSON.parse(fs.readFileSync(full, 'utf8')));
      commit(st);
      return send(res, 200, { ok: true, rev: st.meta.rev, words: countWords(st), at: st.meta.updatedAt });
    } catch (e) {
      return send(res, 500, { error: String(e.message || e) });
    }
  }

  if (p === '/api/sync/last' && req.method === 'GET') {
    return send(res, 200, { ok: true, items: SYNC_LOG.slice(-8).reverse() });
  }

  if (p === '/api/sync' && req.method === 'POST') {
    const body = JSON.parse(await readBody(req) || '{}');
    const local = loadState(DATA);
    const incoming = normalize(body.state || {});
    const mode = String(body.mode || 'merge');
    const localSeq = Number((local.meta && local.meta.replaceSeq) || 0);
    const incomingSeq = Number((incoming.meta && incoming.meta.replaceSeq) || 0);

    let out;
    // 电脑 -> 手机：把电脑端整份词库给手机，服务端不动
    if (mode === 'pull') {
      out = { ok: true, mode: 'pull', rev: local.meta.rev, state: local };
    } else if (mode === 'push') {
      // 手机 -> 电脑：用手机的词库整体覆盖电脑（保留电脑端的设置与设备信息）
      const next = normalize({
        ...local,
        decks: incoming.decks,
        passages: incoming.passages,
        logs: incoming.logs,
        meta: { ...local.meta, replaceSeq: Math.max(localSeq, incomingSeq) + 1 },
      });
      commit(next);
      out = { ok: true, mode: 'push', rev: next.meta.rev, state: next };
    } else if (localSeq > 0 && incomingSeq < localSeq) {
      // 合并：电脑端换过词库、而这台设备还没跟上时，直接用电脑端的词库覆盖它
      out = { ok: true, mode: 'merge', reset: true, rev: local.meta.rev, state: local };
    } else {
      const merged = mergeStates(local, incoming);
      commit(merged);
      out = { ok: true, mode: 'merge', rev: merged.meta.rev, state: merged };
    }
    noteSync(req, mode, out, countWords(out.state));
    return send(res, 200, out);
  }

  if (p === '/api/update' && req.method === 'GET') {
    const repo = (url.searchParams.get('repo') || process.env.CIXIA_REPO || 'Unknown-yu/cixia').trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return send(res, 400, { ok: false, error: 'repo 格式应为 owner/name' });
    const now = Date.now();
    if (updateCache.repo === repo && now - updateCache.at < 10 * 60 * 1000) {
      return send(res, 200, updateCache.data);
    }
    try {
      const r = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', {
        headers: { 'user-agent': 'CiXia-Vocab', accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(12000),
      });
      if (r.status === 404) {
        let exists = false;
        try {
          const rr = await fetch('https://api.github.com/repos/' + repo, {
            headers: { 'user-agent': 'CiXia-Vocab', accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(8000),
          });
          exists = rr.ok;
        } catch (e) { /* 探测失败就按“没有 Release”处理 */ }
        return send(res, 200, {
          ok: false,
          notFound: true,
          repoExists: exists,
          error: exists ? '仓库还没有发布过 Release' : '仓库 ' + repo + ' 不存在或不是公开仓库',
        });
      }
      if (!r.ok) return send(res, 200, { ok: false, error: 'GitHub 返回 ' + r.status });
      const j = await r.json();
      const assets = (j.assets || []).map((a) => ({ name: a.name, size: a.size, url: a.browser_download_url }));
      const data = {
        ok: true,
        repo,
        tag: j.tag_name,
        name: j.name,
        notes: String(j.body || '').slice(0, 1500),
        url: j.html_url,
        publishedAt: j.published_at,
        prerelease: !!j.prerelease,
        assets,
        asset: assets.find((a) => /\.apk$/i.test(a.name)) || null,
      };
      updateCache = { repo, at: now, data };
      return send(res, 200, data);
    } catch (e) {
      return send(res, 200, { ok: false, error: '连不上 GitHub：' + String(e.message || e) });
    }
  }

  if (p === '/api/proxy' && req.method === 'GET') {
    try {
      const r = await proxyGet(url.searchParams.get('url') || '');
      res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(r.body);
    } catch (e) {
      return send(res, 502, { error: String(e.message || e) });
    }
  }

  if (p === '/api/ai' && req.method === 'POST') {
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      if (!Array.isArray(body.messages) || !body.messages.length) {
        return send(res, 400, { error: 'messages 不能为空' });
      }
      const r = await aiChat(body);
      return send(res, 200, { ok: true, ...r });
    } catch (e) {
      return send(res, e.code === 'NO_KEY' ? 428 : 502, { error: String(e.message || e) });
    }
  }

  if (p === '/api/ai/status' && req.method === 'GET') {
    const key = resolveKey();
    return send(res, 200, { ok: true, configured: !!key, tail: key ? key.slice(-4) : '' });
  }

  return send(res, 404, { error: 'not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'content-type',
          'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
          'access-control-max-age': '86400',
        });
        return res.end();
      }
      return await api(req, res, url);
    }

    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = path.join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden', 'text/plain');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return send(res, 404, 'not found', 'text/plain');
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error('[server]', e);
    if (!res.headersSent) send(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, () => {
  console.log(`词匣电脑版已启动: http://127.0.0.1:${PORT}`);
  console.log(`数据目录: ${DATA}`);
});
