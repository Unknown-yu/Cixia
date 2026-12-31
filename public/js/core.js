/* 词匣 · 核心：平台适配、状态存储、工具函数 */
(function (global) {
  'use strict';

  var App = global.App = global.App || {};
  var NB = global.NativeBridge || null;

  App.platform = NB ? 'android' : 'web';
  App.version = '0.7.0';

  /* ---------------- 工具 ---------------- */
  var U = App.util = {
    $: function (sel, root) { return (root || document).querySelector(sel); },
    $$: function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); },
    esc: function (s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },
    now: function () { return new Date().toISOString(); },
    today: function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
    debounce: function (fn, ms) {
      var t = null;
      return function () {
        var args = arguments, self = this;
        clearTimeout(t);
        t = setTimeout(function () { fn.apply(self, args); }, ms || 300);
      };
    },
    uid: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
    clamp: function (n, a, b) { return Math.max(a, Math.min(b, n)); },
    dateShort: function (iso) {
      if (!iso) return '';
      var d = new Date(iso);
      if (isNaN(d)) return '';
      var diff = (Date.now() - d.getTime()) / 86400000;
      if (diff < 1) return '今天';
      if (diff < 2) return '昨天';
      if (diff < 7) return Math.floor(diff) + ' 天前';
      return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    },
    toast: function (msg, ms) {
      var t = U.$('#toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(U._tt);
      U._tt = setTimeout(function () { t.classList.remove('show'); }, ms || 1800);
    },
    stripTags: function (html) {
      return String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    },
  };

  /* ---------------- 网络 ---------------- */
  var seq = 0;
  var waiters = {};

  App._netCallback = function (id, status, body) {
    var w = waiters[id];
    if (!w) return;
    delete waiters[id];
    if (status <= 0) w.reject(new Error(body || 'network error'));
    else w.resolve({ status: status, body: body });
  };

  App.net = {
    discover: function () {
      if (!NB || !NB.discoverComputers) return Promise.resolve([]);
      return new Promise(function (resolve, reject) {
        var id = ++seq;
        waiters[id] = { resolve: resolve, reject: reject };
        try { NB.discoverComputers(id); }
        catch (e) { delete waiters[id]; reject(e); }
      }).then(function (r) { return JSON.parse(r.body); });
    },
    isAndroid: function () { return !!NB; },
    send: function (method, url, headers, body) {
      if (NB) {
        return new Promise(function (resolve, reject) {
          var id = ++seq;
          waiters[id] = { resolve: resolve, reject: reject };
          try {
            if (NB.request) NB.request(id, method, url, JSON.stringify(headers || {}), body == null ? null : String(body));
            else NB.httpGet(id, url, JSON.stringify(headers || {}));
          } catch (e) {
            delete waiters[id];
            reject(e);
          }
        });
      }
      var opt = { method: method, headers: headers || {} };
      if (body != null) opt.body = body;
      return fetch(url, opt).then(function (r) {
        return r.text().then(function (t) { return { status: r.status, body: t }; });
      });
    },
    get: function (url, headers) {
      if (NB) return App.net.send('GET', url, headers, null);
      return fetch('/api/proxy?url=' + encodeURIComponent(url), { headers: headers || {} })
        .then(function (r) { return r.text().then(function (t) { return { status: r.status, body: t }; }); });
    },
    getJSON: function (url, headers) {
      return App.net.get(url, headers).then(function (r) {
        if (r.status !== 200) throw new Error('HTTP ' + r.status);
        try { return JSON.parse(r.body); } catch (e) { throw new Error('返回数据无法解析'); }
      });
    },
  };

  /* ---------------- 状态 ---------------- */
  function blankWord(lemma) {
    var t = U.now();
    return {
      lemma: lemma,
      phonetic: { uk: '', us: '' },
      senses: [],
      forms: [],
      relations: [],
      phrases: [],
      exam: [],
      etymology: '',
      mnemonic: '',
      confusables: [],
      weight: 1,
      mastery: 0,
      nextReview: null,
      notes: '',
      tags: [],
      source: 'lookup',
      lookupCount: 0,
      lastLookupAt: null,
      createdAt: t,
      updatedAt: t,
    };
  }

  function normalizeWord(w, lemma) {
    var base = blankWord(lemma || w.lemma);
    var out = Object.assign({}, base, w || {});
    out.lemma = String(out.lemma || lemma || '').trim();
    out.weight = Number(out.weight) || 1;
    out.mastery = Number(out.mastery) || 0;
    out.lookupCount = Number(out.lookupCount) || 0;
    ['senses', 'examples', 'forms', 'relations', 'phrases', 'exam', 'confusables', 'tags'].forEach(function (k) {
      if (!Array.isArray(out[k])) out[k] = [];
      else if (out[k].includes(null)) out[k] = out[k].filter(function (item) { return item !== null; });
    });
    if (!out.phonetic || typeof out.phonetic !== 'object') out.phonetic = { uk: '', us: '' };
    return out;
  }

  function emptyDeck(id, name, kind, note) {
    var t = U.now();
    return {
      id: id, name: name || id, kind: kind || 'custom', note: note || '',
      createdAt: t, updatedAt: t, words: {},
    };
  }

  function emptyState() {
    var t = U.now();
    return {
      schemaVersion: 2,
      meta: { createdAt: t, updatedAt: t, deviceId: App.platform },
      settings: {
        dailyWords: 15,
        dailyPassages: 1,
        highlightMode: 'all',
        autoSpeech: false,
        aiEndpoint: '',
        syncUrl: '',
        theme: 'light',
        activeDeck: 'default',
      },
      decks: { default: emptyDeck('default', '我的词库', 'custom', '') },
      passages: [],
      logs: { lookups: [], reviews: [] },
    };
  }

  function stateResponse(r) {
    if (r.status === 401) {
      Store.frozen = true;
      App.sync.showLogin();
      throw new Error('请先配对');
    }
    if (!r.ok) throw new Error('词库请求失败（HTTP ' + r.status + '）');
    return r.json();
  }

  async function loadWebState() {
    var r = await fetch('/api/state', { cache: 'no-store', mode: 'same-origin' });
    if (r.status !== 403) return stateResponse(r);
    // 只在本机首次读取时单向切换入口。不要跨地址重发写入、传递配对信息或循环跳转。
    if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
      var alternate = new URL('/#/lib', location.origin);
      alternate.hostname = 'localhost';
      location.replace(alternate.href);
      throw new Error('正在通过 localhost 重新打开词库…');
    }
    var details = await r.json().catch(function () { return null; });
    var refused = details && details.error === '请从词匣页面访问';
    throw new Error('无法读取词库（HTTP 403）：' +
      (refused ? '词匣未能确认请求来源' : '请求被拒绝，请检查浏览器扩展或代理'));
  }

  var Store = App.store = {
    data: null,
    _timer: null,
    _loading: null,
    frozen: false,
    baseRev: 0,

    load: function () {
      if (Store._loading) return Store._loading;
      Store._loading = (function () {
        if (NB) {
          var raw = null;
          try { raw = NB.readState(); } catch (e) { raw = null; }
          Store.data = parseState(raw);
          return Promise.resolve(Store.data);
        }
        return loadWebState()
          .then(function (j) {
            Store.data = normalizeState(j);
            Store.baseRev = Number((Store.data.meta && Store.data.meta.rev) || 0);
            return Store.data;
          });
      })();
      return Store._loading;
    },

    /* 别的页面/设备改过数据时，重新拉一遍，避免拿旧数据把新数据覆盖掉 */
    refresh: function () {
      if (NB || Store.frozen || !Store.data || Store._timer || Store._inflight) return Promise.resolve(false);
      var before = Store.baseRev;
      return fetch('/api/state', { cache: 'no-store' })
        .then(stateResponse)
        .then(function (j) {
          var rv = Number((j.meta && j.meta.rev) || 0);
          if (!rv || rv === Store.baseRev || before !== Store.baseRev || Store._timer || Store._inflight) return false;
          Store.data = normalizeState(j);
          Store.baseRev = rv;
          if (App.router) App.router.render();
          return true;
        })
        .catch(function () { return false; });
    },

    save: function (immediate) {
      if (!Store.data || Store.frozen) return;
      Store.data.meta.updatedAt = U.now();
      if (immediate) return Store.flush();
      clearTimeout(Store._timer);
      Store._timer = setTimeout(function () { Store.flush(); }, 500);
    },

    flush: function () {
      clearTimeout(Store._timer);
      Store._timer = null;
      if (!Store.data || Store.frozen) return Promise.resolve();
      /* 串行化：上一次 PUT 未回来时先标记，等它完成后再合并成一次写，
         否则连续 save(true) 会带同一个 baseRev 撞 409 */
      if (Store._inflight) { Store._dirty = true; return Store._inflight; }
      var p = Store._flushNow().then(function (r) {
        Store._inflight = null;
        if (Store._dirty) { Store._dirty = false; return Store.flush(); }
        return r;
      }, function (e) {
        Store._inflight = null;
        throw e;
      });
      Store._inflight = p;
      return p;
    },

    _flushNow: function () {
      var json = JSON.stringify(Store.data);
      if (NB) {
        try {
          if (!NB.writeState(json)) throw new Error('手机存储空间不足或不可写');
        } catch (e) {
          U.toast('未能保存词库，请检查手机存储空间');
          return Promise.resolve(false);
        }
        App.store.touchWidget();
        return Promise.resolve();
      }
      var rev = Store.baseRev;
      return fetch('/api/state', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-base-rev': String(rev || 0) },
        body: json,
      }).then(function (r) {
        if (r.status === 409) {
          U.toast('数据已被其他页面更新，正在重新载入…', 2600);
          Store.frozen = true;
          setTimeout(function () { location.reload(); }, 900);
          return null;
        }
        return stateResponse(r).then(function (j) {
          if (j && j.rev) Store.baseRev = Number(j.rev);
          return j;
        });
      }).catch(function (e) { console.error('save failed', e); });
    },

    /* 手机端：保存后通知桌面小组件刷新（5 秒内合并一次） */
    touchWidget: function () {
      if (!NB || !NB.refreshWidgets) return;
      if (App.store._wTimer) return;
      App.store._wTimer = setTimeout(function () {
        App.store._wTimer = null;
        try { NB.refreshWidgets(); } catch (e) { console.error(e); }
      }, 5000);
    },
    /* 用整份备份替换本机数据（导入备份 / 从别的手机接收） */
    replaceAll: function (st) {
      var nd = normalizeState(st);
      Store.frozen = false;
      Store.data = nd;
      Store.data.meta.updatedAt = U.now();
      if (NB) {
        try { NB.writeState(JSON.stringify(nd)); } catch (e) { console.error(e); }
        App.store.touchWidget();
        return Promise.resolve(nd);
      }
      /* 电脑端：先取一次当前 rev 再写，否则会带旧 baseRev 撞 409 */
      return fetch('/api/state', { cache: 'no-store' })
        .then(stateResponse)
        .then(function (cur) {
          Store.baseRev = Number((cur && cur.meta && cur.meta.rev) || 0);
          return Store.flush();
        })
        .then(function () { return nd; });
    },
  };

  // 同步结果落盘成功后才切换内存里的词库，保留其余本机数据和当前可用的词库。
  Store.applyLibrary = function (state) {
    var next = normalizeState(Object.assign({}, Store.data, {
      decks: state.decks, passages: state.passages, logs: state.logs,
      meta: Object.assign({}, Store.data.meta, { replaceSeq: state.meta.replaceSeq, updatedAt: U.now() })
    }));
    if (!NB.writeState(JSON.stringify(next))) throw new Error('手机保存失败，请检查剩余空间后重试');
    clearTimeout(Store._timer);
    Store._timer = null;
    Object.assign(Store.data, { decks: next.decks, passages: next.passages, logs: next.logs, meta: next.meta });
    Store.data.settings.activeDeck = next.settings.activeDeck;
    Store.touchWidget();
  };

  /* ---------------- 版本检查 / 打开链接 ---------------- */
  App.update = {
    repo: 'Unknown-yu/cixia',
    _cmp: function (a, b) {
      var pa = String(a || '').replace(/^v/i, '').split('.');
      var pb = String(b || '').replace(/^v/i, '').split('.');
      for (var i = 0; i < 3; i++) {
        var x = Number(pa[i] || 0) || 0;
        var y = Number(pb[i] || 0) || 0;
        if (x !== y) return x > y ? 1 : -1;
      }
      return 0;
    },
    _pick: function (j) {
      if (!j) return null;
      /* 服务端 /api/update 的扁平形状 */
      if (j.tag !== undefined) {
        return {
          tag: j.tag, notes: j.notes, url: j.url, publishedAt: j.publishedAt,
          asset: j.asset || (j.assets && j.assets.length ? j.assets[0] : null),
        };
      }
      /* GitHub 原始形状（手机直连时） */
      var assets = (j.assets || []).map(function (a) {
        return { name: a.name, size: a.size, url: a.browser_download_url };
      });
      var apk = null;
      for (var i = 0; i < assets.length; i++) {
        if (/\.apk$/i.test(assets[i].name)) { apk = assets[i]; break; }
      }
      return { tag: j.tag_name, notes: j.body, url: j.html_url, publishedAt: j.published_at, asset: apk || assets[0] || null };
    },
    check: function () {
      var repo = App.update.repo;
      var url = NB
        ? 'https://api.github.com/repos/' + repo + '/releases/latest'
        : '/api/update?repo=' + encodeURIComponent(repo);
      return App.net.send('GET', url, { accept: 'application/vnd.github+json' }, null).then(function (r) {
        var j = null;
        try { j = JSON.parse(r.body); } catch (e) { throw new Error('返回数据无法解析'); }
        if (r.status === 404) return { error: '这个仓库还没有发布版本' };
        if (r.status !== 200) return { error: '检查失败（HTTP ' + r.status + '）' };
        if (j && j.ok === false) return { error: j.error || '检查失败' };
        var rel = App.update._pick(j);
        if (!rel || !rel.tag) return { error: '没有找到发布版本' };
        var latest = String(rel.tag).replace(/^v/i, '');
        return {
          current: App.version,
          latest: latest,
          hasUpdate: App.update._cmp(latest, App.version) > 0,
          notes: String(rel.notes || '').slice(0, 1200),
          url: rel.url,
          publishedAt: rel.publishedAt,
          asset: rel.asset,
        };
      });
    },
    open: function (url) {
      if (!url) return;
      if (NB && NB.openUrl) {
        try { NB.openUrl(url); return; } catch (e) { /* 老版本壳没有这个方法，退回到 window.open */ }
      }
      var w = window.open(url, '_blank');
      if (!w) U.toast('浏览器拦截了弹窗，请手动打开：' + url);
    },
  };

  /* ---------------- 备份 / 撤销 ---------------- */
  App.backup = {
    local: function () { return !!NB; },

    // 电脑端：把当前状态快照成文件，返回备份文件名
    snap: function (label) {
      if (NB) return Promise.resolve(null);
      return App.net.send('POST', '/api/backup?label=' + encodeURIComponent(label || 'manual')).then(function (r) {
        if (r.status !== 200) return null;
        try { return (JSON.parse(r.body) || {}).file || null; } catch (e) { return null; }
      }).catch(function () { return null; });
    },

    list: function () {
      if (NB) return Promise.resolve([]);
      return App.net.send('GET', '/api/backups?limit=15').then(function (r) {
        if (r.status !== 200) return [];
        try { return (JSON.parse(r.body) || {}).items || []; } catch (e) { return []; }
      }).catch(function () { return []; });
    },

    // 电脑端：按文件名恢复
    restoreFile: function (file) {
      if (NB) return Promise.reject(new Error('手机端请用本地快照恢复'));
      return App.net.send('POST', '/api/restore', { 'content-type': 'application/json' },
        JSON.stringify({ file: file })).then(function (r) {
        if (r.status !== 200) throw new Error('恢复失败（HTTP ' + r.status + '）');
        return true;
      });
    },

    // 手机端：writeState 每次保存前会把旧文件改名成 vocab-state.bak.json
    hasBak: function () {
      try { return !!(NB && NB.hasBak && NB.hasBak()); } catch (e) { return false; }
    },

    restoreBak: function () {
      if (!NB || !NB.restoreBak) return false;
      var ok = false;
      try { ok = !!NB.restoreBak(); } catch (e) { ok = false; }
      return ok;
    },
  };

  /* ---------------- 确认框（Android WebView 里 window.confirm 不可靠） ---------------- */
  App.confirm = function (message, okText, danger) {
    return new Promise(function (resolve) {
      var done = false;
      function fin(v) { if (!done) { done = true; resolve(v); } }
      var html = '<div class="peek-head"><h3>请确认</h3><button class="close" data-cf="no">✕</button></div>' +
        '<p class="confirm-msg">' + U.esc(message) + '</p>' +
        '<div class="btn-row"><button class="btn" data-cf="no">取消</button>' +
        '<button class="btn ' + (danger ? 'danger' : 'primary') + '" data-cf="yes">' + U.esc(okText || '确定') + '</button></div>';
      App.sheet(html, function (root) {
        root.addEventListener('click', function (e) {
          var b = e.target.closest('[data-cf]');
          if (!b) return;
          var yes = b.getAttribute('data-cf') === 'yes';
          fin(yes);
          App.closeSheet();
        });
      }, function () { fin(false); });
    });
  };

  /* ---------------- 多词库 ---------------- */
  var BUILTIN_META = [
    { id: 'cet4', name: '四级', note: 'CET-4 大纲词' },
    { id: 'cet6', name: '六级', note: 'CET-6 大纲词' },
    { id: 'kaoyan', name: '考研', note: '考研大纲词' }
  ];

  App.deck = {
    builtinMeta: BUILTIN_META,

    /* 内置词库数据（decks-data.js，按需加载一次） */
    loadBuiltinData: function () {
      if (global.BUILTIN_DECKS && global.BUILTIN_DECKS.length) return Promise.resolve(true);
      if (App.deck._loading) return App.deck._loading;
      App.deck._loading = new Promise(function (resolve) {
        var s = document.createElement('script');
        s.src = 'js/decks-data.js?v=2';
        s.onload = function () { resolve(!!(global.BUILTIN_DECKS && global.BUILTIN_DECKS.length)); };
        s.onerror = function () { resolve(false); };
        document.head.appendChild(s);
      });
      return App.deck._loading;
    },

    list: function () {
      var st = Store.data;
      if (!st) return [];
      var out = [];
      Object.keys(st.decks).forEach(function (id) {
        var d = st.decks[id];
        var isBuiltin = BUILTIN_META.some(function (b) { return b.id === id; });
        out.push({
          id: id, name: d.name, kind: d.kind || (isBuiltin ? 'builtin' : 'custom'),
          note: d.note || '', count: Object.keys(d.words).length,
          ready: true, active: id === App.deck.activeId(),
        });
      });
      BUILTIN_META.forEach(function (b) {
        if (st.decks[b.id]) return;
        out.push({ id: b.id, name: b.name, kind: 'builtin', note: b.note, count: 0, ready: false, active: false });
      });
      return out;
    },

    activeId: function () {
      var st = Store.data;
      if (!st) return '';
      var id = st.settings && st.settings.activeDeck;
      if (id && st.decks[id]) return id;
      return Object.keys(st.decks)[0] || '';
    },

    active: function () {
      var st = Store.data;
      var id = App.deck.activeId();
      return (st && st.decks[id]) || null;
    },

    count: function (id) {
      var st = Store.data;
      var d = st && st.decks && st.decks[id || App.deck.activeId()];
      return d ? Object.keys(d.words).length : 0;
    },

    /* 内置词库第一次被选中时才落地成真正的词库，避免一开始就占几 MB */
    materialize: function (id) {
      var st = Store.data;
      if (!st) return Promise.reject(new Error('数据还没加载'));
      if (st.decks[id]) return Promise.resolve(st.decks[id]);
      return App.deck.loadBuiltinData().then(function (ok) {
        if (!ok) throw new Error('内置词库文件加载失败');
        var src = null;
        (global.BUILTIN_DECKS || []).forEach(function (d) { if (d.id === id) src = d; });
        if (!src) throw new Error('找不到内置词库 ' + id);
        var deck = emptyDeck(id, src.name, 'builtin', src.note || '');
        src.raw.split('\n').forEach(function (line) {
          if (!line) return;
          var i = line.indexOf('|');
          if (i <= 0) return;
          var lemma = line.slice(0, i).trim();
          var gloss = line.slice(i + 1).trim();
          if (!lemma) return;
          var k = W.key(lemma);
          if (deck.words[k]) return;
          var w = blankWord(lemma);
          w.senses = gloss ? [{ pos: '', cn: gloss, en: '' }] : [];
          w.source = 'builtin';
          deck.words[k] = w;
        });
        st.decks[id] = deck;
        return deck;
      });
    },

    switchTo: function (id) {
      var st = Store.data;
      if (!st) return Promise.reject(new Error('数据还没加载'));
      if (st.settings.activeDeck === id && st.decks[id]) return Promise.resolve(App.deck.count(id));
      return App.deck.materialize(id).then(function () {
        st.settings.activeDeck = id;
        return Store.save(true);
      }).then(function () { return App.deck.count(id); });
    },

    create: function (name) {
      var st = Store.data;
      if (!st) return null;
      var id = 'd' + U.uid();
      st.decks[id] = emptyDeck(id, String(name || '新词库').trim().slice(0, 24) || '新词库', 'custom', '');
      st.settings.activeDeck = id;
      Store.save(true);
      return st.decks[id];
    },

    rename: function (id, name) {
      var st = Store.data;
      if (!st || !st.decks[id]) return false;
      var n = String(name || '').trim().slice(0, 24);
      if (!n) return false;
      st.decks[id].name = n;
      st.decks[id].updatedAt = U.now();
      Store.save(true);
      return true;
    },

    remove: function (id) {
      var st = Store.data;
      if (!st || !st.decks[id]) return false;
      if (Object.keys(st.decks).length <= 1) return false;
      delete st.decks[id];
      if (st.settings.activeDeck === id) st.settings.activeDeck = Object.keys(st.decks)[0];
      st.passages = (st.passages || []).filter(function (p) { return p.deck !== id; });
      Store.save(true);
      return true;
    },

    /* 只返回当前词库的短文 */
    passages: function () {
      var st = Store.data;
      if (!st) return [];
      var id = App.deck.activeId();
      return (st.passages || []).filter(function (p) { return p.deck === id; });
    },
  };
  function normalizeState(j) {
    var base = emptyState();
    j = j && typeof j === 'object' ? j : {};
    var s = Object.assign({}, base, j);
    s.meta = Object.assign({}, base.meta, j.meta || {});
    s.settings = Object.assign({}, base.settings, j.settings || {});
    s.schemaVersion = 2;

    /* 词库：v2 起 state.decks 是唯一来源；v1 的 state.words 迁移成「我的词库」 */
    s.decks = {};
    if (j.decks && typeof j.decks === 'object') {
      Object.keys(j.decks).forEach(function (id) {
        var d = j.decks[id] || {};
        var deck = {
          id: id,
          name: String(d.name || id).slice(0, 40),
          kind: d.kind === 'builtin' ? 'builtin' : 'custom',
          note: String(d.note || ''),
          createdAt: d.createdAt || U.now(),
          updatedAt: d.updatedAt || U.now(),
          origin: d.origin || '',
          words: {},
        };
        if (d.words && typeof d.words === 'object') {
          Object.keys(d.words).forEach(function (k) {
            var rec = d.words[k] || {};
            deck.words[k] = normalizeWord(rec, rec.lemma || k);
          });
        }
        s.decks[id] = deck;
      });
    }
    if (!Object.keys(s.decks).length) {
      var m = j.words && typeof j.words === 'object' ? j.words : {};
      if (Object.keys(m).length) {
        var mine = emptyDeck('mine', '我的词库', 'custom', '从旧版升级');
        Object.keys(m).forEach(function (k) {
          var rec = m[k] || {};
          mine.words[k] = normalizeWord(rec, rec.lemma || k);
        });
        s.decks.mine = mine;
      }
    }
    if (!Object.keys(s.decks).length) s.decks.default = emptyDeck('default', '我的词库', 'custom', '');
    delete s.words;

    var ids = Object.keys(s.decks);
    if (!s.decks[s.settings.activeDeck]) s.settings.activeDeck = ids[0];

    s.passages = Array.isArray(j.passages) ? j.passages.map(function (p) {
      p = p || {};
      if (!p.deck || !s.decks[p.deck]) p.deck = s.settings.activeDeck;
      return p;
    }) : [];
    s.logs = {
      lookups: Array.isArray(j.logs && j.logs.lookups) ? j.logs.lookups : [],
      reviews: Array.isArray(j.logs && j.logs.reviews) ? j.logs.reviews : [],
    };
    return s;
  }

  function parseState(raw) {
    if (!raw) return emptyState();
    try { return normalizeState(JSON.parse(raw)); } catch (e) { return emptyState(); }
  }

  /* 当前词库的 word 集合（所有读写都走这里） */
  function deckWords() {
    var st = Store.data;
    if (!st) return {};
    var d = st.decks && st.decks[st.settings && st.settings.activeDeck];
    return (d && d.words) || {};
  }
  App.deckWords = deckWords;

  /* ---------------- 词库操作 ---------------- */
  var W = App.words = {
    key: function (lemma) { return String(lemma || '').trim().toLowerCase(); },

    get: function (lemma) {
      return Store.data ? deckWords()[W.key(lemma)] || null : null;
    },

    all: function () {
      if (!Store.data) return [];
      return Object.keys(deckWords()).map(function (k) { return deckWords()[k]; });
    },

    put: function (rec) {
      if (!Store.data) return null;
      var k = W.key(rec.lemma);
      rec.lemma = String(rec.lemma).trim();
      rec.updatedAt = U.now();
      deckWords()[k] = rec;
      Store.save();
      return rec;
    },

    create: function (lemma) {
      var rec = blankWord(String(lemma || '').trim());
      return W.put(rec);
    },

    bump: function (lemma, n) {
      var rec = W.get(lemma);
      if (!rec) return null;
      rec.weight = Math.max(1, (Number(rec.weight) || 1) + (n || 1));
      rec.lookupCount = (Number(rec.lookupCount) || 0) + 1;
      rec.lastLookupAt = U.now();
      rec.updatedAt = U.now();
      if (Store.data) {
        Store.data.logs.lookups.unshift({ id: U.uid(), word: rec.lemma, at: rec.lastLookupAt, delta: n || 1 });
        Store.data.logs.lookups = Store.data.logs.lookups.slice(0, 2000);
      }
      Store.save();
      return rec;
    },

    remove: function (lemma) {
      if (!Store.data) return;
      delete deckWords()[W.key(lemma)];
      Store.save();
    },

    sorted: function (mode) {
      var list = W.all();
      if (mode === 'alpha' || mode === 'alphaDesc') {
        var direction = mode === 'alpha' ? 1 : -1;
        return list.sort(function (a, b) { return direction * a.lemma.localeCompare(b.lemma); });
      }
      if (mode === 'recent') {
        return list.sort(function (a, b) {
          // 改笔记、收藏也会更新 updatedAt，不能把它们算作查询。
          return String(b.lastLookupAt || '').localeCompare(String(a.lastLookupAt || '')) ||
            a.lemma.localeCompare(b.lemma);
        });
      }
      if (mode === 'new') return list.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
      return list.sort(function (a, b) {
        return (mode === 'weightAsc' ? a.weight - b.weight : b.weight - a.weight) || a.lemma.localeCompare(b.lemma);
      });
    },

    search: function (q) {
      q = W.key(q);
      if (!q) return W.all();
      var exact = [], fuzzy = [];
      var ascii = /^[a-z][a-z'\-]*$/.test(q);
      var limit = q.length <= 5 ? 1 : 2;
      W.all().forEach(function (w) {
        var lemma = String(w.lemma || '').toLowerCase();
        if (lemma.indexOf(q) === 0) { exact.push(w); return; }
        if (lemma.indexOf(q) > 0) { exact.push(w); return; }
        if ((w.senses || []).some(function (s) {
          return (s.cn || '').indexOf(q) >= 0 || String(s.en || '').toLowerCase().indexOf(q) >= 0;
        })) { exact.push(w); return; }
        if (ascii && lemma.length >= 3) {
          var d = lev(lemma, q, limit + 1);
          if (d <= limit) fuzzy.push({ w: w, d: d });
        }
      });
      fuzzy.sort(function (a, b) { return a.d - b.d || a.w.lemma.localeCompare(b.w.lemma); });
      return exact.concat(fuzzy.map(function (x) { return x.w; }).slice(0, 8));
    },

    stats: function () {
      var list = W.all();
      var today = U.today();
      var lookupsToday = 0, reviewsToday = 0;
      if (Store.data) {
        Store.data.logs.lookups.forEach(function (l) { if (String(l.at || '').slice(0, 10) === today && l.delta > 0) lookupsToday++; });
        Store.data.logs.reviews.forEach(function (r) { if (String(r.at || '').slice(0, 10) === today) reviewsToday++; });
      }
      var known = list.filter(function (w) { return w.mastery >= 3; }).length;
      var due = list.filter(function (w) { return !w.nextReview || w.nextReview <= today; }).length;
      var weightSum = list.reduce(function (s, w) { return s + (Number(w.weight) || 1); }, 0);
      return { total: list.length, known: known, due: due, weightSum: weightSum, lookupsToday: lookupsToday, reviewsToday: reviewsToday };
    },
  };

  /* 有界编辑距离：超过 max 直接返回 max+1，避免大词库上算太久 */
  function lev(a, b, max) {
    a = String(a || ''); b = String(b || '');
    if (a === b) return 0;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      var best = cur[0];
      for (j = 1; j <= lb; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[lb];
  }
  App.lev = lev;

  /* 词库内模糊匹配：返回 [{ word, dist }] */
  App.fuzzyNear = function (q, n) {
    var key = W.key(q);
    if (!key || !/^[a-z][a-z'\-]*$/.test(key)) return [];
    var limit = key.length <= 5 ? 1 : 2;
    var out = [];
    W.all().forEach(function (w) {
      var d = lev(String(w.lemma).toLowerCase(), key, limit);
      if (d <= limit) out.push({ word: w, dist: d });
    });
    out.sort(function (a, b) { return a.dist - b.dist || a.word.lemma.localeCompare(b.word.lemma); });
    return out.slice(0, n || 6);
  };

  /* 最近查过（去重、新的在前） */
  App.recent = {
    list: function (n) {
      var st = Store.data;
      if (!st || !st.logs) return [];
      var seen = {}, out = [];
      (st.logs.lookups || []).forEach(function (l) {
        var k = String(l.word || '').toLowerCase();
        if (!k || seen[k]) return;
        seen[k] = 1;
        out.push({ word: l.word, at: l.at });
      });
      return out.slice(0, n || 8);
    },
  };

  /* 页面级点击处理：只保留一个槽位，重渲染时替换而不是叠加（否则一次点击会触发多次） */
  App.onView = function (fn) {
    var v = document.getElementById('view');
    if (!v) return;
    if (v._viewHandler) v.removeEventListener('click', v._viewHandler);
    v._viewHandler = fn;
    v.addEventListener('click', fn);
  };

  /* ---------------- 路由 ---------------- */
  var Router = App.router = {
    current: '',
    go: function (hash) {
      if (location.hash === '#' + hash) Router.render();
      else location.hash = hash;
    },
    render: function () {
      var h = location.hash.replace(/^#/, '') || '/lib';
      Router.current = h;
      var parts = h.split('/').filter(Boolean);
      var page = parts[0] || 'lib';
      App.pages.render(page, parts.slice(1));
      U.$$('.tabbar a').forEach(function (a) {
        var t = a.getAttribute('data-tab');
        a.classList.toggle('active', t === page || (page === 'word' && t === 'lib') || (page === 'passage' && t === 'read'));
      });
      var main = U.$('#view');
      if (main) main.scrollTop = 0;
      window.scrollTo(0, 0);
    },
    init: function () {
      window.addEventListener('hashchange', Router.render);
      Router.render();
    },
  };

  App.blankWord = blankWord;
  App.normalizeWord = normalizeWord;
  App.emptyState = emptyState;
})(window);
