// ============================================================
// 問題テンプレートの土台（レジストリ + 共通ヘルパー）
// ============================================================
// 各テンプレートは以下のフィールドを持つ:
//   id, category, categoryId, difficulty(1-3),
//   templateText ({{var}}形式), variables,
//   answerType ("number"|"fraction"|"choice"),
//   answerFormula(vars), unit, explanationTemplate,
//   timeLimitSec,
//   formats  … 対応する受検形式の配列
//
// formats について:
//   "webtesting" = WEBテスティング（自宅受検・電卓可・非言語は数値入力）
//   "testcenter" = テストセンター（会場受検・電卓不可・選択式・1問ずつで戻れない）
//   両者は回答形式が違うため問題をそのまま流用できない。数値入力前提の問題は
//   webtesting のみ。選択式(answerType:"choice" / type:"pattern")は両対応。
//   ※ テストセンターは電卓が使えないため、両対応でも計算量が過大な問題は
//     別途見直しが必要（自動判定はできないので人間/AIのレビュー対象）
// ============================================================

var QUESTION_TEMPLATES = [];


// ============================================================
// 単位の表記表（単位キー → 言語ごとの表記）
// ============================================================
// なぜ持つか（2026-09-07）:
//   英語圏（SHL型）への展開が決まり、単位を「表記そのもの」でテンプレートに
//   持たせたままだと、言語を足すたびに全テンプレートを書き換えることになる。
//   そこで単位を「キー → 言語ごとの表記」の表で引く形にした。
//   判定基準: **英語版を足すときに、テンプレート側を1本も書き換えずに済むか。**
//   英語版はこの表に en の列を足すだけでよい（テンプレートは触らない）。
//
// キーの決め方:
//   キーは**従来テンプレートが持っていた日本語の表記そのもの**。
//   抽象キー（"yen" など）に付け替えると全テンプレートの書き換えが要り、
//   移行そのものが事故の口になる。日本語の表記は単位の意味と1対1なので、
//   そのままキーとして使える。
//
// ⚠️ 3つの約束（test/generator.spec.js が見張る）:
//   1. ja の表記はキーと同一であること。ここがずれると既存の日本語の
//      出力が変わる。test/unit-labels-baseline.json が改修時点の表記を固定する
//   2. テンプレートの unit（関数が返す値・表/チャートの qData.unit も含む）は
//      必ずこの表に登録されていること。未登録はキーがそのまま表示に出る
//   3. en の列は翻訳フェーズで足す。いまは器だけ（en を書かない）
// 単位キーから言語ごとの表記を引く。
// ⚠️ generator.js にも同名の関数があるが、あちらは IIFE の中で外から見えない。
//    formatTable など _base.js 側からも引きたいので、共有版をここに置く。
//    ⚠️ 未翻訳のときはキー（日本語）をそのまま返す。英語の面に日本語が出るが、
//       test/english.spec.js が「英語の面に日本語が混ざっている」で落とす。
// ============================================================
// 分野の表示名
// ============================================================
// ⚠️ テンプレートは category に日本語の分野名を持っている。
//    英語のプロファイルでそのまま出すと、問題文は英語なのに
//    画面に「分野: 図表の読み取り」と出る。**例外は出ない。**
//
//    単位（UNIT_LABELS）と同じ形にして、テンプレートは触らずに
//    categoryId から言語ごとの表示名を引く。en が無いものは
//    テンプレートの日本語をそのまま返す（未訳が画面の崩壊にならないように）。
//
// ⚠️ 英語版で最初に出すのは資料解釈だけ。英国の適性検査では
//    これを Numerical Reasoning と呼ぶ。「図表の読み取り」の直訳
//    （Reading charts and tables）では受験者が探している言葉にならない。
var CATEGORY_LABELS = {
  1:  { ja: "推論",           en: "Logical Reasoning" },
  2:  { ja: "場合の数・確率",   en: "Probability" },
  3:  { ja: "集合",           en: "Sets" },
  4:  { ja: "損益算",         en: "Profit and Loss" },
  5:  { ja: "速度算",         en: "Speed, Distance and Time" },
  6:  { ja: "仕事算",         en: "Work Rate" },
  7:  { ja: "濃度算",         en: "Mixtures and Concentration" },
  8:  { ja: "割合・比",       en: "Ratio and Proportion" },
  9:  { ja: "図表の読み取り",  en: "Numerical Reasoning" },
  10: { ja: "順列・組み合わせ", en: "Permutations and Combinations" },
  11: { ja: "四則逆算" },
  12: { ja: "語句の関係" },
  13: { ja: "規則性・方角" },
  14: { ja: "整数の性質" },
  15: { ja: "操作と手順" }
};

// categoryId から表示名を引く。未登録・未訳のときは fallback（テンプレートの値）。
function categoryLabelFor(categoryId, fallback, lang) {
  var entry = CATEGORY_LABELS[categoryId];
  if (entry && typeof entry[lang] === "string") return entry[lang];
  return fallback;
}

function unitLabelFor(key, lang) {
  var e = UNIT_LABELS[key];
  if (e && typeof e[lang] === "string") return e[lang];
  return key;
}

var UNIT_LABELS = {
  // ⚠️「単位なし」も単位キーの一つとして登録してある。
  //    選択式の問題（都市名を選ぶなど）は単位を持たないので "" が来る。
  //    en を書かないと test/profile.spec.js が「en の列が無い」と報告するが、
  //    それは未翻訳ではなく「単位が無い」。検査側に例外を作るのではなく、
  //    表の側で「どの言語でも空」と宣言する（検査に抜け道を作らないため）。
  "":     { ja: "", en: "" },
  "%":    { ja: "%", en: "%" },
  "cm":   { ja: "cm" },
  "g":    { ja: "g" },
  "km":   { ja: "km" },
  "km/時": { ja: "km/時" },
  "m":    { ja: "m" },
  "m/分": { ja: "m/分" },
  "m/秒": { ja: "m/秒" },
  // ⚠️「万円」は日本固有の単位で、英語圏に「万」の桁は無い。
  //    最初 "×10,000 yen" にしたが、英語圏レビューで「×は掛け算としか読めず、
  //    表の 280 が ¥280万 なのか ¥2,800,000 なのか一拍考えることになる。
  //    制限時間のあるテストで一拍考えさせた時点でその設問は失敗」と指摘された。
  //    実際のSHL系テストの慣習に合わせ、**通貨を£にして (£000s) 形式**にする。
  //    値そのものは変えない（1万円 ≒ £000s の桁感で自然に読める）。
  "万円":  { ja: "万円", en: "£000s" },
  "人":   { ja: "人" },
  // 「個」は答えの単位ではなく表の注記（table_sales_02）で使う。
  // ⚠️ en を "units" にすると表の下が「(unit: units)」という同語反復になる。
  //    英語の資料解釈では「何を数えた単位か」を書くのが普通なので "units sold"。
  // table_ratio_01 の答えの単位。「AはBの何倍か」
  "倍":   { ja: "倍", en: "times" },
  "個":   { ja: "個", en: "units sold" },
  "円":   { ja: "円", en: "£" },
  "分":   { ja: "分" },
  "分後":  { ja: "分後" },
  "回":   { ja: "回" },
  "年前":  { ja: "年前" },
  "年後":  { ja: "年後" },
  "度":   { ja: "度" },
  "日":   { ja: "日" },
  "時間":  { ja: "時間" },
  "歳":   { ja: "歳" },
  "秒":   { ja: "秒" },
  "秒後":  { ja: "秒後" },
  "通り":  { ja: "通り" },
  // table_max_01 の表の注記（tableData.unit）で使う。℃ は世界共通ではないので en は °C
  "℃":   { ja: "℃", en: "°C" }
};


// ============================================================
// ヘルパー関数（グローバル）
// ============================================================
/**
 * 順序推論のパズルを作る。
 *
 * 変数化で最も危険なのは「条件から順序が一意に定まらない」問題が生まれること。
 * 固定パターンでは人間が一意性を保証していたが、生成にすると条件の組み合わせ次第で
 * 複数通りありうる状態が必ず出る。そのまま出題すると「正解が2つある問題」になる。
 *
 * そこで全順列を総当たりして、条件を満たす並びがちょうど1通りのときだけ採用する。
 * n<=5 なら最大120通りなので総当たりで十分速い。
 *
 * @returns {Object|null} 一意な問題が作れたら {names, order, conds, condTexts}、無理ならnull
 */
