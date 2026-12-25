import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const context = { window: {} };
for (const name of ['core', 'ai']) {
  const path = new URL('../public/js/' + name + '.js', import.meta.url);
  runInNewContext(readFileSync(path, 'utf8'), context, { filename: name + '.js' });
}
const { formatReply } = context.window.App.ai;

test('中文标点和中英文混排不影响强调', () => {
  assert.equal(formatReply('**核心义：**放弃，常用 **abandon**，*动词*。'),
    '<p><strong>核心义：</strong>放弃，常用 <strong>abandon</strong>，<em>动词</em>。</p>');
  assert.equal(formatReply('***重点***，**注意 *搭配***'),
    '<p><em><strong>重点</strong></em>，<strong>注意 <em>搭配</em></strong></p>');
});

test('标题、列表与空行保留段落结构', () => {
  assert.equal(formatReply('### 搭配\r\n* **a**\r\n- b\r\n\r\n3. c'),
    '<h4>搭配</h4><ul><li><strong>a</strong></li><li>b</li></ul><br><ol><li value="3">c</li></ol>');
});

test('保留运算符、通配符、转义和未配对星号', () => {
  for (const text of ['2 * 3 * 4', '2*3*4', 'a*b*c', '*.txt 和 *.js', '*.*', 'word*', '**未闭合', '*', '****']) {
    assert.equal(formatReply(text), '<p>' + text + '</p>');
  }
  assert.equal(formatReply('\\*原样\\*，**加粗**'), '<p>*原样*，<strong>加粗</strong></p>');
});

test('代码中的星号保持原样', () => {
  assert.equal(formatReply('`*x*` 与 ``**y**``'), '<p><code>*x*</code> 与 <code>**y**</code></p>');
  assert.equal(formatReply('```text\n* **原样**\n<x>\n```'), '<pre><code>* **原样**\n&lt;x&gt;</code></pre>');
});

test('正文、强调、列表和行内代码均按文字处理 HTML', () => {
  assert.equal(formatReply('<b> & **<img>**\n* `</code>`'),
    '<p>&lt;b&gt; &amp; <strong>&lt;img&gt;</strong></p><ul><li><code>&lt;/code&gt;</code></li></ul>');
});
