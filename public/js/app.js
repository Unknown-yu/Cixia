/* 词匣 · 启动与全局交互 */
(function (global) {
  'use strict';

  var App = global.App;
  var U = App.util;

  /* ---------- 底部抽屉 ---------- */
  var sheetEl = null;

  App.sheet = function (html, bind, onClose) {
    App.closeSheet();
    var ov = document.createElement('div');
    ov.className = 'sheet-overlay';
    ov.innerHTML = '<div class="sheet"><div class="sheet-grip"></div><div class="sheet-content">' + html + '</div></div>';
    document.body.appendChild(ov);
    sheetEl = ov;
    ov.onSheetClose = onClose;
    requestAnimationFrame(function () { ov.classList.add('open'); });
    ov.addEventListener('click', function (e) {
      if (e.target === ov) App.closeSheet();
    });
    if (bind) bind(ov);
  };

  App.closeSheet = function () {
    if (!sheetEl) return;
    var el = sheetEl;
    sheetEl = null;
    if (el.onSheetClose) el.onSheetClose();
    el.classList.remove('open');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  };

  /* ---------- 导航来路（查完词能回到原来的页面） ---------- */
  App.nav = { from: '' };

  function rememberOrigin() {
    var cur = App.router.current || '';
    if (cur && !/^\/word\//.test(cur)) App.nav.from = cur;
  }

  function goWord(lemma) {
    rememberOrigin();
    App.router.go('/word/' + encodeURIComponent(lemma));
  }
  App.goWord = goWord;

  /* ---------- 搜索建议 ---------- */
  var SG = { items: [], idx: -1, q: '', seq: 0, timer: null };

  function isCN(s) { return /[\u4e00-\u9fa5]/.test(String(s || '')); }

  function hideSuggest() {
    var v = U.$('#sugView');
    var main = U.$('#view');
    if (!v) return;
    v.hidden = true;
    v.innerHTML = '';
    if (main) main.hidden = false;
    clearTimeout(SG.timer);
    SG.seq++;
    SG.items = [];
    SG.idx = -1;
  }

  function paint(html) {
    var v = U.$('#sugView');
    var main = U.$('#view');
    if (!v) return;
    v.innerHTML = html;
    v.hidden = false;
    if (main) main.hidden = true;
  }

  function sec(title, right) {
    return '<div class="sg-sec"><span>' + esc(title) + '</span>' + (right ? '<b>' + esc(right) + '</b>' : '') + '</div>';
  }

  function itemHTML(it, i) {
    var on = i === SG.idx ? ' on' : '';
    return '<button type="button" class="sg-item' + on + '" data-sg="' + i + '">' +
      '<span class="sg-w">' + esc(it.label) + '</span>' +
      (it.sub ? '<span class="sg-ex">' + esc(it.sub) + '</span>' : '') +
      (it.tag ? '<span class="sg-tag">' + esc(it.tag) + '</span>' : '') +
      (it.plus ? '<span class="sg-plus">+1</span>' : '') +
    '</button>';
  }

  function renderItems(extraHtml, keepIdx) {
    if (!SG.items.length && !extraHtml) { hideSuggest(); return; }
    if (!keepIdx) SG.idx = SG.items.length ? 0 : -1;
    var body = '';
    var lastSec = '';
    SG.items.forEach(function (it, i) {
      if (it.sec !== lastSec) { body += sec(it.sec); lastSec = it.sec; }
      body += itemHTML(it, i);
    });
    paint(body + (extraHtml || ''));
    var all = document.querySelectorAll('#sugView .sg-item');
    for (var k = 0; k < all.length; k++) {
      all[k].classList.toggle('on', Number(all[k].getAttribute('data-sg')) === SG.idx);
    }
  }

  function esc(s) { return U.esc(String(s == null ? '' : s)); }

  function localItems(q) {
    var list = App.words.search(q).slice(0, 6);
    return list.map(function (w) {
      var first = (w.senses || [])[0] || {};
      return {
        kind: 'local',
        term: w.lemma,
        sec: '词库里',
        label: w.lemma,
        sub: (first.pos ? first.pos + ' ' : '') + (first.cn || ''),
        tag: '×' + (Number(w.weight) || 1),
      };
    });
  }

  function recentItems() {
    return App.recent.list(8).map(function (r) {
      var w = App.words.get(r.word);
      var first = (w && w.senses && w.senses[0]) || {};
      return {
        kind: 'local',
        term: r.word,
        sec: '最近查过',
        label: r.word,
        sub: w ? ((first.pos ? first.pos + ' ' : '') + (first.cn || '')) : '（不在当前词库）',
        tag: w ? '×' + (Number(w.weight) || 1) : '',
      };
    });
  }

  /* 中文释义里挑出英文对应词：按有道给的条目顺序取，跳过句子化短语与变形词 */
  function cnCandidates(entries) {
    var out = [], seen = {};
    entries.slice(0, 2).forEach(function (e) {
      if (String(e.entry || '').length > 5) return;
      String(e.explain || '').split(/[;；,，、/]/).forEach(function (piece) {
        var w = piece.trim().replace(/^[a-z]+\.\s*/i, '').trim();
        if (!w || !/^[a-zA-Z][a-zA-Z'\- ]{0,28}$/.test(w)) return;
        if (/\b(sth|sb|doing|one's|somebody|something)\b/i.test(w)) return;
        var k = w.toLowerCase();
        if (seen[k]) return;
        seen[k] = 1;
        out.push(w);
      });
    });
    var lower = {};
    out.forEach(function (w) { lower[w.toLowerCase()] = 1; });
    var res = out.filter(function (w) {
      var l = w.toLowerCase(), stems = [];
      if (/ed$/.test(l)) { stems.push(l.slice(0, -2), l.slice(0, -1)); }
      if (/ing$/.test(l)) { stems.push(l.slice(0, -3), l.slice(0, -3) + 'e'); }
      if (/s$/.test(l)) { stems.push(l.slice(0, -1)); }
      for (var i = 0; i < stems.length; i++) { if (stems[i] && lower[stems[i]]) return false; }
      return true;
    });
    return res.slice(0, 6);
  }

  function remoteItems(entries, q) {
    var out = [], seen = {};
    if (isCN(q)) {
      cnCandidates(entries).forEach(function (w) {
        var k = w.toLowerCase();
        if (seen[k]) return;
        seen[k] = 1;
        out.push({ kind: 'query', term: w, sec: '中文 → 英文', label: w, sub: '点一下查这个词', tag: '' });
      });
      return out;
    }
    entries.forEach(function (e) {
      var w = String(e.entry || '').trim();
      if (!w) return;
      var k = w.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      var inLib = !!App.words.get(k);
      out.push({
        kind: inLib ? 'local' : 'query',
        term: w,
        sec: '网络建议',
        label: w,
        sub: String(e.explain || '').slice(0, 46),
        tag: inLib ? '已在库' : '',
      });
    });
    return out.slice(0, 8);
  }

  function scheduleRemote(q) {
    var seq = SG.seq;
    clearTimeout(SG.timer);
    SG.timer = setTimeout(function () {
      App.lookup.suggest(q, 8).then(function (entries) {
        if (seq !== SG.seq) return;
        var base = localItems(q);
        var remote = remoteItems(entries, q).filter(function (r) {
          return !base.some(function (b) { return b.term.toLowerCase() === r.term.toLowerCase(); });
        });
        SG.items = base.concat(remote);
        renderItems();
      }).catch(function () {
        if (seq !== SG.seq) return;
        SG.items = localItems(q);
        renderItems();
      });
    }, 240);
  }

  function refreshSuggest(q, forceOpen) {
    q = String(q || '').trim();
    SG.q = q;
    SG.seq++;
    clearTimeout(SG.timer);
    if (!q) {
      SG.items = recentItems();
      if (!SG.items.length) { hideSuggest(); return; }
      SG.idx = -1;
      renderItems();
      return;
    }
    SG.items = localItems(q);
    SG.idx = SG.items.length ? 0 : -1;
    var exact = App.words.get(q);
    var foot = '';
    if (!exact && !isCN(q)) {
      foot = '<button type="button" class="sg-item" data-sg-raw="1">' +
        '<span class="sg-w">查「' + esc(q) + '」</span><span class="sg-ex">联网查词并加入词库</span>' +
        '<span class="sg-tag">回车</span></button>';
    }
    if (q.length >= 2) foot += '<div class="sg-load" id="sgLoad">正在找相近的词…</div>';
    renderItems(foot);
    if (q.length >= 2) scheduleRemote(q);
  }

  function chooseItem(it) {
    if (!it) return;
    hideSuggest();
    var input = U.$('#searchInput');
    if (it.kind === 'local') {
      var w = App.words.get(it.term);
      if (w) {
        App.words.bump(w.lemma, 1);
        U.toast('「' + w.lemma + '」关注度 +1');
        goWord(w.lemma);
        if (input) input.blur();
        return;
      }
    }
    lookupTerm(it.term);
  }

  function lookupTerm(q, opts) {
    opts = opts || {};
    U.toast('正在查询「' + q + '」…', 1400);
    return App.lookup.query(q).then(function (r) {
      if (!opts.silent) U.toast('已加入词库：' + r.word.lemma);
      goWord(r.word.lemma);
      var input = U.$('#searchInput');
      if (input) input.blur();
      return r;
    }).catch(function (e) {
      U.toast(e.message || '查询失败');
      throw e;
    });
  }

  /* 顶部搜索框提交 / 点击：中文先给候选，英文直接查 */
  function doSearch(term) {
    var q = String(term || '').trim();
    if (!q) return;
    if (isCN(q)) {
      refreshSuggest(q, true);
      var b = U.$('#sugView');
      if (b && !b.hidden) {
        // 只有一组候选时直接查第一个，省一次点击
        var cands = SG.items.filter(function (x) { return x.kind === 'query'; });
        if (cands.length) return;
      }
      U.toast('输入中文时先给英文候选…');
      return;
    }
    var existing = App.words.get(q);
    if (existing) {
      if (SG.q === q && SG.items.length && SG.idx >= 0) { chooseItem(SG.items[SG.idx]); return; }
      App.words.bump(existing.lemma, 1);
      U.toast('「' + existing.lemma + '」关注度 +1');
      goWord(existing.lemma);
      hideSuggest();
      var inp = U.$('#searchInput');
      if (inp) inp.blur();
      return;
    }
    if (SG.q === q && SG.items.length && SG.idx >= 0) { chooseItem(SG.items[SG.idx]); return; }
    lookupTerm(q);
  }
  App.doSearch = doSearch;

  /* ---------- 全局按钮 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');

    if (act === 'close') { App.closeSheet(); return; }

    if (act === 'add-peek' || act === 'peek-add') {
      var w = b.getAttribute('data-w');
      var word = App.words.get(w);
      if (word) { App.words.bump(word.lemma, 1); U.toast('已在词库，关注度 +1'); }
      else {
        var fresh = App.normalizeWord({ lemma: w, weight: 1, source: 'peek' }, w);
        App.words.put(fresh);
        U.toast('已加入词库：' + w);
      }
      App.closeSheet();
      App.router.go('/word/' + encodeURIComponent(w));
      return;
    }

    if (act === 'peek-bump') {
      var pw = b.getAttribute('data-w');
      var pwRec = App.words.get(pw);
      if (!pwRec) { U.toast('这个词不在词库里'); return; }
      App.words.bump(pwRec.lemma, 1);
      App.pages.lib.refreshRows();
      U.toast('「' + pwRec.lemma + '」关注度 ' + (Number(pwRec.weight) || 1));
      b.textContent = '关注度 +1（' + (Number(pwRec.weight) || 1) + '）';
      return;
    }

    if (act === 'peek-retry') {
      var rw = b.getAttribute('data-w');
      App.closeSheet();
      if (App.openPeek) App.openPeek(rw);
      return;
    }

    if (act === 'peek-open') {
      var ow = b.getAttribute('data-w');
      App.closeSheet();
      goWord(ow);
      return;
    }

    if (act === 'focus-search') {
      var i = U.$('#searchInput');
      if (i) { i.focus(); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return;
    }

    if (act === 'open-ai') {
      var entry = U.$('.word-head[data-lemma]');
      var current = b.classList.contains('ai-btn') && entry && entry.offsetWidth ? entry.dataset.lemma : '';
      App.ai.open({ lemma: b.getAttribute('data-lemma') || current });
      return;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') App.closeSheet();
  });

  /* ---------- 首启：内置词包 ---------- */
  /* 只在「全新安装」时灌一次：状态里只有 default 词库、它是空的、且从未灌过。
     用户自己新建的空白词库永远不该被自动填充。 */
  function seedIfEmpty() {
    var list = global.STARTER_WORDS;
    if (!list || !list.length) return;
    var st = App.store.data;
    if (!st) return;
    if (st.meta && st.meta.seededAt) return;
    if (Object.keys(st.decks || {}).length !== 1) return;
    if (App.words.all().length) return;
    list.forEach(function (s) {
      if (!s || !s.lemma || App.words.get(s.lemma)) return;
      var w = App.blankWord(s.lemma);
      w.phonetic = s.phonetic || { uk: '', us: '' };
      w.senses = s.senses || [];
      w.exam = s.exam || [];
      w.forms = (s.forms || []).map(function (f) { return { form: f, labels: [] }; });
      w.weight = 1;
      w.source = 'starter';
      App.words.put(w);
    });
    st.meta = st.meta || {};
    st.meta.seededAt = U.now();
    App.store.save(true);
    U.toast('已载入内置词包 ' + list.length + ' 词', 2600);
  }

  /* ---------- 启动 ---------- */
  function wireSuggest() {
    var input = U.$('#searchInput');
    var box = U.$('#sugView');
    var wrap = U.$('.search');
    if (!input || !box) return;

    input.addEventListener('focus', function () {
      refreshSuggest(input.value || '');
    });

    input.addEventListener('input', function () {
      refreshSuggest(input.value);
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { hideSuggest(); input.blur(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (box.hidden || !SG.items.length) return;
        e.preventDefault();
        var step = e.key === 'ArrowDown' ? 1 : -1;
        SG.idx = (SG.idx + step + SG.items.length) % SG.items.length;
        renderItems('', true);
        return;
      }
      if (e.key === 'Enter') {
        if (!box.hidden && SG.idx >= 0 && SG.items[SG.idx]) {
          e.preventDefault();
          chooseItem(SG.items[SG.idx]);
        }
      }
    });

    // mousedown 阻止默认，避免输入框先失焦导致面板被收起
    box.addEventListener('mousedown', function (e) { e.preventDefault(); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sg]');
      if (b) { chooseItem(SG.items[Number(b.getAttribute('data-sg'))]); return; }
      if (e.target.closest('[data-sg-raw]')) {
        var q = SG.q;
        hideSuggest();
        lookupTerm(q);
      }
    });

    document.addEventListener('mousedown', function (e) {
      if (wrap && wrap.contains(e.target)) return;
      if (box.contains(e.target)) return;
      hideSuggest();
    });
    window.addEventListener('hashchange', hideSuggest);


  }

  function boot() {
    var form = U.$('#searchForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        doSearch(U.$('#searchInput').value);
      });
    }
    wireSuggest();
    U.$('#libraryFilter').addEventListener('click', hideSuggest);

    App.store.load().then(function () {
      seedIfEmpty();
      App.router.init();
      App.light.start();
      if (!App.net.isAndroid()) App.sync.watch();
      // 调试：?ai=1 直接打开 AI 抽屉（配合截图检查用）
      if (/[?&]ai=1/.test(location.search)) {
        setTimeout(function () { App.ai.open({ lemma: '' }); }, 300);
      }
      // 首次使用引导
      if (!App.words.all().length && !App.store.data.passages.length) {
        setTimeout(function () {
          if (/^\/(lib)?$/.test(App.router.current)) U.toast('输入一个英文单词回车，即可联网查词并入库', 3200);
        }, 600);
      }
    }, function (err) {
      if (!App.store.frozen) App.sync.showLogin(err.message || '连接失败，请刷新重试');
    });

    function flushPending() { if (App.store._timer) App.store.flush(); }
    window.addEventListener('beforeunload', flushPending);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushPending();
      else App.store.refresh();        // 回到页面时看看别处有没有改过数据
    });
    window.addEventListener('focus', function () { App.store.refresh(); });

    // PWA：只有 https / localhost 才能注册 service worker（局域网 http 会静默失败，不必报错）
    if ('serviceWorker' in navigator) {
      var secure = location.protocol === 'https:' ||
        location.hostname === 'localhost' || location.hostname === '127.0.0.1';
      if (secure) {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ---------- 桌面小组件点进来 ---------- */
  App.openWordFromWidget = function (lemma) {
    lemma = String(lemma || '').trim();
    if (App.closeSheet) App.closeSheet();
    if (!lemma) { App.router.go('/lib'); return; }
    App.nav.from = '';
    App.router.go('/word/' + encodeURIComponent(lemma));
  };

  /* ---------- 安卓返回键 ---------- */
  App.handleBack = function () {
    var overlay = document.querySelector('.sheet-overlay');
    if (overlay) { App.closeSheet(); return true; }
    var cur = App.router.current || '';
    if (cur && !/^\/(lib)?$/.test(cur)) {
      if (/^\/word\//.test(cur) && App.nav.from) { App.router.go(App.nav.from); return true; }
      if (/^\/word\//.test(cur)) App.router.go('/lib');
      else if (/^\/passage\//.test(cur)) App.router.go('/read');
      else App.router.go('/lib');
      return true;
    }
    return false;
  };
})(window);
