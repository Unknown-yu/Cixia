/* 词匣 · 分组引擎
   把词库里的词自动聚成：形近 / 音近 / 义近义反 / 同根词缀 / 易混辨析 */
(function (global) {
  'use strict';
  var App = global.App;

  /* ---------- 基础工具 ---------- */
  function lev(a, b, max) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var prev = new Array(lb + 1), cur = new Array(lb + 1), i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      var best = i;
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[lb];
  }

  function UF(n) {
    var p = [], r = [];
    for (var i = 0; i < n; i++) { p[i] = i; r[i] = 0; }
    return {
      find: function (x) { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; },
      union: function (a, b) {
        a = this.find(a); b = this.find(b);
        if (a === b) return false;
        if (r[a] < r[b]) { var t = a; a = b; b = t; }
        p[b] = a;
        if (r[a] === r[b]) r[a]++;
        return true;
      },
      groups: function () {
        var m = {}, out = [];
        for (var i = 0; i < n; i++) {
          var k = p[i] === i ? i : this.find(i);
          if (!m[k]) { m[k] = []; out.push(m[k]); }
          m[k].push(i);
        }
        return out;
      },
    };
  }

  function sigsOf(s) {
    var out = [s + '\u0001', s.length + ':' + s];
    for (var i = 0; i < s.length; i++) {
      out.push('d' + (s.slice(0, i) + '§' + s.slice(i + 1)));
      out.push('w' + (s.slice(0, i) + '§' + s.slice(i + 1)));
    }
    return out;
  }

  /* 用「删除/通配签名」建立候选对，再逐个验证编辑距离 */
  function cluster(fields, maxDist, cap) {
    var n = fields.length, uf = UF(n), index = {}, pairs = [];
    for (var i = 0; i < n; i++) {
      var sigs = sigsOf(fields[i]);
      for (var s = 0; s < sigs.length; s++) {
        var k = sigs[s];
        if (index[k] === undefined) { index[k] = i; continue; }
        var j = index[k];
        if (j === i) continue;
        pairs.push([i, j]);
      }
    }
    var seen = {};
    pairs.forEach(function (pr) {
      var a = pr[0], b = pr[1];
      var key = a < b ? a + '-' + b : b + '-' + a;
      if (seen[key]) return;
      seen[key] = 1;
      var d = lev(fields[a], fields[b], maxDist);
      if (d <= maxDist) uf.union(a, b);
    });
    var out = [];
    uf.groups().forEach(function (g) {
      if (g.length < 2) return;
      out.push(g.slice(0, cap));
    });
    return out;
  }

  /* ---------- 音标归一化 ---------- */
  function phonKey(w) {
    var p = (w.phonetic && (w.phonetic.uk || w.phonetic.us)) || '';
    return String(p)
      .replace(/[\/\[\]ˈˌ()\s.\-]/g, '')
      .replace(/ː/g, ':')
      .replace(/ɹ/g, 'r')
      .replace(/ɒ/g, 'ɔ')
      .replace(/ɡ/g, 'g')
      .replace(/ɪ/g, 'i')
      .replace(/ʊ/g, 'u')
      .toLowerCase();
  }

  /* ---------- 中文释义关键词 ---------- */
  var STOP = {};
  ('的 地 得 使 把 被 对 于 与 和 或 等 某 人 物 事 事物 某人 某物 表示 进行 状态 性质 动作 行为 方面 关系 通常 尤指 正式 非正式 引申 比喻 口语 书面 一个 一种 某种 起来 下去 加以 予以 得以 成为 造成 引起 产生 具有 处于').split(' ').forEach(function (s) { STOP[s] = 1; });

  function keywords(w) {
    var out = {};
    (w.senses || []).forEach(function (s) {
      String(s.cn || '').split(/[，,；;、/|（）()\[\]{}·]+/).forEach(function (part) {
        var p = String(part).replace(/[\s.。!？]+/g, '').replace(/^(使|把|对|向|给|进行|表示|用于)/, '').replace(/(的|地|得)$/, '');
        if (p.length >= 2 && p.length <= 8 && !STOP[p] && !/^[a-zA-Z]+$/.test(p)) out[p] = 1;
      });
    });
    return out;
  }

  function firstSenseOf(w) {
    var s = (w.senses || [])[0];
    if (!s) return '';
    return (s.pos ? s.pos + '. ' : '') + (s.cn || s.en || '');
  }

  /* ---------- 主流程 ---------- */
  App.groups = {
    build: function (opts) {
      opts = opts || {};
      var words = (App.words.all() || []).filter(function (w) { return w && w.lemma; });
      var limit = opts.limit || 4000;
      if (words.length > limit) words = words.slice().sort(function (a, b) { return (b.weight || 1) - (a.weight || 1); }).slice(0, limit);

      var byKey = {};
      words.forEach(function (w) { byKey[w.lemma.toLowerCase()] = w; });

      var res = { spell: [], sound: [], sense: [], root: [], confuse: [], total: words.length };

      /* ---- 形近 ---- */
      var dict = words.map(function (w) { return w.lemma.toLowerCase(); });
      cluster(dict, 2, 7).forEach(function (g) {
        if (g.length < 2) return;
        var mem = g.map(function (i) { return words[i]; }).sort(function (a, b) { return a.lemma.length - b.lemma.length || a.lemma.localeCompare(b.lemma); });
        var a = mem[0].lemma, b = mem[mem.length - 1].lemma;
        res.spell.push({
          title: a + ' / ' + b + (mem.length > 2 ? ' 等 ' + mem.length + ' 词' : ''),
          note: '拼写只差 ' + lev(a.toLowerCase(), b.toLowerCase(), 9) + ' 个字母，注意不要混记',
          members: mem,
        });
      });

      /* ---- 音近 ---- */
      var phon = [], phonWords = [];
      words.forEach(function (w) {
        var k = phonKey(w);
        if (k.length >= 3) { phon.push(k); phonWords.push(w); }
      });
      cluster(phon, 2, 6).forEach(function (g) {
        var mem = g.map(function (i) { return phonWords[i]; });
        res.sound.push({
          title: mem.map(function (w) { return w.lemma; }).join(' / '),
          note: '读音相近：' + mem.map(function (w) { return '/' + ((w.phonetic && (w.phonetic.uk || w.phonetic.us)) || '') + '/'; }).join(' '),
          members: mem,
        });
      });

      /* ---- 义近 / 义反 ---- */
      var kwMap = {};
      words.forEach(function (w) {
        var ks = keywords(w);
        Object.keys(ks).forEach(function (k) {
          (kwMap[k] = kwMap[k] || []).push(w);
        });
      });
      var used = {}, wordHits = {}, SENSE_CAP = 48;
      Object.keys(kwMap).map(function (k) { return { k: k, list: kwMap[k] }; })
        .filter(function (p) { return p.list.length >= 2 && p.list.length <= 6; })
        .map(function (p) {
          p.score = p.list.length * 2 + Math.min(p.k.length, 6)
            + p.list.reduce(function (s, w) { return s + Math.min((w.lemma || '').length, 12); }, 0) / p.list.length;
          return p;
        })
        .sort(function (x, y) { return y.score - x.score || x.k.length - y.k.length || x.k.localeCompare(y.k); })
        .forEach(function (p) {
          if (res.sense.length >= SENSE_CAP) return;
          var k = p.k, list = p.list;
          var key = list.map(function (w) { return w.lemma; }).sort().join('|');
          if (used[key]) return;
          var ok = true;
          list.forEach(function (w) { if ((wordHits[w.lemma] || 0) >= 2) ok = false; });
          if (!ok) return;
          used[key] = 1;
          list.forEach(function (w) { wordHits[w.lemma] = (wordHits[w.lemma] || 0) + 1; });
          res.sense.push({ title: '都含「' + k + '」', note: '释义里共享「' + k + '」这一层意思', members: list.slice(0, 6), keyword: k });
        });

      /* 反义对照 */
      var antSeen = {};
      words.forEach(function (w) {
        (w.relations || []).forEach(function (r) {
          if (r.type !== 'ant') return;
          (r.items || []).forEach(function (it) {
            var other = byKey[String(it.w || '').toLowerCase()];
            if (!other) return;
            var key = [w.lemma, other.lemma].sort().join('|');
            if (antSeen[key]) return;
            antSeen[key] = 1;
            res.sense.push({ title: w.lemma + ' ↔ ' + other.lemma, note: '一对反义词，一起记更牢', members: [w, other], antonym: true });
          });
        });
      });

      /* ---- 同根 / 词缀 ---- */
      var preMap = {}, sufMap = {}, rootMap = {};
      words.forEach(function (w) {
        var sp = App.splitWord && App.splitWord(w.lemma);
        if (!sp) return;
        if (sp.prefix) (preMap[sp.prefix.a] = preMap[sp.prefix.a] || []).push(w);
        if (sp.suffix) (sufMap[sp.suffix.a] = sufMap[sp.suffix.a] || []).push(w);
        if (sp.root) (rootMap[sp.root.r] = rootMap[sp.root.r] || []).push(w);
      });
      function pushAffix(map, kind) {
        Object.keys(map).forEach(function (a) {
          var list = map[a];
          if (list.length < 2) return;
          var src = (kind === 'prefix' ? App.morphData.PREFIXES : kind === 'suffix' ? App.morphData.SUFFIXES : App.morphData.ROOTS);
          var info = null;
          src.forEach(function (x) { if (x.a === a || x.r === a) info = x; });
          res.root.push({
            title: (kind === 'prefix' ? '前缀 ' : kind === 'suffix' ? '后缀 ' : '词根 ') + a,
            note: info ? info.m : '',
            explain: info ? ('同缀词例：' + info.ex.join('、')) : '',
            members: list.slice(0, 8),
            affix: a,
            kind: kind,
          });
        });
      }
      pushAffix(preMap, 'prefix');
      pushAffix(sufMap, 'suffix');
      pushAffix(rootMap, 'root');

      /* ---- 易混辨析 ---- */
      words.forEach(function (w) {
        (w.confusables || []).forEach(function (c) {
          if (!c.items || c.items.length < 2) return;
          res.confuse.push({
            title: w.lemma + ' 的易混词',
            note: '',
            items: c.items,
            members: [],
            head: w,
          });
        });
      });

      res.count = res.spell.length + res.sound.length + res.sense.length + res.root.length + res.confuse.length;
      return res;
    },

    /* 单词详情页用：构词解析 */
    split: function (word) {
      if (!App.splitWord) return null;
      var sp = App.splitWord(word);
      if (!sp) return null;
      if (!sp.prefix && !sp.root && !sp.suffix) return null;
      return sp;
    },
  };
})(window);
