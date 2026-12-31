import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/js/light.js', import.meta.url), 'utf8');

// 每次启动使用独立文档和可手动推进的动画时钟，不访问实际词库。
function fixture(random, wide, reduced = false, touch = false) {
  const nodes = {};
  function element() {
    const el = new EventTarget();
    el.style = { setProperty(k, v) { this[k] = v; } };
    el.setAttribute = (k, v) => { el[k] = v; };
    el.appendChild = child => {
      nodes[child.className] = child;
      child.parentNode = el;
    };
    el.remove = () => { delete nodes[el.className]; };
    el.getBoundingClientRect = () => ({ left: 20, top: 100, right: 320, width: 300, height: 44 });
    return el;
  }
  const hosts = { '#librarySide': element(), '.topbar': element(), '#searchForm': element() };
  const document = Object.assign(new EventTarget(), {
    body: element(), createElement: element, querySelector: k => hosts[k]
  });
  let frame;
  const motion = { matches: reduced };
  const window = Object.assign(new EventTarget(), {
    App: {}, CSS: { supports: () => true },
    innerWidth: wide ? 1440 : 390, innerHeight: 850,
    getComputedStyle: () => ({ borderRadius: '16px' }),
    matchMedia: query => query.includes('reduced-motion') ? motion : { matches: query === '(pointer: coarse)' ? touch : wide },
    requestAnimationFrame: cb => { frame = cb; }, cancelAnimationFrame: () => { frame = null; }
  });
  let draws = 0;
  const math = Object.create(Math);
  math.random = () => { draws++; return random; };
  runInNewContext(source, { window, document, Math: math });
  return {
    start: window.App.light.start, window, document, motion, nodes, hosts,
    tick: time => frame(time), pending: () => Boolean(frame), draws: () => draws
  };
}

test('每份文档只随机一次，两种动效均在 1.3 秒后释放，重复调用不重播', () => {
  for (const [random, version] of [[.4999, 'sweep'], [.5, 'pivot']]) {
    for (const wide of [true, false]) {
      const f = fixture(random, wide);
      assert.equal(f.draws(), 0);
      f.start();
      f.start();
      assert.equal(f.nodes['cx-boot-light']['data-light'], version);
      f.tick(100);
      const beam = f.nodes['cx-light-beam'].style;
      const band = beam.backgroundImage;
      f.tick(750);
      if (version === 'pivot') assert.equal(beam.transform, 'rotate(' + Math.PI / 4 + 'rad)');
      else assert.match(beam.transform, /rotate\(.+\) translateY\(.+px\)/);
      assert.equal(beam.backgroundImage, band);
      f.tick(1399);
      assert.ok(f.nodes['cx-boot-light']);
      f.tick(1400);
      f.start();
      assert.equal(f.nodes['cx-boot-light'], undefined);
      assert.equal(f.pending(), false);
      assert.equal(f.draws(), 1);
    }
  }
});

test('平板横竖屏只淡入首帧，原来两版的光带和 1300 毫秒运动均不变', () => {
  for (const wide of [false, true]) {
    for (const random of [.2, .8]) {
      const desktop = fixture(random, wide);
      const tablet = fixture(random, wide, false, true);
      for (const f of [tablet, desktop]) {
        f.window.innerWidth = wide ? 1194 : 834;
        f.window.innerHeight = wide ? 834 : 1194;
        f.start();
        f.tick(0);
      }
      const beam = f => f.nodes['cx-light-beam'].style;
      const first = beam(tablet).transform;
      const root = tablet.nodes['cx-boot-light'];
      assert.equal(root.style['--cx-entry'], 0);
      tablet.tick(100);
      assert.equal(root.style['--cx-entry'], .5);
      assert.equal(beam(tablet).transform, first);
      for (const time of [0, 300, 650, 1100, 1299]) {
        tablet.tick(200 + time);
        desktop.tick(time);
        assert.equal(root.style['--cx-entry'], 1);
        assert.equal(beam(tablet).transform, beam(desktop).transform);
        assert.equal(beam(tablet).opacity, beam(desktop).opacity);
        assert.equal(beam(tablet).backgroundImage, beam(desktop).backgroundImage);
      }
      tablet.tick(1500);
      assert.equal(tablet.pending(), false);
    }
  }
});