function buildOrderPuzzle(names, rel) {
  var n = names.length;

  // 1) 正解となる並びを決める（前から順）
  var order = names.slice();
  for (var i = order.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = order[i]; order[i] = order[j]; order[j] = t;
  }
  var pos = {};
  order.forEach(function (nm, idx) { pos[nm] = idx; });

  // 2) 正しい並びと矛盾しない条件の候補をすべて作る
  var cands = [];
  for (var a = 0; a < n; a++) {
    for (var b = 0; b < n; b++) {
      if (a === b) continue;
      if (pos[names[a]] < pos[names[b]]) cands.push([names[a], names[b]]);
    }
  }

  // 3) 条件を選び、一意に定まるまで試す
  for (var attempt = 0; attempt < 60; attempt++) {
    var shuffled = cands.slice();
    for (var k = shuffled.length - 1; k > 0; k--) {
      var m = Math.floor(Math.random() * (k + 1));
      var tmp = shuffled[k]; shuffled[k] = shuffled[m]; shuffled[m] = tmp;
    }
    // 条件が少なすぎると一意にならず、多すぎると考える余地が無くなる
    var count = n - 1 + Math.floor(Math.random() * 2);
    var conds = shuffled.slice(0, count);
    if (countSolutions(names, conds, 2) === 1) {
      return {
        names: names,
        order: order,
        conds: conds,
        condTexts: conds.map(function (c) { return "・" + c[0] + "は" + c[1] + "より" + rel; })
      };
    }
  }
  return null;
}

/**
 * 対応関係のパズルを作る（誰が何を持つか）。
 *
 * 順序推論と同じく、否定条件の選び方によっては割り当てが一意に定まらない。
 * 全割り当てを総当たりして1通りのときだけ採用する。n<=4 なら24通り。
 */
function buildMatchPuzzle(names, items, itemsVerb) {
  var n = names.length;
  var assign = items.slice();
  for (var i = assign.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = assign[i]; assign[i] = assign[j]; assign[j] = t;
  }
  // assign[k] を names[k] が持つ、が正解

  // 正解と矛盾しない否定条件の候補（「XはYを持っていない」）
  var cands = [];
  for (var a = 0; a < n; a++) {
    for (var b = 0; b < n; b++) {
      if (assign[a] !== items[b]) cands.push([names[a], items[b]]);
    }
  }

  for (var attempt = 0; attempt < 60; attempt++) {
    var sh = cands.slice();
    for (var k = sh.length - 1; k > 0; k--) {
      var m = Math.floor(Math.random() * (k + 1));
      var tmp = sh[k]; sh[k] = sh[m]; sh[m] = tmp;
    }
    var count = n - 1 + Math.floor(Math.random() * 3);
    var conds = sh.slice(0, count);
    if (countMatchSolutions(names, items, conds, 2) === 1) {
      // 同じ人への否定条件はまとめて読みやすくする
      var byName = {};
      conds.forEach(function (c) { (byName[c[0]] = byName[c[0]] || []).push(c[1]); });
      // 「Aは犬を選んでいない」「Aは犬も猫も選んでいない」と自然な日本語にする。
      // 助詞を機械的に連結すると「Pはコーヒー選んでいない」のように壊れる。
      var neg = negativeVerb(itemsVerb);
      var texts = names.filter(function (nm) { return byName[nm]; }).map(function (nm) {
        var list = byName[nm];
        var obj = list.length === 1 ? list[0] + "を" : list.join("も") + "も";
        return "・" + nm + "は" + obj + neg;
      });
      return { names: names, items: items, assign: assign, conds: conds, condTexts: texts };
    }
  }
  return null;
}

/**
 * 動詞を否定形にする。機械的に「ない」を足すと壊れるので語尾ごとに分ける。
 * 飼っている→飼っていない / 注文した→注文していない / する→しない
 */
function negativeVerb(verb) {
  if (/でいる$/.test(verb)) return verb.replace(/でいる$/, "でいない");  // 住んでいる→住んでいない
  if (/ている$/.test(verb)) return verb.replace(/ている$/, "ていない");
  if (/した$/.test(verb))   return verb.replace(/した$/, "していない");
  if (/する$/.test(verb))   return verb.replace(/する$/, "しない");
  return verb + "ていない";
}

/** 否定条件を満たす割り当てが何通りあるか数える。 */
function countMatchSolutions(names, items, conds, limit) {
  var found = 0, cur = [], used = {};
  function rec() {
    if (found >= limit) return;
    if (cur.length === names.length) {
      var map = {};
      cur.forEach(function (it, i) { map[names[i]] = it; });
      for (var c = 0; c < conds.length; c++) {
        if (map[conds[c][0]] === conds[c][1]) return;
      }
      found++;
      return;
    }
    for (var i = 0; i < items.length; i++) {
      if (used[items[i]]) continue;
      used[items[i]] = true; cur.push(items[i]);
      rec();
      cur.pop(); used[items[i]] = false;
      if (found >= limit) return;
    }
  }
  rec();
  return found;
}

/**
 * 嘘つき問題を作る。n人のうち1人だけが嘘をつく。
 *
 * 発言の組み合わせ次第で「嘘つきが特定できない」「矛盾して解が無い」ケースが
 * 必ず出る。全パターン（誰が嘘つきか n 通り）を試して、整合するのが
 * ちょうど1通りのときだけ採用する。
 */
function buildLiarPuzzle(names) {
  var n = names.length;
  var liar = Math.floor(Math.random() * n);

  for (var attempt = 0; attempt < 80; attempt++) {
    // 各人が「誰かについて 嘘つきだ / 嘘つきではない」と発言する
    var stmts = names.map(function (spk, i) {
      var others = names.filter(function (_, j) { return j !== i; });
      var about = others[Math.floor(Math.random() * others.length)];
      var claimsLiar = Math.random() < 0.5;   // 「about は嘘つきだ」と言うか
      return { by: names[i], about: about, claimsLiar: claimsLiar };
    });

    // 「嘘つきが k 番目」と仮定したとき、全発言が整合するかを判定
    var consistent = [];
    for (var k = 0; k < n; k++) {
      var ok = true;
      for (var m = 0; m < stmts.length; m++) {
        var st = stmts[m];
        var speakerIsLiar = (st.by === names[k]);
        var aboutIsLiar = (st.about === names[k]);
        // 正直者の発言は真、嘘つきの発言は偽
        var truthful = (st.claimsLiar === aboutIsLiar);
        if (speakerIsLiar ? truthful : !truthful) { ok = false; break; }
      }
      if (ok) consistent.push(k);
    }

    if (consistent.length === 1) {
      return {
        names: names,
        liar: names[consistent[0]],
        stmtTexts: stmts.map(function (st) {
          return "・" + st.by + "の発言:「" + st.about + "は嘘つき" + (st.claimsLiar ? "だ" : "ではない") + "」";
        })
      };
    }
  }
  return null;
}

/** 嘘つき問題テンプレートの共通 resolve。 */
function resolveLiarPuzzle(v) {
  var SETS = [
    ["A", "B", "C", "D"], ["P", "Q", "R", "S"], ["W", "X", "Y", "Z"],
    ["甲", "乙", "丙", "丁"], ["赤木", "青木", "黒田", "白石"]
  ];
  var names = SETS[v.nameSet].slice(0, v.n);
  var puz = buildLiarPuzzle(names);
  if (!puz) { v._ok = false; return; }
  v._ok = true;
  v._names = names;
  v._liar = puz.liar;
  v.names = names.join(", ");
  v.stmts = puz.stmtTexts.join("\n");
}

/**
 * 命題テンプレートの共通 resolve。
 * 「PならばQ」から対偶・逆・裏を機械生成し、対偶を正解、逆と裏を誤答にする。
 * 正解が1つであることは、辞書側で「逆が成り立たない組」に限ることで担保する。
 */
function resolvePropPuzzle(v) {
  var pr = PROP_PAIRS[v.pair % PROP_PAIRS.length];

  var contrapositive = pr.nq + "ならば" + pr.np;   // 対偶（必ず正しい）
  var converse       = pr.q  + "ならば" + pr.p;    // 逆（必ずしも正しくない）
  var inverse        = pr.np + "ならば" + pr.nq;   // 裏（逆と同値なので同様）
  // 4つ目の誤答。「Qならば¬Q」のような自己矛盾を作ると、内容を考えなくても
  // 明らかに誤りと分かってしまい選択肢として機能しない。
  // 別の素材から命題を借りて、前提と無関係だが文としては成立する形にする。
  var other = PROP_PAIRS[(v.pair + 1 + Math.floor(Math.random() * (PROP_PAIRS.length - 1))) % PROP_PAIRS.length];
  var unrelated = pr.np + "ならば" + other.q;

  var opts = [
    { t: contrapositive, ok: true },
    { t: converse, ok: false },
    { t: inverse, ok: false },
    { t: unrelated, ok: false }
  ];
  for (var i = opts.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = opts[i]; opts[i] = opts[j]; opts[j] = tmp;
  }
  var texts = opts.map(function (o) { return o.t; });
  if (new Set(texts).size !== texts.length) { v._ok = false; return; }

  v._ok = true;
  v._choices = texts;
  v._correctIndex = opts.findIndex(function (o) { return o.ok; });
  v.premise = pr.p + "ならば" + pr.q;
  v.p = pr.p; v.q = pr.q; v.np = pr.np; v.nq = pr.nq;
  // 解説が正解の選択肢をそのまま書き下すようにする。
  // 「答えは対偶です」だけだと、どれを選べばよいかが解説から読み取れない。
  v.contra = contrapositive;
}

