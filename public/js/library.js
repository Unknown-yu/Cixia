/* 词匣 · 词库。手机进入完整词条，宽屏与列表并排显示同一份完整词条。 */
(function (App) {
  'use strict';
  var U = App.util, W = App.words, esc = U.esc;
  var paths = {
    book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    star: 'm12 2 3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z',
    folder: 'M2 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
    panel: 'M6 4h12q4 0 4 4v8q0 4-4 4H6q-4 0-4-4V8q0-4 4-4ZM9 4v16',
    plus: 'M4 12h16M12 4v16',
    sort: 'M3 5h12M3 11h8M3 17h4M18 5v15m-4-4 4 4 4-4',
    sync: 'M3 11a9 9 0 0 1 15.5-5.5L21 8m0-5v5h-5M21 13A9 9 0 0 1 5.5 18.5L3 16m0 5v-5h5',
    down: 'm6 9 6 6 6-6',
  };
  function icon(key) {
    return '<svg class="lib-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[key] + '"/></svg>';
  }

  var sections = { all: '全部单词', recent: '最近添加', starred: '收藏' };
  var order = {
    weight: '关注度从高到低', weightAsc: '关注度从低到高', alpha: '字母 A–Z', alphaDesc: '字母 Z–A',
    recent: '最近查询', new: '最近添加',
  };
  function wordUrl(w) { return '#/word/' + encodeURIComponent(w.lemma); }

  App.createLibrary = function (tools) {
    var app = U.$('#app'), side = U.$('#librarySide .side-content');
    var title = U.$('#libraryTitle'), filter = U.$('#libraryFilter');
    var state = { sort: 'weight', deck: '' };
    var wide = window.matchMedia('(min-width: 960px)');
    var sortKey = 'cixia.library.sort';
    try {
      var saved = localStorage.getItem(sortKey);
      if (Object.prototype.hasOwnProperty.call(order, saved)) state.sort = saved;
    } catch (e) { /* 隐私模式或 WebView 禁用存储时采用默认排序。 */ }
    var switching = false;
    function reset(section) {
      state.section = section;
      state.limit = 60;
      state.q = '';
      state.selected = '';
    }
    function renderSide(counts) {
      var items = Object.keys(sections).map(function (k, i) {
        return '<button class="side-item' + (k === state.section ? ' active' : '') + '" data-lib="section" data-key="' + k +
          '" aria-pressed="' + (k === state.section) + '">' + icon(['book', 'clock', 'star'][i]) +
          sections[k] + '<small>' + counts[k] + '</small></button>';
      }).join('');
      var decks = App.deck.list().filter(function (d) { return d.ready; }).map(function (d) {
        return '<button class="side-item deck-link" data-lib="switch" data-key="' + esc(d.id) + '" aria-pressed="' + d.active +
          '">' + icon('folder') + '<span>' + esc(d.name) + '</span><small>' + d.count + '</small></button>';
      }).join('');
      side.innerHTML = '<div class="side-brand"><a href="#/lib">词匣</a>' +
        '<button data-lib="side" aria-label="收起侧栏" title="收起侧栏">' + icon('panel') + '</button></div>' +
        '<div class="side-label">词库</div>' + items +
        '<div class="side-label"><button data-lib="deck">我的词库 ' + icon('down') + '</button>' +
        '<button data-lib="new" aria-label="新建词库" title="新建词库">' + icon('plus') + '</button></div>' + decks +
        '<div class="side-footer"><button data-lib="sync">' + icon('sync') + '局域网同步</button></div>';
    }

    function row(w) {
      var s = w.senses[0] || {};
      return '<div class="lib-row' + (w.lemma === state.selected ? ' selected' : '') + '">' +
        '<a class="lib-word" href="' + wordUrl(w) + '" data-lemma="' + esc(w.lemma) + '">' +
        '<b>' + esc(w.lemma) + '</b><span class="lib-gloss">' + (s.pos ? '<i>' + esc(s.pos) + '</i>' : '') +
        esc(s.cn || s.en || '暂无释义') + '</span>' +
        '<span class="row-weight' + (w.weight > 1 ? ' raised' : '') + '" aria-label="关注度 ' + esc(w.weight) +
        '" title="关注度 ' + esc(w.weight) + '">' + esc(w.weight) + '</span></a>' +
        '<button data-lib="star" aria-label="' + (w.starred ? '取消收藏 ' : '收藏 ') + esc(w.lemma) +
        '" aria-pressed="' + !!w.starred + '">' + icon('star') + '</button></div>';
    }

    function sortBar() {
      var choices = Object.keys(order).map(function (key) {
        return '<option value="' + key + '"' + (key === state.sort ? ' selected' : '') + '>' + order[key] + '</option>';
      }).join('');
      return '<div class="lib-columns"><label class="lib-order">' + icon('sort') +
        '<select id="librarySort" aria-label="单词排序">' + choices + '</select>' + icon('down') + '</label>' +
        '<span class="weight-label" title="数值越高，越常出现在短文与复习中">关注度</span><span>收藏</span></div>';
    }

    function rememberSort(key) {
      state.sort = key;
      // 这是当前设备的阅读偏好，不随词库导入、同步或回滚。
      try { localStorage.setItem(sortKey, key); } catch (e) { /* 禁用存储时仍可在本次使用中排序。 */ }
    }

    function rows(list) {
      // 改关注度可能把正在读的词排到未加载的页。相邻页自动展开，
      // 相隔较远时只补这一行及排名，避免一次渲染整个词库。
      var index = list.findIndex(function (w) { return w.lemma === state.selected; });
      if (index >= state.limit && index < state.limit + 60) state.limit += 60;
      var shown = list.slice(0, state.limit);
      var html = shown.map(row).join('');
      if (list.length > shown.length) {
        html += '<button class="btn block more-btn" data-lib="more">加载更多（还剩 ' +
          (list.length - shown.length) + ' 个词）</button>';
      }
      if (index >= state.limit) {
        html += '<div class="lib-outside"><p class="hint">当前词条 · 第 ' + (index + 1) + ' 位</p>' + row(list[index]) + '</div>';
      }
      return html;
    }

    function results() {
      var words = W.sorted(state.sort);
      var since = Date.now() - 7 * 86400000;
      var recent = words.filter(function (w) { return Date.parse(w.createdAt) >= since; });
      var starred = words.filter(function (w) { return w.starred; });
      var list = { all: words, recent: recent, starred: starred }[state.section];
      if (state.q) {
        var matches = new Set(W.search(state.q));
        list = list.filter(function (w) { return matches.has(w); });
      }
      return { list: list, counts: { all: words.length, recent: recent.length, starred: starred.length } };
    }

    function refreshRows() {
      var container = U.$('.lib-rows');
      if (container) container.innerHTML = rows(results().list);
    }

    function showEntry(w) {
      var detail = U.$('.lib-preview');
      if (!detail || !wide.matches) return;
      tools.mountEntry(detail, w, function (action) {
        if (action === 'remove') return render();
        // 只更新单词列表，连续调关注度时保留右栏的滚动位置、输入内容和焦点。
        if (action === 'weight') refreshRows();
      });
    }

    function render() {
      if (state.deck !== App.deck.activeId()) {
        state.deck = App.deck.activeId();
        reset('all');
        U.$('#searchInput').value = '';
      }
      var result = results(), list = result.list;
      var selected = list.find(function (w) { return w.lemma === state.selected; }) || list[0];
      state.selected = selected ? selected.lemma : '';
      renderSide(result.counts);
      U.$('strong', title).textContent = state.q ? '筛选结果' : sections[state.section];
      U.$('small', title).textContent = list.length;
      var deck = App.deck.active();
      title.title = '切换词库 · ' + deck.name;
      U.$('.current-deck', title).textContent = deck.id === 'default' && deck.name === '我的词库' ? '' : deck.name;
      filter.classList.toggle('filtered', !!state.q || state.section !== 'all');
      var html = '';
      if (!result.counts.all) {
        html = '<div class="empty"><h3>这个词库还是空的</h3><p>可以导入词表，也可以在顶部查词添加。</p>' +
          '<div class="btn-row center"><button class="btn primary" data-lib="import">导入词表</button>' +
          '<button class="btn" data-lib="replace">用文件替换</button></div></div>';
      } else if (!selected) {
        var message = state.q ? '没有匹配「' + esc(state.q) + '」的词' :
          (state.section === 'starred' ? '点单词右侧的星标，就能在这里找到它' : '近 7 天没有添加单词');
        html = '<div class="empty"><p>' + message + '</p><button class="btn" data-lib="section" data-key="all">全部单词</button></div>';
      } else {
        html = '<div class="lib-split"><div class="lib-list">' + sortBar() + '<div class="lib-rows">' + rows(list) +
          '</div></div><article class="entry lib-preview" aria-label="完整词条"></article></div>';
      }
      U.$('#view').innerHTML = html;
      if (selected) showEntry(selected);
    }

    function resize() {
      if (app.classList.contains('is-library') && U.$('#view')) render();
    }
    if (wide.addEventListener) wide.addEventListener('change', resize);
    else wide.addListener(resize);

    app.addEventListener('change', function (e) {
      if (e.target.id !== 'librarySort' || switching) return;
      rememberSort(e.target.value);
      state.limit = 60;
      state.selected = '';
      render();
      window.scrollTo(0, 0);
      U.$('#librarySort').focus({ preventScroll: true });
    });

    function options(values, name, active) {
      return '<div class="chips">' + Object.keys(values).map(function (k) {
        return '<button type="button" class="chip' + (active === k ? ' on' : '') + '" data-' + name + '="' + k +
          '" aria-pressed="' + (active === k) + '">' + values[k] + '</button>';
      }).join('') + '</div>';
    }

    function filters() {
      var st = W.stats();
      var html = '<div class="peek-head"><h3>筛选与排序</h3><button class="close" data-act="close">✕</button></div>' +
        '<p class="hint">' + esc(App.deck.active().name) + ' · ' + st.total + ' 词 · 已掌握 ' + st.known +
        ' · 待复习 ' + st.due + ' · 总关注度 ' + st.weightSum + '</p>' +
        '<form class="form lib-filters"><input id="libFilter" class="field" placeholder="仅筛选当前词库的单词或释义" value="' +
        esc(state.q || U.$('#searchInput').value.trim()) + '">' +
        options({ all: '全部单词', recent: '近 7 天添加', starred: '收藏' }, 'section', state.section) +
        options(order, 'sort', state.sort) +
        '<div class="row-end"><button type="button" class="btn" data-reset>重置</button>' +
        '<button class="btn primary">应用</button></div></form>';
      App.sheet(html, function (root) {
        var form = U.$('form', root);
        form.onclick = function (e) {
          var b = e.target.closest('.chip');
          if (!b) return;
          U.$$('.chip', b.parentNode).forEach(function (el) {
            el.classList.toggle('on', el === b);
            el.setAttribute('aria-pressed', el === b);
          });
        };
        function apply(section, sort, q) {
          reset(section);
          rememberSort(sort);
          state.q = q;
          U.$('#searchInput').value = '';
          App.closeSheet();
          render();
          window.scrollTo(0, 0);
        }
        U.$('[data-reset]', root).onclick = function () { apply('all', 'weight', ''); };
        form.onsubmit = function (e) {
          e.preventDefault();
          apply(U.$('[data-section].on', form).dataset.section, U.$('[data-sort].on', form).dataset.sort,
            U.$('#libFilter', form).value.trim());
        };
      });
    }

    function choose(e, link) {
      App.nav.from = '/lib';
      if (!wide.matches || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      var w = W.get(link.dataset.lemma);
      if (!w) return;
      state.selected = w.lemma;
      var old = U.$('.lib-row.selected');
      if (old) old.classList.remove('selected');
      link.parentNode.classList.add('selected');
      var outside = U.$('.lib-outside');
      if (outside && !outside.contains(link)) outside.remove();
      showEntry(w);
    }

    app.addEventListener('click', function (e) {
      if (!app.classList.contains('is-library')) return;
      if (switching || state.deck !== App.deck.activeId()) {
        e.preventDefault();
        return;
      }
      var link = e.target.closest('.lib-word');
      if (link) return choose(e, link);
      var b = e.target.closest('[data-lib]');
      if (!b) return;
      switch (b.dataset.lib) {
        case 'side':
          app.classList.toggle('side-folded');
          U.$(app.classList.contains('side-folded') ? '.side-show' : '.side-brand button').focus();
          break;
        case 'section':
          reset(b.dataset.key);
          render();
          window.scrollTo(0, 0);
          break;
        case 'filters': filters(); break;
        case 'new': tools.newDeck(); break;
        case 'import': tools.importWords(); break;
        case 'replace': tools.replaceWords(); break;
        case 'deck': tools.deckSheet(); break;
        case 'switch':
          if (b.dataset.key === state.deck) return tools.deckSheet();
          switching = true;
          App.deck.switchTo(b.dataset.key).catch(function (err) {
            U.toast('切换失败：' + err.message);
          }).finally(function () {
            switching = false;
            if (app.classList.contains('is-library')) App.router.render();
          });
          break;
        case 'star': {
          var w = W.get(U.$('.lib-word', b.parentNode).dataset.lemma);
          if (!w) return;
          w.starred = !w.starred;
          w.starredAt = U.now();
          W.put(w);
          if (state.section === 'starred') return render();
          b.setAttribute('aria-label', (w.starred ? '取消收藏 ' : '收藏 ') + w.lemma);
          b.setAttribute('aria-pressed', w.starred);
          U.$('[data-key="starred"] small', side).textContent = W.all().filter(function (item) { return item.starred; }).length;
          break;
        }
        case 'more':
          state.limit += 60;
          refreshRows();
          break;
        case 'sync':
          // 安卓自动合并在弹窗中暂停，直接定位到「我」页的两种同步方式。
          if (App.peers) {
            window.addEventListener('hashchange', function () {
              var panel = U.$('#peerPanel');
              if (panel) panel.parentNode.scrollIntoView({ block: 'start' });
            }, { once: true });
            App.router.go('/me');
            break;
          }
          App.sheet('<div class="peek-head"><h3>局域网同步</h3><button class="close" data-act="close">✕</button></div>' +
            '<div class="sync-panel"></div>', function (root) { App.sync.mount(U.$('.sync-panel', root)); });
          break;
        case 'add': {
          var input = U.$('#searchInput');
          input.focus();
          input.select();
          U.toast('输入单词，回车查询并加入当前词库');
          break;
        }
      }
    });
    render.refreshRows = refreshRows;
    return render;
  };
})(window.App);
