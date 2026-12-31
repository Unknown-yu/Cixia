/* 局域网同步。配对记录由安卓单独保存，不随词库导出或发送。 */
(function (global) {
  'use strict';
  var App = global.App, NB = global.NativeBridge;
  var busy = false;

  async function request(base, path, data, token) {
    var headers = {};
    if (data) headers['content-type'] = 'application/json';
    if (token) headers.authorization = 'Bearer ' + token;
    var res;
    try {
      res = await App.net.send(data ? 'POST' : 'GET', base + '/api/' + path, headers, data ? JSON.stringify(data) : null);
    } catch (e) {
      throw new Error('连接中断，请检查电脑是否启动、两端是否在同一局域网，再重试');
    }
    var value;
    try { value = JSON.parse(res.body); }
    catch (e) { throw new Error('未收到完整回复，请检查设备和网络后重试'); }
    if (res.status === 401 && !NB) {
      App.store.frozen = true;
      App.sync.showLogin();
    }
    if (res.status === 404) throw new Error('请确认电脑地址并将电脑版词匣更新至 v0.4.0 或更高版本');
    if (res.status !== 200) throw new Error(value.error || '连接失败，请重试');
    return value;
  }

  function address(raw) {
    var s = String(raw || '').trim();
    if (!s) throw new Error('请选择电脑或输入地址');
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    var u;
    try { u = new URL(s); } catch (e) { throw new Error('电脑地址格式有误'); }
    if (u.username || u.password || u.pathname !== '/' || u.search || u.hash ||
        !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.)\d+(?:\.\d+){1,2}$/.test(u.hostname)) {
      throw new Error('请输入电脑显示的局域网 IPv4 地址和端口');
    }
    if (!u.port && !/^https?:\/\/[\d.]+:\d+\/?$/i.test(s)) u.port = '5178';
    return u.origin;
  }

  function peers() {
    var saved = NB.readPeers();
    return saved ? JSON.parse(saved) : [];
  }

  function remember(peer) {
    var rest = peers().filter(function (p) { return p.serverId !== peer.serverId; });
    if (!NB.savePeers(JSON.stringify([peer].concat(rest)))) throw new Error('无法保存设备信息，请检查手机存储空间');
  }

  function forget(peer) {
    if (!NB.savePeers(JSON.stringify(peers().filter(function (p) { return p.serverId !== peer.serverId; })))) {
      throw new Error('无法移除配对信息');
    }
  }

  async function info(base) {
    var pc = await request(base, 'sync/info');
    if (pc.app !== 'cixia' || pc.protocol !== 1 || !pc.types || pc.types.indexOf('library') < 0) {
      throw new Error('同步协议不兼容，请更新两端的词匣');
    }
    return pc;
  }

  async function pair(base, code) {
    base = address(base);
    var pc = await info(base);
    var result = await request(base, 'pair', { serverId: pc.id, code: code, kind: 'android', name: NB.deviceName() });
    if (!result.id || !result.token) throw new Error('配对未完成，请重试');
    remember({ base: base, serverId: pc.id, name: pc.name, id: result.id, token: result.token });
  }

  function hex(buffer) {
    return Array.from(new Uint8Array(buffer)).map(function (n) { return ('0' + n.toString(16)).slice(-2); }).join('');
  }

  async function verify(peer, base) {
    if (!global.crypto || !global.crypto.subtle) throw new Error('请更新安卓系统 WebView 后再连接');
    var pc = await info(base);
    if (pc.id !== peer.serverId) throw new Error('此地址已对应其他电脑，请重新查找');
    var nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
    var proof = await request(base, 'sync/check', { id: peer.id, nonce: nonce });
    var encoder = new TextEncoder();
    var digest = await crypto.subtle.digest('SHA-256', encoder.encode(peer.token));
    var key = await crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    if (hex(await crypto.subtle.sign('HMAC', key, encoder.encode(nonce))) !== proof.proof) {
      throw new Error('电脑身份验证失败，请重新配对');
    }
    if (peer.base !== base) {
      peer.base = base;
      remember(peer);
    }
    return peer;
  }

  async function connect(peer) {
    try { return await verify(peer, peer.base); }
    catch (error) {
      var found = await App.net.discover().catch(function () { return []; });
      var moved = found.find(function (item) { return item.id === peer.serverId && item.base !== peer.base; });
      if (!moved) throw error;
      return verify(peer, address(moved.base));
    }
  }

  function snapshot() {
    var state = App.store.data;
    return JSON.stringify({ decks: state.decks, passages: state.passages,
      logs: { lookups: state.logs.lookups, reviews: state.logs.reviews },
      meta: { replaceSeq: Number(state.meta.replaceSeq) || 0 } });
  }

  function validate(result) {
    var s = result.state;
    if (result.protocol !== 1 || !result.ok || !s || !s.meta || !Number.isSafeInteger(s.meta.replaceSeq) ||
        !s.decks || typeof s.decks !== 'object' || Array.isArray(s.decks) ||
        !Array.isArray(s.passages) || !s.logs || !Array.isArray(s.logs.lookups) || !Array.isArray(s.logs.reviews)) {
      throw new Error('电脑返回的词库不完整，已保留手机数据');
    }
    var words = 0;
    Object.keys(s.decks).forEach(function (id) {
      var deck = s.decks[id];
      if (!deck || deck.id !== id || !deck.words || typeof deck.words !== 'object' || Array.isArray(deck.words)) {
        throw new Error('词库格式有误，已保留手机数据');
      }
      words += Object.keys(deck.words).length;
    });
    if (words !== result.words) throw new Error('词数不符，已保留手机数据');
  }

  function compare(mode, pc, phone) {
    var counts = pc.pc;
    if (!counts || !['words', 'decks', 'passages', 'lookups', 'reviews'].every(function (key) {
      return Number.isSafeInteger(counts[key]) && counts[key] >= 0;
    }) || (mode !== 'merge' && !pc.index)) throw new Error('电脑预览信息不完整，请重试');
    var ids = Object.keys(phone.decks), words = 0, common = 0;
    ids.forEach(function (id) {
      var local = phone.decks[id].words;
      words += Object.keys(local).length;
      if (pc.index && Array.isArray(pc.index[id])) {
        pc.index[id].forEach(function (word) {
          if (Object.prototype.hasOwnProperty.call(local, word)) common++;
        });
      }
    });
    return {
      pc: pc.pc, phone: { words: words, decks: ids.length, passages: phone.passages.length,
        lookups: phone.logs.lookups.length, reviews: phone.logs.reviews.length },
      added: (mode === 'pull' ? pc.pc.words : words) - common,
      removed: (mode === 'pull' ? words : pc.pc.words) - common
    };
  }

  async function run(mode, confirm) {
    if (busy) throw new Error('正在同步，请稍候');
    busy = true;
    try {
      var peer = await connect(peers()[0]);
      if (await App.store.flush() === false) throw new Error('请先检查手机存储空间');
      var before = snapshot();
      var phone = JSON.parse(before);
      var payload = { protocol: 1, types: ['library'], mode: mode };
      if (mode !== 'pull') payload.hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(before)));
      var plan = await request(peer.base, 'sync/preview', payload, peer.token);
      if (!plan.ticket || !Number.isSafeInteger(plan.replaceSeq)) throw new Error('未取得预览，请重试');
      if (mode !== 'merge' || plan.replaceSeq !== phone.meta.replaceSeq) {
        if (!await confirm(mode, compare(mode, plan, phone), peer)) return null;
      }
      if (snapshot() !== before) throw new Error('手机词库有变化，请重新核对');
      payload.ticket = plan.ticket;
      if (mode !== 'pull') payload.state = phone;
      var result = await request(peer.base, 'sync', payload, peer.token);
      validate(result);
      if (snapshot() !== before) throw new Error('手机词库有新改动，已保留本机内容，请重新合并');
      App.store.applyLibrary(result.state);
      peer.last = { at: Date.now(), mode: mode, words: result.words };
      remember(peer);
      return peer.last;
    } finally { busy = false; }
  }

  App.sync = {
    snapshot: snapshot,
    remote: function () { return !NB && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname); },
    request: request, info: info, peers: peers, pair: pair, forget: forget, remember: remember,
    connect: connect, verify: verify, address: address, compare: compare, run: run, busy: function () { return busy; }
  };
})(window);