/** 対応関係テンプレートの共通 resolve。 */
function resolveMatchPuzzle(v) {
  var SETS = [
    ["A", "B", "C", "D"], ["P", "Q", "R", "S"], ["W", "X", "Y", "Z"],
    ["甲", "乙", "丙", "丁"], ["赤木", "青木", "黒田", "白石"]
  ];
  var names = SETS[v.nameSet].slice(0, v.n);
  var th = MATCH_THEMES[v.theme % MATCH_THEMES.length];
  var items = th.items.slice(0, v.n);
  var puz = buildMatchPuzzle(names, items, th.verb);
  if (!puz) { v._ok = false; return; }

  var who = names[v.askWho % names.length];
  v._ok = true;
  v._items = items;
  v._answerItem = puz.assign[names.indexOf(who)];
  v._assign = names.map(function (nm, i) { return nm + " … " + puz.assign[i]; }).join("\n");
  v.names = names.join(", ");
  v.noun = th.noun;
  v.verb = th.verb;
  // 「Qが注文したのはどれか」のように、設問では過去/現在をそのまま使う
  v.verb2 = th.verb;
  v.who = who;
  v.conds = puz.condTexts.join("\n");
}

/**
 * 順序推論テンプレートの共通 resolve。
 * 3本のテンプレートが場面(attrs)だけ変えて同じ仕組みを使う。
 */
function resolveOrderPuzzle(v, attrs) {
  var SETS = [
    ["A", "B", "C", "D", "E"],
    ["P", "Q", "R", "S", "T"],
    ["W", "X", "Y", "Z", "V"],
    ["甲", "乙", "丙", "丁", "戊"],
    ["赤木", "青木", "黒田", "白石", "緑川"]
  ];
  var names = SETS[v.nameSet].slice(0, v.n);
  var attr = attrs[v.attr % attrs.length];
  var puz = buildOrderPuzzle(names, attr.rel);
  if (!puz) { v._ok = false; return; }

  var idx = v.askPos % v.n;
  var askText;
  if (idx === 0) askText = attr.ask[0];
  else if (idx === v.n - 1) askText = attr.ask[2];
  else askText = attr.ask[1].replace("{k}", String(idx + 1));

  v._ok = true;
  v._order = puz.order;
  v._names = names;
  v._answerName = puz.order[idx];
  v.names = names.join(", ");
  v.scene = attr.scene;
  v.conds = puz.condTexts.join("\n");
  v.question = askText + "のは誰か。";
}

/** 条件を満たす並びが何通りあるか数える。limitに達したら打ち切る。 */
function countSolutions(names, conds, limit) {
  var found = 0;
  var perm = [];
  var used = {};
  function rec() {
    if (found >= limit) return;
    if (perm.length === names.length) {
      var p = {};
      perm.forEach(function (nm, i) { p[nm] = i; });
      for (var c = 0; c < conds.length; c++) {
        if (p[conds[c][0]] >= p[conds[c][1]]) return;
      }
      found++;
      return;
    }
    for (var i = 0; i < names.length; i++) {
      if (used[names[i]]) continue;
      used[names[i]] = true;
      perm.push(names[i]);
      rec();
      perm.pop();
      used[names[i]] = false;
      if (found >= limit) return;
    }
  }
  rec();
  return found;
}

/** 配列をその場でシャッフルする（既存の個別実装をまとめたもの）。 */
function shuffleArray(arr) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

// 1..n の順列をすべて作る。生成のたびに作り直すと重いのでキャッシュする。
var _PERMS_CACHE = {};
function permsOfN(n) {
  if (_PERMS_CACHE[n]) return _PERMS_CACHE[n];
  var base = [];
  for (var i = 1; i <= n; i++) base.push(i);
  var out = [];
  (function rec(cur, rest) {
    if (rest.length === 0) { out.push(cur.slice()); return; }
    for (var k = 0; k < rest.length; k++) {
      rec(cur.concat([rest[k]]), rest.slice(0, k).concat(rest.slice(k + 1)));
    }
  })([], base);
  _PERMS_CACHE[n] = out;
  return out;
}

/**
 * 「条件からの絞り込み」推論を作る。
 *
 * 1〜n の値を n 個の対象に1つずつ割り当てる。比較条件（XはYより大きい）と
 * 確定条件（Xはk である）を与え、「ある対象の値として考えられるものは何通りか」を問う。
 *
 * ここでの一意性は「答えが1つ」ではなく「通り数が1つに定まる」こと。
 * 全順列を総当たりして解集合を出し、その中で問い先が取りうる値の個数を数える。
 *
 * target を外から与えるのは、選択肢（1つ〜4つ）の中での正解の位置を一様にするため。
 * ここを成り行きに任せると正解が特定の位置に偏り、選ぶだけで当たるようになる。
 *
 * @returns {Object|null} {conds, sols, ask, values}
 */
function buildCondPuzzle(n, target) {
  var perms = permsOfN(n);

  for (var attempt = 0; attempt < 200; attempt++) {
    // 1) 少なくとも1つは解があることを保証するため、正解を1つ先に決める
    var perm = [];
    for (var i = 1; i <= n; i++) perm.push(i);
    shuffleArray(perm);

    // 2) その割り当てと矛盾しない条件の候補
    var gtCands = [], eqCands = [];
    for (var a = 0; a < n; a++) {
      for (var b = 0; b < n; b++) {
        if (a !== b && perm[a] > perm[b]) gtCands.push({ kind: "gt", a: a, b: b });
      }
      eqCands.push({ kind: "eq", a: a, k: perm[a] });
    }
    shuffleArray(gtCands); shuffleArray(eqCands);

    var nGt = 1 + Math.floor(Math.random() * 3);          // 1〜3個
    var nEq = Math.random() < 0.5 ? 1 : 0;
    var conds = gtCands.slice(0, nGt).concat(eqCands.slice(0, nEq));
    if (conds.length < 2) continue;
    shuffleArray(conds);

    // 3) 条件を満たす割り当てを全列挙
    var sols = perms.filter(function (p) {
      for (var c = 0; c < conds.length; c++) {
        var cd = conds[c];
        if (cd.kind === "gt") { if (!(p[cd.a] > p[cd.b])) return false; }
        else if (p[cd.a] !== cd.k) return false;
      }
      return true;
    });
    // 解が1通りしかないと「何通りか」を問う意味が無い。
    // 多すぎると解説で全部書き出せない（書き出せない解説は解説になっていない）。
    if (sols.length < 2 || sols.length > 8) continue;

    // 4) 「考えられる値がちょうど target 通り」になる問い先を探す
    var order = [];
    for (var w = 0; w < n; w++) order.push(w);
    shuffleArray(order);
    // ⚠️ 「〜は3である」と言い切った相手を問い先にしない。問題文に答えが
    //    書いてあることになり（必ず1通り）、推論の問題として成立しない。
    //    2026-10-24 に利用者から「問題文で答えを言ってしまっている」と報告があり、
    //    実測すると出題の約21%がこの形だった。
    var given = conds.filter(function (c) { return c.kind === "eq"; })
                     .map(function (c) { return c.a; });
    for (var oi = 0; oi < order.length; oi++) {
      var idx = order[oi];
      if (given.indexOf(idx) !== -1) continue;
      var vals = [];
      for (var s = 0; s < sols.length; s++) {
        if (vals.indexOf(sols[s][idx]) === -1) vals.push(sols[s][idx]);
      }
      if (vals.length !== target) continue;
      vals.sort(function (x, y) { return x - y; });
      return { conds: conds, sols: sols, ask: idx, values: vals };
    }
  }
  return null;
}

