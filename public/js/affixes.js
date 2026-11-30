/* 词匣 · 词根词缀数据表
   用于「构词解析」与「同根词缀分组」。
   说明：a 为词缀形式（带连字符），m 为中文含义，ex 为示例词。 */
(function (global) {
  'use strict';
  var App = global.App = global.App || {};

  var PREFIXES = [
    { a: 'ab-', m: '离开、脱离、相反', ex: ['abandon', 'absent', 'abstract'] },
    { a: 'ad-', m: '朝向、加强（常同化为 ac-/af-/ag-/ap-/ar-/as-/at-）', ex: ['adapt', 'advocate', 'approach'] },
    { a: 'ante-', m: '前、先', ex: ['antecedent', 'antique'] },
    { a: 'anti-', m: '反对、抗', ex: ['antibody', 'antipathy'] },
    { a: 'auto-', m: '自己、自动', ex: ['automatic', 'autonomy'] },
    { a: 'bene-', m: '好、善', ex: ['benefit', 'benevolent'] },
    { a: 'bi-', m: '二、双', ex: ['bilingual', 'bicycle'] },
    { a: 'circum-', m: '周围、环绕', ex: ['circumstance', 'circumference'] },
    { a: 'co-', m: '共同、一起（com-/con-/col-/cor- 同源）', ex: ['cooperate', 'coexist'] },
    { a: 'contra-', m: '相反、对抗', ex: ['contradict', 'contrary'] },
    { a: 'de-', m: '向下、去除、加强', ex: ['decline', 'deforestation', 'depict'] },
    { a: 'di-', m: '分开、二', ex: ['divide', 'diverge'] },
    { a: 'dis-', m: '否定、分开、相反', ex: ['disorder', 'distract'] },
    { a: 'dia-', m: '穿过、横越', ex: ['dialogue', 'diameter'] },
    { a: 'e-', m: '出、向外（ex-/ef- 同源）', ex: ['evade', 'eject'] },
    { a: 'en-', m: '使…、进入（em- 同源）', ex: ['enable', 'embrace'] },
    { a: 'epi-', m: '在…之上、附加', ex: ['epidemic', 'epilogue'] },
    { a: 'extra-', m: '超出、额外', ex: ['extraordinary', 'extract'] },
    { a: 'fore-', m: '前、预先', ex: ['forecast', 'foresee'] },
    { a: 'hyper-', m: '超过、过度', ex: ['hyperactive', 'hypersensitive'] },
    { a: 'hypo-', m: '下、不足', ex: ['hypothesis', 'hypocrisy'] },
    { a: 'il-', m: '不（in- 在 l 前同化）', ex: ['illegal', 'illiterate'] },
    { a: 'im-', m: '不、进入（in- 在 m/p/b 前同化）', ex: ['impossible', 'import'] },
    { a: 'in-', m: '不、向内', ex: ['invisible', 'include'] },
    { a: 'inter-', m: '在…之间、相互', ex: ['international', 'interact'] },
    { a: 'intra-', m: '内部、在内', ex: ['intranet', 'intravenous'] },
    { a: 'macro-', m: '大、宏观', ex: ['macroeconomics', 'macrocosm'] },
    { a: 'micro-', m: '小、微观', ex: ['microscope', 'microwave'] },
    { a: 'mis-', m: '错误、坏', ex: ['mistake', 'misunderstand'] },
    { a: 'mono-', m: '单一', ex: ['monopoly', 'monologue'] },
    { a: 'multi-', m: '多', ex: ['multimedia', 'multiply'] },
    { a: 'neo-', m: '新', ex: ['neolithic', 'neoclassical'] },
    { a: 'non-', m: '非、不', ex: ['nonsense', 'nonverbal'] },
    { a: 'ob-', m: '反对、朝向（oc-/of-/op- 同化）', ex: ['object', 'obstacle'] },
    { a: 'omni-', m: '全部', ex: ['omnipotent', 'omniscient'] },
    { a: 'out-', m: '超过、向外', ex: ['outnumber', 'outcome'] },
    { a: 'over-', m: '过度、在上', ex: ['overcome', 'overlook'] },
    { a: 'pan-', m: '全、泛', ex: ['pandemic', 'panorama'] },
    { a: 'para-', m: '旁边、辅助、防', ex: ['parallel', 'paradox'] },
    { a: 'per-', m: '贯穿、彻底', ex: ['permanent', 'persuade'] },
    { a: 'peri-', m: '周围', ex: ['perimeter', 'peripheral'] },
    { a: 'poly-', m: '多', ex: ['polygon', 'polysemy'] },
    { a: 'post-', m: '后', ex: ['postpone', 'postgraduate'] },
    { a: 'pre-', m: '前、预先', ex: ['predict', 'prevent'] },
    { a: 'pro-', m: '向前、支持、代替', ex: ['progress', 'promote'] },
    { a: 'proto-', m: '原始、最初', ex: ['prototype', 'protocol'] },
    { a: 'pseudo-', m: '假、伪', ex: ['pseudonym', 'pseudoscience'] },
    { a: 're-', m: '再、回、向后', ex: ['return', 'reform', 'retreat'] },
    { a: 'retro-', m: '向后、追溯', ex: ['retrospect', 'retroactive'] },
    { a: 'se-', m: '分开、离开', ex: ['separate', 'seclude'] },
    { a: 'semi-', m: '半', ex: ['semicircle', 'semiconductor'] },
    { a: 'sub-', m: '下、次、副（suc-/suf-/sup-/sus- 同化）', ex: ['submarine', 'substitute'] },
    { a: 'super-', m: '超、上', ex: ['superior', 'supervise'] },
    { a: 'sur-', m: '超过、上（super- 的变体）', ex: ['surface', 'surpass'] },
    { a: 'syn-', m: '共同、同时（sym- 同化）', ex: ['synonym', 'sympathy'] },
    { a: 'trans-', m: '横过、转变', ex: ['translate', 'transform'] },
    { a: 'tri-', m: '三', ex: ['triangle', 'trilogy'] },
    { a: 'ultra-', m: '极端、超', ex: ['ultrasonic', 'ultramodern'] },
    { a: 'un-', m: '不、相反动作', ex: ['unfair', 'undo'] },
    { a: 'under-', m: '下、不足', ex: ['underground', 'underestimate'] },
    { a: 'uni-', m: '单一', ex: ['uniform', 'unify'] }
  ];

  var SUFFIXES = [
    { a: '-able', m: '形容词：能…的、可…的', ex: ['readable', 'adaptable'] },
    { a: '-ible', m: '形容词：能…的（-able 变体）', ex: ['visible', 'possible'] },
    { a: '-age', m: '名词：行为、状态、总称', ex: ['marriage', 'advantage'] },
    { a: '-al', m: '形容词：…的；名词：行为', ex: ['natural', 'arrival'] },
    { a: '-ance', m: '名词：状态、行为', ex: ['performance', 'resistance'] },
    { a: '-ence', m: '名词：状态、性质', ex: ['difference', 'influence'] },
    { a: '-ant', m: '形容词：…的；名词：人/物', ex: ['important', 'assistant'] },
    { a: '-ent', m: '形容词：…的；名词：人/物', ex: ['different', 'student'] },
    { a: '-ary', m: '形容词/名词：与…有关的（处所、人）', ex: ['ordinary', 'library'] },
    { a: '-ate', m: '动词：使…；形容词：具有…的', ex: ['activate', 'accurate'] },
    { a: '-ation', m: '名词：行为、过程、结果', ex: ['information', 'civilization'] },
    { a: '-cy', m: '名词：状态、性质', ex: ['accuracy', 'efficiency'] },
    { a: '-dom', m: '名词：领域、状态', ex: ['freedom', 'kingdom'] },
    { a: '-ee', m: '名词：受动者', ex: ['employee', 'trainee'] },
    { a: '-en', m: '动词：使…；形容词：由…制成', ex: ['strengthen', 'wooden'] },
    { a: '-er', m: '名词：人、物；形容词比较级', ex: ['teacher', 'computer'] },
    { a: '-or', m: '名词：人、物', ex: ['actor', 'generator'] },
    { a: '-ful', m: '形容词：充满…的', ex: ['useful', 'powerful'] },
    { a: '-hood', m: '名词：身份、时期、状态', ex: ['childhood', 'neighborhood'] },
    { a: '-ic', m: '形容词：…的、…性质的', ex: ['academic', 'economic'] },
    { a: '-ical', m: '形容词：…的（-ic 变体）', ex: ['historical', 'practical'] },
    { a: '-ify', m: '动词：使…、…化', ex: ['simplify', 'classify'] },
    { a: '-ile', m: '形容词：易…的、可…的', ex: ['fragile', 'mobile'] },
    { a: '-ing', m: '名词/形容词：动作、进行', ex: ['building', 'interesting'] },
    { a: '-ion', m: '名词：行为、结果', ex: ['action', 'decision'] },
    { a: '-ise', m: '动词：使…（英式拼写）', ex: ['realise', 'organise'] },
    { a: '-ize', m: '动词：使…、…化', ex: ['realize', 'modernize'] },
    { a: '-ish', m: '形容词：略…的、…民族的', ex: ['childish', 'British'] },
    { a: '-ism', m: '名词：主义、学说、行为', ex: ['capitalism', 'criticism'] },
    { a: '-ist', m: '名词：人、…主义者', ex: ['artist', 'scientist'] },
    { a: '-ity', m: '名词：性质、状态', ex: ['ability', 'reality'] },
    { a: '-ive', m: '形容词：有…性质的', ex: ['active', 'creative'] },
    { a: '-less', m: '形容词：无…的', ex: ['homeless', 'careless'] },
    { a: '-let', m: '名词：小…', ex: ['booklet', 'piglet'] },
    { a: '-ly', m: '副词：…地；形容词：…的', ex: ['quickly', 'friendly'] },
    { a: '-ment', m: '名词：行为、结果、状态', ex: ['development', 'government'] },
    { a: '-ness', m: '名词：性质、状态', ex: ['kindness', 'darkness'] },
    { a: '-ous', m: '形容词：多…的、有…性质的', ex: ['famous', 'dangerous'] },
    { a: '-ship', m: '名词：身份、状态、技能', ex: ['friendship', 'leadership'] },
    { a: '-some', m: '形容词：有…倾向的', ex: ['handsome', 'troublesome'] },
    { a: '-sion', m: '名词：行为、结果（-tion 变体）', ex: ['decision', 'expansion'] },
    { a: '-tion', m: '名词：行为、过程、结果', ex: ['education', 'production'] },
    { a: '-ty', m: '名词：性质、状态', ex: ['safety', 'difficulty'] },
    { a: '-ure', m: '名词：行为、结果', ex: ['failure', 'culture'] },
    { a: '-ward', m: '副词：向…方向', ex: ['forward', 'backward'] },
    { a: '-wise', m: '副词：在…方面、以…方式', ex: ['likewise', 'clockwise'] },
    { a: '-y', m: '形容词：多…的；名词：状态', ex: ['rainy', 'difficulty'] }
  ];

  var ROOTS = [
    { r: 'act', m: '做、驱动', ex: ['action', 'active'] },
    { r: 'ag', m: '做、驱动（act 变体）', ex: ['agent', 'agenda'] },
    { r: 'alter', m: '其他、改变', ex: ['alternative', 'alteration'] },
    { r: 'anim', m: '生命、精神', ex: ['animal', 'animate'] },
    { r: 'ann', m: '年', ex: ['annual', 'anniversary'] },
    { r: 'aqu', m: '水', ex: ['aquatic', 'aquarium'] },
    { r: 'aud', m: '听', ex: ['audio', 'audience'] },
    { r: 'bio', m: '生命', ex: ['biology', 'biography'] },
    { r: 'cap', m: '拿、抓（capt/cept 变体）', ex: ['capture', 'capacity'] },
    { r: 'ced', m: '走、让（ceed/cess 变体）', ex: ['proceed', 'precede'] },
    { r: 'chron', m: '时间', ex: ['chronic', 'chronology'] },
    { r: 'cid', m: '切、杀（cis 变体）', ex: ['decide', 'suicide'] },
    { r: 'claim', m: '喊、宣称（clam 变体）', ex: ['exclaim', 'proclaim'] },
    { r: 'clud', m: '关闭（clus 变体）', ex: ['include', 'exclude'] },
    { r: 'cogn', m: '知道', ex: ['recognize', 'cognitive'] },
    { r: 'corp', m: '身体', ex: ['corporation', 'corpse'] },
    { r: 'cred', m: '相信', ex: ['credit', 'incredible'] },
    { r: 'cur', m: '跑（curs 变体）', ex: ['current', 'occur'] },
    { r: 'dic', m: '说（dict 变体）', ex: ['dictionary', 'predict'] },
    { r: 'duc', m: '引导（duct 变体）', ex: ['introduce', 'conduct'] },
    { r: 'fac', m: '做（fect/fic 变体）', ex: ['factory', 'facility'] },
    { r: 'fer', m: '带来、拿', ex: ['transfer', 'offer'] },
    { r: 'fid', m: '信任', ex: ['confident', 'fidelity'] },
    { r: 'flu', m: '流', ex: ['influence', 'fluent'] },
    { r: 'form', m: '形状、形成', ex: ['reform', 'uniform'] },
    { r: 'fort', m: '强、力量', ex: ['effort', 'fortify'] },
    { r: 'frag', m: '破（fract 变体）', ex: ['fragment', 'fragile'] },
    { r: 'gener', m: '产生、种类', ex: ['generate', 'generation'] },
    { r: 'grad', m: '走、步（gress 变体）', ex: ['graduate', 'gradual'] },
    { r: 'graph', m: '写、画', ex: ['photograph', 'biography'] },
    { r: 'grat', m: '感谢、愉快', ex: ['grateful', 'gratitude'] },
    { r: 'hab', m: '拥有、居住（hibit 变体）', ex: ['habit', 'inhabit'] },
    { r: 'ject', m: '投、扔', ex: ['reject', 'project'] },
    { r: 'jud', m: '判断', ex: ['judge', 'judicial'] },
    { r: 'junct', m: '连接', ex: ['junction', 'conjunction'] },
    { r: 'loc', m: '地方', ex: ['location', 'local'] },
    { r: 'log', m: '说、学科', ex: ['dialogue', 'biology'] },
    { r: 'man', m: '手', ex: ['manual', 'manufacture'] },
    { r: 'mem', m: '记忆', ex: ['memory', 'remember'] },
    { r: 'min', m: '小', ex: ['minimum', 'minor'] },
    { r: 'mitt', m: '送、放（miss 变体）', ex: ['submit', 'transmit'] },
    { r: 'mot', m: '动（mov 变体）', ex: ['motion', 'emotion'] },
    { r: 'mut', m: '改变、交换', ex: ['mutual', 'mutation'] },
    { r: 'nat', m: '出生、天生', ex: ['nature', 'native'] },
    { r: 'nov', m: '新', ex: ['novel', 'innovate'] },
    { r: 'opt', m: '选择、看', ex: ['option', 'optical'] },
    { r: 'par', m: '准备、相等、显现', ex: ['prepare', 'apparent'] },
    { r: 'path', m: '感情、疾病', ex: ['sympathy', 'pathology'] },
    { r: 'ped', m: '脚', ex: ['pedal', 'expedition'] },
    { r: 'pel', m: '推、驱使（puls 变体）', ex: ['expel', 'impulse'] },
    { r: 'pend', m: '悬挂、称量（pens 变体）', ex: ['depend', 'expensive'] },
    { r: 'phon', m: '声音', ex: ['telephone', 'symphony'] },
    { r: 'plic', m: '折、重叠', ex: ['complicated', 'explicit'] },
    { r: 'pon', m: '放（pos 变体）', ex: ['component', 'position'] },
    { r: 'port', m: '搬运、港口', ex: ['transport', 'import'] },
    { r: 'prehend', m: '抓住', ex: ['comprehend', 'apprehend'] },
    { r: 'prim', m: '第一、最初', ex: ['primary', 'primitive'] },
    { r: 'quir', m: '寻求（quisit 变体）', ex: ['require', 'acquire'] },
    { r: 'rupt', m: '破、断', ex: ['interrupt', 'corrupt'] },
    { r: 'sci', m: '知道', ex: ['science', 'conscious'] },
    { r: 'scrib', m: '写（script 变体）', ex: ['describe', 'manuscript'] },
    { r: 'sec', m: '跟随（sequ 变体）', ex: ['sequence', 'consecutive'] },
    { r: 'sens', m: '感觉（sent 变体）', ex: ['sensitive', 'consent'] },
    { r: 'serv', m: '服务、保持', ex: ['service', 'preserve'] },
    { r: 'simil', m: '相似', ex: ['similar', 'assimilate'] },
    { r: 'sist', m: '站、立（stat 变体）', ex: ['resist', 'stable'] },
    { r: 'spect', m: '看', ex: ['inspect', 'respect'] },
    { r: 'spir', m: '呼吸、精神', ex: ['inspire', 'spirit'] },
    { r: 'struct', m: '建造', ex: ['structure', 'instruct'] },
    { r: 'tang', m: '触摸（tact 变体）', ex: ['contact', 'tangible'] },
    { r: 'ten', m: '握、保持（tent 变体）', ex: ['tenant', 'content'] },
    { r: 'term', m: '界限、结束', ex: ['terminal', 'terminate'] },
    { r: 'test', m: '证明、见证', ex: ['testify', 'protest'] },
    { r: 'tort', m: '扭、扭曲', ex: ['distort', 'torture'] },
    { r: 'tract', m: '拉、拖', ex: ['attract', 'contract'] },
    { r: 'uni', m: '一', ex: ['unity', 'uniform'] },
    { r: 'vac', m: '空', ex: ['vacant', 'vacuum'] },
    { r: 'val', m: '价值、强', ex: ['valuable', 'valid'] },
    { r: 'ven', m: '来（vent 变体）', ex: ['invent', 'prevent'] },
    { r: 'ver', m: '真实', ex: ['verify', 'verdict'] },
    { r: 'vert', m: '转（vers 变体）', ex: ['convert', 'reverse'] },
    { r: 'vid', m: '看（vis 变体）', ex: ['video', 'visible'] },
    { r: 'viv', m: '生命、活（vit 变体）', ex: ['survive', 'vital'] },
    { r: 'voc', m: '喊、声音', ex: ['vocal', 'advocate'] },
    { r: 'volv', m: '卷、转', ex: ['involve', 'revolve'] }
  ];

  App.morphData = { PREFIXES: PREFIXES, SUFFIXES: SUFFIXES, ROOTS: ROOTS };

  function bare(a) { return a.replace(/^-+|-+$/g, ''); }

  /* 拆词：返回 {prefix, root, suffix, note} */
  App.splitWord = function (word) {
    var w = String(word || '').toLowerCase();
    if (!w || w.length < 4) return null;

    var pre = null, suf = null, root = null;

    PREFIXES.forEach(function (p) {
      var k = bare(p.a);
      if (k && w.indexOf(k) === 0 && w.length - k.length >= 3) {
        if (!pre || k.length > bare(pre.a).length) pre = p;
      }
    });
    SUFFIXES.forEach(function (s) {
      var k = bare(s.a);
      if (k && w.length - k.length >= 3 && w.slice(-k.length) === k) {
        if (!suf || k.length > bare(suf.a).length) suf = s;
      }
    });

    var start = pre ? bare(pre.a).length : 0;
    var end = w.length - (suf ? bare(suf.a).length : 0);
    var mid = w.slice(start, end);
    if (mid.length >= 3) {
      ROOTS.forEach(function (r) {
        if (mid.indexOf(r.r) === 0 && (!root || r.r.length > root.r.length)) root = r;
      });
    }
    if (!root) {
      ROOTS.forEach(function (r) {
        if (mid.indexOf(r.r) >= 0 && (!root || r.r.length > root.r.length)) root = r;
      });
    }
    if (!pre && !suf && !root) return null;
    return { prefix: pre, root: root, suffix: suf, mid: mid };
  };
})(window);
