/* 词匣 · 首屏入射光。所有坐标均为当前视口的 CSS 像素。 */
(function (global) {
  'use strict';

  var started = false;
  var duration = 1300;

  // 相对光轴的有符号距离（以光带宽度为单位）及相应的透射色。
  var sweep = [
    [-1.85, 'ffffff'], [-1.54, 'f1f1f4'], [-1.21, 'c7cbd5'], [-.99, 'a0aabe'],
    [-.78, '9aa6b8'], [-.64, 'aab3bf'], [-.54, 'c7c7c9'], [-.50, 'd4cfcd'],
    [-.41, 'e9dbd3'], [-.30, 'f9e8da'], [-.16, 'feefde'], [.04, 'fff0df'],
    [.22, 'ffecda'], [.34, 'ffe7cc'], [.41, 'f9dfc7'], [.46, 'ebcfb5'],
    [.50, 'cbbaa9'], [.56, 'ae9f98'], [.65, '928d90'], [.81, '82838c'],
    [1.06, '858997'], [1.49, 'a9afbb'], [1.96, 'bfc4cc'], [2.34, 'dfe0e4'], [2.78, 'ffffff']
  ];
  var near = [
    [-.84, 'ffffff'], [-.68, 'fffefd'], [-.50, 'fffaf2'], [-.33, 'fff6e9'],
    [-.14, 'fff1df'], [0, 'ffeed6'], [.14, 'ffebce'], [.26, 'fee7c6'],
    [.34, 'f9e2c1'], [.42, 'ecd4b9'], [.50, 'd9c5b2'], [.58, 'c7baaf'],
    [.68, 'b4b0af'], [.80, 'a9acb0'], [1.02, 'a2a9b2'], [1.31, '9da6b3'],
    [1.78, '98a2b1'], [2.33, '96a0b0']
  ];
  var far = [
    [-.84, 'ffffff'], [-.68, 'fffefd'], [-.50, 'fffbf4'], [-.33, 'fff8ec'],
    [-.14, 'fff3df'], [0, 'ffefd5'], [.10, 'feebcf'], [.21, 'f8e5c9'],
    [.31, 'efddc4'], [.41, 'e4d5bf'], [.50, 'd9cdba'], [.60, 'cfc5b9'],
    [.70, 'c3beb8'], [.80, 'b9b9b8'], [.92, 'b2b5b9'], [1.07, 'acb2b9'],
    [1.25, 'a7afb9'], [1.52, 'a3acb9'], [1.92, 'a0aab9'], [2.72, '9fa9b8']
  ];

  function smooth(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  }

  function layer(parent, name) {
    var el = document.createElement('div');
    el.className = name;
    parent.appendChild(el);
    return el;
  }

  function rect(el) {
    var box = el && el.getBoundingClientRect();
    return box && box.width && box.height ? box : null;
  }

  // 高光只落在真实控件的圆角边缘。启动时量一次，逐帧只写样式。
  function reflection(parent, selector, radius) {
    var el = document.querySelector(selector);
    var box = rect(el);
    if (!box) return null;
    var style = layer(parent, 'cx-light-rim').style;
    style.left = box.left + 'px';
    style.top = box.top + 'px';
    style.width = box.width + 'px';
    style.height = box.height + 'px';
    style.borderRadius = global.getComputedStyle(el).borderRadius;
    style.setProperty('--radius', radius + 'px');
    return function (angle, a, offset, band) {
      var c = Math.cos(angle), s = Math.sin(angle);
      var d = (box.top + .5 * box.height) * c - (box.left + .5 * box.width) * s - offset;
      if (band) {
        style.opacity = a * Math.exp(-3.6 * d * d / (band * band));
        return;
      }
      var half = .5 * (box.height * c + box.width * s);
      style.opacity = a * (1 - smooth((Math.abs(d) - half - radius * .05) / (radius * 1.64)));
      style.setProperty('--phi', (Math.PI + angle) + 'rad');
      style.setProperty('--center', (half - d) + 'px');
      style.boxShadow = (.10 * radius * c) + 'px ' + (.10 * radius * s + 1) + 'px ' +
        (.16 * radius) + 'px ' + (-.05 * radius) + 'px rgba(94,53,26,.21)';
    };
  }

  function setup(root, wide, pivot) {
    var w = global.innerWidth, h = global.innerHeight;
    var band = Math.min(w * (wide ? 486 / 1585 : 592 / 852), h * .58);
    var half = Math.max(w, h, pivot ? 0 : band * 2.8) + 2;
    var side = wide && rect(document.querySelector('#librarySide'));
    var search = rect(document.querySelector('#searchForm'));
    var shade = layer(root, 'cx-light-shade');
    var beam = layer(shade, 'cx-light-beam');
    var gloss = layer(root, 'cx-light-gloss');
    var rim = reflection(gloss, wide ? '#librarySide .side-item.active' : '#searchForm', w * (wide ? .06 : .116));
    var tray = pivot && reflection(gloss, wide ? '#searchForm' : '.tabbar', w * (wide ? .054 : .137));
    var source = pivot && layer(gloss, 'cx-light-source');
    var prism = (wide ? side : search) && layer(shade, 'cx-light-prism');
    var edge = side && layer(gloss, 'cx-light-edge');

    function gradient(stops) {
      return 'linear-gradient(to bottom,' + stops.map(function (stop) {
        return '#' + stop[1] + ' ' + (half + stop[0] * band) + 'px';
      }).join(',') + ')';
    }

    // 将光带画在自己的坐标系中，整块旋转，投影变化时垂直于光轴的宽度不变。
    beam.style.width = (Math.sqrt(w * w + h * h) + 2) + 'px';
    beam.style.height = (2 * half) + 'px';
    beam.style.backgroundImage = gradient(pivot ? near : sweep);
    if (pivot) {
      beam.style.top = -half + 'px';
      layer(beam, 'cx-light-far').style.backgroundImage = gradient(far);
    }

    function refract(x, y, power, shine) {
      if (!prism) return;
      var transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)';
      prism.style.transform = transform;
      prism.style.opacity = power;
      if (edge) {
        edge.style.transform = transform;
        edge.style.opacity = shine;
      }
    }

    // 第三版：光轴经过屏幕中线的点向下移动，角度随行程增大。
    function move(t) {
      var p = .70 * t + .30 * smooth(t);
      var slope = wide ? .285 + .555 * p * (2 - p) : .53 + 1.30 * p * (2 - p);
      var angle = Math.atan(slope), c = Math.cos(angle);
      var center = h * (wide ? -.29 + 1.99 * p : -.16 + 1.59 * p);
      var a = (.58 + .42 * smooth(t / .34)) * (1 - smooth((t - .40) / .60));
      beam.style.transform = 'translate(-50%,-50%) rotate(' + angle + 'rad) translateY(' +
        ((center - .5 * h) * c) + 'px)';
      beam.style.opacity = a;
      if (rim) rim(angle, a, (center - .5 * w * slope) * c, band);
      if (prism) {
        var x = wide ? side.right : search.right - .07 * search.width;
        refract(x, center + (x - .5 * w) * slope - .5 * band / c, a * (wide ? .86 : .50), a);
      }
    }

    // 第六版：左上角为唯一转轴，远端边缘更柔和，反射点随光轴与控件的交点移动。
    function rotate(t) {
      var u = 2 * t - 1;
      var angle = (.5 + u * (.65 - u * u * (.05 + .10 * u * u))) * Math.PI / 2;
      var a = (1 - .135 * smooth(t)) * (1 - smooth((t - .58) / .42));
      beam.style.transform = 'rotate(' + angle + 'rad)';
      beam.style.opacity = a;
      source.style.opacity = .68 * a;
      if (rim) rim(angle, a, 0);
      if (tray) tray(angle, a * (wide ? .72 : .85), 0);
      if (side) {
        var y = Math.min(1.14 * h, side.right * Math.tan(angle));
        refract(side.right, y, .52 * a * (1 - smooth((y / h - .12) / .53)),
          .91 * a * (1 - smooth((y / h - .18) / .84)));
      } else if (prism) {
        var x = Math.min(1.26 * w, search.top / Math.max(.0001, Math.tan(angle)));
        refract(x, search.top, .47 * a * smooth((x / w - .27) / .54) * (1 - smooth((x / w - .90) / .32)));
      }
    }
    return pivot ? rotate : move;
  }

  // 笔尖和手指按下时就有反馈。只读主触点，不捕获指针，也不接管原生滚动。
  function touchLight(reduced) {
    var glow, active = null;
    var passive = { capture: true, passive: true };
    function move(e) {
      if (active === null || e.pointerId !== active) return;
      glow.style.transform = 'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0) translate(-50%,-50%)';
    }
    function down(e) {
      if (reduced.matches || e.isPrimary === false || (e.pointerType !== 'touch' && e.pointerType !== 'pen')) return;
      if (!glow) {
        glow = layer(document.body, 'cx-touch-light');
        glow.setAttribute('aria-hidden', 'true');
      }
      active = e.pointerId;
      move(e);
      glow.setAttribute('data-touch', 'on');
    }
    function release(e) {
      if (active === null || (e.pointerId !== undefined && active !== e.pointerId)) return;
      active = null;
      glow.setAttribute('data-touch', 'off');
    }
    global.addEventListener('pointerdown', down, passive);
    global.addEventListener('pointermove', move, passive);
    global.addEventListener('pointerup', release, passive);
    global.addEventListener('pointercancel', release, passive);
    global.addEventListener('blur', release);
    global.addEventListener('pagehide', release);
    document.addEventListener('visibilitychange', release);
  }

  // 鼠标和悬空的笔只在日常留光区内跟随。
  function follow(host, desktop, wide, reduced) {
    if (!host) return;
    var glow, visible = false;
    function hide() {
      visible = false;
      if (glow) glow.style.opacity = 0;
    }
    host.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse') hide();
    });
    host.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || (e.pointerType === 'pen' && e.buttons) ||
          reduced.matches || desktop !== wide.matches) return hide();
      if (!glow || glow.parentNode !== host) {
        glow = layer(host, 'cx-follow-light');
        glow.setAttribute('aria-hidden', 'true');
      }
      if (!desktop && !visible) {
        var search = rect(document.querySelector('#searchForm'));
        glow.style.height = Math.max(0, search ? search.top - host.getBoundingClientRect().top : 0) + 'px';
      }
      visible = true;
      var x = e.clientX / global.innerWidth, y = e.clientY / global.innerHeight;
      glow.style.setProperty('--x', (50 + 42 * x) + '%');
      glow.style.setProperty('--y', (6 + 70 * y) + '%');
      glow.style.setProperty('--u', (40 - 31 * x) + '%');
      glow.style.opacity = .24;
    });
    host.addEventListener('pointerleave', hide);
    host.addEventListener('pointercancel', hide);
    global.addEventListener('resize', hide);
    global.addEventListener('hashchange', hide);
  }

  function start() {
    if (started) return;
    started = true;
    if (!global.matchMedia || !global.requestAnimationFrame || !global.cancelAnimationFrame ||
        !global.CSS || !global.CSS.supports || !global.CSS.supports('mix-blend-mode', 'multiply')) return;
    var reduced = global.matchMedia('(prefers-reduced-motion: reduce)');
    var wide = global.matchMedia('(min-width: 960px)');
    // 在启动打断事件之前注册，让第一次轻点也能着色。
    touchLight(reduced);
    function ready() {
      follow(document.querySelector('#librarySide'), true, wide, reduced);
      follow(document.querySelector('.topbar'), false, wide, reduced);
    }
    if (document.hidden || reduced.matches) return ready();

    var pivot = Math.random() >= .5;
    var root = document.createElement('div');
    root.className = 'cx-boot-light';
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-light', pivot ? 'pivot' : 'sweep');
    var render = setup(root, wide.matches, pivot);
    var frame, first;
    var width = global.innerWidth, height = global.innerHeight;
    // 平板横竖屏都先淡入静止的第一帧，手机横放、鼠标桌面端不增加等待。
    var tablet = Math.min(width, height) >= 600 &&
      (global.App.platform === 'android' || global.matchMedia('(pointer: coarse)').matches);
    var lead = tablet ? 200 : 0;
    var events = ['resize', 'pagehide', 'hashchange', 'pointerdown', 'keydown', 'scroll'];

    function finish(event) {
      // WebView 应用 viewport 后可能补发一次尺寸完全相同的 resize。
      if (event && event.type === 'resize' && global.innerWidth === width && global.innerHeight === height) return;
      global.cancelAnimationFrame(frame);
      events.forEach(function (name) { global.removeEventListener(name, finish, true); });
      document.removeEventListener('visibilitychange', finish);
      root.remove();
      ready();
    }
    function tick(now) {
      if (first === undefined) first = now + lead;
      var elapsed = now - first;
      if (elapsed >= duration || reduced.matches) return finish();
      if (lead) {
        root.style.setProperty('--cx-entry', smooth(1 + elapsed / lead));
        if (elapsed >= 0) lead = 0;
      }
      if (elapsed >= 0) render(elapsed / duration);
      frame = global.requestAnimationFrame(tick);
    }

    render(0);
    if (lead) root.style.setProperty('--cx-entry', 0);
    document.body.appendChild(root);
    events.forEach(function (name) { global.addEventListener(name, finish, true); });
    document.addEventListener('visibilitychange', finish);
    frame = global.requestAnimationFrame(tick);
  }

  global.App.light = { start: start };
})(window);