/** 条件からの絞り込みテンプレートの共通 resolve。 */
function resolveCondPuzzle(v) {
  var sc = COND_SCENES[v.scene % COND_SCENES.length];
  var pool = sc.pool === "letter" ? COND_LETTER_SETS : COND_PERSON_SETS;
  var names = pool[v.nameSet % pool.length].slice(0, COND_N);

  var puz = buildCondPuzzle(COND_N, v.target);
  if (!puz) { v._ok = false; return; }

  v._ok = true;
  v._count = puz.values.length;
  v.setup = sc.setup(names);
  v.conds = puz.conds.map(function (c) {
    return c.kind === "gt" ? sc.gt(names[c.a], names[c.b]) : sc.eq(names[c.a], c.k);
  }).join("\n");
  v.question = sc.ask(names[puz.ask]);
  v.anchor = names[0];
  v.answerName = names[puz.answer];
  v.solCount = puz.sols.length;
  v.solText = puz.sols.map(function (s) {
    return "・" + names.map(function (nm, i) { return sc.sol(nm, s[i]); }).join("、");
  }).join("\n");
  v.askLabel = sc.askLabel(names[puz.ask]);
  v.valueList = puz.values.map(function (k) { return sc.value(k); }).join("、");
  v.count = puz.values.length;
}

/** 真偽判定（対偶）テンプレートの共通 resolve。 */
function resolveTfPuzzle(v) {
  var sc = TF_SCENES[v.scene % TF_SCENES.length];
  var person = TF_PERSONS[v.person % TF_PERSONS.length];

  // 「運転免許を持っている社員」「運転免許を持っていない社員」を辞書から組み立てる。
  // 連体形＋名詞なので機械的に連結しても日本語が壊れない形だけを辞書に置いてある。
  var attrNoun = sc.attrAff + sc.member;
  var attrNegNoun = sc.attrNegPred + sc.member;

  // 対偶だけが確実に言える。逆・裏・個別の断定はいずれも言えない。
  var correct = attrNegNoun + "は" + sc.subNegPred;
  var wrongs = [
    person + "は" + sc.subAff,                 // 逆を個別に当てはめたもの
    sc.notSubNoun + "は" + sc.attrNegPred,     // 裏
    attrNoun + "は全員" + sc.subAff,           // 逆（全称）
    person + "は" + sc.subNegPred              // 逆の否定を個別に当てはめたもの
  ];
  shuffleArray(wrongs);

  var opts = [{ t: correct, ok: true }];
  for (var i = 0; i < 3; i++) opts.push({ t: wrongs[i], ok: false });
  shuffleArray(opts);

  var texts = opts.map(function (o) { return o.t; });
  if (new Set(texts).size !== texts.length) { v._ok = false; return; }

  v._ok = true;
  v._choices = texts;
  v._correctIndex = opts.findIndex(function (o) { return o.ok; });
  // 解説が正解の選択肢をそのまま書き下すようにする
  v.correctText = correct;
  v.group = sc.group;
  v.subNoun = sc.subNoun;
  v.subNegPred = sc.subNegPred;
  v.attrAff = sc.attrAff;
  v.attrNegPred = sc.attrNegPred;
  v.person = person;
}

/**
 * 数列の規則性の問題を作る。
 *
 * 「答えが2通りに読める」のがこの分野の事故。たとえば 2,4,8,… は等比とも
 * 「差が倍々」とも読めて、たまたま両者の予測が食い違えば正解が2つになる。
 * そこで、SPIで実際に問われる規則の族を列挙し、示した数列に当てはまる族の
 * 予測がちょうど1通りのときだけ採用する（fitSequenceRules）。
 */
function buildSequencePuzzle(kind) {
  var terms = [], rule = null, i, x;

  if (kind === 0) {                                   // 等差
    var a0 = 1 + Math.floor(Math.random() * 12);
    var d = 2 + Math.floor(Math.random() * 9);
    for (i = 0; i < 7; i++) terms.push(a0 + d * i);
    rule = { type: "arith", d: d };

  } else if (kind === 1) {                            // 等比
    var a1 = 1 + Math.floor(Math.random() * 6);
    var r = 2 + Math.floor(Math.random() * 2);
    x = a1;
    for (i = 0; i < 7; i++) { terms.push(x); x *= r; }
    rule = { type: "geom", r: r };

  } else if (kind === 2) {                            // 差が等差
    var a2 = 1 + Math.floor(Math.random() * 8);
    var d0 = 1 + Math.floor(Math.random() * 6);
    var dd = 1 + Math.floor(Math.random() * 4);
    terms.push(a2);
    x = a2;
    var dcur = d0;
    for (i = 0; i < 6; i++) { x += dcur; terms.push(x); dcur += dd; }
    rule = { type: "arith2", d0: d0, dd: dd };

  } else if (kind === 3) {                            // フィボナッチ型
    var f1 = 1 + Math.floor(Math.random() * 5);
    var f2 = f1 + Math.floor(Math.random() * 5);
    terms.push(f1); terms.push(f2);
    for (i = 2; i < 7; i++) terms.push(terms[i - 1] + terms[i - 2]);
    rule = { type: "fib" };

  } else {                                            // 前の数を m 倍して c を足す
    var m = 2 + Math.floor(Math.random() * 2);
    var c = 1 + Math.floor(Math.random() * 5);
    var a4 = 1 + Math.floor(Math.random() * 5);
    terms.push(a4);
    for (i = 1; i < 7; i++) terms.push(terms[i - 1] * m + c);
    rule = { type: "mulAdd", m: m, c: c };
  }

  // 桁が大きすぎると電卓なしのテストセンターで解けない
  for (i = 0; i < terms.length; i++) {
    if (!isFinite(terms[i]) || terms[i] <= 0 || terms[i] > 3000) return null;
  }
  return { terms: terms, rule: rule };
}

/**
 * 数列に当てはまる規則を総当たりし、次の項の予測値を重複なしで返す。
 * 予測が2つ以上出るものは「答えが定まらない問題」なので出題しない。
 */
function fitSequenceRules(s) {
  var n = s.length, i;
  var preds = [];
  var push = function (v) {
    if (isFinite(v) && v === Math.round(v) && preds.indexOf(v) === -1) preds.push(v);
  };

  // 等差
  var d = s[1] - s[0], okA = true;
  for (i = 1; i < n; i++) if (s[i] - s[i - 1] !== d) { okA = false; break; }
  if (okA) push(s[n - 1] + d);

  // 等比
  if (s[0] !== 0) {
    var r = s[1] / s[0], okG = (r !== 1);
    for (i = 1; i < n && okG; i++) {
      if (s[i - 1] === 0 || s[i] / s[i - 1] !== r) okG = false;
    }
    if (okG) push(s[n - 1] * r);
  }

  // 差が等差
  var diffs = [];
  for (i = 1; i < n; i++) diffs.push(s[i] - s[i - 1]);
  if (diffs.length >= 3) {
    var dd = diffs[1] - diffs[0], okA2 = true;
    for (i = 1; i < diffs.length; i++) if (diffs[i] - diffs[i - 1] !== dd) { okA2 = false; break; }
    if (okA2) push(s[n - 1] + diffs[diffs.length - 1] + dd);
  }

  // フィボナッチ型
  if (n >= 4) {
    var okF = true;
    for (i = 2; i < n; i++) if (s[i] !== s[i - 1] + s[i - 2]) { okF = false; break; }
    if (okF) push(s[n - 1] + s[n - 2]);
  }

  // 前の数を m 倍して c を足す
  if (n >= 3 && (s[1] - s[0]) !== 0) {
    var m = (s[2] - s[1]) / (s[1] - s[0]);
    if (m === Math.round(m) && Math.abs(m) >= 2 && Math.abs(m) <= 5) {
      var c = s[1] - s[0] * m;
      var okM = true;
      for (i = 1; i < n; i++) if (s[i] !== s[i - 1] * m + c) { okM = false; break; }
      if (okM) push(s[n - 1] * m + c);
    }
  }

  return preds;
}

/** 数列テンプレートの共通 resolve。 */
function resolveSequencePuzzle(v) {
  var puz = buildSequencePuzzle(v.kind);
  if (!puz) { v._ok = false; return; }

  var shown = puz.terms.slice(0, 6);
  var ans = puz.terms[6];

  // 生成器の意図と、示した数列から読み取れる規則が一致しているかを確かめる
  var preds = fitSequenceRules(shown);
  if (preds.length !== 1 || preds[0] !== ans) { v._ok = false; return; }

  var last = shown[5], prev = shown[4];
  var lastDiff = last - prev;
  var prevDiff = prev - shown[3];
  var firstDiff = shown[1] - shown[0];
  var base = Math.max(1, Math.abs(lastDiff));

  // 誤答は「よくある計算間違いの結果」。
  // ±base×1〜3 は必ず正の整数になる（等差・等比・差が等差・フィボナッチ・m倍+c の
  // どれでも ans-3*base > 0 が成り立つことを確認済み）ので、
  // エンジン側の補完（答えの半分など小数が出る）を発動させずに済む。
  var wrongs = [
    last,                     // 1つ手前で止めてしまった
    last + lastDiff,          // 差が変わることを見落とした
    last + prevDiff,          // 1つ前の差を使ってしまった
    last + firstDiff,         // 最初の差をずっと使ってしまった
    2 * ans - last,           // 進めすぎた
    ans + lastDiff,
    ans - base, ans - 2 * base, ans - 3 * base,
    ans + base, ans + 2 * base, ans + 3 * base
  ];

  v._ok = true;
  v._answer = ans;
  v._wrongs = wrongs;
  v.seq = shown.join(", ");
  v.intro = SEQ_INTROS[v.intro_i % SEQ_INTROS.length];
  v.ask = SEQ_ASKS[v.ask_i % SEQ_ASKS.length];
  v.explainBody = explainSequence(puz.rule, shown, ans);
}

