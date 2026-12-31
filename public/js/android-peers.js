/* 安卓前台自动合并。发现、受信设备和传输由 AndroidPeers 管理。 */
(function (global) {
  'use strict';
  var App = global.App, NB = global.NativeBridge;
  if (!NB || !NB.peerStatus) return;
  var U = App.util, sync = App.sync;
  var staged = null, expiry, warning = '', approvals = {}, conflicts = {};
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var record = function (o) { return o && typeof o === 'object' && !Array.isArray(o); };

  function validate(s) {
    function invalid() { throw new Error('词库格式不兼容，已暂停同步'); }
    if (!record(s) || !record(s.meta) || !Number.isSafeInteger(s.meta.replaceSeq) || s.meta.replaceSeq < 0 ||
        !record(s.decks) || !Object.keys(s.decks).length || !record(s.logs) ||
        ![s.passages, s.logs.lookups, s.logs.reviews].every(function (a) {
          return Array.isArray(a) && a.every(record);
        })) invalid();
    Object.keys(s.decks).forEach(function (id) {
      var d = s.decks[id];
      if (!id || id === '__proto__' || !record(d) || d.id !== id || !record(d.words)) invalid();
      Object.keys(d.words).forEach(function (k) {
        var w = d.words[k];
        if (!k || k === '__proto__' || !record(w) || typeof w.lemma !== 'string' || !w.lemma.trim()) invalid();
      });
    });
  }

  // 两端都以同样的顺序处理相同键。不生成新的更新时间，避免无改动时互相触发写入。
  function newer(a, b) {
    return (Date.parse(a.updatedAt) || 0) >= (Date.parse(b.updatedAt) || 0) ? a : b;
  }
  function union(a, b, combine) {
    var out = Object.assign({}, a);
    Object.keys(b).forEach(function (k) { out[k] = own(a, k) ? combine(a[k], b[k]) : b[k]; });
    return out;
  }
  function word(a, b) {
    var fresh = newer(a, b), old = fresh === a ? b : a;
    var out = Object.assign({}, old, fresh);
    ['senses', 'examples', 'forms', 'phrases', 'relations', 'confusables'].forEach(function (key) {
      if ((old[key] || []).length > (fresh[key] || []).length) out[key] = old[key];
    });
    ['mnemonic', 'etymology', 'aiNote', 'notes'].forEach(function (key) {
      if (!fresh[key] && old[key]) out[key] = old[key];
    });
    if (old.phonetic && !(fresh.phonetic && (fresh.phonetic.uk || fresh.phonetic.us))) out.phonetic = old.phonetic;
    out.lookupCount = Math.max(a.lookupCount || 0, b.lookupCount || 0);
    out.lastLookupAt = [a.lastLookupAt, b.lastLookupAt].filter(Boolean).sort().pop() || null;
    var review = (a.lastReviewAt || '') >= (b.lastReviewAt || '') ? a : b;
    if (review.lastReviewAt) {
      out.mastery = review.mastery;
      out.nextReview = review.nextReview;
      out.lastReviewAt = review.lastReviewAt;
    }
    return out;
  }
  function records(a, b, field) {
    var table = new Map();
    a.concat(b).forEach(function (item) {
      var key = item.id || (field === 'at' ? JSON.stringify([item.word, item.at, item.grade]) : JSON.stringify(item));
      table.set(key, table.has(key) ? newer(table.get(key), item) : item);
    });
    return Array.from(table.values()).sort(function (x, y) {
      return String(x[field]) < String(y[field]) ? 1 : String(x[field]) > String(y[field]) ? -1 : 0;
    });
  }
  function merge(a, b) {
    return {
      decks: union(a.decks, b.decks, function (x, y) {
        return Object.assign({}, newer(x, y), { words: union(x.words, y.words, word) });
      }),
      passages: records(a.passages, b.passages, 'createdAt'),
      logs: { lookups: records(a.logs.lookups, b.logs.lookups, 'at').slice(0, 5000),
        reviews: records(a.logs.reviews, b.logs.reviews, 'at').slice(0, 5000) },
      meta: { replaceSeq: Math.max(a.meta.replaceSeq, b.meta.replaceSeq) }
    };
  }

  var pause = {};
  function pauseReason() {
    var s = App.store;
    if (!s.data || document.hidden || s.frozen) return '请保持词匣在前台';
    if (s._timer || s._inflight || sync.busy()) return '本机正在保存或同步，稍后自动重试';
    if (App.router.current === '/review') return '退出复习页后自动合并';
    if (U.$('.sheet-overlay') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName))
      return '关闭弹窗或结束输入后自动合并';
    return '';
  }

  function stage(id, tx, op, payload) {
    if (payload === null) return '';
    pause[id] = pauseReason();
    if (pause[id]) return '';
    if (op === 'snapshot') {
      var raw = sync.snapshot();
      validate(JSON.parse(raw));
      staged = { id: id, tx: tx, before: raw };
      clearTimeout(expiry);
      expiry = setTimeout(function () { staged = null; }, 60000);
      return raw;
    }
    if (!staged || staged.id !== id || staged.tx !== tx || sync.snapshot() !== staged.before) {
      staged = null;
      return '';
    }
    if (op === 'first' || op === 'second') {
      var local = JSON.parse(staged.before), peer = JSON.parse(payload);
      validate(peer);
      if (local.meta.replaceSeq !== peer.meta.replaceSeq) {
        var mark = local.meta.replaceSeq + '/' + peer.meta.replaceSeq;
        if (approvals[id] !== mark) {
          if (conflicts[id] !== mark) U.toast('检测到词库替换，请在「我」页核对安卓同步', 3200);
          conflicts[id] = mark;
          return '';
        }
      }
      staged.next = op === 'first' ? merge(local, peer) : merge(peer, local);
      return 'ok';
    }
    if (op !== 'commit' || !staged.next) return '';
    var plan = staged;
    staged = null;
    clearTimeout(expiry);
    if (JSON.stringify(plan.next) !== plan.before) {
      App.store.applyLibrary(plan.next);
      if (App.router.current === '/me') {
        var stats = App.words.stats();
        U.$$('#view .stat-row b').forEach(function (b, i) {
          b.textContent = [stats.total, stats.lookupsToday, stats.reviewsToday][i];
        });
      } else {
        var view = U.$('#view'), top = view.scrollTop, y = global.scrollY;
        App.router.render();
        view.scrollTop = top;
        global.scrollTo(0, y);
      }
      U.toast('安卓词库已自动合并');
    }
    delete conflicts[id];
    delete approvals[id];
    warning = '';
    return 'ok';
  }

  function handle(key, id, tx, op) {
    var answer = '';
    try { answer = stage(id, tx, op, NB.peerRead(key)); }
    catch (error) {
      warning = '自动合并未完成，请检查词库格式和剩余存储空间';
      staged = null;
    } finally { NB.peerReply(key, answer); }
  }

  function code(id) { return (id || '').slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1 '); }
  var phases = { connect: '正在建立连接', tls: '正在验证设备身份', version: '正在核对版本',
    snapshot: '正在读取本机词库', transfer: '正在传输词库', merge: '正在核对双方改动', commit: '正在保存合并结果' };
  var problems = {
    connect: '连接未建立，正在尝试另一方向。请检查热点是否允许设备互访',
    tls: '加密连接失败，请确认两端使用相同版本并已互相配对',
    version: '未能核对版本，请检查双方版本是否一致',
    snapshot: '本机词库暂未就绪，请结束输入或复习',
    transfer: '传输中断，请保持双方词匣在前台，单端词库上限为 32 MiB',
    merge: '等待对方完成核对，请检查两端是否有待确认的提示',
    commit: '未能确认双方保存完成，稍后将重新核对'
  };
  function button(action, id, label, style) {
    return '<button type="button" class="btn small ' + (style || 'ghost') + '" data-peer="' + action +
      '" data-id="' + U.esc(id) + '">' + label + '</button>';
  }
  function mount(root) {
    var previous = '';
    function draw() {
      var state = JSON.parse(NB.peerStatus());
      var html = '<div class="sync-line"><b>同一局域网 · 前台自动合并</b>' +
        (state.pairing ? button('cancel', '', '结束配对') : button('start', '', '配对新设备', 'primary')) + '</div>';
      html += '<p class="sync-note">两台安卓设备打开词匣后自动合并词库、短文和学习记录。单端删除的词可能会重新加入。</p>';
      if (state.pairing) {
        html += '<div class="sync-code">本机识别码<br><strong>' + (code(state.self) || '正在准备…') + '</strong></div>' +
          '<p class="sync-note">两端都点「配对新设备」，在两分钟内分别选择并确认对方的识别码。双方确认后再结束配对。</p>';
        (state.nearby || []).forEach(function (id) {
          html += '<div class="sync-line">' + code(id) + button('pair', id, '核对配对') + '</div>';
        });
        if (!(state.nearby || []).length && !(state.devices || []).length) html += '<p class="sync-note">正在查找附近的安卓设备…</p>';
      }
      (state.devices || []).forEach(function (device) {
        var id = device.id, recent = device.last && Date.now() - device.last < 30000;
        var label = device.seen ? '已发现对方，准备连接' : '寻找设备中，请保持两台词匣在前台';
        if (recent) label = '已同步';
        if (device.problem) label = problems[device.problem] || '连接中断，稍后自动重试';
        if (device.phase) label = phases[device.phase] || label;
        if (pause[id] && pauseReason()) label = pauseReason();
        if (conflicts[id]) label = approvals[id] === conflicts[id] ? '等待对方确认' : '检测到词库替换';
        html += '<div class="sync-line"><div><b>' + code(id) + '</b><p class="sync-note">' + U.esc(label) + '</p></div>' +
          button('forget', id, '解除配对') + '</div>';
        if (!device.phase && !conflicts[id] && (!recent || device.problem)) html += button('retry', id, '立即重试');
        if (conflicts[id] && approvals[id] !== conflicts[id]) html += button('approve', id, '核对后合并');
      });
      if (state.error || warning) html += '<p class="sync-error">' + U.esc(state.error || warning) + '</p>' + button('retry', '', '重试');
      if (html !== previous) { root.innerHTML = html; previous = html; }
    }
    root.onclick = async function (event) {
      var b = event.target.closest('[data-peer]');
      if (!b) return;
      var action = b.dataset.peer, id = b.dataset.id;
      if (action === 'pair' && !await App.confirm('请确认另一台安卓设备显示的本机识别码是 ' + code(id) +
          '。配对后双方会自动交换和合并全部词库、短文及学习记录。', '确认配对')) return;
      if (action === 'forget' && !await App.confirm('解除与 ' + code(id) + ' 的自动同步？本机词库不会删除。', '解除配对', true)) return;
      if (action === 'approve') {
        var mark = conflicts[id];
        if (await App.confirm('有一端替换过词库。合并会保留双方词条，已移除的词可能重新出现。请在两端分别确认。', '仍然合并'))
          approvals[id] = mark;
      } else if (!NB.peerAction(action, id)) {
        U.toast('操作未完成，请重新查找设备');
      } else {
        if (action === 'forget') { delete conflicts[id]; delete approvals[id]; delete pause[id]; }
        if (action === 'retry') U.toast('正在重新连接');
        warning = '';
      }
      draw();
    };
    (function tick() {
      if (!root.isConnected) return;
      if (!document.hidden) draw();
      setTimeout(tick, 1200);
    })();
  }
  App.peers = { handle: handle, mount: mount };
})(window);
