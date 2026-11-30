/* 词匣 · 词形：不规则变化表、词形生成、文章匹配 */
(function (global) {
  'use strict';

  var App = global.App;

  /* 不规则动词：原形, 过去式, 过去分词 */
  var IRREGULAR = {
    arise: ['arose', 'arisen'], awake: ['awoke', 'awoken'], be: ['was', 'been'], bear: ['bore', 'borne'],
    beat: ['beat', 'beaten'], become: ['became', 'become'], begin: ['began', 'begun'], bend: ['bent', 'bent'],
    bet: ['bet', 'bet'], bind: ['bound', 'bound'], bite: ['bit', 'bitten'], bleed: ['bled', 'bled'],
    blow: ['blew', 'blown'], break: ['broke', 'broken'], breed: ['bred', 'bred'], bring: ['brought', 'brought'],
    broadcast: ['broadcast', 'broadcast'], build: ['built', 'built'], burn: ['burnt', 'burnt'], burst: ['burst', 'burst'],
    buy: ['bought', 'bought'], catch: ['caught', 'caught'], choose: ['chose', 'chosen'], cling: ['clung', 'clung'],
    come: ['came', 'come'], cost: ['cost', 'cost'], creep: ['crept', 'crept'], cut: ['cut', 'cut'],
    deal: ['dealt', 'dealt'], dig: ['dug', 'dug'], do: ['did', 'done'], draw: ['drew', 'drawn'],
    dream: ['dreamt', 'dreamt'], drink: ['drank', 'drunk'], drive: ['drove', 'driven'], eat: ['ate', 'eaten'],
    fall: ['fell', 'fallen'], feed: ['fed', 'fed'], feel: ['felt', 'felt'], fight: ['fought', 'fought'],
    find: ['found', 'found'], flee: ['fled', 'fled'], fly: ['flew', 'flown'], forbid: ['forbade', 'forbidden'],
    forget: ['forgot', 'forgotten'], forgive: ['forgave', 'forgiven'], freeze: ['froze', 'frozen'], get: ['got', 'got'],
    give: ['gave', 'given'], go: ['went', 'gone'], grow: ['grew', 'grown'], hang: ['hung', 'hung'],
    have: ['had', 'had'], hear: ['heard', 'heard'], hide: ['hid', 'hidden'], hit: ['hit', 'hit'],
    hold: ['held', 'held'], hurt: ['hurt', 'hurt'], keep: ['kept', 'kept'], kneel: ['knelt', 'knelt'],
    know: ['knew', 'known'], lay: ['laid', 'laid'], lead: ['led', 'led'], lean: ['leant', 'leant'],
    leap: ['leapt', 'leapt'], learn: ['learnt', 'learnt'], leave: ['left', 'left'], lend: ['lent', 'lent'],
    let: ['let', 'let'], lie: ['lay', 'lain'], light: ['lit', 'lit'], lose: ['lost', 'lost'],
    make: ['made', 'made'], mean: ['meant', 'meant'], meet: ['met', 'met'], mistake: ['mistook', 'mistaken'],
    overcome: ['overcame', 'overcome'], pay: ['paid', 'paid'], prove: ['proved', 'proven'], put: ['put', 'put'],
    quit: ['quit', 'quit'], read: ['read', 'read'], ride: ['rode', 'ridden'], ring: ['rang', 'rung'],
    rise: ['rose', 'risen'], run: ['ran', 'run'], say: ['said', 'said'], see: ['saw', 'seen'],
    seek: ['sought', 'sought'], sell: ['sold', 'sold'], send: ['sent', 'sent'], set: ['set', 'set'],
    shake: ['shook', 'shaken'], shed: ['shed', 'shed'], shine: ['shone', 'shone'], shoot: ['shot', 'shot'],
    show: ['showed', 'shown'], shrink: ['shrank', 'shrunk'], shut: ['shut', 'shut'], sing: ['sang', 'sung'],
    sink: ['sank', 'sunk'], sit: ['sat', 'sat'], sleep: ['slept', 'slept'], slide: ['slid', 'slid'],
    speak: ['spoke', 'spoken'], speed: ['sped', 'sped'], spend: ['spent', 'spent'], spin: ['spun', 'spun'],
    spit: ['spat', 'spat'], split: ['split', 'split'], spread: ['spread', 'spread'], spring: ['sprang', 'sprung'],
    stand: ['stood', 'stood'], steal: ['stole', 'stolen'], stick: ['stuck', 'stuck'], sting: ['stung', 'stung'],
    stink: ['stank', 'stunk'], strike: ['struck', 'struck'], strive: ['strove', 'striven'], swear: ['swore', 'sworn'],
    sweep: ['swept', 'swept'], swell: ['swelled', 'swollen'], swim: ['swam', 'swum'], swing: ['swung', 'swung'],
    take: ['took', 'taken'], teach: ['taught', 'taught'], tear: ['tore', 'torn'], tell: ['told', 'told'],
    think: ['thought', 'thought'], throw: ['threw', 'thrown'], understand: ['understood', 'understood'],
    undertake: ['undertook', 'undertaken'], wake: ['woke', 'woken'], wear: ['wore', 'worn'], weep: ['wept', 'wept'],
    win: ['won', 'won'], wind: ['wound', 'wound'], withdraw: ['withdrew', 'withdrawn'], write: ['wrote', 'written'],
  };

  /* 不规则复数 */
  var IRREGULAR_PLURAL = {
    child: 'children', man: 'men', woman: 'women', foot: 'feet', tooth: 'teeth', goose: 'geese',
    mouse: 'mice', ox: 'oxen', person: 'people', criterion: 'criteria', phenomenon: 'phenomena',
    analysis: 'analyses', basis: 'bases', crisis: 'crises', thesis: 'theses', hypothesis: 'hypotheses',
    datum: 'data', medium: 'media', curriculum: 'curricula', index: 'indices', appendix: 'appendices',
    sheep: 'sheep', deer: 'deer', fish: 'fish', series: 'series', species: 'species', aircraft: 'aircraft',
  };

  function isVowel(c) { return c && 'aeiou'.indexOf(c) >= 0; }

  var IRREG_TOKENS = {};
  Object.keys(IRREGULAR).forEach(function (base) {
    var p = IRREGULAR[base];
    [p[0], p[1]].forEach(function (f) {
      (IRREG_TOKENS[f] = IRREG_TOKENS[f] || []).push(base);
    });
  });

  var morph = App.morph = {
    /* 递归回溯到可能的基础词干——仅用于不规则表 */
    generate: function (word) {
      var w = String(word || '').toLowerCase();
      var out = {};
      if (!w) return out;
      var add = function (f) { if (f && f !== w) out[f] = 1; };
      var endsConsonantY = /[^aeiou]y$/.test(w);

      /* 动词 */
      if (IRREGULAR[w]) { add(IRREGULAR[w][0]); add(IRREGULAR[w][1]); add(w + 'ing'); }
      if (!endsConsonantY) add(w + 's');
      add(w + 'ing');
      if (!endsConsonantY) add(w + 'ed');
      if (/e$/.test(w)) { add(w + 'd'); add(w.slice(0, -1) + 'ing'); }
      if (endsConsonantY) { add(w.slice(0, -1) + 'ies'); add(w.slice(0, -1) + 'ied'); }
      if (/(s|x|z|ch|sh|o)$/.test(w)) add(w + 'es');
      /* 双写结尾：只对短词或常见重读词干双写 */
      if (/[^aeiou][aeiou][bdgklmnprt]$/.test(w)) {
        var doubleOk = w.length <= 4 || /(begin|permit|admit|forget|prefer|occur|regret|control|commit|submit|transmit|upset|refer|transfer|equip|omit)$/.test(w);
        if (doubleOk) { add(w + w.slice(-1) + 'ed'); add(w + w.slice(-1) + 'ing'); }
      }
      /* 名词复数 */
      if (IRREGULAR_PLURAL[w]) add(IRREGULAR_PLURAL[w]);
      /* 形容词比较级 */
      if (w.length <= 8) { add(w + 'er'); add(w + 'est'); }
      return out;
    },

    /* 来自有道查词结果的词形表 */
    formsFromRecord: function (rec) {
      var set = {};
      if (!rec) return set;
      var base = String(rec.lemma || '').toLowerCase();
      set[base] = 1;
      (rec.forms || []).forEach(function (f) {
        if (f && f.form) set[String(f.form).toLowerCase()] = 1;
      });
      var gen = morph.generate(base);
      Object.keys(gen).forEach(function (k) { set[k] = 1; });
      return set;
    },

    /* 全库索引：form -> [lemma...] */
    buildIndex: function (words) {
      var index = {};
      words.forEach(function (w) {
        var forms = morph.formsFromRecord(w);
        Object.keys(forms).forEach(function (f) {
          if (!index[f]) index[f] = [];
          if (index[f].indexOf(w.lemma) < 0) index[f].push(w.lemma);
        });
      });
      Object.keys(IRREG_TOKENS).forEach(function (f) {
        IRREG_TOKENS[f].forEach(function (base) {
          var rec = words.find(function (x) { return x.lemma.toLowerCase() === base; });
          if (!rec) return;
          if (!index[f]) index[f] = [];
          if (index[f].indexOf(rec.lemma) < 0) index[f].push(rec.lemma);
        });
      });
      return index;
    },

    /* 派生词：把 -ity/-ness/-ment/-tion 等后缀剥掉后的词干对照表 */
    derivedIndex: function (words) {
      var map = {};
      words.forEach(function (w) {
        var lemma = String(w.lemma || '').toLowerCase();
        if (lemma.length < 4) return;
        stemsOf(lemma).forEach(function (st) {
          if (!map[st]) map[st] = [];
          if (map[st].indexOf(w.lemma) < 0) map[st].push(w.lemma);
        });
      });
      return map;
    },

    /* 文本里出现「同一词干的派生形式」时，找它属于哪个库内词 */
    derive: function (token, dIndex) {
      if (!dIndex) return null;
      var t = String(token || '').toLowerCase();
      if (t.length < 5) return null;
      var stems = stemsOf(t);
      for (var i = 0; i < stems.length; i++) {
        var hit = dIndex[stems[i]];
        if (hit && hit.length) {
          var self = hit.filter(function (l) { return l.toLowerCase() === t; });
          if (self.length) return null;
          return hit[0];
        }
      }
      return null;
    },

    /* 扫描文本，返回带词库匹配的 token 列表 */
    analyze: function (text, index, dIndex) {
      var tokens = [];
      var re = /[A-Za-z][A-Za-z'’-]*/g;
      var m;
      while ((m = re.exec(text))) {
        var raw = m[0];
        var low = raw.toLowerCase().replace(/['’-]+$/, '');
        var lemmas = index[low] || null;
        var derived = null;
        if (!lemmas && dIndex) {
          var src = App.morph.derive(low, dIndex);
          if (src) derived = src;
        }
        tokens.push({ raw: raw, low: low, start: m.index, end: m.index + raw.length, lemmas: lemmas, derived: derived });
      }
      return tokens;
    },
  };

  /* 派生后缀表：长后缀优先，词干至少 4 个字母 */
  var DERIV = ['ations', 'ation', 'itions', 'ition', 'sions', 'sion', 'ities', 'ity', 'ments', 'ment',
    'ances', 'ance', 'ences', 'ence', 'nesses', 'ness', 'ables', 'able', 'ibles', 'ible', 'ives', 'ive',
    'ical', 'ism', 'ist', 'ship', 'hood', 'dom', 'ous', 'ful', 'less', 'ing', 'ers', 'er', 'ors', 'or',
    'ize', 'ise', 'ify', 'ate', 'ent', 'ant', 'ies', 'ied', 'al', 'ly', 'y'];

  function stemsOf(word) {
    var out = [word];
    DERIV.forEach(function (suf) {
      if (word.length >= suf.length + 4 && word.slice(-suf.length) === suf) {
        var st = word.slice(0, -suf.length);
        if (out.indexOf(st) < 0) out.push(st);
      }
    });
    return out;
  }
})(window);