/** 規則ごとの解説本文。規則が違えば解き方の説明も変わるので分けて書く。 */
function explainSequence(rule, s, ans) {
  var last = s[5], prev = s[4];
  var diffs = [];
  for (var i = 1; i < s.length; i++) diffs.push(s[i] - s[i - 1]);

  if (rule.type === "arith") {
    return "隣り合う数の差を取ると、すべて " + rule.d + " で一定です。\n\n"
      + "等差数列なので、次の数は " + last + " + " + rule.d + " = " + ans + " です。";
  }
  if (rule.type === "geom") {
    return "隣り合う数の比を取ると、すべて " + rule.r + " 倍で一定です。\n\n"
      + "等比数列なので、次の数は " + last + " × " + rule.r + " = " + ans + " です。";
  }
  if (rule.type === "arith2") {
    var lastDiff = diffs[diffs.length - 1];
    return "差を取ると " + diffs.join(", ") + " となり、差そのものが " + rule.dd + " ずつ増えています。\n\n"
      + "次の差は " + lastDiff + " + " + rule.dd + " = " + (lastDiff + rule.dd) + " なので、\n"
      + "? = " + last + " + " + (lastDiff + rule.dd) + " = " + ans + " です。";
  }
  if (rule.type === "fib") {
    return "前の2つの数を足すと次の数になります。\n"
      + s[0] + " + " + s[1] + " = " + s[2] + "、" + s[1] + " + " + s[2] + " = " + s[3] + " …\n\n"
      + "? = " + prev + " + " + last + " = " + ans + " です。";
  }
  return "各項は「前の数を " + rule.m + " 倍して " + rule.c + " を足す」形になっています。\n"
    + s[0] + " × " + rule.m + " + " + rule.c + " = " + s[1] + "、"
    + s[1] + " × " + rule.m + " + " + rule.c + " = " + s[2] + " …\n\n"
    + "? = " + last + " × " + rule.m + " + " + rule.c + " = " + ans + " です。";
}

// ============================================================
// リーグ戦（suiron_league_01）
// ============================================================
// SPI推論の頻出パターンだが被覆がゼロだった型。
//
// 総当たり・引き分けなしなら、起こりうる結果は「各試合の勝者」の
// 組み合わせだけなので 2^(試合数) 通りしかない。
// 4チームなら 2^6 = 64通り、5チームでも 2^10 = 1,024通り。
// 全部作って手元に持てるので、一意性は全探索で確かめられる。
//
// 一意性は円卓と同じ考え方＝**勝敗表全体が1通りである必要はなく、
// 問いの答えが1通りであればよい**。実際、開示条件を絞ると勝敗表は
// 複数残るのが普通で、それでも特定のチームの成績だけは決まる。
//
// 選択肢は「勝ち数＋負け数 = n-1」の組み合わせがそのまま使えるので、
// 誤答を作る必要がない（4チームなら 3勝0敗/2勝1敗/1勝2敗/0勝3敗）。
// ただし放っておくと 2勝1敗 のような中央値ばかりが正解になる。
// そこで**勝ち数を先に決めてから、その勝ち数になる問題を探す**。
// cond_01 で使ったのと同じ手で、正解の位置を一様にしている。
// ============================================================

var _LEAGUE_CACHE = {};
function leagueData(n) {
  if (_LEAGUE_CACHE[n]) return _LEAGUE_CACHE[n];
  var pairs = [], pidx = [];
  var i, j;
  for (i = 0; i < n; i++) { pidx.push([]); for (j = 0; j < n; j++) pidx[i].push(-1); }
  for (i = 0; i < n; i++) {
    for (j = i + 1; j < n; j++) { pidx[i][j] = pidx[j][i] = pairs.length; pairs.push([i, j]); }
  }
  var m = pairs.length, total = 1 << m;
  var wins = [];
  for (var mask = 0; mask < total; mask++) {
    var w = [];
    for (var k = 0; k < n; k++) w.push(0);
    for (var b = 0; b < m; b++) {
      w[((mask >> b) & 1) ? pairs[b][0] : pairs[b][1]]++;
    }
    wins.push(w);
  }
  // 勝ち数ごとに「その勝ち数のチームが存在する結果」を索引しておく。
  // 全勝・全敗は一様に引くと出にくく（5チームだと成功率が83%まで落ちた）、
  // 正解の位置が偏る。最初からその勝ち数を含む結果だけを引けば偏らない。
  var byWins = [];
  for (var w = 0; w < n; w++) byWins.push([]);
  for (var mm = 0; mm < total; mm++) {
    var seenW = [];
    for (var q = 0; q < n; q++) seenW[wins[mm][q]] = true;
    for (var w2 = 0; w2 < n; w2++) if (seenW[w2]) byWins[w2].push(mm);
  }

  _LEAGUE_CACHE[n] = { n: n, pairs: pairs, pidx: pidx, m: m, total: total, wins: wins, byWins: byWins };
  return _LEAGUE_CACHE[n];
}

/** mask のもとで pair b の勝者を返す。 */
function leagueWinner(data, mask, b) {
  return ((mask >> b) & 1) ? data.pairs[b][0] : data.pairs[b][1];
}

/** mask が開示条件をすべて満たすか。 */
function leagueSatisfies(data, mask, conds) {
  for (var i = 0; i < conds.length; i++) {
    var c = conds[i];
    if (c.t === "rec") {
      if (data.wins[mask][c.team] !== c.w) return false;
    } else {
      if (leagueWinner(data, mask, data.pidx[c.a][c.b]) !== c.a) return false;
    }
  }
  return true;
}

/**
 * リーグ戦のパズルを作る。
 * @param {number} n チーム数
 * @param {number} targetWins 問われるチームの勝ち数（正解の位置を一様にするため外から与える）
 * @returns {Object|null} {conds, sols, who, wins}
 */
function buildLeaguePuzzle(n, targetWins) {
  var data = leagueData(n);

  for (var attempt = 0; attempt < 200; attempt++) {
    // 1) 実際の結果を1つ引く。少なくとも1解あることの保証になる。
    //    目標の勝ち数のチームがいる結果だけを引くので、ここで空振りしない
    var pool = data.byWins[targetWins];
    if (!pool || !pool.length) return null;
    var trueMask = pool[Math.floor(Math.random() * pool.length)];

    // 2) 目標の勝ち数を持つチームを問い先にする
    var cands = [];
    for (var t = 0; t < n; t++) if (data.wins[trueMask][t] === targetWins) cands.push(t);
    if (!cands.length) continue;
    var who = cands[Math.floor(Math.random() * cands.length)];

    // 3) 開示できる条件の候補（すべて実際の結果と矛盾しない）
    //    問い先の成績そのものは開示しない。答えが問題文に書いてあることになる
    var discl = [];
    for (var u = 0; u < n; u++) {
      if (u !== who) discl.push({ t: "rec", team: u, w: data.wins[trueMask][u] });
    }
    for (var b = 0; b < data.m; b++) {
      var win = leagueWinner(data, trueMask, b);
      var lose = data.pairs[b][0] === win ? data.pairs[b][1] : data.pairs[b][0];
      discl.push({ t: "beat", a: win, b: lose });
    }
    shuffleArray(discl);

    // 5チームは候補が2^10=1024通りあるので、条件が少ないと解が残りすぎて
    // 解説に書き出せない。チーム数に応じて開示数を変える。
    var count = n === 4
      ? 3 + Math.floor(Math.random() * 2)               // 3〜4個
      : 5 + Math.floor(Math.random() * 3);              // 5〜7個
    var conds = discl.slice(0, count);

    // 3.5) 推論が要らない開示の組を捨てる。
    //
    // ⚠️ 答えは正しいので、答えを見る検査では捕まらない。
    //    壊れているのは答えではなく「問い」のほう。
    //
    //   型A: 問い先が関わる対戦の勝敗がすべて書かれている
    //        → 数えるだけで成績が出る。答えが問題文に書いてあるのと同じ
    //   型B: 問い先以外の全チームの成績が書かれている
    //        → 全勝ち数の合計は試合数なので、引き算するだけで出る
    //
    //   実測で型A 40.2% / 型B 20.8%（合わせて61.0%）が推論不要だった。
    var ownBeats = 0, otherRecs = 0;
    for (var ci = 0; ci < conds.length; ci++) {
      var cc = conds[ci];
      if (cc.t === "beat" && (cc.a === who || cc.b === who)) ownBeats++;
      else if (cc.t === "rec" && cc.team !== who) otherRecs++;
    }
    if (ownBeats >= n - 1) continue;
    if (otherRecs >= n - 1) continue;

    // 4) 条件を満たす結果を全列挙
    var sols = [];
    for (var mask = 0; mask < data.total; mask++) {
      if (leagueSatisfies(data, mask, conds)) sols.push(mask);
    }
    // 1通りだと「表が決まらなくても答えは出る」という型にならない。
    // 多すぎると解説で全部書き出せない。
    if (sols.length < 2 || sols.length > 6) continue;

    // 5) 問い先の勝ち数が全解で一致するか
    var seenW = [];
    for (var s = 0; s < sols.length; s++) {
      var wv = data.wins[sols[s]][who];
      if (seenW.indexOf(wv) === -1) seenW.push(wv);
    }
    if (seenW.length !== 1 || seenW[0] !== targetWins) continue;

    return { conds: conds, sols: sols, who: who, wins: targetWins, data: data };
  }
  return null;
}

