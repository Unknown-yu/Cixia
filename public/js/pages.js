/* 词匣 · 页面 */
(function (global) {
  'use strict';

  var App = global.App;
  var U = App.util, W = App.words, esc = U.esc;

  function s2i(n) { return Number(n) || 0; }
  function phonetic(w) {
    var p = (w.phonetic && (w.phonetic.uk || w.phonetic.us)) || '';
    return p ? '/' + p.replace(/^\/|\/$/g, '') + '/' : '';
  }
  function firstSense(w) {
    if (!w.senses || !w.senses.length) return '';
    var s = w.senses[0];
    return (s.pos ? s.pos + ' ' : '') + (s.cn || s.en || '');
  }
  function weightBadge(w) {
    var n = s2i(w.weight);
    if (n <= 1) return '';
    return '<span class="wbadge">×' + n + '</span>';
  }
  function masteryDots(w) {
    var m = U.clamp(s2i(w.mastery), 0, 5);
    var out = '<span class="dots" title="熟练度 ' + m + '/5">';
    for (var i = 0; i < 5; i++) out += '<i class="' + (i < m ? 'on' : '') + '"></i>';
    return out + '</span>';
  }

  var pages = App.pages = {};

  /* ================= 词库 ================= */
  var libState = { q: '', sort: 'weight', limit: 60 };
  var syncArm = { act: null, timer: null };   /* 电脑↔手机 覆盖型同步的二次确认 */

  pages.lib = function () {
    var st = W.stats();
    var list = libState.q ? W.search(libState.q) : W.sorted(libState.sort);
    var lim = libState.q ? 300 : (libState.limit || 60);
    var shown = list.slice(0, lim);

    var html = '' +
      '<div class="deck-bar">' +
        '<button class="deck-chip" data-act="deck-switch">' +
          '<span class="dc-name">' + esc(deckName()) + '</span>' +
          '<span class="dc-count">' + st.total + ' 词</span>' +
          '<span class="dc-caret">▾</span>' +
        '</button>' +
        '<button class="btn small ghost" data-act="deck-new">＋ 新词库</button>' +
      '</div>' +
      '<div class="stat-row">' +
        '<div class="stat"><b>' + st.total + '</b><span>词库</span></div>' +
        '<div class="stat"><b>' + st.known + '</b><span>已掌握</span></div>' +
        '<div class="stat"><b>' + st.due + '</b><span>待复习</span></div>' +
        '<div class="stat"><b>' + st.weightSum + '</b><span>总关注度</span></div>' +
      '</div>' +
      '<div class="toolbar">' +
        '<div class="filter-wrap"><input id="libFilter" class="field" placeholder="筛选词库 / 搜索释义" value="' + esc(libState.q) + '"></div>' +
        '<div class="chips" id="sortChips">' +
          chip('weight', '按关注度', libState.sort) +
          chip('recent', '最近查询', libState.sort) +
          chip('new', '新加入', libState.sort) +
          chip('alpha', '字母', libState.sort) +
        '</div>' +
      '</div>';

    if (!st.total) {
      html += '<div class="empty"><h3>这个词库还是空的</h3>' +
        '<p>可以直接导入现成的词表，也可以在顶部输入框查一个词并加入。</p>' +
        '<div class="btn-row center">' +
          '<button class="btn primary" data-act="lib-import">导入词表</button>' +
          '<button class="btn" data-act="lib-replace">用文件替换</button>' +
        '</div></div>';
    } else if (!list.length) {
      html += '<div class="empty"><p>没有匹配「' + esc(libState.q) + '」的词。</p></div>';
    } else {
      html += '<div class="list">';
      shown.forEach(function (w) {
        html += '<a class="card word-card" href="#/word/' + encodeURIComponent(w.lemma) + '">' +
          '<div class="wc-main">' +
            '<div class="wc-head"><span class="lemma">' + esc(w.lemma) + '</span>' +
            (phonetic(w) ? '<span class="phon">' + esc(phonetic(w)) + '</span>' : '') + '</div>' +
            '<div class="wc-def">' + esc(firstSense(w) || '（暂无释义）') + '</div>' +
          '</div>' +
          '<div class="wc-side">' + weightBadge(w) + masteryDots(w) + '</div>' +
        '</a>';
      });
      html += '</div>';
      if (list.length > shown.length) {
        html += '<button class="btn block more-btn" data-act="lib-more">加载更多（还剩 ' + (list.length - shown.length) + ' 个词）</button>';
      } else if (list.length >= 300) {
        html += '<p class="hint">仅显示前 300 条，输入关键词可缩小范围。</p>';
      }
    }

    U.$('#view').innerHTML = html;

    var f = U.$('#libFilter');
    if (f) {
      f.addEventListener('input', U.debounce(function () {
        libState.q = f.value.trim();
        pages.lib();
      }, 160));
    }
    var chips = U.$('#sortChips');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-sort]');
        if (!b) return;
        libState.sort = b.getAttribute('data-sort');
        libState.limit = 60;
        pages.lib();
      });
    }
    U.$('#view').onclick = function (e) {
      if (e.target.closest('[data-act="lib-more"]')) {
        libState.limit = (libState.limit || 60) + 60;
        pages.lib();
      }
      if (e.target.closest('[data-act="deck-switch"]')) deckSheet();
      if (e.target.closest('[data-act="deck-new"]')) newDeckDialog();
      if (e.target.closest('[data-act="lib-import"]')) importWordsDialog();
      if (e.target.closest('[data-act="lib-replace"]')) replaceWordsDialog();
    };
  };

  function deckName() {
    var d = App.deck.active();
    return d ? d.name : '未选择词库';
  }

  /* ---------------- 词库切换 ---------------- */
  function deckSheet(opts) {
    opts = opts || {};
    var list = App.deck.list();
    var rows = list.map(function (d) {
      return '<button class="deck-row' + (d.active ? ' on' : '') + '" data-act="deck-use" data-id="' + esc(d.id) + '">' +
        '<span class="dr-main"><b>' + esc(d.name) + '</b>' +
          '<span class="dr-sub">' + (d.kind === 'builtin' ? '内置' : '自定义') + ' · ' + d.count + ' 词' +
          (d.ready ? '' : ' · 首次使用会导入') + '</span></span>' +
        (d.active ? '<span class="dr-on">使用中</span>' : '') +
      '</button>';
    }).join('');

    var cur = App.deck.active();
    var html = '<div class="peek-head"><h3>选择词库</h3><button class="close" data-act="close">✕</button></div>' +
      '<p class="hint">每个词库的单词、关注度、熟练度都是独立的；切换后词库页/分组/阅读/复习都跟着换。</p>' +
      '<div class="deck-list">' + rows + '</div>' +
      '<div class="btn-row">' +
        '<button class="btn small" data-act="deck-new">＋ 新建空白词库</button>' +
        (cur ? '<button class="btn small ghost" data-act="deck-rename">重命名</button>' : '') +
        (cur && Object.keys(App.store.data.decks).length > 1 ? '<button class="btn small danger" data-act="deck-del">删除当前</button>' : '') +
      '</div>';

    App.sheet(html, function (root) {
      root.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'deck-use') {
          var id = b.getAttribute('data-id');
          if (id === App.deck.activeId()) { App.closeSheet(); return; }
          b.classList.add('busy');
          b.querySelector('.dr-sub').textContent = '正在切换…';
          App.deck.switchTo(id).then(function () {
            App.closeSheet();
            libState.limit = 60;
            U.toast('已切换到「' + deckName() + '」');
            App.router.render();
          }).catch(function (err) {
            b.classList.remove('busy');
            U.toast('切换失败：' + (err.message || err));
          });
        }
        if (act === 'deck-new') { App.closeSheet(); newDeckDialog(); }
        if (act === 'deck-rename') { App.closeSheet(); renameDeckDialog(); }
        if (act === 'deck-del') {
          App.closeSheet();
          var d = App.deck.active();
          if (!d) return;
          App.confirm('删除词库「' + d.name + '」？其中 ' + Object.keys(d.words).length + ' 个词和它们的进度都会一起删除。', '删除', true).then(function (ok) {
            if (!ok) return;
            App.deck.remove(d.id);
            U.toast('已删除');
            App.router.render();
          });
        }
      });
    });
  }

  function newDeckDialog() {
    var html = '<div class="peek-head"><h3>新建词库</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="form">' +
        '<label>名称</label><input id="deckName" class="field" placeholder="例如：专四、雅思、课本 Unit 5" maxlength="24">' +
        '<p class="hint">创建后是空白词库，可以在词库页导入词表，或直接查词添加。</p>' +
        '<div class="row-end"><button class="btn primary" data-act="deck-create">创建</button></div>' +
      '</div>';
    App.sheet(html, function (root) {
      U.$('#deckName').focus();
      root.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act="deck-create"]');
        if (!b) return;
        var name = U.$('#deckName').value.trim();
        if (!name) return U.toast('给它起个名字');
        App.deck.create(name);
        App.closeSheet();
        U.toast('已创建「' + name + '」');
        App.router.render();
      });
    });
  }

  function renameDeckDialog() {
    var d = App.deck.active();
    if (!d) return;
    var html = '<div class="peek-head"><h3>重命名词库</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="form">' +
        '<label>名称</label><input id="deckName" class="field" value="' + esc(d.name) + '" maxlength="24">' +
        '<div class="row-end"><button class="btn primary" data-act="deck-rename-ok">保存</button></div>' +
      '</div>';
    App.sheet(html, function (root) {
      root.addEventListener('click', function (e) {
        if (!e.target.closest('[data-act="deck-rename-ok"]')) return;
        var name = U.$('#deckName').value.trim();
        if (!name) return U.toast('名称不能为空');
        App.deck.rename(d.id, name);
        App.closeSheet();
        U.toast('已重命名');
        App.router.render();
      });
    });
  }

  function chip(k, label, active) {
    return '<button class="chip ' + (k === active ? 'on' : '') + '" data-sort="' + k + '">' + label + '</button>';
  }

  function emptyBlock(title, desc, action) {
    return '<div class="empty"><h3>' + esc(title) + '</h3><p>' + esc(desc) + '</p>' +
      '<button class="btn primary" data-act="focus-search">' + esc(action || '去查词') + '</button></div>';
  }

  /* ================= 词条详情 ================= */
  pages.word = function (args) {
    var lemma = decodeURIComponent(args[0] || '');
    var view = U.$('#view');
    var w = W.get(lemma);

    if (!w) {
      view.innerHTML = '<div class="loading">正在查询「' + esc(lemma) + '」…</div>';
      App.lookup.query(lemma).then(function () {
        pages.word(args);
      }).catch(function (e) {
        view.innerHTML = '<div class="empty"><h3>没查到这个词</h3><p>' + esc(e.message || '') + '</p>' +
          '<a class="btn" href="#/lib">返回词库</a></div>';
      });
      return;
    }

    var nb = navBack();
    var html = '<a class="back" href="#' + esc(nb.from) + '">‹ ' + esc(nb.name) + '</a>' +
      '<header class="word-head">' +
        '<div class="head-row"><h1>' + esc(w.lemma) + '</h1>' +
          '<div class="weight-ctl"><button class="mini" data-act="w-minus">−</button>' +
          '<span class="w-num" title="关注度：越高越常出现在短文与抽查中">' + s2i(w.weight) + '</span>' +
          '<button class="mini" data-act="w-plus">+</button></div>' +
        '</div>' +
        '<div class="phon-row">' +
          (w.phonetic.uk ? '<button class="phon-btn" data-act="audio" data-type="1">英 ' + esc('/' + w.phonetic.uk + '/') + ' <span class="spk">🔊</span></button>' : '') +
          (w.phonetic.us ? '<button class="phon-btn" data-act="audio" data-type="2">美 ' + esc('/' + w.phonetic.us + '/') + ' <span class="spk">🔊</span></button>' : '') +
          (!w.phonetic.uk && !w.phonetic.us ? '<span class="muted">暂无音标</span>' : '') +
        '</div>' +
        (w.exam && w.exam.length ? '<div class="tags">' + w.exam.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="word-tools"><button class="btn ghost small" data-act="open-ai" data-lemma="' + esc(w.lemma) + '">问 AI</button></div>' +
      '</header>';

    /* 释义 */
    if (wordState.lemma !== w.lemma) { wordState.lemma = w.lemma; wordState.sensesExpanded = false; }
    html += section('释义', renderSenses(w, wordState.sensesExpanded));
    /* 例句 */
    if (w.examples && w.examples.length) html += section('例句', renderExamples(w));
    /* 词形 */
    if (w.forms && w.forms.length) html += section('词形变化', renderForms(w));
    /* 构词解析 */
    var sp = App.groups.split(w.lemma);
    if (sp) html += section('构词解析', renderSplit(w, sp), true);
    /* 关系 */
    var rel = renderRelations(w);
    if (rel) html += section('相关词', rel);
    /* 短语 */
    if (w.phrases && w.phrases.length) html += section('短语搭配', renderPhrases(w));
    /* 记忆法 / 词源 */
    if (w.mnemonic) html += section('记忆法', '<p class="text">' + esc(w.mnemonic) + '</p>');
    if (w.etymology) html += section('词源', '<p class="text small">' + esc(w.etymology) + '</p>', true);
    if (w.aiNote) html += section('用法说明', '<p class="text small">' + esc(w.aiNote) + '</p>', true);
    /* 笔记 */
    html += section('我的笔记', '<textarea id="noteBox" class="note" rows="3" placeholder="写下助记、易错点…">' + esc(w.notes || '') + '</textarea>' +
      '<div class="row-end"><button class="btn small" data-act="save-note">保存笔记</button></div>');
    /* 危险区 */
    html += '<div class="danger"><button class="link-danger" data-act="del-word">从词库移除</button></div>';

    view.innerHTML = html;

    /* 事件 */
    view.onclick = function (e) {
      var rel2 = e.target.closest('[data-rel]');
      if (rel2) {
        e.preventDefault();
        openPeek(rel2.getAttribute('data-rel'));
        return;
      }
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'audio') { playAudio(w.lemma, b.getAttribute('data-type')); }
      if (act === 'w-plus') { W.bump(w.lemma, 1); U.toast('关注度 +1'); pages.word(args); }
      if (act === 'w-minus') {
        w.weight = Math.max(1, s2i(w.weight) - 1); W.put(w); U.toast('关注度 −1'); pages.word(args);
      }
      if (act === 'more-senses') { wordState.sensesExpanded = true; pages.word(args); }
      if (act === 'save-note') {
        var box = U.$('#noteBox');
        w.notes = box ? box.value : '';
        W.put(w); U.toast('笔记已保存');
      }
      if (act === 'del-word') {
        if (confirm('确定把「' + w.lemma + '」从词库移除？')) { W.remove(w.lemma); App.router.go('/lib'); }
      }
    };
  };

  function section(title, body, collapsed) {
    return '<section class="sect' + (collapsed ? ' collapsible' : '') + '">' +
      '<h2>' + esc(title) + '</h2><div class="sect-body">' + body + '</div></section>';
  }

  var wordState = { lemma: '', sensesExpanded: false };

  function renderSenses(w, expanded) {
    if (!w.senses || !w.senses.length) return '<p class="muted">暂无释义</p>';
    var groups = {};
    var order = [];
    w.senses.forEach(function (s) {
      var k = s.pos || '·';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(s);
    });
    var CAP = 8;
    var total = w.senses.length;
    var shown = 0;
    var html = order.map(function (pos) {
      var items = groups[pos];
      var keep = expanded ? items : items.slice(0, Math.max(1, CAP - shown));
      if (!keep.length) return '';
      shown += keep.length;
      var more = !expanded && items.length > keep.length ? ' <span class="muted">…另 ' + (items.length - keep.length) + ' 义</span>' : '';
      return '<div class="pos-group"><span class="pos">' + esc(pos) + '</span><ol>' +
        keep.map(function (s) { return '<li>' + esc(s.cn || s.en) + (s.cn && s.en ? '<span class="en-def">' + esc(s.en) + '</span>' : '') + '</li>'; }).join('') +
        '</ol>' + more + '</div>';
    }).join('');
    if (!expanded && total > CAP) {
      html += '<button class="btn small more-link" data-act="more-senses">展开全部 ' + total + ' 条释义</button>';
    }
    return html;
  }

  function renderExamples(w) {
    return '<ul class="examples">' + w.examples.map(function (ex) {
      return '<li><p class="en">' + esc(ex.en) + '</p>' + (ex.cn ? '<p class="cn">' + esc(ex.cn) + '</p>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  function renderForms(w) {
    return '<div class="form-grid">' + w.forms.map(function (f) {
      return '<div class="form-item"><span class="f-word">' + esc(f.form) + '</span>' +
        (f.labels && f.labels.length ? '<span class="f-label">' + esc(f.labels.join(' / ')) + '</span>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function renderSplit(w, sp) {
    var parts = [];
    if (sp.prefix) parts.push({ kind: '前缀', a: sp.prefix.a, m: sp.prefix.m, ex: sp.prefix.ex });
    if (sp.root) parts.push({ kind: '词根', a: sp.root.r, m: sp.root.m, ex: sp.root.ex });
    if (sp.suffix) parts.push({ kind: '后缀', a: sp.suffix.a, m: sp.suffix.m, ex: sp.suffix.ex });

    var formula = parts.map(function (p) { return p.a + '（' + p.m.split('、')[0] + '）'; }).join(' + ');
    var html = '<div class="split-formula">' + esc(w.lemma) + ' ≈ ' + esc(formula) + '</div>' +
      '<div class="split-grid">' + parts.map(function (p) {
        return '<div class="split-item"><span class="split-kind">' + p.kind + '</span>' +
          '<b class="split-a">' + esc(p.a) + '</b>' +
          '<span class="split-m">' + esc(p.m) + '</span>' +
          '<span class="split-ex">例：' + esc(p.ex.slice(0, 4).join('、')) + '</span></div>';
      }).join('') + '</div>';
    if (!sp.root) html += '<p class="hint">没有匹配到常见词根，构词线索仅供参考，可结合下方词源理解。</p>';
    return html;
  }

  function relLabel(type) {    return { syn: '近义词', ant: '反义词', family: '同根词', confuse: '易混词' }[type] || type;
  }

  function renderRelations(w) {
    var out = '';
    var seen = {};
    (w.relations || []).forEach(function (r) {
      if (!r.items || !r.items.length) return;
      var items = [];
      r.items.forEach(function (it) {
        var k = r.type + '|' + String(it.w || '').toLowerCase();
        if (!it.w || seen[k]) return;
        seen[k] = 1;
        items.push(it);
      });
      if (!items.length) return;
      out += '<div class="rel-row"><span class="rel-label">' + relLabel(r.type) + (r.pos ? ' ' + esc(r.pos) : '') + '</span>' +
        '<div class="rel-words">' + items.map(function (it) {
          return '<button class="rel-word" data-rel="' + esc(it.w) + '" title="' + esc(it.tran || '') + '">' + esc(it.w) +
            (it.tran ? '<span class="rel-tran">' + esc(String(it.tran).slice(0, 10)) + '</span>' : '') + '</button>';
        }).join('') + '</div></div>';
    });
    (w.confusables || []).forEach(function (c) {
      if (!c.items || !c.items.length) return;
      out += '<div class="rel-row confuse"><span class="rel-label">辨析</span><div class="confuse-list">' +
        c.items.map(function (it) {
          return '<div class="confuse-item"><button class="rel-word" data-rel="' + esc(it.w) + '">' + esc(it.w) + '</button>' +
            '<span class="confuse-tran">' + esc(it.tran || '') + '</span></div>';
        }).join('') + '</div></div>';
    });
    return out;
  }

  function renderPhrases(w) {
    return '<div class="phrase-list">' + w.phrases.map(function (p) {
      return '<div class="phrase"><span class="ph-w">' + esc(p.w) + '</span><span class="ph-t">' + esc(p.tran || '') + '</span></div>';
    }).join('') + '</div>';
  }

  function playAudio(word, type) {
    try {
      var a = new Audio('https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(word) + '&type=' + (type || '1'));
      a.play().catch(function () { U.toast('无法播放发音'); });
    } catch (e) { U.toast('无法播放发音'); }
  }

  /* 单词气泡：库内词可 +1 关注度，库外词可加入词库 */
  function openPeek(term) {
    var existing = W.get(term);
    var html = '<div class="peek-head"><h3>' + esc(term) + '</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="peek-body" id="peekBody">' + (existing ? peekBody(existing) : '<div class="loading small">查询中…</div>') + '</div>';
    App.sheet(html);
    if (existing) {
      peekActions(existing);
      return;
    }
    var guard = new Promise(function (_, rej) {
      setTimeout(function () { rej(new Error('查询超时，检查网络后重试')); }, 9000);
    });
    Promise.race([App.lookup.preview(term), guard]).then(function (r) {
      var body = U.$('#peekBody');
      if (!body) return;
      body.innerHTML = peekBody(r.word);
      peekActions(r.word, true);
    }).catch(function (e) {
      var body = U.$('#peekBody');
      if (!body) return;
      body.innerHTML = '<p class="muted">' + esc(e.message || '查询失败') + '</p>' +
        '<div class="peek-actions"><button class="btn" data-act="peek-retry" data-w="' + esc(term) + '">重试</button></div>';
    });
  }
  App.openPeek = openPeek;

  function peekActions(w, fresh) {
    var box = U.$('.peek-actions');
    if (!box) {
      var body = U.$('#peekBody');
      if (!body) return;
      box = document.createElement('div');
      box.className = 'peek-actions';
      body.appendChild(box);
    }
    if (fresh) {
      box.innerHTML = '<button class="btn primary" data-act="peek-add" data-w="' + esc(w.lemma) + '">加入词库</button>' +
        '<button class="btn" data-act="close">关闭</button>';
    } else {
      box.innerHTML = '<button class="btn primary" data-act="peek-bump" data-w="' + esc(w.lemma) + '">关注度 +1（' + (Number(w.weight) || 1) + '）</button>' +
        '<button class="btn" data-act="peek-open" data-w="' + esc(w.lemma) + '">查看详情</button>';
    }
    var wp = document.createElement('p');
    wp.className = 'peek-w';
    wp.textContent = fresh ? '点「加入词库」后，这个词会被标记并参与分组/复习。'
      : '关注度越高，越常出现在短文与复习里。';
    box.parentNode.appendChild(wp);
  }

  function peekBody(w) {
    return '<div class="phon-row">' + (phonetic(w) ? '<span class="phon">' + esc(phonetic(w)) + '</span>' : '') + '</div>' +
      '<ul class="peek-senses">' + (w.senses || []).slice(0, 4).map(function (s) {
        return '<li>' + (s.pos ? '<span class="pos">' + esc(s.pos) + '</span>' : '') + esc(s.cn || s.en) + '</li>';
      }).join('') + '</ul>';
  }

  /* ================= 阅读 ================= */
  pages.read = function () {
    var list = App.deck.passages().slice().sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
    var html = '<div class="page-head"><h1>阅读</h1>' +
      '<div class="head-actions">' +
        '<button class="btn small" data-act="gen-passage">AI 生成短文</button>' +
        '<button class="btn small" data-act="import-passage">导入文章</button>' +
      '</div></div>';

    if (!list.length) {
      html += emptyBlock('还没有短文', '可以让 AI 用你词库里的词生成短文，或直接粘贴一篇英文文章，库里的词会自动高亮。', '生成第一篇');
    } else {
      html += '<div class="list">' + list.map(function (p) {
        var words = p.wordCount || (p.text || '').split(/\s+/).filter(Boolean).length;
        return '<a class="card passage-card" href="#/passage/' + esc(p.id) + '">' +
          '<div class="pc-title">' + esc(p.title || '未命名') + '</div>' +
          '<div class="pc-meta">' + esc(U.dateShort(p.createdAt)) + ' · ' + words + ' 词' +
          (p.used && p.used.length ? ' · 覆盖 ' + p.used.length + ' 个库内词' : '') + '</div>' +
        '</a>';
      }).join('') + '</div>';
    }
    U.$('#view').innerHTML = html;

    App.onView(function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'import-passage') importPassageDialog();
      if (act === 'gen-passage') genPassageDialog();
      if (act === 'focus-search') { var i = U.$('#searchInput'); if (i) i.focus(); }
    });
  };

  function importPassageDialog() {
    var html = '<div class="peek-head"><h3>导入文章</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="form">' +
        '<label>标题</label><input id="pTitle" class="field" placeholder="例如：The Day I Left Home">' +
        '<label>正文（英文）</label><textarea id="pText" class="note" rows="10" placeholder="粘贴英文文章…"></textarea>' +
        '<div class="row-end"><button class="btn primary" data-act="do-import">导入并高亮</button></div>' +
      '</div>';
    App.sheet(html, function (root) {
      root.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act="do-import"]');
        if (!b) return;
        var t = U.$('#pTitle').value.trim() || '未命名文章';
        var text = U.$('#pText').value.trim();
        if (!text) return U.toast('正文不能为空');
        createPassage(t, text, 'manual');
        App.closeSheet();
        U.toast('已导入');
        App.router.go('/read');
      });
    });
  }

  function genPassageDialog() {
    var top = W.sorted('weight').slice(0, Math.max(8, App.store.data.settings.dailyWords || 15));
    var wordList = top.map(function (w) { return w.lemma; }).join(', ');
    var prompt = '请用下面这些英语单词写一篇英文短文，题材为六级/考研风格的议论文或记叙文，也可以用日常口语风格；' +
      '可以改变词形（如动词变名词、形容词化），但每个词至少要出现一次；' +
      '文章长度 180～260 词，语言自然，不要为了凑词而堆砌；' +
      '输出 JSON：{"title": "标题", "text": "正文（用 \\n\\n 分段）", "used": ["实际用到的词"]}。\n\n单词：' + wordList;
    var html = '<div class="peek-head"><h3>AI 生成短文</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="form">' +
        '<p class="hint">词按关注度自动挑选。配置了 AI 密钥就能一键生成；也可以复制提示词去别处问，再把 JSON 粘回来。</p>' +
        '<textarea id="genPrompt" class="note mono" rows="8">' + esc(prompt) + '</textarea>' +
        '<div class="row-end">' +
          '<button class="btn" data-act="copy-prompt">复制提示词</button>' +
          '<button class="btn primary" data-act="ai-generate">一键生成</button>' +
        '</div>' +
        '<label>AI 返回的 JSON</label><textarea id="genResult" class="note mono" rows="6" placeholder=\'{"title":"...","text":"..."}\'></textarea>' +
        '<div class="row-end"><button class="btn primary" data-act="parse-result">导入短文</button></div>' +
        '<p class="hint" id="genState"></p>' +
      '</div>';
    App.sheet(html, function (root) {
      root.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'copy-prompt') {
          var ta = U.$('#genPrompt');
          ta.select();
          try { document.execCommand('copy'); U.toast('已复制'); } catch (err) { U.toast('请手动复制'); }
        }
        if (act === 'ai-generate') {
          var st = U.$('#genState');
          b.disabled = true;
          if (st) st.textContent = '正在生成，通常 10～30 秒…';
          App.ai.json(U.$('#genPrompt').value).then(function (j) {
            if (!j || !j.text) throw new Error('AI 没有返回正文');
            createPassage(j.title || 'AI 短文', j.text, 'ai', j.used || []);
            App.closeSheet();
            U.toast('已生成短文');
            App.router.go('/read');
          }).catch(function (err) {
            b.disabled = false;
            if (st) st.textContent = '生成失败：' + (err.message || err);
          });
        }
        if (act === 'parse-result') {
          var raw = U.$('#genResult').value.trim();
          try {
            var j = JSON.parse(raw.replace(/^```json\s*|```$/g, ''));
            if (!j.text) throw new Error('缺少 text');
            createPassage(j.title || 'AI 短文', j.text, 'ai', j.used || []);
            App.closeSheet();
            U.toast('已生成');
            App.router.go('/read');
          } catch (err) { U.toast('JSON 解析失败：' + err.message); }
        }
      });
    });
  }

  function createPassage(title, text, source, used) {
    var index = App.morph.buildIndex(W.all());
    var tokens = App.morph.analyze(text, index, App.morph.derivedIndex(W.all()));
    var covered = {};
    tokens.forEach(function (t) {
      if (t.lemmas) t.lemmas.forEach(function (l) { covered[l] = 1; });
      else if (t.derived) covered[t.derived] = 1;
    });
    var p = {
      id: U.uid(),
      title: title,
      text: text,
      source: source || 'manual',
      deck: App.deck.activeId(),
      createdAt: U.now(),
      wordCount: text.split(/\s+/).filter(Boolean).length,
      used: Object.keys(covered),
    };
    App.store.data.passages.unshift(p);
    App.store.save();
    return p;
  }

  var passState = { showCn: true };

  function navBack() {
    var from = (App.nav && App.nav.from) || '/lib';
    var names = { '/lib': '词库', '/groups': '分组', '/read': '阅读', '/review': '复习', '/me': '我' };
    var name = names[from] || (/^\/passage\//.test(from) ? '阅读' : '词库');
    return { from: from, name: name };
  }

  pages.passage = function (args) {
    var id = args[0];
    var p = (App.store.data.passages || []).find(function (x) { return x.id === id; });
    var view = U.$('#view');
    if (!p) { view.innerHTML = '<div class="empty"><p>文章不存在</p><a class="btn" href="#/read">返回</a></div>'; return; }

    var index = App.morph.buildIndex(W.all());
    var dIndex = App.morph.derivedIndex(W.all());
    var mode = App.store.data.settings.highlightMode || 'all';
    var paras = String(p.text || '').split(/\n{2,}/);
    var cn = p.translation && p.translation.paras ? p.translation.paras : null;
    var body = paras.map(function (para, i) {
      var s = '<p>' + highlight(para, index, dIndex, mode) + '</p>';
      if (cn && passState.showCn && cn[i]) s += '<p class="para-cn">' + esc(cn[i]) + '</p>';
      return s;
    }).join('');

    var trBtn = cn
      ? '<button class="btn small" data-act="toggle-cn">' + (passState.showCn ? '隐藏译文' : '显示译文') + '</button>'
      : '<button class="btn small" data-act="translate">翻译全文</button>';

    view.innerHTML = '<a class="back" href="#/read">‹ 阅读</a>' +
      '<header class="passage-head"><h1>' + esc(p.title) + '</h1>' +
      '<div class="pc-meta">' + esc(U.dateShort(p.createdAt)) + ' · ' + (p.wordCount || '') + ' 词</div></header>' +
      '<div class="passage-tools">' + trBtn + '</div>' +
      '<article class="reader" id="reader">' + body + '</article>' +
      '<p class="legend"><span class="lg"><i class="hl"></i>原词</span>' +
        '<span class="lg"><i class="hl hl-form"></i>变形</span>' +
        '<span class="lg"><i class="hl hl-derived"></i>派生词</span>' +
        '<span class="lg-tip">点任意单词看释义</span></p>';

    App.onView(function (e) {
      var b = e.target.closest('[data-act]');
      if (b) {
        var act = b.getAttribute('data-act');
        if (act === 'translate') { translatePassage(p); return; }
        if (act === 'toggle-cn') { passState.showCn = !passState.showCn; pages.passage(args); return; }
      }
      var wd = e.target.closest('.wd');
      if (!wd) return;
      var t = wd.getAttribute('data-w');
      if (t) openPeek(t);
    });
  };

  function translatePassage(p) {
    var paras = String(p.text || '').split(/\n{2,}/);
    var btn = U.$('[data-act="translate"]');
    if (btn) { btn.disabled = true; btn.textContent = '翻译中…'; }
    U.toast('正在翻译…', 2400);
    var prompt = '把下面这篇英文短文的每一段翻译成自然、准确的简体中文。要求：\n' +
      '1) 只输出一个 JSON 对象：{"paras": ["第1段译文", "第2段译文", ...]}，段数与输入完全一致（共 ' + paras.length + ' 段）；\n' +
      '2) 保留专有名词与数字，句子通顺，不要逐词硬译；\n' +
      '3) 不要输出解释或 Markdown。\n\n' +
      '标题：' + (p.title || '') + '\n\n' +
      paras.map(function (x, i) { return '【第' + (i + 1) + '段】' + x; }).join('\n\n');
    App.ai.json(prompt).then(function (j) {
      var list = (j && j.paras) || [];
      if (!list.length) throw new Error('没有拿到译文');
      p.translation = { at: U.now(), paras: list };
      App.store.save();
      passState.showCn = true;
      pages.passage([p.id]);
      U.toast('翻译完成');
    }).catch(function (e) {
      U.toast(e.message || '翻译失败');
      if (btn) { btn.disabled = false; btn.textContent = '翻译全文'; }
    });
  }

  function highlight(text, index, dIndex, mode) {
    var tokens = App.morph.analyze(text, index, dIndex);
    var out = '', last = 0;
    tokens.forEach(function (t) {
      var lemma = t.lemmas && t.lemmas.length ? t.lemmas[0] : t.derived;
      var rec = lemma ? W.get(lemma) : null;
      var lit = !!(rec && mode !== 'off' && !(mode === 'new' && s2i(rec.mastery) >= 3));
      out += esc(text.slice(last, t.start));
      var cls = 'wd';
      if (lit) {
        cls += ' hl';
        if (t.derived) cls += ' hl-derived';
        else if (t.low !== String(rec.lemma).toLowerCase()) cls += ' hl-form';
      }
      var attrs = ' data-w="' + esc(lemma || String(t.raw || '').toLowerCase()) + '" data-in="' + (rec ? '1' : '0') + '"';
      if (lit && t.derived) attrs += ' title="' + esc(rec.lemma) + ' 的派生词"';
      out += '<span class="' + cls + '"' + attrs + '>' + esc(t.raw) + '</span>';
      last = t.end;
    });
    out += esc(text.slice(last));
    return out;
  }

  /* ================= 复习 ================= */
  var reviewState = { queue: [], idx: 0, revealed: false };

  pages.review = function () {
    var st = W.stats();
    var view = U.$('#view');

    if (!reviewState.queue.length) {
      reviewState.queue = buildQueue();
      reviewState.idx = 0;
      reviewState.revealed = false;
    }
    if (!reviewState.queue.length) {
      view.innerHTML = '<div class="page-head"><h1>复习</h1></div>' +
        emptyBlock('暂时没有要复习的词', '词库为空时先去查几个词吧。', '去词库');
      return;
    }
    if (reviewState.idx >= reviewState.queue.length) {
      view.innerHTML = '<div class="page-head"><h1>复习</h1></div>' +
        '<div class="empty"><h3>这一轮完成 🎉</h3><p>共复习 ' + reviewState.queue.length + ' 个词。</p>' +
        '<button class="btn primary" data-act="again">再来一轮</button></div>';
      App.onView(function (e) {
        if (e.target.closest('[data-act="again"]')) { reviewState.queue = []; pages.review(); }
      });
      return;
    }

    var w = reviewState.queue[reviewState.idx];
    var progress = ((reviewState.idx) / reviewState.queue.length * 100).toFixed(0);
    var html = '<div class="review-screen">' +
      '<div class="review-top"><span>第 ' + (reviewState.idx + 1) + ' / ' + reviewState.queue.length + '</span>' +
      '<span class="muted">待复习 ' + st.due + '</span></div>' +
      '<div class="progress"><i style="width:' + progress + '%"></i></div>' +
      '<div class="review-stage"><div class="flashcard" data-revealed="' + (reviewState.revealed ? '1' : '0') + '">' +
        '<div class="fc-word">' + esc(w.lemma) + '</div>' +
        (phonetic(w) ? '<div class="fc-phon">' + esc(phonetic(w)) + '</div>' : '') +
        '<div class="fc-meta"><span class="wchip">关注度 ' + (s2i(w.weight) || 1) + '</span>' +
          '<span class="muted">熟练 ' + (s2i(w.mastery) || 0) + '/5</span></div>' +
        '<button class="phon-btn small" data-act="audio">🔊 发音</button>' +
        (reviewState.revealed ? '<div class="fc-answer">' + renderSenses(w) + '</div>' : '') +
      '</div></div>';

    if (!reviewState.revealed) {
      html += '<div class="review-actions"><button class="btn primary wide" data-act="reveal">显示释义</button></div>';
    } else {
      html += '<div class="review-hint">答得上来就选「认识 / 熟练」，关注度会降；答不出选「模糊 / 忘记」，关注度会升、抽得更勤。</div>' +
        '<div class="review-actions grid4">' +
        '<button class="btn grade g0" data-grade="0">忘记 +2</button>' +
        '<button class="btn grade g1" data-grade="1">模糊 +1</button>' +
        '<button class="btn grade g2" data-grade="2">认识 −1</button>' +
        '<button class="btn grade g3" data-grade="3">熟练 −2</button>' +
      '</div>';
    }
    html += '</div>';

    view.innerHTML = html;

    App.onView(function (e) {
      var b = e.target.closest('[data-act]');
      if (b && b.getAttribute('data-act') === 'audio') playAudio(w.lemma, '1');
      if (b && b.getAttribute('data-act') === 'reveal') { reviewState.revealed = true; pages.review(); }
      var g = e.target.closest('[data-grade]');
      if (g) grade(w, Number(g.getAttribute('data-grade')));
    });
  };

  function buildQueue() {
    var today = U.today();
    var due = W.all().filter(function (w) { return !w.nextReview || w.nextReview <= today; });
    due.sort(function (a, b) { return (s2i(b.weight) - s2i(a.weight)) || Math.random() - 0.5; });
    var limit = Math.max(5, App.store.data.settings.dailyWords || 15);
    return due.slice(0, limit);
  }

  /* 奖励机制：认识/熟练 -> 降关注度；模糊/忘记 -> 升关注度。
     关注度越高，越常被抽到复习、越常出现在生成的短文里。 */
  var GRADE_WEIGHT = { 0: 2, 1: 1, 2: -1, 3: -2 };

  function grade(w, g) {
    var m = s2i(w.mastery);
    if (g === 0) m = Math.max(0, m - 2);
    else if (g === 1) m = Math.max(0, m - 1);
    else if (g === 2) m = Math.min(5, m + 1);
    else m = Math.min(5, m + 2);
    w.mastery = m;

    var before = s2i(w.weight) || 1;
    var delta = GRADE_WEIGHT[g] || 0;
    var after = U.clamp(before + delta, 1, 99);
    w.weight = after;

    var intervals = [0, 1, 2, 4, 8, 16, 30];
    var days = intervals[U.clamp(m, 0, 6)] || 1;
    var d = new Date();
    d.setDate(d.getDate() + days);
    w.nextReview = d.toISOString().slice(0, 10);
    w.updatedAt = U.now();
    w.lastReviewAt = U.now();
    App.store.data.logs.reviews.unshift({
      id: U.uid(), word: w.lemma, at: U.now(), grade: g, mastery: m,
      weight: after, dw: after - before,
    });
    App.store.save();

    if (after !== before) {
      U.toast('关注度 ' + before + ' → ' + after + (delta > 0 ? ' ↑' : ' ↓'), 1500);
    }

    reviewState.idx++;
    reviewState.revealed = false;
    pages.review();
  }

  /* ================= 我 ================= */
  pages.me = function () {
    var st = W.stats();
    var s = App.store.data.settings;
    var isPhone = App.platform === 'android';
    var lastRep = replaceState.last || (App.store.data.meta && App.store.data.meta.lastReplace) || null;
    var html = '<div class="page-head"><h1>我</h1></div>' +
      '<div class="stat-row">' +
        '<div class="stat"><b>' + st.total + '</b><span>词库</span></div>' +
        '<div class="stat"><b>' + st.lookupsToday + '</b><span>今日查词</span></div>' +
        '<div class="stat"><b>' + st.reviewsToday + '</b><span>今日复习</span></div>' +
      '</div>' +
      '<section class="sect"><h2>学习设置</h2><div class="sect-body">' +
        row('每日新词上限', '<input id="setDaily" type="number" class="field small" min="5" max="100" value="' + s2i(s.dailyWords) + '">') +
        row('文中高亮', '<select id="setHl" class="field small">' +
          opt('all', '全部库内词', s.highlightMode) +
          opt('new', '仅未掌握', s.highlightMode) +
          opt('off', '关闭', s.highlightMode) + '</select>') +
        row('自动发音', '<label class="switch"><input type="checkbox" id="setSpeech"' + (s.autoSpeech ? ' checked' : '') + '><i></i></label>') +
      '</div></section>' +
      '<section class="sect"><h2>AI 助教</h2><div class="sect-body">' +
        row('状态', '<span class="muted" id="aiState">检查中…</span>') +
        row('DeepSeek 密钥', '<input id="setAiKey" class="field small" type="password" placeholder="sk-…" value="' + esc(s.aiKey || '') + '">') +
        '<div class="btn-row"><button class="btn small" data-act="open-ai">打开 AI 助教</button>' +
        '<button class="btn small" data-act="save-ai-key">保存密钥</button></div>' +
        '<p class="hint">电脑版会自动读取本机 DSH 的密钥；手机上需要自己填一次。密钥只存在本机词库文件里。</p>' +
      '</div></section>' +
      '<section class="sect"><h2>电脑 ↔ 手机同步</h2><div class="sect-body">' +
        row('电脑端地址', '<input id="setSync" class="field small" placeholder="http://192.168.1.5:5178" value="' + esc(s.syncUrl || '') + '">') +
        '<div class="btn-row"><button class="btn small" data-act="save-sync">保存地址</button></div>' +
        '<div class="sync-modes">' +
          '<button class="sync-mode' + (isPhone ? '' : ' is-pc') + '" data-act="sync-pull"' + (isPhone ? '' : ' disabled') + '>' +
            '<b>电脑 → 手机</b><span>本机词库换成电脑的</span></button>' +
          '<button class="sync-mode' + (isPhone ? '' : ' is-pc') + '" data-act="sync-push"' + (isPhone ? '' : ' disabled') + '>' +
            '<b>手机 → 电脑</b><span>电脑词库换成手机的</span></button>' +
          '<button class="sync-mode' + (isPhone ? '' : ' is-pc') + '" data-act="sync-merge"' + (isPhone ? '' : ' disabled') + '>' +
            '<b>词库合并</b><span>两边取并集，都保留</span></button>' +
        '</div>' +
        (isPhone ? '' : '<p class="hint">上面三个按钮在手机端点；电脑端是主词库所在，只负责被同步。</p>') +
        '<p class="hint" id="lanHint">手机填电脑的局域网地址；同一 WiFi 下即可同步。</p>' +
        '<p class="hint" id="syncLast">正在读取同步记录…</p>' +
      '</div></section>' +
      '<section class="sect"><h2>数据</h2><div class="sect-body">' +
        '<div class="btn-row">' +
          (isPhone ? '' : '<button class="btn small" data-act="export">导出备份</button>') +
          (isPhone ? '<button class="btn small" data-act="share-backup">分享给另一台手机</button>' : '') +
          '<button class="btn small" data-act="import">导入备份</button>' +
          '<button class="btn small" data-act="import-words">批量导入词表</button>' +
          '<button class="btn small danger" data-act="replace-words">替换词库</button>' +
          (App.backup.local() ? '' : '<button class="btn small" data-act="restore-backups">从备份恢复</button>') +
        '</div>' +
        (lastRep
          ? '<div class="undo-bar"><span>上次替换：' + lastRep.oldCount + ' → ' + lastRep.newCount + ' 词</span>' +
            '<button class="btn small ghost" data-act="undo-replace">撤销替换</button></div>'
          : '') +
        '<p class="hint">数据保存在' + (App.platform === 'android' ? '手机本地存储' : '电脑 data 目录') + '，建议定期导出。</p>' +
      '</div></section>' +
      '<section class="sect"><h2>关于</h2><div class="sect-body">' +
        row('版本', '<span class="muted">v' + App.version + ' · ' + (isPhone ? '安卓版' : '电脑版') + '</span>') +
        '<div class="btn-row"><button class="btn small" data-act="check-update">检查更新</button>' +
        '<button class="btn small ghost" data-act="open-github">GitHub 主页</button></div>' +
        '<p class="hint" id="upState">联网后可以检查是否有新版本。</p>' +
        '<div id="upBox"></div>' +
        iosAddHint() +
        '<p class="text small muted">查词数据来自有道词典公开接口与 dictionaryapi.dev，仅供个人学习使用。</p>' +
        '<p class="about-sign">个人签名：<a href="#" data-act="open-github">GitHub @Unknown-yu</a></p>' +
      '</div></section>';

    U.$('#view').innerHTML = html;

    U.$('#setDaily').addEventListener('change', function (e) {
      s.dailyWords = U.clamp(Number(e.target.value) || 15, 1, 200); App.store.save(); U.toast('已保存');
    });
    U.$('#setHl').addEventListener('change', function (e) {
      s.highlightMode = e.target.value; App.store.save(); U.toast('已保存');
    });
    U.$('#setSpeech').addEventListener('change', function (e) {
      s.autoSpeech = e.target.checked; App.store.save();
    });

    App.onView(function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'export') {
        var blob = new Blob([JSON.stringify(App.store.data, null, 1)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'vocab-backup-' + U.today() + '.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
      }
      if (act === 'share-backup') {
        var NB = window.NativeBridge;
        if (NB && NB.shareState) {
          try {
            var ok = NB.shareState(JSON.stringify(App.store.data),
              'cixia-词库-' + U.today() + '.json');
            U.toast(ok ? '选择一个应用发送给另一台手机' : '分享失败');
          } catch (err) {
            U.toast('分享失败：' + err.message);
          }
        } else {
          U.toast('这个按钮只在手机上可用');
        }
      }
      if (act === 'save-ai-key') {
        var el = U.$('#setAiKey');
        s.aiKey = (el && el.value || '').trim();
        App.store.save();
        U.toast(s.aiKey ? '密钥已保存' : '已清空密钥');
        pages.me();
      }
      if (act === 'save-sync') {
        var se = U.$('#setSync');
        s.syncUrl = (se && se.value || '').trim().replace(/\/+$/, '');
        App.store.save();
        U.toast(s.syncUrl ? '地址已保存' : '已清空地址');
      }
      if (act === 'sync-pull' || act === 'sync-push' || act === 'sync-merge') {
        var mode = act.replace('sync-', '');
        // 电脑端是被同步的一方，方向同步由手机发起
        if (mode !== 'merge' && App.platform !== 'android') {
          U.toast('方向同步要在手机端点：电脑端保存着主词库', 2400);
          return;
        }
        var seNow = U.$('#setSync');
        if (seNow && seNow.value.trim()) {
          s.syncUrl = seNow.value.trim().replace(/\/+$/, '');
          App.store.save();
        }
        if (!App.sync.base()) {
          U.toast('先填电脑端地址（同一 WiFi 下的 http://IP:5178）', 2800);
          if (seNow) seNow.focus();
          return;
        }
        // 覆盖型操作要二次确认
        if (mode !== 'merge' && syncArm.act !== act) {
          syncArm.act = act;
          clearTimeout(syncArm.timer);
          syncArm.timer = setTimeout(function () { syncArm.act = null; }, 6000);
          var bb = b.querySelector('b');
          if (bb) bb.textContent = '再点一次确认';
          b.classList.add('armed');
          U.toast(mode === 'pull' ? '会用电脑词库覆盖本机，再点一次确认' : '会用本机词库覆盖电脑，再点一次确认', 2400);
          return;
        }
        syncArm.act = null;
        clearTimeout(syncArm.timer);
        var sb = b;
        sb.disabled = true;
        U.toast(mode === 'pull' ? '正在把电脑词库拉到本机…' : mode === 'push' ? '正在把本机词库推到电脑…' : '正在合并…', 1800);
        App.sync.run(mode).then(function (r) {
          sb.disabled = false;
          U.toast((mode === 'pull' ? '已换成电脑词库：' : mode === 'push' ? '已覆盖电脑词库：' : '已合并：') + r.words + ' 个词', 2400);
          pages.me();
        }).catch(function (err) {
          sb.disabled = false;
          U.toast('同步失败：' + (err.message || err), 3000);
          pages.me();
        });
      }
      if (act === 'check-update') {
        var up = U.$('#upState'), box = U.$('#upBox');
        if (up) up.textContent = '正在连接 GitHub 检查…';
        if (box) box.innerHTML = '';
        b.disabled = true;
        App.update.check().then(function (r) {
          b.disabled = false;
          if (!up) return;
          if (r.error) {
            up.textContent = r.error;
            return;
          }
          if (!r.hasUpdate) {
            up.textContent = '已是最新版（v' + App.version + '）。';
            return;
          }
          up.textContent = '发现新版本 v' + r.latest + '（当前 v' + App.version + '）';
          if (box) {
            box.innerHTML =
              '<div class="up-card">' +
                '<div class="up-head"><b>v' + esc(r.latest) + '</b>' +
                  (r.publishedAt ? '<span class="muted">' + esc(String(r.publishedAt).slice(0, 10)) + '</span>' : '') + '</div>' +
                (r.notes ? '<p class="up-notes">' + esc(r.notes).replace(/\n/g, '<br>') + '</p>' : '') +
                (r.asset ? '<p class="hint">安装包：' + esc(r.asset.name) + (r.asset.size ? ' · ' + Math.round(r.asset.size / 1024) + ' KB' : '') + '</p>' : '') +
                '<button class="btn small primary" data-act="open-release" data-url="' + esc(r.url) + '">打开发布页下载</button>' +
              '</div>';
          }
        }).catch(function (err) {
          b.disabled = false;
          if (up) up.textContent = '检查失败：' + (err.message || err);
        });
      }
      if (act === 'open-release') {
        var url = b.getAttribute('data-url');
        if (url) App.update.open(url);
      }
      if (act === 'open-github') {
        App.update.open('https://github.com/' + App.update.repo.split('/')[0]);
      }
      if (act === 'import') importBackup();
      if (act === 'import-words') importWordsDialog();
      if (act === 'replace-words') replaceWordsDialog();
      if (act === 'undo-replace') undoReplace();
      if (act === 'restore-backups') restoreBackupsDialog();
    });

    App.ai.status().then(function (r) {
      var el = U.$('#aiState');
      if (!el) return;
      el.textContent = r.configured ? '已就绪（…' + (r.tail || '****') + '）' : '未配置';
      el.style.color = r.configured ? 'var(--accent)' : 'var(--danger)';
    });

    if (App.platform !== 'android') {
      App.net.send('GET', '/api/lan', null, null).then(function (r) {
        if (r.status !== 200) return;
        var j = {};
        try { j = JSON.parse(r.body); } catch (e) { return; }
        var first = (j.addresses || [])[0];
        var el = U.$('#lanHint');
        if (first && el) {
          el.innerHTML = '手机填 <b>http://' + esc(first.address) + ':' + j.port + '</b>（同一 WiFi）。方向同步（电脑→手机 / 手机→电脑）由手机发起。';
        }
      }).catch(function () {});
    } else {
      var le = U.$('#lanHint');
      if (le) le.innerHTML = '在同一 WiFi 下填电脑地址，然后选一种同步方式：<b>电脑 → 手机</b> 会把本机词库换成电脑的，<b>手机 → 电脑</b> 会把电脑词库换成手机的（这两个都会先问一次），<b>词库合并</b> 则两边取并集。';
    }

    App.net.send('GET', '/api/sync/last', null, null).then(function (r) {
      var el = U.$('#syncLast');
      if (!el) return;
      if (r.status !== 200) { el.textContent = ''; return; }
      var j = {};
      try { j = JSON.parse(r.body); } catch (e) { el.textContent = ''; return; }
      var last = (j.items || [])[0];
      if (!last) { el.textContent = '还没有任何设备连入过这台电脑。'; return; }
      var d = new Date(last.at);
      var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      var who = last.mode === 'pull' ? '电脑 → 手机' : last.mode === 'push' ? '手机 → 电脑' : '词库合并';
      el.textContent = '最近一次连入：' + hh + ' · ' + who + ' · 来自 ' + last.ip + ' · ' + last.words + ' 词 · ' + (last.ok ? '成功' : '失败');
    }).catch(function () {});
  };

  function row(label, control) {
    return '<div class="set-row"><span>' + esc(label) + '</span>' + control + '</div>';
  }

  // iPhone / iPad 用 Safari「添加到主屏幕」后的提示（已是独立窗口就不再显示）
  function iosAddHint() {
    var ua = navigator.userAgent || '';
    var ios = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    var standalone = window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (!ios || standalone) return '';
    return '<p class="hint">iPhone / iPad：用 Safari 打开本页，点底部「分享」→「添加到主屏幕」，' +
      '就能像 App 一样全屏使用（图标、独立窗口，不用每次找网址）。</p>';
  }
  function opt(v, label, cur) {
    return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + label + '</option>';
  }

  function countAll(st) {
    var n = 0;
    if (st && st.decks) {
      Object.keys(st.decks).forEach(function (id) {
        n += Object.keys((st.decks[id] || {}).words || {}).length;
      });
    } else if (st && st.words) {
      n = Object.keys(st.words).length;
    }
    return n;
  }

  /* 导入备份：新版是整份 state（decks），旧版只有 words —— 两种都认 */
  function importBackup() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json,text/plain';
    input.onchange = function () {
      var f = input.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var j;
        try {
          j = JSON.parse(String(reader.result).replace(/^\uFEFF/, ''));
        } catch (e) {
          U.toast('这个文件不是 JSON。备份文件应形如 cixia-词库-2026-12-04.json；如果这是纯词表，请用「批量导入词表」。', 3600);
          return;
        }
        var decks = j && j.decks && Object.keys(j.decks).length ? j.decks : null;
        var hasWords = j && j.words && Object.keys(j.words).length;
        if (!decks && !hasWords) {
          U.toast('这个文件里没有词库数据（不是词匣备份）。如果它是纯词表，请用「批量导入词表」。', 3600);
          return;
        }
        var n = countAll(j);
        var deckN = decks ? Object.keys(decks).length : 1;
        var msg = '用这份备份替换本机的全部数据吗？（' + n + ' 个词 · ' + deckN + ' 个词库' +
          (j.passages && j.passages.length ? ' · ' + j.passages.length + ' 篇短文' : '') +
          '）本机现有的词库、关注度、短文会被覆盖，想保留请先「导出备份」。';
        App.confirm(msg, '替换', true).then(function (ok) {
          if (!ok) return;
          App.store.replaceAll(j).then(function (st) {
            U.toast('已导入 ' + countAll(st) + ' 个词');
            App.router.go('/lib');
            App.router.render();
          }).catch(function (e) {
            U.toast('导入失败：' + (e && e.message ? e.message : e));
          });
        });
      };
      reader.readAsText(f);
    };
    input.click();
  }

  /* 词表解析：兼容 "word"、"word,释义"、"1. word | 释义"、CSV(带表头)、每行多列 */
  function parseWordList(text) {
    var res = { items: [], dup: 0, invalid: 0, sample: [] };
    var seen = {};
    var lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === '#') continue;
      if (i === 0 && /^(word|单词|词汇|vocabulary)\b/i.test(line.replace(/[",]/g, ' '))) continue;
      line = line.replace(/^\d+\s*[.、)．]\s*/, '').replace(/^[-*•·]\s*/, '');
      /* 有制表符就只按制表符切 —— 释义里常有逗号，别被当成列分隔 */
      var parts = line.indexOf('\t') >= 0 ? line.split('\t') : line.split(/[,;；|]/);
      var word = (parts[0] || '').trim().replace(/^["'«“]+|["'»”]+$/g, '').toLowerCase();
      var gloss = parts.slice(1).join(' ').trim().replace(/^["'“]|["'”]$/g, '').slice(0, 90);
      if (!/^[a-z][a-z'\- ]{0,31}$/.test(word)) {
        res.invalid++;
        if (res.sample.length < 5) res.sample.push(lines[i].slice(0, 40));
        continue;
      }
      if (seen[word]) { res.dup++; continue; }
      seen[word] = 1;
      res.items.push({ word: word, gloss: gloss });
    }
    return res;
  }

  function importWordsDialog() {
    var html = '<div class="peek-head"><h3>导入词表</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="form">' +
        '<p class="hint">支持 <b>.txt / .csv</b> 文件，或直接粘贴。每行一个词，也可写「单词,释义」。序号、项目符号会自动去掉。</p>' +
        '<div class="file-row"><button class="btn small" data-act="pick-word-file">选择文件…</button>' +
        '<span class="hint" id="wFileName">未选择文件</span>' +
        '<input type="file" id="wFile" accept=".txt,.csv,text/plain,text/csv" hidden></div>' +
        '<textarea id="wText" class="note mono" rows="7" placeholder="abandon,放弃&#10;abstract&#10;1. academic 学术的"></textarea>' +
        '<div class="import-stat" id="wStat">—</div>' +
        '<label class="check"><input type="checkbox" id="wFetch" checked> 联网补全释义/音标/例句（较慢，约 0.5 秒一个）</label>' +
        '<label class="check"><input type="checkbox" id="wOver"> 覆盖库中已有词的释义</label>' +
        '<div class="row-end"><button class="btn primary" data-act="do-import-words">开始导入</button></div>' +
        '<div id="wProgress" class="import-prog" hidden><div class="prog"><i id="wBar"></i></div><div class="hint" id="wMsg"></div></div>' +
      '</div>';

    App.sheet(html, function (root) {
      var ta = U.$('#wText');
      var file = null;

      function refresh() {
        var p = parseWordList(ta.value);
        var have = p.items.filter(function (x) { return !!App.words.get(x.word); }).length;
        U.$('#wStat').innerHTML = '有效 <b>' + p.items.length + '</b> · 已在库 <b>' + have + '</b> · 文件内重复 ' + p.dup + ' · 无效行 ' + p.invalid +
          (p.sample.length ? '<br><span class="muted">无效示例：' + esc(p.sample.join(' / ')) + '</span>' : '');
        U.$('#wStat').setAttribute('data-count', String(p.items.length));
        U.$('#wStat').setAttribute('data-have', String(have));
      }

      ta.addEventListener('input', refresh);
      refresh();

      var inp = U.$('#wFile');
      inp.addEventListener('change', function () {
        file = inp.files && inp.files[0];
        if (!file) return;
        U.$('#wFileName').textContent = file.name + '（' + Math.round(file.size / 1024) + ' KB）';
        var reader = new FileReader();
        reader.onload = function () { ta.value = String(reader.result || ''); refresh(); };
        reader.readAsText(file, 'utf-8');
      });

      root.addEventListener('click', function (e) {
        var pick = e.target.closest('[data-act="pick-word-file"]');
        if (pick) { U.$('#wFile').click(); return; }
        var b = e.target.closest('[data-act="do-import-words"]');
        if (!b) return;
        var p = parseWordList(ta.value);
        if (!p.items.length) { U.toast('没有解析到有效单词'); return; }
        var fetchOn = U.$('#wFetch').checked;
        var overwrite = U.$('#wOver').checked;
        b.disabled = true;
        runImport(p.items, { fetchOn: fetchOn, overwrite: overwrite });
      });
    });
  }

  async function runImport(items, opts) {
    var prog = U.$('#wProgress');
    var bar = U.$('#wBar');
    var msg = U.$('#wMsg');
    if (prog) prog.hidden = false;
    if (bar) { bar.style.width = '0%'; }
    if (msg) msg.textContent = '准备中…';

    var added = 0, skipped = 0;
    var queue = [];
    items.forEach(function (it) {
      var cur = App.words.get(it.word);
      if (cur && !opts.overwrite) {
        skipped++;
        if (!cur.senses || !cur.senses.length) { cur.senses = it.gloss ? [{ pos: '', cn: it.gloss, en: '' }] : cur.senses; App.words.put(cur); }
        if (opts.fetchOn && (!cur.senses || !cur.senses.length)) queue.push(it.word);
        return;
      }
      var rec = cur || App.normalizeWord({ lemma: it.word, source: 'import' }, it.word);
      if (it.gloss) rec.senses = [{ pos: '', cn: it.gloss, en: '' }];
      rec.source = rec.source || 'import';
      if (!rec.weight) rec.weight = 1;
      App.words.put(rec);
      added++;
      if (opts.fetchOn) queue.push(it.word);
    });
    App.store.save(true);
    if (msg) msg.textContent = '已写入词库：新增 ' + added + '，已存在 ' + skipped + (queue.length ? '；开始联网补全…' : '');
    if (App.router.current.indexOf('/me') === 0) pages.me();

    if (queue.length) {
      var ok = 0, bad = 0;
      for (var i = 0; i < queue.length; i++) {
        try {
          var fetched = await App.lookup.fetch(queue[i]);
          var r2 = App.normalizeWord(fetched, fetched.lemma);
          var old = App.words.get(queue[i]);
          r2.weight = old && old.weight ? old.weight : 1;
          r2.source = 'import';
          if (!opts.overwrite && old && old.senses && old.senses.length > 1 && !(r2.senses || []).length) r2.senses = old.senses;
          App.words.put(r2);
          ok++;
        } catch (e) { bad++; }
        var pct = Math.round(((i + 1) / queue.length) * 100);
        if (bar) bar.style.width = pct + '%';
        if (msg) msg.textContent = '联网补全 ' + (i + 1) + ' / ' + queue.length + '（成功 ' + ok + '，失败 ' + bad + '）';
        if ((i + 1) % 10 === 0) App.store.save(true);
      }
      App.store.save(true);
      if (msg) msg.textContent = '全部完成：新增 ' + added + '，已存在 ' + skipped + '，联网补全 ' + ok + (bad ? '，失败 ' + bad : '') + '。';
      U.toast('导入完成，新增 ' + added + ' 词');
    } else {
      U.toast('导入完成，新增 ' + added + ' 词');
    }
    if (App.router.current.indexOf('/me') === 0) pages.me();
  }

  /* ================= 替换词库 ================= */
  var replaceState = { last: null };

  function replaceWordsDialog() {
    var total = App.words.all().length;
    var html = '<div class="peek-head"><h3>替换词库</h3><button class="close" data-act="close">✕</button></div>' +
      '<div class="form">' +
        '<p class="hint">用新词表<b>整体替换</b>现有 ' + total + ' 个词：新表里没有的词会被移除，词库将只包含新表里的词。</p>' +
        '<div class="warn-box">替换前会自动备份到电脑 data/backups；替换后在「我」页还能点撤销，恢复原词库。</div>' +
        '<div class="file-row"><button class="btn small" data-act="pick-replace-file">选择文件…</button>' +
        '<span class="hint" id="rFileName">未选择文件</span>' +
        '<input type="file" id="rFile" accept=".txt,.csv,text/plain,text/csv" hidden></div>' +
        '<textarea id="rText" class="note mono" rows="7" placeholder="abandon,放弃&#10;abstract&#10;1. academic 学术的"></textarea>' +
        '<div class="import-stat" id="rStat">—</div>' +
        '<label class="check"><input type="checkbox" id="rKeep" checked> 保留同名词的学习进度（关注度 / 熟练度 / 笔记）</label>' +
        '<label class="check"><input type="checkbox" id="rClear" checked> 同时清空阅读短文（旧短文里的词大多已不在库）</label>' +
        '<label class="check"><input type="checkbox" id="rFetch" checked> 联网补全释义 / 音标 / 例句（较慢）</label>' +
        '<div class="row-end"><button class="btn danger" data-act="do-replace">替换词库</button></div>' +
        '<div id="rProgress" class="import-prog" hidden><div class="prog"><i id="rBar"></i></div><div class="hint" id="rMsg"></div></div>' +
      '</div>';

    App.sheet(html, function (root) {
      var ta = U.$('#rText');
      var armed = false;
      var timer = null;
      var goBtn = null;

      function disarm() {
        armed = false;
        if (timer) { clearTimeout(timer); timer = null; }
        if (goBtn) { goBtn.classList.remove('armed'); goBtn.textContent = '替换词库'; }
      }

      function refresh() {
        var p = parseWordList(ta.value);
        var keep = U.$('#rKeep').checked;
        var oldMap = App.deckWords();
        var same = 0;
        p.items.forEach(function (x) { if (oldMap[x.word]) same++; });
        var oldCount = Object.keys(oldMap).length;
        var removed = Math.max(0, oldCount - (keep ? same : 0));
        U.$('#rStat').innerHTML = '新词表 <b>' + p.items.length + '</b> 词 · 与现有同名词 <b>' + same + '</b> · 将移除 <b>' + removed + '</b> 个旧词 · 无效行 ' + p.invalid +
          (p.dup ? ' · 重复 ' + p.dup : '') +
          (p.sample.length ? '<br><span class="muted">无效示例：' + esc(p.sample.join(' / ')) + '</span>' : '');
        disarm();
      }

      ta.addEventListener('input', refresh);
      U.$('#rKeep').addEventListener('change', refresh);

      var inp = U.$('#rFile');
      inp.addEventListener('change', function () {
        var file = inp.files && inp.files[0];
        if (!file) return;
        U.$('#rFileName').textContent = file.name + '（' + Math.round(file.size / 1024) + ' KB）';
        var reader = new FileReader();
        reader.onload = function () { ta.value = String(reader.result || ''); refresh(); };
        reader.readAsText(file, 'utf-8');
      });

      refresh();

      root.addEventListener('click', function (e) {
        var pick = e.target.closest('[data-act="pick-replace-file"]');
        if (pick) { U.$('#rFile').click(); return; }
        var b = e.target.closest('[data-act="do-replace"]');
        if (!b) return;
        goBtn = b;
        var p = parseWordList(ta.value);
        if (!p.items.length) { U.toast('没有解析到有效单词'); return; }
        if (!armed) {
          armed = true;
          b.textContent = '再次点击确认替换（' + p.items.length + ' 词）';
          b.classList.add('armed');
          timer = setTimeout(disarm, 8000);
          return;
        }
        disarm();
        b.disabled = true;
        doReplace(p.items, {
          keep: U.$('#rKeep').checked,
          clearPassages: U.$('#rClear').checked,
          fetchOn: U.$('#rFetch').checked
        });
      });
    });
  }

  async function doReplace(items, opts) {
    var data = App.store.data;
    var deck = App.deck.active();
    if (!deck) return;
    var oldMap = deck.words;
    var prevWords = JSON.parse(JSON.stringify(oldMap));
    var prevPassages = JSON.parse(JSON.stringify(data.passages || []));
    var oldCount = Object.keys(prevWords).length;

    // 电脑端先落一份快照，手机端由 writeState 的 .bak 兜底
    var snapFile = null;
    try { snapFile = await App.backup.snap('pre-replace'); } catch (e) { snapFile = null; }

    // 手机端：先把「替换前」的状态刷一遍盘，这样下一次写入会把这份状态顶成 .bak
    if (App.backup.local() && window.NativeBridge && window.NativeBridge.writeState) {
      try { window.NativeBridge.writeState(JSON.stringify(App.store.data)); } catch (e) { /* ignore */ }
    }

    var next = {};
    var kept = 0, fresh = 0;
    var queue = [];
    items.forEach(function (it) {
      var cur = prevWords[it.word];
      var rec;
      if (cur && opts.keep) {
        rec = App.normalizeWord(JSON.parse(JSON.stringify(cur)), it.word);
        kept++;
      } else {
        rec = App.normalizeWord({ lemma: it.word }, it.word);
        rec.source = 'import';
        rec.weight = 1;
        fresh++;
      }
      if (it.gloss && (!rec.senses || !rec.senses.length)) rec.senses = [{ pos: '', cn: it.gloss, en: '' }];
      rec.updatedAt = U.now();
      next[it.word] = rec;
      if (opts.fetchOn && (!rec.senses || !rec.senses.length)) queue.push(it.word);
    });

    deck.words = next;
    if (opts.clearPassages) {
      data.passages = (data.passages || []).filter(function (p) { return p.deck !== deck.id; });
    }
    data.meta = data.meta || {};
    data.meta.replaceSeq = (Number(data.meta.replaceSeq) || 0) + 1;   /* 让别的设备同步时按新词库重置 */
    data.meta.lastReplace = {
      at: U.now(),
      oldCount: oldCount,
      newCount: items.length,
      file: snapFile || null
    };
    replaceState.last = {
      deckId: deck.id,
      words: prevWords,
      passages: prevPassages,
      oldCount: oldCount,
      newCount: items.length,
      at: U.now()
    };
    App.store.save(true);

    var msg = U.$('#rMsg');
    var bar = U.$('#rBar');
    var prog = U.$('#rProgress');
    if (prog) prog.hidden = false;
    if (msg) msg.textContent = '已替换：' + oldCount + ' → ' + items.length + ' 词（保留进度 ' + kept + '，新词 ' + fresh + '）' +
      (queue.length ? '；开始联网补全…' : '');
    U.toast('词库已替换为 ' + items.length + ' 词');

    if (queue.length) {
      var ok = 0, bad = 0;
      for (var i = 0; i < queue.length; i++) {
        try {
          var f = await App.lookup.fetch(queue[i]);
          var r = App.normalizeWord(f, f.lemma);
          var old = deck.words[queue[i]];
          if (old) {
            r.weight = old.weight || 1;
            r.mastery = old.mastery || 0;
            r.notes = old.notes || '';
            r.nextReview = old.nextReview || null;
          }
          App.words.put(r);
          ok++;
        } catch (e) { bad++; }
        var pct = Math.round(((i + 1) / queue.length) * 100);
        if (bar) bar.style.width = pct + '%';
        if (msg) msg.textContent = '联网补全 ' + (i + 1) + ' / ' + queue.length + '（成功 ' + ok + '，失败 ' + bad + '）';
        if ((i + 1) % 10 === 0) App.store.save(true);
      }
      App.store.save(true);
      if (msg) msg.textContent = '全部完成：' + items.length + ' 词，补全 ' + ok + (bad ? '，失败 ' + bad : '') + '。';
      U.toast('替换完成，补全 ' + ok + ' 词');
    }

    App.closeSheet();
    if (App.router.current.indexOf('/me') === 0) pages.me();
  }

  function undoReplace() {
    var last = replaceState.last;
    var marker = (App.store.data.meta && App.store.data.meta.lastReplace) || null;
    if (!last && !marker) { U.toast('没有可撤销的替换'); return; }

    // 同一页面内：直接换回内存里的旧词库
    if (last) {
      var d2 = App.deck.active();
      if (d2 && last.words) d2.words = last.words;
      App.store.data.passages = last.passages;
      if (App.store.data.meta) delete App.store.data.meta.lastReplace;
      replaceState.last = null;
      App.store.save(true);
      U.toast('已撤销，恢复到 ' + last.oldCount + ' 词');
      if (App.router.current.indexOf('/me') === 0) pages.me();
      return;
    }

    // 刷新过页面：电脑端从备份文件恢复，手机端用本地 .bak
    if (App.backup.local()) {
      if (!App.backup.restoreBak()) { U.toast('本地没有可用的上一版快照'); return; }
      U.toast('已从本地快照恢复');
      App.store.frozen = true;
      setTimeout(function () { location.reload(); }, 400);
      return;
    }
    if (!marker.file) { U.toast('找不到对应的备份文件'); return; }
    U.toast('正在恢复…', 1500);
    App.backup.restoreFile(marker.file).then(function () {
      App.store.frozen = true;   // 关键：别让 beforeunload 把旧状态写回去
      location.reload();
    }).catch(function (e) {
      U.toast('恢复失败：' + (e.message || e), 2600);
    });
  }

  function restoreBackupsDialog() {
    App.backup.list().then(function (items) {
      var html = '<div class="peek-head"><h3>从备份恢复</h3><button class="close" data-act="close">✕</button></div>' +
        '<div class="form">' +
          '<p class="hint">电脑上每次替换词库都会自动快照；下面是最近的备份（最多 15 份）。恢复会覆盖当前词库，整体回到备份时的状态。</p>' +
          '<div class="bk-list">' +
            (items.length
              ? items.map(function (it) {
                  var d = String(it.at || '').replace('T', ' ').slice(0, 16);
                  var kb = Math.round((it.size || 0) / 1024);
                  return '<div class="bk-row" data-file="' + esc(it.file) + '">' +
                    '<div class="bk-main"><b>' + esc(it.file) + '</b><span>' + d + ' · ' + kb + ' KB</span></div>' +
                    '<button class="btn small" data-act="do-restore">恢复</button></div>';
                }).join('')
              : '<p class="hint">还没有备份文件。</p>') +
          '</div>' +
        '</div>';
      App.sheet(html, function (root) {
        root.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act="do-restore"]');
          if (!b) return;
          var row = b.closest('.bk-row');
          var file = row && row.getAttribute('data-file');
          if (!file) return;
          b.disabled = true;
          b.textContent = '恢复中…';
          App.backup.restoreFile(file).then(function () {
            U.toast('已恢复，正在重新载入…');
            App.store.frozen = true;
            location.reload();
          }).catch(function (err) {
            b.disabled = false;
            b.textContent = '恢复';
            U.toast('恢复失败：' + (err.message || err), 2600);
          });
        });
      });
    });
  }

  /* ================= 分组 ================= */
  var gState = { filter: 'all' };
  var gCache = { key: '', data: null };

  var G_TYPES = [
    { k: 'all', label: '全部' },
    { k: 'spell', label: '形近' },
    { k: 'sound', label: '音近' },
    { k: 'sense', label: '义近/义反' },
    { k: 'root', label: '同根词缀' },
    { k: 'confuse', label: '易混' },
  ];
  var G_BADGE = { spell: '形近', sound: '音近', sense: '义近', root: '词根', confuse: '辨析' };

  function badgeOf(type, x) {
    if (type === 'root' && x && x.kind) {
      return x.kind === 'prefix' ? '前缀' : x.kind === 'suffix' ? '后缀' : '词根';
    }
    return G_BADGE[type];
  }

  pages.groups = function () {
    var total = W.all().length;
    var head = '<div class="page-head"><h1>分组</h1>' +
      '<div class="head-actions"><button class="btn small" data-act="gen-passage">生成短文</button></div></div>';

    if (total < 3) {
      U.$('#view').innerHTML = head + emptyBlock('词还不够分组', '词库里至少要有 3 个词。先去查几个词，或从「我 → 批量导入词表」粘贴一批。', '去查词');
      return;
    }

    var key = total + '|' + (App.store.data.meta && App.store.data.meta.updatedAt) + '|' + total;
    if (gCache.key !== key) {
      var t0 = Date.now();
      gCache.data = App.groups.build();
      gCache.key = key;
      gCache.ms = Date.now() - t0;
    }
    var g = gCache.data;

    var html = head +
      '<p class="lead">自动把词库聚成 <b>' + g.count + '</b> 组：形近 ' + g.spell.length + ' · 音近 ' + g.sound.length +
      ' · 义近 ' + g.sense.length + ' · 词根 ' + g.root.length + ' · 辨析 ' + g.confuse.length + '</p>' +
      '<div class="seg" id="gSeg">' + G_TYPES.map(function (t) {
        return '<button data-g="' + t.k + '" class="' + (gState.filter === t.k ? 'on' : '') + '">' + t.label + '</button>';
      }).join('') + '</div>';

    var pairs = [];
    if (gState.filter === 'all' || gState.filter === 'spell') pairs.push(['spell', g.spell]);
    if (gState.filter === 'all' || gState.filter === 'sound') pairs.push(['sound', g.sound]);
    if (gState.filter === 'all' || gState.filter === 'sense') pairs.push(['sense', g.sense]);
    if (gState.filter === 'all' || gState.filter === 'root') pairs.push(['root', g.root]);
    if (gState.filter === 'all' || gState.filter === 'confuse') pairs.push(['confuse', g.confuse]);

    var all = [];
    pairs.forEach(function (p) {
      (p[1] || []).forEach(function (x) { all.push({ type: p[0], x: x }); });
    });

    var lim = gState.limit || 24;
    var page = all.slice(0, lim);
    html += page.length ? '<div class="glist">' + page.map(function (b) { return card(b.type, b.x); }).join('') + '</div>'
      : '<div class="empty"><h3>这一类暂时没有分组</h3><p>词越多，聚类越准。也可以换个分类看看。</p></div>';
    if (all.length > page.length) {
      html += '<button class="btn block more-btn" data-act="g-more">加载更多（还剩 ' + (all.length - page.length) + ' 组）</button>';
    }

    U.$('#view').innerHTML = html;

    var seg = U.$('#gSeg');
    if (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('[data-g]');
        if (!b) return;
        gState.filter = b.getAttribute('data-g');
        gState.limit = 24;
        pages.groups();
      });
    }
    U.$('#view').onclick = function (e) {
      if (e.target.closest('[data-act="g-more"]')) {
        gState.limit = (gState.limit || 24) + 24;
        pages.groups();
        return;
      }
      var r = e.target.closest('[data-rel]');
      if (!r) return;
      e.preventDefault();
      openPeek(r.getAttribute('data-rel'));
    };
  };

  function card(type, x) {
    return '<section class="gcard">' +
      '<header class="ghead"><span class="gbadge ' + type + '">' + badgeOf(type, x) + '</span>' +
      '<b class="gtitle">' + esc(x.title) + '</b></header>' +
      (x.note ? '<p class="gnote">' + esc(x.note) + '</p>' : '') +
      (x.explain ? '<p class="gexplain">' + esc(x.explain) + '</p>' : '') +
      members(x, type) +
      '</section>';
  }

  function members(x, type) {
    if (type === 'confuse') {
      return '<div class="confuse-list">' + (x.items || []).map(function (it) {
        return '<div class="confuse-item"><button class="rel-word" data-rel="' + esc(it.w) + '">' + esc(it.w) + '</button>' +
          '<span class="confuse-tran">' + esc(it.tran || '') + '</span></div>';
      }).join('') + '</div>';
    }
    return '<div class="gmembers">' + (x.members || []).map(function (w) {
      return '<a class="gm" href="#/word/' + encodeURIComponent(w.lemma) + '">' +
        '<b>' + esc(w.lemma) + '</b>' +
        '<span>' + esc(firstSense(w) || '') + '</span>' +
        '</a>';
    }).join('') + '</div>';
  }

  /* ================= 404 ================= */
  pages.render = function (page, args) {
    var fn = pages[page];
    if (!fn) {
      U.$('#view').innerHTML = '<div class="empty"><h3>页面不存在</h3><a class="btn" href="#/lib">回词库</a></div>';
      return;
    }
    fn(args || []);
  };
})(window);
