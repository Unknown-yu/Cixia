/* 词匣 · 查词：有道 jsonapi 解析 + 补充反义词 */
(function (global) {
  'use strict';

  var App = global.App;
  var U = App.util;

  function arr(x) { return Array.isArray(x) ? x : (x == null ? [] : [x]); }
  function txt(i) { return arr(i).join(''); }

  function withTimeout(p, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms);
      p.then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } },
        function () { if (!done) { done = true; clearTimeout(timer); resolve(null); } });
    });
  }

  /* ---------- 有道 ---------- */
  function parseYoudao(j, query) {
    var out = {
      lemma: query,
      phonetic: { uk: '', us: '' },
      senses: [],
      examples: [],
      forms: [],
      relations: [],
      phrases: [],
      exam: [],
      etymology: '',
      mnemonic: '',
      confusables: [],
      aiNote: '',
    };

    var ec = (j.ec && j.ec.word && j.ec.word[0]) || {};
    var simple = (j.simple && j.simple.word && j.simple.word[0]) || {};
    out.phonetic.uk = ec.ukphone || simple.ukphone || '';
    out.phonetic.us = ec.usphone || simple.usphone || '';
    out.exam = arr(j.ec && j.ec.exam_type).map(function (x) { return typeof x === 'string' ? x : (x.zh || x.en || ''); }).filter(Boolean);

    (ec.trs || []).forEach(function (tr) {
      arr(tr.tr).forEach(function (t) {
        var s = txt(t.l && t.l.i);
        if (!s) return;
        var m = s.match(/^([a-z]+\.)\s*([\s\S]*)$/i);
        var pos = m ? m[1] : '';
        var cn = m ? m[2] : s;
        cn.split(/[；;]/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (item) {
          out.senses.push({ pos: pos, cn: item, en: '' });
        });
      });
    });

    /* 例句：expand_ec 带原句与译文，优先取“真题/权威” */
    var groups = (j.expand_ec && j.expand_ec.word) || [];
    groups.forEach(function (g) {
      arr(g.transList).forEach(function (tl) {
        var c = tl.content || {};
        arr(c.sents).forEach(function (s) {
          var en = U.stripTags(s.sentOrig || s.sentSpeech || '');
          if (!en) return;
          out.examples.push({
            en: en,
            cn: s.sentTrans || '',
            pos: c.detailPos || '',
            from: s.source || s.sourceType || '',
          });
        });
      });
    });
    if (!out.examples.length && j.blng_sents_part) {
      arr(j.blng_sents_part['sentence-pair']).forEach(function (s) {
        if (!s.sentence) return;
        out.examples.push({ en: s.sentence, cn: s['sentence-translation'] || '', pos: '', from: '柯林斯' });
      });
    }
    out.examples = out.examples.slice(0, 6);

    /* 词形变化 */
    var formMap = {};
    var wfs = (j.individual && j.individual.anagram && j.individual.anagram.wfs) || [];
    wfs.forEach(function (f) {
      if (!f || !f.value) return;
      if (!formMap[f.value]) formMap[f.value] = [];
      if (f.name) formMap[f.value].push(f.name);
    });
    var indexforms = (j.collins_primary && j.collins_primary.words && j.collins_primary.words.indexforms) || [];
    indexforms.forEach(function (f) {
      if (!f || f.toLowerCase() === String(query).toLowerCase()) return;
      if (/['’]s?$|s'$/.test(f)) return; // 过滤所有格形式
      if (!formMap[f]) formMap[f] = [];
    });
    out.forms = Object.keys(formMap).map(function (f) { return { form: f, labels: formMap[f] }; });

    /* 同义 */
    var synos = (j.syno && j.syno.synos) || [];
    synos.forEach(function (s) {
      var sy = s.syno || {};
      var items = arr(sy.ws).map(function (x) { return { w: x.w, tran: sy.tran || '' }; }).filter(function (x) { return x.w; });
      if (items.length) out.relations.push({ type: 'syn', pos: sy.pos || '', items: items });
    });
    arr(j.individual && j.individual.synonym).forEach(function (s) {
      var items = arr(s.trans).map(function (x) { return { w: x.word, tran: x.tran || '' }; }).filter(function (x) { return x.w; });
      if (items.length) out.relations.push({ type: 'syn', pos: s.pos || '', items: items });
    });

    /* 同根词族 / 派生词 */
    arr(j.rel_word && j.rel_word.rels).forEach(function (r) {
      var rel = r.rel || {};
      var items = arr(rel.words).map(function (x) { return { w: x.word, tran: x.tran || '' }; }).filter(function (x) { return x.w; });
      if (items.length) out.relations.push({ type: 'family', pos: rel.pos || '', items: items });
    });
    arr(j.individual && j.individual.derivative).forEach(function (d) {
      var items = arr(d.trans).map(function (x) { return { w: x.word, tran: x.tran || '' }; }).filter(function (x) { return x.w; });
      if (items.length) out.relations.push({ type: 'family', pos: d.pos || '', items: items });
    });

    /* 易混词辨析 */
    var disc = (j.discriminate && j.discriminate.data) || [];
    if (disc.length) {
      var head = disc[0].headwords || [];
      var usages = disc[0].usages || [];
      if (head.length) {
        out.confusables.push({
          items: usages.map(function (u) { return { w: u.headword, tran: u.usage || '' }; })
            .filter(function (x) { return x.w && x.w.toLowerCase() !== String(query).toLowerCase(); }),
        });
      }
    }

    /* 短语 */
    arr(j.phrs && j.phrs.phrs).forEach(function (p) {
      var phr = (p.phr || {});
      var head = txt(phr.headword && phr.headword.l && phr.headword.l.i);
      var tr = arr(phr.trs).map(function (t) { return txt(t.tr && t.tr.l && t.tr.l.i); }).filter(Boolean).join('；');
      if (head) out.phrases.push({ w: head, tran: tr });
    });

    /* 词源、记忆法、AI 详解 */
    out.etymology = ((j.etym && j.etym.etyms && j.etym.etyms.zh && j.etym.etyms.zh[0] && j.etym.etyms.zh[0].value) || '').trim();
    out.mnemonic = ((j.individual && j.individual.mnemonic && j.individual.mnemonic.method) || '').trim();
    var ai = (j.aiDefinition && j.aiDefinition.words && j.aiDefinition.words[0] && j.aiDefinition.words[0].content) || '';
    out.aiNote = ai ? U.stripTags(ai).slice(0, 800) : '';

    return out;
  }

  /* ---------- dictionaryapi.dev：补反义词 ---------- */
  function parseAntonyms(data) {
    var ants = [];
    var syns = [];
    arr(data).forEach(function (entry) {
      arr(entry.meanings).forEach(function (m) {
        arr(m.definitions).forEach(function (d) {
          arr(d.antonyms).forEach(function (a) { if (ants.indexOf(a) < 0) ants.push(a); });
          arr(d.synonyms).forEach(function (s) { if (syns.indexOf(s) < 0) syns.push(s); });
        });
        arr(m.antonyms).forEach(function (a) { if (ants.indexOf(a) < 0) ants.push(a); });
        arr(m.synonyms).forEach(function (s) { if (syns.indexOf(s) < 0) syns.push(s); });
      });
    });
    return { antonyms: ants.slice(0, 12), synonyms: syns.slice(0, 12) };
  }

  var lookup = App.lookup = {
    async fetch(term) {
      var q = String(term || '').trim().toLowerCase();
      if (!q) throw new Error('请输入单词');
      if (!/^[a-z][a-z'\- ]{0,40}$/i.test(q)) throw new Error('请输入英文单词（词组暂不支持自动查询）');

      var youdaoP = withTimeout(
        App.net.getJSON('https://dict.youdao.com/jsonapi?q=' + encodeURIComponent(q), { referer: 'https://dict.youdao.com/' }),
        9000
      );
      var dictP = withTimeout(
        App.net.getJSON('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(q)),
        6000
      );

      var j = await youdaoP;
      var dict = await dictP;

      if (!j || !(j.ec || j.simple)) {
        if (!dict) throw new Error('没有查到「' + q + '」，请检查拼写或网络');
      }

      var rec = j ? parseYoudao(j, q) : { lemma: q, phonetic: { uk: '', us: '' }, senses: [], examples: [], forms: [], relations: [], phrases: [], exam: [], etymology: '', mnemonic: '', confusables: [], aiNote: '' };

      if (!rec.senses.length && dict) {
        arr(dict).forEach(function (entry) {
          arr(entry.meanings).forEach(function (m) {
            arr(m.definitions).slice(0, 3).forEach(function (d) {
              rec.senses.push({ pos: (m.partOfSpeech || '') + '.', cn: '', en: d.definition || '' });
            });
          });
        });
        if (!rec.phonetic.uk) {
          var ph = arr(dict[0] && dict[0].phonetics).map(function (p) { return p.text; }).filter(Boolean)[0];
          if (ph) rec.phonetic.uk = ph;
        }
      }

      if (dict) {
        var extra = parseAntonyms(dict);
        if (extra.antonyms.length) {
          rec.relations.push({ type: 'ant', pos: '', items: extra.antonyms.map(function (w) { return { w: w, tran: '' }; }) });
        }
      }

      // 去重同义（有道有时重复）
      var seen = {};
      rec.relations = rec.relations.filter(function (r) {
        var key = r.type + '|' + r.pos + '|' + r.items.map(function (i) { return i.w; }).join(',');
        if (seen[key]) return false;
        seen[key] = 1;
        return true;
      });

      return rec;
    },

    /* 查询并入库：已存在则权数 +1 */
    async query(term) {
      var q = String(term || '').trim();
      if (!q) return null;
      var existing = App.words.get(q);

      if (existing) {
        App.words.bump(existing.lemma, 1);
        return { word: existing, isNew: false, fromCache: true };
      }

      var target = App.deckWords();
      var fetched = await lookup.fetch(q);
      if (target !== App.deckWords()) throw new Error('词库已变更，请重新查词');
      var rec = App.normalizeWord(fetched, fetched.lemma);
      rec.source = 'lookup';
      rec.weight = 2;
      rec.lookupCount = 1;
      rec.lastLookupAt = U.now();
      App.words.put(rec);
      if (App.store.data) {
        App.store.data.logs.lookups.unshift({ id: U.uid(), word: rec.lemma, at: U.now(), delta: 1 });
        App.store.data.logs.lookups = App.store.data.logs.lookups.slice(0, 2000);
      }
      App.store.save();
      return { word: rec, isNew: true, fromCache: false };
    },

    /* 静默拉取详情（不改变权数，用于补全相关词） */
    async preview(term) {
      var q = String(term || '').trim();
      var local = App.words.get(q);
      if (local && local.senses && local.senses.length) return { word: local, cached: true };
      var fetched = await lookup.fetch(q);
      return { word: fetched, cached: false };
    },

    /* 在线建议：拼写纠正、前缀补全、中文→英文候选
       返回 [{ entry, explain }]，entry 是词，explain 是中文释义或英文对应词 */
    async suggest(term, num) {
      var q = String(term || '').trim();
      if (!q) return [];
      var url = 'https://dict.youdao.com/suggest?q=' + encodeURIComponent(q) +
        '&num=' + (num || 8) + '&doctype=json';
      var j = await App.net.getJSON(url, { referer: 'https://dict.youdao.com/' });
      var entries = (j && j.data && j.data.entries) || [];
      return entries.map(function (e) {
        return {
          entry: String(e.entry || '').trim(),
          explain: U.stripTags(String(e.explain || '')).trim(),
        };
      }).filter(function (e) { return e.entry; });
    },
  };
})(window);