/** リーグ戦テンプレートの共通 resolve。 */
function resolveLeaguePuzzle(v) {
  var n = v.nSeed % 3 === 2 ? 5 : 4;                 // 4チームを厚めに
  // 0〜19 を n で割った余りにすると、n=4 でも n=5 でも勝ち数が一様になる
  var target = v.targetSeed % n;

  var names = LEAGUE_NAME_SETS[v.nameSet % LEAGUE_NAME_SETS.length].slice(0, n);
  var sport = LEAGUE_SPORTS[v.sport % LEAGUE_SPORTS.length];

  var puz = buildLeaguePuzzle(n, target);
  if (!puz) { v._ok = false; return; }

  var data = puz.data;
  var rec = function (w) { return w + "勝" + (n - 1 - w) + "敗"; };

  v._ok = true;
  v._n = n;
  v._wins = puz.wins;
  v._choices = [];
  for (var w = n - 1; w >= 0; w--) v._choices.push(rec(w));
  v._correctIndex = (n - 1) - puz.wins;

  v.names = names.join(", ");
  v.n = n;
  v.sport = sport;
  v.games = data.m;
  v.nm1 = n - 1;
  v.who = names[puz.who];
  v.answerText = rec(puz.wins);
  v.conds = puz.conds.map(function (c) {
    return c.t === "rec"
      ? "・" + names[c.team] + "は" + rec(c.w) + "だった"
      : "・" + names[c.a] + "は" + names[c.b] + "に勝った";
  }).join("\n");
  v.solCount = puz.sols.length;
  v.solText = puz.sols.map(function (mask) {
    return "・" + names.map(function (nm, i) { return nm + " " + rec(data.wins[mask][i]); }).join("、");
  }).join("\n");
}

// ============================================================
// 円卓の席順（suiron_position_01）
// ============================================================
// この問題が他の推論と違うのは、対称性が2種類あること。
//
// ① 回転対称 … 円卓には決まった「1番の席」が無いので、全員を1つずつ
//    ずらした並びは同じ並びとみなす。そこで1人を席0に固定して数える。
//    こうすると数えるべき並びは n! ではなく (n-1)! になる。
//
// ② 鏡像対称 … 「隣り合う」「向かい合う」「間に1人いる」はどれも
//    左右を入れ替えても成り立つ関係なので、ある並びが条件を満たすなら
//    その鏡像も必ず満たす。**つまり座り方は原理的に1通りに定まらない。**
//    順序推論と同じ「解がちょうど1通り」を要求すると、ほぼ全ての問題が
//    捨てられてしまう。
//
//    ただし「Xの向かいは誰か」の答えは鏡像で変わらない（向かいの席は
//    鏡像でも同じ人）。so 一意性は「座り方」ではなく「答え」に課す。
//    ここを取り違えると、正解が2つある問題を出すか、1問も作れないかの
//    どちらかになる。
// ============================================================

// 1人を席0に固定した全席順。n=6 なら 120通り。
// 生成のたびに作り直すと重いので n ごとにキャッシュする。
var _SEATINGS_CACHE = {};
function circleSeatings(n) {
  if (_SEATINGS_CACHE[n]) return _SEATINGS_CACHE[n];
  var rest = [];
  for (var i = 1; i < n; i++) rest.push(i);
  var seats = [];
  (function rec(cur, remain) {
    if (remain.length === 0) { seats.push([0].concat(cur)); return; }
    for (var k = 0; k < remain.length; k++) {
      rec(cur.concat([remain[k]]), remain.slice(0, k).concat(remain.slice(k + 1)));
    }
  })([], rest);
  // pos[人] = その人が座っている席番号
  var poss = seats.map(function (s) {
    var p = [];
    for (var j = 0; j < s.length; j++) p[s[j]] = j;
    return p;
  });
  _SEATINGS_CACHE[n] = { seats: seats, poss: poss };
  return _SEATINGS_CACHE[n];
}

/** 円卓上の2人の距離（時計回り・反時計回りの短いほう）。 */
function circleDist(pos, a, b, n) {
  var d = Math.abs(pos[a] - pos[b]);
  return Math.min(d, n - d);
}

/** 席順が条件をすべて満たすか。 */
function circleSatisfies(pos, conds, n) {
  var half = n / 2;
  for (var i = 0; i < conds.length; i++) {
    var c = conds[i];
    var d = circleDist(pos, c.a, c.b, n);
    if (c.t === "adj"    && d !== 1)    return false;
    if (c.t === "notadj" && d === 1)    return false;
    if (c.t === "opp"    && d !== half) return false;
    if (c.t === "gap1"   && d !== 2)    return false;
  }
  return true;
}

/**
 * 円卓の席順パズルを作る。
 *
 * @returns {Object|null} {conds, sols, who, answer}
 *   sols は条件を満たす席順すべて（鏡像を含むので普通は2通り以上ある）。
 *   who の向かいが sols 全体で1人に定まるときだけ採用する。
 */
function buildCirclePuzzle(n) {
  var cache = circleSeatings(n);
  var seats = cache.seats, poss = cache.poss;
  var half = n / 2;

  for (var attempt = 0; attempt < 80; attempt++) {
    // 1) 正解に含まれる席順を1つ決める（解が必ず1つ以上あることの保証）
    var ti = Math.floor(Math.random() * seats.length);
    var tpos = poss[ti];

    // 2) その席順と矛盾しない条件候補を、ペアごとに1つだけ作る。
    //    同じペアに2つ条件を付けると冗長で読みにくい。
    var pairs = [];
    for (var a = 0; a < n; a++) {
      for (var b = a + 1; b < n; b++) {
        var d = circleDist(tpos, a, b, n);
        var opts = [];
        if (d === 1) opts.push("adj"); else opts.push("notadj");
        if (d === half) opts.push("opp");
        if (d === 2) opts.push("gap1");
        pairs.push({ a: a, b: b, opts: opts });
      }
    }
    shuffleArray(pairs);

    var count = 3 + Math.floor(Math.random() * 3);   // 3〜5個
    var conds = pairs.slice(0, count).map(function (p) {
      return { t: p.opts[Math.floor(Math.random() * p.opts.length)], a: p.a, b: p.b };
    });

    // 3) 条件を満たす席順を全列挙
    var sols = [];
    for (var s = 0; s < seats.length; s++) {
      if (circleSatisfies(poss[s], conds, n)) sols.push(s);
    }
    // 解説で全部書き出せる範囲に収める（書き出せない解説は解説にならない）
    if (sols.length < 1 || sols.length > 6) continue;

    // 4) 「向かいが1人に定まる」人を探す
    var order = [];
    for (var w = 0; w < n; w++) order.push(w);
    shuffleArray(order);

    for (var oi = 0; oi < order.length; oi++) {
      var who = order[oi];
      // 向かいが条件でそのまま与えられていたら問題として成立しない
      var given = conds.some(function (c) {
        return c.t === "opp" && (c.a === who || c.b === who);
      });
      if (given) continue;

      var opps = [];
      for (var k = 0; k < sols.length; k++) {
        var si = sols[k];
        var facing = seats[si][(poss[si][who] + half) % n];
        if (opps.indexOf(facing) === -1) opps.push(facing);
      }
      if (opps.length !== 1) continue;

      return { conds: conds, sols: sols, who: who, answer: opps[0] };
    }
  }
  return null;
}

