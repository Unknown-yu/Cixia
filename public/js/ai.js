/* 词匣 · AI 助教（电脑版走本机 /api/ai，手机版直连 DeepSeek） */
(function (global) {
  'use strict';

  var App = global.App;
  var U = App.util;
  var esc = U.esc;

  var history = [];
  var busy = false;
  var ctx = { lemma: '' };
  var statusCache = null;

  function settings() { return (App.store.data && App.store.data.settings) || {}; }

  function firstSense(w) {
    var s = (w.senses || [])[0];
    if (!s) return '';
    return (s.pos ? s.pos + '. ' : '') + (s.cn || s.en || '');
  }

  function sysPrompt() {
    var all = App.words.all();
    var top = App.words.sorted('weight').slice(0, 12).map(function (w) { return w.lemma; }).join('、');
    var s = '你是「词匣」英语学习 App 里的助教，服务对象是准备考研/六级、也在练日常口语的中国学生。\n' +
      '回答用中文，简洁分点，不寒暄。讲单词时按「核心义 → 常见搭配 → 易混辨析 → 一个例句」组织；不确定的释义要说明不确定。\n' +
      '用户词库现在有 ' + all.length + ' 个词，关注度最高的：' + (top || '（还很少）') + '。';
    if (ctx.lemma) {
      var w = App.words.get(ctx.lemma);
      if (w) s += '\n用户此刻正在看单词「' + w.lemma + '」，词典释义：' + firstSense(w) + '。';
    }
    return s;
  }

  function messages(userText) {
    var out = [{ role: 'system', content: sysPrompt() }];
    history.slice(-8).forEach(function (m) { out.push(m); });
    out.push({ role: 'user', content: userText });
    return out;
  }

  function chat(userText, opts) {
    opts = opts || {};
    var key = settings().aiKey || '';
    var useKey = !!key;
    var send = messages(userText);
    var body = { messages: send, temperature: opts.temperature == null ? 0.6 : opts.temperature };

    if (App.net.isAndroid && App.net.isAndroid()) {
      if (!key) {
        return Promise.reject(new Error('手机上还没有配置密钥，请在「我 → AI 助手」里填入 DeepSeek API Key'));
      }
      return App.net.send('POST', 'https://api.deepseek.com/chat/completions',
        { 'content-type': 'application/json', authorization: 'Bearer ' + key },
        JSON.stringify({ model: 'deepseek-chat', messages: send, temperature: body.temperature, stream: false }))
        .then(function (r) {
          var j = {};
          try { j = JSON.parse(r.body); } catch (e) { throw new Error('AI 返回无法解析（' + r.status + '）'); }
          if (r.status !== 200) throw new Error(j.error && j.error.message ? j.error.message : 'HTTP ' + r.status);
          return { text: (j.choices && j.choices[0] && j.choices[0].message.content) || '' };
        });
    }

    return App.net.send('POST', '/api/ai', { 'content-type': 'application/json' }, JSON.stringify(body))
      .then(function (r) {
        var j = {};
        try { j = JSON.parse(r.body); } catch (e) { throw new Error('AI 返回无法解析（' + r.status + '）'); }
        if (r.status !== 200 || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
        return { text: j.text || '' };
      });
  }

  function status() {
    if (App.net.isAndroid && App.net.isAndroid()) {
      return Promise.resolve({ configured: !!settings().aiKey });
    }
    if (statusCache) return Promise.resolve(statusCache);
    return App.net.send('GET', '/api/ai/status', null, null).then(function (r) {
      if (r.status !== 200) return { configured: false };
      var j = {};
      try { j = JSON.parse(r.body); } catch (e) { return { configured: false }; }
      statusCache = j;
      return j;
    }).catch(function () { return { configured: false }; });
  }

  /* ---------------- 抽屉 ---------------- */
  /* 只为助教回复生成固定标签。正文（包括代码）始终转义，不解析 HTML 或外部资源。 */
  function inline(text) {
    var parts = [];
    var open = [];
    var last = 0;
    var tokens = /\\[\\*`]|(`{1,3})([^`]+)\1|\*+/g;
    var tags = {
      '*': ['<em>', '</em>'],
      '**': ['<strong>', '</strong>'],
      '***': ['<em><strong>', '</strong></em>']
    };

    function close() {
      var start = open.pop();
      parts[start.index] = tags[start.token][0];
      parts.push(tags[start.token][1]);
    }

    var m;
    while ((m = tokens.exec(text))) {
      parts.push(esc(text.slice(last, m.index)));
      last = tokens.lastIndex;
      var token = m[0];
      if (token[0] === '\\') {
        parts.push(esc(token[1]));
      } else if (token[0] === '`') {
        parts.push('<code>' + esc(m[2]) + '</code>');
      } else {
        var prev = text.charAt(m.index - 1);
        var next = text.charAt(last);
        // 保留 2*3*4、a*b、*.txt 等字面星号。中文标点两侧仍允许强调。
        var inWord = /\w/.test(prev) && /\w/.test(next);
        var wildcard = token === '*' && next === '.' && /[\w*]/.test(text.charAt(last + 1));
        if (token.length > 3 || inWord || wildcard) {
          parts.push(token);
          continue;
        }
        // 先原样放入，找到配对标记才替换，未配对的星号留在原处。
        var top = open[open.length - 1];
        var outer = open[open.length - 2];
        if (top && /\S/.test(prev) && top.token === token) {
          close();
        } else if (outer && /\S/.test(prev) && token === '***' && top.token + outer.token === token) {
          // 例如「**注意 *搭配***」同时结束两层强调。
          close();
          close();
        } else {
          if (/\S/.test(next)) open.push({ index: parts.length, token: token });
          parts.push(token);
        }
      }
    }
    parts.push(esc(text.slice(last)));
    return parts.join('');
  }

  function formatReply(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    var html = [];
    var list = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var item = /^\s*(?:[-+*]|(\d{1,9})[.)])\s+(\S.*)$/.exec(line);
      var kind = item ? (item[1] ? 'ol' : 'ul') : '';
      if (kind !== list) {
        if (list) html.push('</' + list + '>');
        if (kind) html.push('<' + kind + '>');
        list = kind;
      }
      if (item) {
        var value = item[1] ? ' value="' + item[1] + '"' : '';
        html.push('<li' + value + '>' + inline(item[2]) + '</li>');
      } else if (/^\s*```[^`]*$/.test(line)) {
        var start = ++i;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) i++;
        html.push('<pre><code>' + esc(lines.slice(start, i).join('\n')) + '</code></pre>');
      } else if (/^#{1,6}\s+/.test(line)) {
        html.push('<h4>' + inline(line.replace(/^#{1,6}\s+/, '')) + '</h4>');
      } else if (line.trim()) {
        html.push('<p>' + inline(line) + '</p>');
      } else {
        html.push('<br>');
      }
    }
    if (list) html.push('</' + list + '>');
    return html.join('');
  }

  function chips() {
    var list = [];
    if (ctx.lemma) {
      list.push('讲解 ' + ctx.lemma, ctx.lemma + ' 的常见搭配', '和它最容易混的词');
    }
    list.push('随便考我 3 个词', '这些词怎么分组记更好');
    return list;
  }

  function open(context) {
    ctx = { lemma: (context && context.lemma) || '' };
    history = [];
    var html = '<div class="ai-head"><h3>AI 助教</h3>' +
      '<button class="close" data-act="close">✕</button></div>' +
      '<div class="ai-log" id="aiLog">' +
        '<div class="ai-msg bot">随便问：词义、搭配、易混词、记忆法，或者让我用你的词库造一篇短文。</div>' +
      '</div>' +
      '<div class="ai-chips" id="aiChips">' + chips().map(function (c) {
        return '<button class="ai-chip">' + esc(c) + '</button>';
      }).join('') + '</div>' +
      '<div class="ai-input"><textarea id="aiText" rows="1" placeholder="问点什么…"></textarea>' +
      '<button class="btn primary small" id="aiSend">发送</button></div>' +
      '<div class="ai-foot" id="aiFoot"></div>';

    App.sheet(html, function (root) {
      var sheet = root.querySelector('.sheet');
      if (sheet) sheet.classList.add('ai');
      var log = root.querySelector('#aiLog');
      var input = root.querySelector('#aiText');
      var sendBtn = root.querySelector('#aiSend');

      function scroll() { log.scrollTop = log.scrollHeight; }

      function add(role, text) {
        var d = document.createElement('div');
        d.className = 'ai-msg ' + (role === 'user' ? 'me' : 'bot');
        d.textContent = text;
        log.appendChild(d);
        scroll();
        return d;
      }

      function submit(text) {
        text = String(text || '').trim();
        if (!text || busy) return;
        busy = true;
        sendBtn.disabled = true;
        add('user', text);
        input.value = '';
        var pending = add('bot', '思考中…');
        pending.classList.add('pending');

        chat(text).then(function (r) {
          pending.classList.remove('pending');
          pending.innerHTML = formatReply(r.text || '（没有返回内容）');
          history.push({ role: 'user', content: text });
          history.push({ role: 'assistant', content: r.text || '' });
          scroll();
        }).catch(function (e) {
          pending.classList.remove('pending');
          pending.classList.add('err');
          pending.textContent = e.message || String(e);
          var foot = root.querySelector('#aiFoot');
          if (foot && /密钥/.test(e.message || '')) {
            foot.innerHTML = '<a class="link" href="#/me">去「我」页配置密钥</a>';
          }
        }).then(function () {
          busy = false;
          sendBtn.disabled = false;
          scroll();
        });
      }

      sendBtn.addEventListener('click', function () { submit(input.value); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(input.value); }
      });
      root.querySelector('#aiChips').addEventListener('click', function (e) {
        var c = e.target.closest('.ai-chip');
        if (!c) return;
        submit(c.textContent);
      });

      status().then(function (s) {
        var foot = root.querySelector('#aiFoot');
        if (!foot) return;
        foot.innerHTML = s.configured
          ? '<span class="muted">DeepSeek · ' + (App.net.isAndroid && App.net.isAndroid() ? '手机直连' : '电脑本机转发') + '</span>'
          : '<span class="muted">未配置密钥 · </span><a class="link" href="#/me">去设置</a>';
      });
    });
  }

  /* 让 AI 只输出 JSON：用于自动生成短文 */
  function extractJSON(text) {
    var t = String(text || '').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    var a = t.indexOf('{');
    var b = t.lastIndexOf('}');
    if (a >= 0 && b > a) t = t.slice(a, b + 1);
    return JSON.parse(t);
  }

  function jsonCall(prompt, opts) {
    opts = opts || {};
    var msgs = [
      { role: 'system', content: '你是英语写作与词汇助教。只输出 JSON 对象，不要解释、不要代码块标记。' },
      { role: 'user', content: prompt },
    ];
    var key = settings().aiKey || '';
    var temp = opts.temperature == null ? 0.8 : opts.temperature;

    if (App.net.isAndroid && App.net.isAndroid()) {
      if (!key) return Promise.reject(new Error('手机上还没有配置密钥'));
      return App.net.send('POST', 'https://api.deepseek.com/chat/completions',
        { 'content-type': 'application/json', authorization: 'Bearer ' + key },
        JSON.stringify({ model: 'deepseek-chat', messages: msgs, temperature: temp, stream: false }))
        .then(function (r) {
          var j = JSON.parse(r.body);
          if (r.status !== 200) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
          return extractJSON(j.choices[0].message.content);
        });
    }
    return App.net.send('POST', '/api/ai', { 'content-type': 'application/json' },
      JSON.stringify({ messages: msgs, temperature: temp, json: true }))
      .then(function (r) {
        var j = JSON.parse(r.body);
        if (r.status !== 200 || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
        return extractJSON(j.text);
      });
  }

  App.ai = { open: open, chat: chat, status: status, sysPrompt: sysPrompt, json: jsonCall, formatReply: formatReply };
})(window);