test('横放手机不增加等待，安卓平板接入鼠标后仍保留首帧过渡', () => {
  const f = fixture(.5, false, false, true);
  f.window.innerHeight = 393;
  f.window.innerWidth = 852;
  f.start();
  assert.equal(f.nodes['cx-boot-light'].style['--cx-entry'], undefined);
  const tablet = fixture(.2, true);
  tablet.window.App.platform = 'android';
  tablet.start();
  assert.equal(tablet.nodes['cx-boot-light'].style['--cx-entry'], 0);
});

test('减少动态效果或后台首次载入时跳过启动，播放中也能切换为静态', () => {
  for (const reduced of [false, true]) {
    const f = fixture(.5, true, reduced);
    f.document.hidden = !reduced;
    f.start();
    assert.equal(f.pending(), false);
    assert.equal(f.draws(), 0);
  }
  const f = fixture(.5, false);
  f.start();
  f.motion.matches = true;
  f.tick(10);
  assert.equal(f.nodes['cx-boot-light'], undefined);
});

test('旧 WebView 不支持图层混合时保持原界面', () => {
  const f = fixture(.2, false);
  f.window.CSS = {};
  f.start();
  assert.equal(f.draws(), 0);
  assert.equal(f.nodes['cx-boot-light'], undefined);
});

test('交互、切页或视口变化立即撤下启动层，保留用户操作', () => {
  for (const name of ['pointerdown', 'keydown', 'hashchange', 'resize', 'pagehide', 'scroll']) {
    const f = fixture(.1, true);
    f.start();
    if (name === 'resize') {
      f.window.dispatchEvent(new Event('resize'));
      assert.ok(f.nodes['cx-boot-light'], 'WebView 同尺寸的首次 resize 不应提前结束动画');
      f.window.innerWidth -= 1;
    }
    assert.ok(f.window.dispatchEvent(new Event(name, { cancelable: true })));
    assert.equal(f.pending(), false);
    assert.equal(f.nodes['cx-boot-light'], undefined);
  }
});

test('第一下触屏或笔尖按下即可打断过渡并跟手着色，释放或取消后停止跟随', () => {
  for (const pointerType of ['touch', 'pen']) {
    const f = fixture(.8, true, false, true);
    f.start();
    const dispatch = (name, x, pointerId = 1) => f.window.dispatchEvent(Object.assign(
      new Event(name, { cancelable: true }), { pointerType, pointerId, clientX: x, clientY: 80 }
    ));
    for (const release of ['pointerup', 'pointercancel']) {
      assert.ok(dispatch('pointerdown', 60));
      assert.equal(f.pending(), false);
      const glow = f.nodes['cx-touch-light'];
      assert.equal(glow['data-touch'], 'on');
      assert.match(glow.style.transform, /60px,80px/);
      assert.ok(dispatch('pointermove', 240));
      dispatch('pointermove', 300, 2);
      dispatch('pointerup', 300, 2);
      assert.equal(glow['data-touch'], 'on');
      assert.equal(dispatch(release, 240), true);
      assert.equal(glow['data-touch'], 'off');
      dispatch('pointermove', 60);
      assert.match(glow.style.transform, /240px,80px/);
    }
  }
});

test('鼠标点击和减少动态效果下的轻触都不额外着色', () => {
  for (const reduced of [false, true]) {
    const f = fixture(.1, true, reduced);
    f.start();
    f.window.dispatchEvent(Object.assign(new Event('pointerdown'), {
      pointerType: reduced ? 'touch' : 'mouse', pointerId: 1
    }));
    assert.equal(f.nodes['cx-touch-light'], undefined);
  }
});

test('日常跟随范围限于宽屏侧栏或窄屏顶栏，触摸滚动不触发', () => {
  for (const wide of [true, false]) {
    const f = fixture(.1, wide);
    f.start();
    f.tick(0);
    f.tick(1300);
    const host = f.hosts[wide ? '#librarySide' : '.topbar'];
    const other = f.hosts[wide ? '.topbar' : '#librarySide'];
    const move = pointerType => Object.assign(new Event('pointermove'), { pointerType, clientX: 90, clientY: 40 });
    other.dispatchEvent(move('mouse'));
    host.dispatchEvent(move('touch'));
    assert.equal(f.nodes['cx-follow-light'], undefined);
    host.dispatchEvent(move('pen'));
    const glow = f.nodes['cx-follow-light'];
    assert.equal(glow.parentNode, host);
    assert.ok(glow.style.opacity > 0);
    host.dispatchEvent(new Event('pointerleave'));
    assert.equal(glow.style.opacity, 0);
  }
});