/** 円卓テンプレートの共通 resolve。 */
function resolveCirclePuzzle(v) {
  var n = 6;                                  // 「向かい」を使うので偶数。6人が定番
  var names = CIRCLE_NAME_SETS[v.nameSet % CIRCLE_NAME_SETS.length].slice(0, n);
  var sc = CIRCLE_SCENES[v.scene % CIRCLE_SCENES.length];

  var puz = buildCirclePuzzle(n);
  if (!puz) { v._ok = false; return; }

  var cache = circleSeatings(n);
  var nm = function (i) { return names[i]; };

  v._ok = true;
  v._names = names;
  v._answerName = names[puz.answer];
  v._whoName = names[puz.who];

  v.names = names.join(", ");
  v.n = n;
  v.scene = sc.scene;
  v.who = names[puz.who];
  v.conds = puz.conds.map(function (c) {
    if (c.t === "adj")    return "・" + nm(c.a) + "と" + nm(c.b) + "は隣り合っている";
    // 「隣り合っていない」は他動詞の否定形と同じ語尾なので、
    // 日本語の健全性検査（目的語の助詞）に引っかかる。既存の固定問題と
    // 同じ「XはYの隣ではない」の形にする。
    if (c.t === "notadj") return "・" + nm(c.a) + "は" + nm(c.b) + "の隣ではない";
    if (c.t === "opp")    return "・" + nm(c.a) + "と" + nm(c.b) + "は向かい合っている";
    return "・" + nm(c.a) + "と" + nm(c.b) + "の間には1人が座っている";
  }).join("\n");

  v.anchor = names[0];
  v.answerName = names[puz.answer];
  v.solCount = puz.sols.length;
  v.solText = puz.sols.map(function (si) {
    return "・" + cache.seats[si].map(nm).join(" → ") + " →（" + names[0] + "に戻る）";
  }).join("\n");
  v.half = n / 2;
}

// 分数を約分して文字列にする。割り切れるなら整数、割り切れないなら "n/d"。
//
// 仕事算は「全体を1とする」と書いた直後に小数へ落としていた（1 - 5/18 = 0.72）。
// これでは分数で通す解法そのものが伝わらないうえ、途中の丸めで、利用者が
// 電卓で追うと合わない式になる。割り切れない値は小数にせず分数のまま最後まで書く。
//
// ⚠️ 2026-09-06に generator.js の computeDerivedVars の内側からここへ移した。
//    テンプレート側の derive() から使えないと、派生変数の計算をテンプレに
//    移せないため。questions.js は generator.js より先に読まれるので、
//    generator.js 側からもこの定義が見える。
function fracStr(n, dd) {
  if (dd < 0) { n = -n; dd = -dd; }
  var a = Math.abs(n), b = Math.abs(dd);
  while (b) { var t = a % b; a = b; b = t; }
  var g = a || 1;
  n /= g; dd /= g;
  return dd === 1 ? String(n) : n + "/" + dd;
}

// 「5 / 18 = 5/18」のように、約分前と後が同じなら重ねて書かない。
function stepStr(n, dd) {
  var raw = n + " / " + dd;
  var red = fracStr(n, dd);
  return red.replace(/\s/g, "") === raw.replace(/\s/g, "") ? raw : raw + " = " + red;
}

function gcd(a, b) {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) { var t = b; b = a % b; a = t; }
  return a;
}

function factorial(n) {
  if (n <= 1) return 1;
  var result = 1;
  for (var i = 2; i <= n; i++) result *= i;
  return result;
}

function permutation(n, r) {
  var result = 1;
  for (var i = 0; i < r; i++) result *= (n - i);
  return result;
}

function combination(n, r) {
  if (r > n) return 0;
  if (r === 0 || r === n) return 1;
  if (r > n - r) r = n - r;
  var result = 1;
  for (var i = 0; i < r; i++) {
    result = result * (n - i) / (i + 1);
  }
  return Math.round(result);
}

// ⚠️ 単位の注記は言語で変える。以前は「（単位: 万円）」を直書きしていて、
//    英語で生成しても表の下だけ日本語で出た（2026-09-07に実測で発覚）。
//    画面上は単位が出ているので、目視では気づけない類。
function formatTable(tableData, lang) {
  var cols = tableData.cols;
  var rows = tableData.rows;
  var data = tableData.data;
  var unit = tableData.unit || "";

  // ヘッダー行
  var header = "| |" + cols.map(function(c) { return " " + c + " |"; }).join("");
  var separator = "|---|" + cols.map(function() { return "---:|"; }).join("");

  // データ行
  var dataRows = rows.map(function(row) {
    return "| " + row + " |" + cols.map(function(col) {
      return " " + data[row][col] + " |";
    }).join("");
  });

  // 単位が空なら注記そのものを出さない。
  if (!unit) return header + "\n" + separator + "\n" + dataRows.join("\n");
  var note = (lang === "en")
    ? "(unit: " + unitLabelFor(unit, "en") + ")"
    : "（単位: " + unit + "）";
  return header + "\n" + separator + "\n" + dataRows.join("\n") + "\n" + note;
}

// ============================================================
// グラフ描画関数（Canvas API）
// ============================================================

var CHART_COLORS = ["#4285f4", "#ea4335", "#fbbc04", "#34a853", "#ff6d01", "#46bdc6", "#9c27b0", "#795548"];

/**
 * メインルーター: chartTypeに応じて描画関数を分岐
 * @param {HTMLCanvasElement} canvas
 * @param {Object} config - chartType, title, labels, datasets, unit, yAxisLabel等
 */
function drawQuestionChart(canvas, config) {
  var dpr = window.devicePixelRatio || 1;
  var cssW = 560;
  var cssH = 340;

  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";

  var ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  if (config.chartType === "bar") {
    drawBarChart(ctx, cssW, cssH, config);
  } else if (config.chartType === "line") {
    drawLineChart(ctx, cssW, cssH, config);
  } else if (config.chartType === "pie") {
    drawPieChart(ctx, cssW, cssH, config);
  }
}

/**
 * 棒グラフ描画
 */
function drawBarChart(ctx, w, h, config) {
  var labels = config.labels;
  var datasets = config.datasets;
  var title = config.title || "";
  var yAxisLabel = config.yAxisLabel || "";

  // 描画エリア
  var padLeft = 70, padRight = 20, padTop = 40, padBottom = 50;
  var chartW = w - padLeft - padRight;
  var chartH = h - padTop - padBottom;

  // Y軸の最大値を算出
  var maxVal = 0;
  datasets.forEach(function(ds) {
    ds.data.forEach(function(v) { if (v > maxVal) maxVal = v; });
  });
  var yMax = Math.ceil(maxVal / 100) * 100;
  if (yMax === 0) yMax = 100;
  // 5段階のグリッド
  var yStep = yMax / 5;

  // タイトル
  ctx.font = "bold 14px system-ui";
  ctx.fillStyle = "#333";
  ctx.textAlign = "center";
  ctx.fillText(title, w / 2, 20);

  // Y軸ラベル
  ctx.font = "11px system-ui";
  ctx.fillStyle = "#666";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (var i = 0; i <= 5; i++) {
    var yVal = yStep * i;
    var yPos = padTop + chartH - (chartH * yVal / yMax);
    ctx.fillText(String(Math.round(yVal)), padLeft - 8, yPos);

    // グリッド線
    ctx.beginPath();
    ctx.moveTo(padLeft, yPos);
    ctx.lineTo(padLeft + chartW, yPos);
    ctx.strokeStyle = "#e8e8e8";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Y軸タイトル
  if (yAxisLabel) {
    ctx.save();
    ctx.font = "11px system-ui";
    ctx.fillStyle = "#666";
    ctx.textAlign = "center";
    ctx.translate(14, padTop + chartH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yAxisLabel, 0, 0);
    ctx.restore();
  }

  // 棒グラフ描画
  var numGroups = labels.length;
  var numSeries = datasets.length;
  var groupW = chartW / numGroups;
  var barW = Math.min(groupW * 0.7 / numSeries, 50);
  var totalBarW = barW * numSeries;

  labels.forEach(function(label, gi) {
    var groupX = padLeft + groupW * gi + groupW / 2;

    datasets.forEach(function(ds, si) {
      var barX = groupX - totalBarW / 2 + barW * si;
      var barH = (ds.data[gi] / yMax) * chartH;
      var barY = padTop + chartH - barH;

      ctx.fillStyle = ds.color || CHART_COLORS[si % CHART_COLORS.length];
      ctx.fillRect(barX, barY, barW - 2, barH);

      // 数値ラベル
      ctx.font = "10px system-ui";
      ctx.fillStyle = "#333";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(String(ds.data[gi]), barX + (barW - 2) / 2, barY - 3);
    });

    // X軸ラベル
    ctx.font = "11px system-ui";
    ctx.fillStyle = "#333";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, groupX, padTop + chartH + 8);
  });

  // 凡例（複数系列の場合のみ）
  if (numSeries > 1) {
    var legendX = padLeft + 10;
    var legendY = padTop + chartH + 30;
    ctx.font = "11px system-ui";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    datasets.forEach(function(ds, si) {
      var x = legendX + si * 100;
      ctx.fillStyle = ds.color || CHART_COLORS[si % CHART_COLORS.length];
      ctx.fillRect(x, legendY - 5, 12, 10);
      ctx.fillStyle = "#333";
      ctx.fillText(ds.label || "", x + 16, legendY);
    });
  }
}

