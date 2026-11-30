/* 词匣 · 启动与全局交互 */
(function (global) {
  'use strict';

  var App = global.App;
  var U = App.util;

  /* ---------- 底部抽屉 ---------- */
  var sheetEl = null;

  App.sheet = function (html, bind) {
    App.closeSheet();
    var ov = document.createElement('div');
    ov.className = 'sheet-overlay';
    ov.innerHTML = '<div class="sheet"><div class="sheet-grip"></div><div class="sheet-content">' + html + '</div></div>';
    document.body.appendChild(ov);
    sheetEl = ov;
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
    el.classList.remove('open');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  };

  /* ---------- 搜索 ---------- */
  function doSearch(term) {
    var q = String(term || '').trim();
    if (!q) return;
    var input = U.$('#searchInput');
    var existing = App.words.get(q);
    if (existing) {
      App.words.bump(existing.lemma, 1);
      U.toast('「' + existing.lemma + '」关注度 +1');
      App.router.go('/word/' + encodeURIComponent(existing.lemma));
      if (input) input.blur();
      return;
    }
    U.toast('正在查询「' + q + '」…', 1200);
    App.lookup.query(q).then(function (r) {
      U.toast('已加入词库：' + r.word.lemma);
      App.router.go('/word/' + encodeURIComponent(r.word.lemma));
      if (input) input.blur();
    }).catch(function (e) {
      U.toast(e.message || '查询失败');
    });
  }
  App.doSearch = doSearch;

  /* ---------- 全局按钮 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');

    if (act === 'close') { App.closeSheet(); return; }

    if (act === 'add-peek') {
      var w = b.getAttribute('data-w');
      var word = App.words.get(w);
      if (word) { App.words.bump(word.lemma, 1); U.toast('已在词库，关注度 +1'); }
      else {
        var fresh = App.normalizeWord({ lemma: w, weight: 1, source: 'peek' }, w);
        App.words.put(fresh);
        U.toast('已加入词库');
      }
      App.closeSheet();
      App.router.go('/word/' + encodeURIComponent(w));
      return;
    }

    if (act === 'focus-search') {
      var i = U.$('#searchInput');
      if (i) { i.focus(); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return;
    }

    if (act === 'open-ai') {
      App.ai.open({ lemma: b.getAttribute('data-lemma') || '' });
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
  function boot() {
    var form = U.$('#searchForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        doSearch(U.$('#searchInput').value);
      });
    }

    App.store.load().then(function () {
      seedIfEmpty();
      App.router.init();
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
    });

    window.addEventListener('beforeunload', function () { App.store.flush(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') App.store.flush();
      else App.store.refresh();        // 回到页面时看看别处有没有改过数据
    });
    window.addEventListener('focus', function () { App.store.refresh(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ---------- 安卓返回键 ---------- */
  App.handleBack = function () {
    var overlay = document.querySelector('.sheet-overlay');
    if (overlay) { App.closeSheet(); return true; }
    var cur = App.router.current || '';
    if (cur && !/^\/(lib)?$/.test(cur)) {
      if (/^\/word\//.test(cur)) App.router.go('/lib');
      else if (/^\/passage\//.test(cur)) App.router.go('/read');
      else App.router.go('/lib');
      return true;
    }
    return false;
  };
})(window);
