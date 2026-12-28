import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';

const lifetime = 120_000;
const digest = token => createHash('sha256').update(token).digest('hex');
const tokenFor = req => (req.headers.authorization || '').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
const cookieFor = req => (req.headers.cookie || '').match(/(?:^|;\s*)cixia=([a-f0-9]{64})(?:;|$)/)?.[1];

export function isConsole(req) {
  const ip = req.socket.remoteAddress?.replace(/^::ffff:/, '');
  return (ip === '127.0.0.1' || ip === '::1') &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
}

export function createPairing(dir, port) {
  const file = path.join(dir, 'lan-devices.json');
  fs.mkdirSync(dir, { recursive: true });
  let db;
  function persist(next) {
    fs.writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    db = next;
  }
  if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8'));
  else persist({ id: randomUUID(), devices: [] });

  // 使用词匣自己的短名称，避免把系统用户名或主机名广播给局域网。
  const info = { app: 'cixia', protocol: 1, types: ['library'], port, id: db.id, name: '词匣电脑 ' + db.id.slice(0, 4).toUpperCase() };
  let challenge;
  function issueCode() {
    challenge = { code: String(randomInt(1_000_000)).padStart(6, '0'), expires: Date.now() + lifetime, tries: 5 };
    return { code: challenge.code, expires: challenge.expires };
  }
  function pair({ code, name, kind, serverId }) {
    if (!challenge || challenge.expires <= Date.now() || challenge.tries <= 0 || serverId !== db.id) return null;
    challenge.tries--;
    if (code !== challenge.code || !['android', 'browser'].includes(kind)) return null;
    challenge = null;
    const token = randomBytes(32).toString('hex');
    const device = { id: randomUUID(), name: String(name || '').trim().slice(0, 32) || (kind === 'android' ? '安卓手机' : '浏览器'),
      kind, pairedAt: Date.now(), hash: digest(token) };
    persist({ ...db, devices: [...db.devices, device] });
    return { token, id: device.id };
  }
  function identify(req, kind) {
    const token = kind === 'android' ? tokenFor(req) : cookieFor(req);
    if (!token) return null;
    const hash = digest(token);
    return db.devices.find(d => d.kind === kind && d.hash === hash);
  }
  // 先验证上次配对的电脑，再向重分配的 IP 发送授权和数据。
  function proof({ id, nonce }) {
    const d = db.devices.find(d => d.id === id && d.kind === 'android');
    if (!d || !/^[a-f0-9]{32}$/.test(nonce)) return null;
    return createHmac('sha256', Buffer.from(d.hash, 'hex')).update(nonce).digest('hex');
  }
  function list() {
    return {
      devices: db.devices.map(({ id, name, kind, pairedAt }) => ({ id, name, kind, pairedAt })),
      active: !!challenge && challenge.tries > 0 && challenge.expires > Date.now()
    };
  }
  function revoke(id) {
    persist({ ...db, devices: db.devices.filter(d => d.id !== id) });
  }
  return { info, issueCode, pair, identify, proof, list, revoke };
}

// 仅回应词匣客户端的发现请求。UDP 不可用时仍可手动连接。
export function advertise(info, port = 5178, host = '0.0.0.0') {
  const socket = dgram.createSocket('udp4');
  const packet = Buffer.from(JSON.stringify(info));
  socket.on('error', () => {
    console.warn('[词匣] 自动发现暂不可用，请手动填写地址');
    try { socket.close(); } catch {}
  });
  socket.on('message', (msg, peer) => {
    if (msg.toString() === 'CIXIA_DISCOVER_V1') socket.send(packet, peer.port, peer.address);
  });
  socket.bind(port, host);
  socket.unref();
  return socket;
}