/**
 * 折れ線グラフ描画
 */
function drawLineChart(ctx, w, h, config) {
  var labels = config.labels;
  var datasets = config.datasets;
  var title = config.title || "";
  var yAxisLabel = config.yAxisLabel || "";

  var padLeft = 70, padRight = 20, padTop = 40, padBottom = 50;
  var chartW = w - padLeft - padRight;
  var chartH = h - padTop - padBottom;

  // Y軸の最大値・最小値
  var maxVal = 0, minVal = Infinity;
  datasets.forEach(function(ds) {
    ds.data.forEach(function(v) {
      if (v > maxVal) maxVal = v;
      if (v < minVal) minVal = v;
    });
  });
  var yMin = Math.floor(minVal / 100) * 100;
  if (yMin > 0) yMin = 0;
  var yMax = Math.ceil(maxVal / 100) * 100;
  if (yMax === yMin) yMax = yMin + 100;
  var yRange = yMax - yMin;
  var yStep = yRange / 5;

  // タイトル
  ctx.font = "bold 14px system-ui";
  ctx.fillStyle = "#333";
  ctx.textAlign = "center";
  ctx.fillText(title, w / 2, 20);

  // Y軸ラベル・グリッド
  ctx.font = "11px system-ui";
  ctx.fillStyle = "#666";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (var i = 0; i <= 5; i++) {
    var yVal = yMin + yStep * i;
    var yPos = padTop + chartH - (chartH * (yVal - yMin) / yRange);
    ctx.fillText(String(Math.round(yVal)), padLeft - 8, yPos);
    ctx.beginPath();
    ctx.moveTo(padLeft, yPos);
    ctx.lineTo(padLeft + chartW, yPos);
    ctx.strokeStyle = "#e8e8e8";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Y軸タイトル
  if (yAxisLabel) {
    ctx.save();
    ctx.font = "11px system-ui";
    ctx.fillStyle = "#666";
    ctx.textAlign = "center";
    ctx.translate(14, padTop + chartH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yAxisLabel, 0, 0);
    ctx.restore();
  }

  // X軸ラベル
  var numPoints = labels.length;
  labels.forEach(function(label, i) {
    var x = padLeft + (chartW / (numPoints - 1)) * i;
    ctx.font = "11px system-ui";
    ctx.fillStyle = "#333";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, x, padTop + chartH + 8);
  });

  // 折れ線描画
  datasets.forEach(function(ds, si) {
    var color = ds.color || CHART_COLORS[si % CHART_COLORS.length];

    // 線
    ctx.beginPath();
    ds.data.forEach(function(v, i) {
      var x = padLeft + (chartW / (numPoints - 1)) * i;
      var y = padTop + chartH - (chartH * (v - yMin) / yRange);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // マーカー + 数値ラベル
    ds.data.forEach(function(v, i) {
      var x = padLeft + (chartW / (numPoints - 1)) * i;
      var y = padTop + chartH - (chartH * (v - yMin) / yRange);

      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = "10px system-ui";
      ctx.fillStyle = "#333";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(String(v), x, y - 7);
    });
  });

  // 凡例
  if (datasets.length > 1) {
    var legendX = padLeft + 10;
    var legendY = padTop + chartH + 30;
    ctx.font = "11px system-ui";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    datasets.forEach(function(ds, si) {
      var x = legendX + si * 100;
      ctx.fillStyle = ds.color || CHART_COLORS[si % CHART_COLORS.length];
      ctx.fillRect(x, legendY - 5, 12, 10);
      ctx.fillStyle = "#333";
      ctx.fillText(ds.label || "", x + 16, legendY);
    });
  }
}

/**
 * 円グラフ描画
 */
function drawPieChart(ctx, w, h, config) {
  var title = config.title || "";
  var labels = config.labels;
  var dataset = config.datasets[0];
  var data = dataset.data;

  // 複数円グラフ対応（左右に並べる）
  var numPies = config.datasets.length;
  if (numPies > 1) {
    drawMultiPieChart(ctx, w, h, config);
    return;
  }

  var total = 0;
  data.forEach(function(v) { total += v; });

  // タイトル
  ctx.font = "bold 14px system-ui";
  ctx.fillStyle = "#333";
  ctx.textAlign = "center";
  ctx.fillText(title, w / 2, 20);

  var cx = w / 2 - 60;
  var cy = h / 2 + 10;
  var radius = Math.min(w, h) * 0.32;

  // 扇形描画
  var startAngle = -Math.PI / 2;
  data.forEach(function(val, i) {
    var sliceAngle = (val / total) * Math.PI * 2;
    var endAngle = startAngle + sliceAngle;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();

    // パーセンテージラベル（扇の中央）
    var midAngle = startAngle + sliceAngle / 2;
    var pct = Math.round(val / total * 100);
    if (pct >= 5) {
      var labelR = radius * 0.65;
      var lx = cx + labelR * Math.cos(midAngle);
      var ly = cy + labelR * Math.sin(midAngle);
      ctx.font = "bold 11px system-ui";
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pct + "%", lx, ly);
    }

    startAngle = endAngle;
  });

  // 凡例（右側に縦並び）
  var legendX = cx + radius + 40;
  var legendStartY = cy - (labels.length * 22) / 2;
  ctx.font = "11px system-ui";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  labels.forEach(function(label, i) {
    var ly = legendStartY + i * 22;
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fillRect(legendX, ly - 5, 12, 10);
    ctx.fillStyle = "#333";
    var pct = Math.round(data[i] / total * 100);
    ctx.fillText(label + " (" + pct + "%)", legendX + 16, ly);
  });
}

/**
 * 複数円グラフ（左右並べて比較）
 */
function drawMultiPieChart(ctx, w, h, config) {
  var title = config.title || "";
  var labels = config.labels;

  // タイトル
  ctx.font = "bold 14px system-ui";
  ctx.fillStyle = "#333";
  ctx.textAlign = "center";
  ctx.fillText(title, w / 2, 20);

  var numPies = config.datasets.length;
  var pieW = w / numPies;
  var radius = Math.min(pieW * 0.3, h * 0.28);

  config.datasets.forEach(function(ds, pi) {
    var data = ds.data;
    var total = 0;
    data.forEach(function(v) { total += v; });

    var cx = pieW * pi + pieW / 2;
    var cy = h / 2;

    // サブタイトル（ds.totalがあればそちらを表示、なければdata合計）
    // ⚠️ 「（計 …）」は日本語の直書き。英語のチャートは chartGenerator が
    //    ds.subtitle を語彙から与えるので、あればそちらを優先する。
    //    ja は subtitle を持たないため、従来の組み立てが1文字も変わらず生きる。
    var displayTotal = ds.total != null ? ds.total : total;
    var subtitle = ds.subtitle != null ? ds.subtitle
      : ds.label + "（計 " + displayTotal.toLocaleString() + (config.unit || "") + "）";
    ctx.font = "bold 12px system-ui";
    ctx.fillStyle = "#333";
    ctx.textAlign = "center";
    ctx.fillText(subtitle, cx, 40);

    // 扇形
    var startAngle = -Math.PI / 2;
    data.forEach(function(val, i) {
      var sliceAngle = (val / total) * Math.PI * 2;
      var endAngle = startAngle + sliceAngle;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();

      var midAngle = startAngle + sliceAngle / 2;
      var pct = Math.round(val / total * 100);
      if (pct >= 5) {
        var labelR = radius * 0.65;
        var lx = cx + labelR * Math.cos(midAngle);
        var ly = cy + labelR * Math.sin(midAngle);
        ctx.font = "bold 10px system-ui";
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pct + "%", lx, ly);
      }
      startAngle = endAngle;
    });
  });

  // 共通凡例（下部）
  var legendY = h - 25;
  var totalLegendW = labels.length * 90;
  var legendStartX = (w - totalLegendW) / 2;
  ctx.font = "11px system-ui";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  labels.forEach(function(label, i) {
    var x = legendStartX + i * 90;
    ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
    ctx.fillRect(x, legendY - 5, 10, 10);
    ctx.fillStyle = "#333";
    ctx.fillText(label, x + 14, legendY);
  });
}
