/* 词匣 · 设备配对与词库同步界面 */
(function (global) {
  'use strict';
  var App = global.App, S = App.sync, U = App.util, esc = U.esc;
  var modes = { merge: '合并词库', push: '手机 → 电脑', pull: '电脑 → 手机' };
  var codeInput = '<input class="field pair-input" aria-label="六位配对码" inputmode="numeric" autocomplete="one-time-code" ' +
    'maxlength="6" pattern="[0-9]{6}" placeholder="6 位配对码" required>';
  function action(id, label, style) {
    return '<button type="button" data-sync="' + id + '" class="btn ' + (style || 'small') + '">' + label + '</button>';
  }
  function note(text) { return '<p class="sync-note">' + esc(text) + '</p>'; }
  function last(item) {
    return item ? '上次同步 · ' + (item.name ? item.name + ' · ' : '') + new Date(item.at).toLocaleString('zh-CN', { hour12: false }) +
      ' · ' + modes[item.mode] + ' · ' + item.words + ' 词' : '尚未同步';
  }
  function report(root, err) {
    var box = root.querySelector('[role="status"]');
    if (box) {
      box.classList.add('sync-error');
      box.textContent = err.message || String(err);
    } else U.toast(err.message || String(err));
  }

  // 未授权时不启动词库、初始化示例词或保存空数据。
  S.showLogin = function (error) {
    if (document.getElementById('pairGate')) return;
    App.closeSheet();
    var box = document.getElementById('app');
    box.innerHTML = '<section id="pairGate" class="sect sync-panel"><b class="brand">词匣</b>' +
      (error ? note(error) : '<h1>连接这台电脑</h1>' + note('在电脑本机打开「我 → 局域网同步」，点击「配对新设备」。') +
        '<form class="pair-row">' + codeInput + '<button class="btn primary">配对</button></form>') +
      '<p role="status"></p>' + action('reload', '重新加载', 'small ghost') + '</section>';
    box.querySelector('[data-sync="reload"]').onclick = function () { location.reload(); };
    if (error) return;
    var form = box.querySelector('form');
    form.onsubmit = async function (e) {
      e.preventDefault();
      form.querySelector('button').disabled = true;
      try {
        var pc = await S.info('');
        await S.request('', 'pair', { serverId: pc.id, kind: 'browser', name: '局域网浏览器', code: form.querySelector('input').value });
        location.reload();
      } catch (err) {
        report(box, err);
        form.querySelector('button').disabled = false;
      }
    };
  };

  // 电脑只轮询轻量记录，手机同步后才需要重新载入词库。
  S.watch = async function watch() {
    if (App.store.frozen) return;
    if (!document.hidden) {
      try {
        var log = await S.request('', 'sync/last');
        var item = log.items[0];
        var label = U.$('#syncLast');
        if (label) label.textContent = last(item);
        if (item && item.rev > App.store.baseRev && !U.$('.sheet-overlay') &&
            !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
          await App.store.refresh();
        }
      } catch (e) { /* 暂时断网，稍后重试 */ }
    }
    setTimeout(watch, 4000);
  };

  async function desktop(root) {
    var pc = await S.info('');
    if (!pc.admin) {
      root.innerHTML = '<b>' + esc(pc.name) + '</b>' + note('已配对。此浏览器直接使用电脑上的词库，修改会保存到电脑。');
      return;
    }
    var lan = await S.request('', 'lan');
    var addresses = lan.addresses.map(function (a) { return a.address + ':' + lan.port; });
    root.innerHTML = '<div class="sync-line"><strong>' + esc(pc.name) + '</strong>' +
      action('code', '配对新设备', 'primary small') + '</div>' +
      note(addresses.length ? '手动地址  ' + addresses.join('  ·  ') : '尚未连接局域网') +
      '<div class="sync-code" hidden></div><div class="sync-devices"></div>' +
      '<p class="sync-note" id="syncLast"></p><p role="status"></p>';
    var display = root.querySelector('.sync-code'), devices = root.querySelector('.sync-devices');
    var code = null;
    async function refresh() {
      var result = await S.request('', 'pair/devices');
      if (!result.active || !code || code.expires <= Date.now()) {
        display.hidden = true;
        display.textContent = '';
        code = null;
      } else {
        display.hidden = false;
        display.innerHTML = '<b>' + esc(code.code) + '</b>' +
          note('在新设备上输入此码 · 剩余 ' + Math.ceil((code.expires - Date.now()) / 1000) + ' 秒') +
          note('仅限可信局域网，配对后对方可读写词库。');
      }
      devices.innerHTML = result.devices.map(function (d) {
        return '<div class="sync-line"><span>' + esc(d.name) + '</span>' +
          action('remove-' + esc(d.id), '解除配对', 'small ghost') + '</div>';
      }).join('');
    }
    root.onclick = async function (e) {
      var b = e.target.closest('[data-sync]');
      if (!b || b.disabled) return;
      b.disabled = true;
      try {
        var act = b.dataset.sync;
        if (act === 'code') code = await S.request('', 'pair/code', {});
        else if (act.indexOf('remove-') === 0 && await App.confirm('解除配对后，这台设备需要重新输入配对码。', '解除配对', true)) {
          await S.request('', 'pair/remove', { id: act.slice(7) });
        }
        await refresh();
      } catch (err) { report(root, err); }
      finally { b.disabled = false; }
    };
    await refresh();
    var log = await S.request('', 'sync/last');
    root.querySelector('#syncLast').textContent = last(log.items[0]);
    async function tick() {
      if (!root.isConnected) return;
      if (!document.hidden) {
        try { await refresh(); } catch (err) { report(root, err); }
      }
      setTimeout(tick, code ? 1000 : 5000);
    }
    setTimeout(tick, 1000);
  }

  function confirmTransfer(mode, plan, peer) {
    var merge = mode === 'merge';
    var target = mode === 'pull' ? '这台手机' : peer.name;
    U.$('#toast').classList.remove('show');
    function row(label, s) {
      return '<div class="sync-summary"><b>' + esc(label) + '</b><span>' + s.decks + ' 库 · ' + s.words +
        ' 词 · ' + s.passages + ' 篇短文</span>' + note(s.reviews + ' 条复习记录 · ' + s.lookups + ' 条查词记录') + '</div>';
    }
    return new Promise(function (resolve) {
      App.sheet('<div class="sync-panel"><h3>' + (merge ? '检测到词库替换记录' : '确认覆盖' + esc(target) + '？') + '</h3>' +
        row('手机', plan.phone) + row(peer.name, plan.pc) +
        '<div class="warn-box">' + (merge ? '合并将保留双方词条，可能重新加入以前移除的词。如需只保留一端，请取消后选择单向覆盖。' :
          '将替换' + esc(target) + '上的全部词库、短文和学习记录。按词库和单词对比，新增 ' + plan.added +
          ' 词，移除 ' + plan.removed + ' 词，同名词条的内容和进度也会被替换。' +
          (mode === 'push' ? '电脑会先自动备份。' : '')) + '</div>' +
        '<div class="btn-row sync-decide">' + action('cancel', '取消', 'ghost') +
        action('confirm', merge ? '仍然合并' : '确认覆盖', merge ? 'primary' : 'danger') + '</div></div>', function (overlay) {
        overlay.querySelector('[data-sync="cancel"]').onclick = App.closeSheet;
        overlay.querySelector('[data-sync="confirm"]').onclick = function () { resolve(true); App.closeSheet(); };
      }, function () { resolve(false); });
    });
  }

  function setup(root, saved) {
    var previous = saved[0];
    root.innerHTML = '<div class="sync-line"><b>连接电脑</b>' + action('discover', '重新查找', 'small ghost') + '</div>' +
      note('两端连接同一局域网，在电脑的「我」页点击「配对新设备」。') +
      '<div class="sync-devices" id="computers"></div>' +
      '<form><label class="sync-note" for="setSync">电脑地址</label><input class="field" id="setSync" type="text" inputmode="url" ' +
      'placeholder="输入 IP 或选择上方电脑" value="' + esc(previous ? previous.base : App.store.data.settings.syncUrl) + '">' +
      '<div class="pair-row">' + codeInput + '<button class="btn primary">配对</button></div></form>' +
      '<p role="status"></p>' + (previous ? '<div class="btn-row">' + action('move', '验证新地址') + action('back', '返回') + '</div>' : '');
    var address = root.querySelector('#setSync'), found = root.querySelector('#computers');
    var form = root.querySelector('form'), list = [];
    async function discover() {
      var button = root.querySelector('[data-sync="discover"]');
      button.disabled = true;
      found.innerHTML = note('正在查找附近的词匣电脑…');
      try {
        list = await App.net.discover();
        found.innerHTML = list.map(function (item, i) {
          return action('pick-' + i, esc(item.name) + ' · ' + esc(item.base.replace('http://', '')), 'ghost');
        }).join('') || note('未发现电脑，可直接输入电脑显示的地址。');
        if (list.length === 1 && !address.value) address.value = list[0].base;
      } catch (err) { found.innerHTML = note('自动发现不可用，请手动输入电脑地址。'); }
      finally { button.disabled = false; }
    }
    root.onclick = async function (e) {
      var b = e.target.closest('[data-sync]');
      if (!b) return;
      var act = b.dataset.sync;
      if (act === 'discover') return discover();
      if (act === 'back') return phone(root);
      if (act.indexOf('pick-') === 0) {
        address.value = list[Number(act.slice(5))].base;
        root.querySelector('.pair-input').focus();
      }
      if (act === 'move') {
        try {
          await S.verify(previous, S.address(address.value));
          phone(root);
        } catch (err) { report(root, err); }
      }
    };
    form.onsubmit = async function (e) {
      e.preventDefault();
      form.querySelector('button').disabled = true;
      try {
        await S.pair(address.value, form.querySelector('.pair-input').value);
        U.toast('配对成功');
        phone(root);
      } catch (err) { report(root, err); }
      finally { form.querySelector('button').disabled = false; }
    };
    discover();
  }

  async function phone(root) {
    var saved = S.peers(), peer = saved[0];
    if (!peer) return setup(root, saved);
    root.innerHTML = '<div class="sync-line"><b>' + esc(peer.name) + '</b><span class="sync-state">连接中…</span></div>' +
      '<p class="sync-note" id="syncLast">' + esc(last(peer.last)) + '</p>' +
      action('merge', '一键合并词库', 'wide primary') +
      '<details><summary>单向覆盖</summary><div class="sync-directions">' +
      action('pull', '电脑 → 手机') + action('push', '手机 → 电脑') + '</div>' +
      note('覆盖前可以核对两端词数和学习记录，再决定是否继续。') + '</details>' +
      '<p role="status"></p><div class="btn-row">' + action('retry', '重新连接', 'small ghost') +
      action('pair', '配对或改地址', 'small ghost') + '</div>' +
      '<details><summary>已配对的电脑</summary><div class="sync-devices">' +
      saved.map(function (p, i) {
        return '<div class="sync-line">' + (i === 0 ? '<b>' + esc(p.name) + '</b>' : action('use-' + i, esc(p.name))) +
          action('forget-' + i, '忘记', 'small ghost') + '</div>';
      }).join('') + '</div></details>';
    var badge = root.querySelector('.sync-state');
    var status = root.querySelector('[role="status"]');
    function lock(on) {
      root.querySelectorAll('button').forEach(function (b) { b.disabled = on; });
    }
    function online() {
      badge.textContent = '已连接';
      badge.classList.add('online');
    }
    async function check() {
      lock(true);
      try { await S.connect(peer); online(); }
      catch (err) { badge.textContent = '未连接'; report(root, err); }
      finally { lock(false); }
    }
    root.onclick = async function (e) {
      var b = e.target.closest('[data-sync]');
      if (!b || b.disabled || S.busy()) return;
      var act = b.dataset.sync;
      status.classList.remove('sync-error');
      status.textContent = '';
      if (act === 'pair') return setup(root, saved);
      if (act === 'retry') return phone(root);
      lock(true);
      try {
        if (act.indexOf('forget-') === 0) {
          if (!await App.confirm('从手机忘记此电脑？若要撤销访问权限，请同时在电脑上解除配对。', '忘记', true)) return;
          S.forget(saved[Number(act.slice(7))]);
          return phone(root);
        }
        if (act.indexOf('use-') === 0) {
          S.remember(saved[Number(act.slice(4))]);
          return phone(root);
        }
        status.textContent = '正在核对两端词库…';
        var result = await S.run(act, async function (mode, plan, pc) {
          if (!root.isConnected) return false;
          online();
          var yes = await confirmTransfer(mode, plan, pc);
          if (yes) status.textContent = '正在同步…';
          return yes;
        });
        if (!result) { status.textContent = '已取消，词库未更改'; return; }
        U.toast('同步成功 · 共 ' + result.words + ' 词');
        if (App.router.current === '/me') App.pages.me();
        else if (App.router.current === '/lib' || App.router.current === '/') App.pages.lib();
      } catch (err) {
        badge.classList.remove('online');
        badge.textContent = '同步未完成';
        report(root, err);
        status.insertAdjacentHTML('beforeend', action('retry-sync', '重试', 'small ghost'));
        status.querySelector('button').onclick = function (ev) {
          ev.stopPropagation();
          b.click();
        };
      } finally {
        if (root.contains(b)) lock(false);
      }
    };
    await check();
  }

  S.mount = function (root) {
    (App.net.isAndroid() ? phone(root) : desktop(root)).catch(function (e) {
      root.innerHTML = note(e.message || '暂时无法连接') + action('retry', '重试');
      root.onclick = function () { S.mount(root); };
    });
  };
})(window);
