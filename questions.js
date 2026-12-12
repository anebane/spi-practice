// ⚠️ このファイルは tools/build-questions.js が生成しています。
// 直接編集せず src/questions/ を編集して `node tools/build-questions.js` を実行してください。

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

// 順序推論で使う「場面 / 条件の言い回し / 設問の言い回し」。
// 3本のテンプレートで別々の場面を担当させ、内容が重ならないようにする。
// 命題の素材。「Pならば Q」の形で、P/Q それぞれに肯定形と否定形を持たせる。
// 否定形を機械生成すると日本語が壊れるので、辞書に書いておく。
// 【重要】P と Q は「PならばQ」が成り立ち、かつ「QならばP」が成り立たない組にすること。
//         逆が成り立つ組を入れると、誤答（逆）も正しくなってしまい正解が2つになる。
var PROP_PAIRS = [
  { p: "雨が降る",         np: "雨が降らない",         q: "地面が濡れる",       nq: "地面が濡れない" },
  { p: "犬を飼っている",   np: "犬を飼っていない",     q: "動物が好きだ",       nq: "動物が好きではない" },
  { p: "この店に行く",     np: "この店に行かない",     q: "駅前を通る",         nq: "駅前を通らない" },
  { p: "合格する",         np: "合格しない",           q: "試験を受けている",   nq: "試験を受けていない" },
  { p: "マラソンを完走した", np: "マラソンを完走していない", q: "体力がある",     nq: "体力がない" },
  { p: "この本を読んだ",   np: "この本を読んでいない", q: "内容を知っている",   nq: "内容を知らない" },
  { p: "免許を持っている", np: "免許を持っていない",   q: "試験に合格した",     nq: "試験に合格していない" },
  { p: "海外に住んでいた", np: "海外に住んでいなかった", q: "パスポートを取得した", nq: "パスポートを取得していない" }
];

// 対応関係の題材。人数と項目数は必ず一致させる。
// 「〜を選んでいない」の形に載る題材だけを置く。
// 「住まい」は助詞が「に」なので同じ型に載らず、混ぜると日本語が壊れる。
var MATCH_THEMES = [
  { noun: "ペット",   verb: "飼っている", items: ["犬", "猫", "鳥", "うさぎ"] },
  { noun: "スポーツ", verb: "している",   items: ["野球", "サッカー", "テニス", "水泳"] },
  { noun: "科目",     verb: "選択している", items: ["数学", "国語", "英語", "理科"] },
  { noun: "楽器",     verb: "演奏する",   items: ["ピアノ", "ギター", "バイオリン", "フルート"] },
  { noun: "飲み物",   verb: "注文した",   items: ["コーヒー", "紅茶", "ジュース", "水"] }
];

var ORDER_ATTRS = {
  line: [
    { scene: "一列に並んでいる",   rel: "前にいる",       ask: ["先頭にいる", "前から{k}番目にいる", "最後尾にいる"] },
    { scene: "順番待ちをしている", rel: "前に並んでいる", ask: ["先頭にいる", "前から{k}番目にいる", "最後尾にいる"] }
  ],
  score: [
    { scene: "テストを受けた",   rel: "点数が高い", ask: ["最も点数が高い", "点数が{k}番目に高い", "最も点数が低い"] },
    { scene: "身長を比べた",     rel: "背が高い",   ask: ["最も背が高い", "{k}番目に背が高い", "最も背が低い"] },
    { scene: "年齢を比べた",     rel: "年上である", ask: ["最も年上である", "{k}番目に年上である", "最も年下である"] }
  ],
  race: [
    { scene: "徒競走でゴールした", rel: "先にゴールした", ask: ["1位だった", "{k}位だった", "最下位だった"] },
    { scene: "100m走をした",     rel: "速かった",       ask: ["1位だった", "{k}位だった", "最下位だった"] },
    { scene: "駅に到着した",     rel: "先に到着した",   ask: ["最初に到着した", "{k}番目に到着した", "最後に到着した"] }
  ]
};

// ------------------------------------------------------------
// 条件からの絞り込み（suiron_cond_01）の素材
// ------------------------------------------------------------
// 場面ごとに「値」の意味づけが違う（番号・順位・得点）。
// 内部では常に 1〜5 の数値を割り当て、表示のときだけ場面の言い回しに直す。
// 順位だけは数が大きいほど「下位」なので、gt の文言をそこで反転させている。
var COND_N = 5;
var COND_LETTER_SETS = [
  ["A", "B", "C", "D", "E"],
  ["P", "Q", "R", "S", "T"],
  ["W", "X", "Y", "Z", "V"]
];
var COND_PERSON_SETS = [
  ["A", "B", "C", "D", "E"],
  ["P", "Q", "R", "S", "T"],
  ["甲", "乙", "丙", "丁", "戊"],
  ["赤木", "青木", "黒田", "白石", "緑川"]
];

var COND_SCENES = [
  {
    pool: "letter",
    setup: function (nm) {
      return "箱" + nm.join("、箱") + " の" + COND_N + "つの箱に、1から" + COND_N
        + "までの番号を1つずつ書いたカードが1枚ずつ入っている。";
    },
    gt: function (a, b) { return "・箱" + a + "のカードの番号は箱" + b + "より大きい"; },
    eq: function (a, k) { return "・箱" + a + "のカードの番号は" + k + "である"; },
    ask: function (w) { return "箱" + w + "のカードの番号として考えられるものは何通りあるか。"; },
    askLabel: function (w) { return "箱" + w + "のカードの番号"; },
    sol: function (nm, k) { return "箱" + nm + "=" + k; },
    value: function (k) { return String(k); }
  },
  {
    pool: "person",
    setup: function (nm) {
      return nm.join("、") + " の" + COND_N + "人が徒競走をし、1位から" + COND_N
        + "位までの順位がついた。同じ順位の人はいない。";
    },
    // 順位は数が大きいほど下位。内部の「値が大きい」をそのまま「順位が下」と読み替える
    gt: function (a, b) { return "・" + a + "は" + b + "より順位が下だった"; },
    eq: function (a, k) { return "・" + a + "は" + k + "位だった"; },
    ask: function (w) { return w + "の順位として考えられるものは何通りあるか。"; },
    askLabel: function (w) { return w + "の順位"; },
    sol: function (nm, k) { return nm + "=" + k + "位"; },
    value: function (k) { return k + "位"; }
  },
  {
    pool: "person",
    setup: function (nm) {
      return nm.join("、") + " の" + COND_N + "人が、1から" + COND_N
        + "までの番号が書かれた札を1枚ずつ持っている。";
    },
    gt: function (a, b) { return "・" + a + "の札の番号は" + b + "より大きい"; },
    eq: function (a, k) { return "・" + a + "の札の番号は" + k + "である"; },
    ask: function (w) { return w + "の札の番号として考えられるものは何通りあるか。"; },
    askLabel: function (w) { return w + "の札の番号"; },
    sol: function (nm, k) { return nm + "=" + k; },
    value: function (k) { return String(k); }
  },
  {
    pool: "person",
    setup: function (nm) {
      return nm.join("、") + " の" + COND_N + "人がゲームをし、1点から" + COND_N
        + "点までの点数を全員異なる点数で獲得した。";
    },
    gt: function (a, b) { return "・" + a + "の得点は" + b + "より高い"; },
    eq: function (a, k) { return "・" + a + "の得点は" + k + "点である"; },
    ask: function (w) { return w + "の得点として考えられるものは何通りあるか。"; },
    askLabel: function (w) { return w + "の得点"; },
    sol: function (nm, k) { return nm + "=" + k + "点"; },
    value: function (k) { return k + "点"; }
  }
];

// ------------------------------------------------------------
// 真偽判定（suiron_tf_01）の素材
// ------------------------------------------------------------
// 【重要】subNoun ⊆ attrAff が成り立ち、その逆が成り立たない組にすること。
//         逆も成り立つ題材を入れると、誤答（逆）まで正しくなって正解が2つになる。
// 文字列は連結して選択肢を作るので、名詞句・述語の区別を崩さないこと。
//   attrAff/attrNegPred は連体形（+ member で名詞句になる）
//   subAff/subNegPred は述語（「〜は」の後ろに置く）
var TF_PERSONS = ["田中さん", "佐藤さん", "鈴木さん", "高橋さん",
                  "伊藤さん", "渡辺さん", "山本さん", "中村さん"];

var TF_SCENES = [
  {
    group: "ある会社の社員", member: "社員",
    subNoun: "営業部の社員", notSubNoun: "営業部でない社員",
    subAff: "営業部の社員である", subNegPred: "営業部の社員ではない",
    attrAff: "運転免許を持っている", attrNegPred: "運転免許を持っていない"
  },
  {
    group: "あるクラスの生徒", member: "生徒",
    subNoun: "サッカー部の生徒", notSubNoun: "サッカー部でない生徒",
    subAff: "サッカー部の生徒である", subNegPred: "サッカー部の生徒ではない",
    attrAff: "体力テストでA判定を取った", attrNegPred: "体力テストでA判定を取っていない"
  },
  {
    group: "ある大学の学生", member: "学生",
    subNoun: "経済学部の学生", notSubNoun: "経済学部でない学生",
    subAff: "経済学部の学生である", subNegPred: "経済学部の学生ではない",
    attrAff: "統計学を履修している", attrNegPred: "統計学を履修していない"
  },
  {
    group: "ある町の住民", member: "住民",
    subNoun: "自治会に加入している住民", notSubNoun: "自治会に加入していない住民",
    subAff: "自治会に加入している", subNegPred: "自治会に加入していない",
    attrAff: "回覧板を受け取っている", attrNegPred: "回覧板を受け取っていない"
  },
  {
    group: "ある図書館の利用者", member: "利用者",
    subNoun: "貸出カードを持つ利用者", notSubNoun: "貸出カードを持たない利用者",
    subAff: "貸出カードを持っている", subNegPred: "貸出カードを持っていない",
    attrAff: "利用者登録を済ませている", attrNegPred: "利用者登録を済ませていない"
  },
  {
    group: "ある会社の新入社員", member: "新入社員",
    subNoun: "技術職の新入社員", notSubNoun: "技術職でない新入社員",
    subAff: "技術職の新入社員である", subNegPred: "技術職の新入社員ではない",
    attrAff: "研修を修了している", attrNegPred: "研修を修了していない"
  },
  {
    group: "あるサークルの部員", member: "部員",
    subNoun: "1年生の部員", notSubNoun: "1年生でない部員",
    subAff: "1年生である", subNegPred: "1年生ではない",
    attrAff: "合宿に参加した", attrNegPred: "合宿に参加していない"
  },
  {
    group: "ある病院の職員", member: "職員",
    subNoun: "看護師の資格を持つ職員", notSubNoun: "看護師の資格を持たない職員",
    subAff: "看護師の資格を持っている", subNegPred: "看護師の資格を持っていない",
    attrAff: "夜勤に入ったことがある", attrNegPred: "夜勤に入ったことがない"
  }
];

// ------------------------------------------------------------
// リーグ戦（suiron_league_01）の素材
// ------------------------------------------------------------
var LEAGUE_NAME_SETS = [
  ["A", "B", "C", "D", "E"],
  ["P", "Q", "R", "S", "T"],
  ["甲", "乙", "丙", "丁", "戊"],
  ["赤組", "青組", "黄組", "緑組", "白組"],
  ["東中学", "西中学", "南中学", "北中学", "中央中学"]
];

var LEAGUE_SPORTS = ["野球", "サッカー", "バレーボール", "卓球", "バスケットボール"];

// ------------------------------------------------------------
// 円卓の席順（suiron_position_01）の素材
// ------------------------------------------------------------
var CIRCLE_NAME_SETS = [
  ["A", "B", "C", "D", "E", "F"],
  ["P", "Q", "R", "S", "T", "U"],
  ["甲", "乙", "丙", "丁", "戊", "己"],
  ["赤木", "青木", "黒田", "白石", "緑川", "紫原"],
  ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺"]
];

var CIRCLE_SCENES = [
  { scene: "円形のテーブルに等間隔で座っている" },
  { scene: "丸いテーブルを囲んで等間隔に着席している" },
  { scene: "円卓に等間隔で座っている" },
  { scene: "円形に並べた6つの椅子に1人ずつ座っている" }
];

// カテゴリ1: 推論（論理・命題）
// ============================================================
(function() {
  // 推論問題はパターンプール方式
  // 順序推論
  QUESTION_TEMPLATES.push({
    id: "suiron_order_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 1,
    templateText: "{{names}} の{{n}}人が{{scene}}。以下のことがわかっている。\n{{conds}}\n\n{{question}}",
    variables: {
      nameSet: { type: "choice", options: [0, 1, 2, 3, 4] },
      n:       { type: "choice", options: [4, 4, 5] },
      attr:    { type: "int", min: 0, max: 1, step: 1 },
      askPos:  { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveOrderPuzzle(v, ORDER_ATTRS.line); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._names.indexOf(v._answerName); },
    buildChoices: function(v) {
      return { choices: v._names.slice(), correctIndex: v._names.indexOf(v._answerName) };
    },
    unit: "",
    explanationTemplate: "条件を順につなぐと、並びは次のように1通りに決まります。\n\n{{orderText}}\n\nしたがって答えは {{answerName}} です。\n\n【ポイント】\n・相対的な条件は不等号でつないで1本にまとめる\n・つながった時点で全体の順序が確定する\n・条件を満たす並びが複数ある場合、その問いには答えられない",
    timeLimitSec: 120
  });

  QUESTION_TEMPLATES.push({
    id: "suiron_order_02",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 2,
    templateText: "{{names}} の{{n}}人が{{scene}}。以下のことがわかっている。\n{{conds}}\n\n{{question}}",
    variables: {
      nameSet: { type: "choice", options: [0, 1, 2, 3, 4] },
      n:       { type: "choice", options: [4, 5, 5] },
      attr:    { type: "int", min: 0, max: 2, step: 1 },
      askPos:  { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveOrderPuzzle(v, ORDER_ATTRS.score); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._names.indexOf(v._answerName); },
    buildChoices: function(v) {
      return { choices: v._names.slice(), correctIndex: v._names.indexOf(v._answerName) };
    },
    unit: "",
    explanationTemplate: "条件を順につなぐと、並びは次のように1通りに決まります。\n\n{{orderText}}\n\nしたがって答えは {{answerName}} です。\n\n【ポイント】\n・相対的な条件は不等号でつないで1本にまとめる\n・つながった時点で全体の順序が確定する\n・条件を満たす並びが複数ある場合、その問いには答えられない",
    timeLimitSec: 120
  });

  // 推論: 対応問題
  QUESTION_TEMPLATES.push({
    id: "suiron_match_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 2,
    templateText: "{{names}} の{{n}}人が、それぞれ異なる{{noun}}を1つずつ{{verb}}。\n以下のことがわかっている。\n{{conds}}\n\n{{who}}が{{verb2}}のはどれか。",
    variables: {
      nameSet: { type: "choice", options: [0, 1, 2, 3, 4] },
      n:       { type: "choice", options: [3, 3, 4] },
      theme:   { type: "int", min: 0, max: 4, step: 1 },
      askWho:  { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveMatchPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._items.indexOf(v._answerItem); },
    buildChoices: function(v) {
      return { choices: v._items.slice(), correctIndex: v._items.indexOf(v._answerItem) };
    },
    unit: "",
    explanationTemplate: "表を作り、否定条件に×を入れていきます。\n各行・各列に○がちょうど1つ入るので、×が埋まった行は残りが自動的に○になります。\n\n確定する組み合わせ:\n{{assignText}}\n\nしたがって答えは {{answerItem}} です。\n\n【ポイント】\n・頭で保持せず必ず表に落とす\n・「AもBも選んでいない」は2つ分の×",
    timeLimitSec: 120
  });

  // 推論: 命題
  QUESTION_TEMPLATES.push({
    id: "suiron_prop_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 1,
    templateText: "「{{premise}}」が正しいとき、必ず正しいと言えるものはどれか。",
    variables: {
      pair: { type: "int", min: 0, max: 7, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolvePropPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._correctIndex; },
    buildChoices: function(v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "「A ならば B」から必ず言えるのは**対偶**「B でない ならば A でない」だけです。\n\n前提: {{p}} → {{q}}\n対偶: {{nq}} → {{np}}\n\n【必ずしも成り立たないもの】\n・逆「B ならば A」… {{q}}からといって{{p}}とは限らない\n・裏「A でない ならば B でない」… 逆と同じ内容なので同様\n\nしたがって答えは対偶「{{contra}}」です。",
    timeLimitSec: 90
  });

  // 推論: 真偽判定
  // 全称命題「S は全員 A」＋個別事実「p は A」から確実に言えるのは対偶だけ。
  // 逆・裏・個別への当てはめはいずれも言えないので、そこから誤答を作る。
  QUESTION_TEMPLATES.push({
    id: "suiron_tf_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 2,
    templateText: "{{group}}について、以下のことがわかっている。\n・{{subNoun}}は全員、{{attrAff}}\n・{{person}}は{{attrAff}}\n\n次のうち、確実に正しいと言えるものはどれか。",
    variables: {
      scene:  { type: "int", min: 0, max: 7, step: 1 },
      person: { type: "int", min: 0, max: 7, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveTfPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._correctIndex; },
    buildChoices: function(v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "与えられているのは「{{subNoun}} ならば {{attrAff}}」という一方向の関係だけです。\n\nここから確実に言えるのは対偶だけです。\n対偶: 「{{attrNegPred}} ならば {{subNegPred}}」\nしたがって答えは「{{correctText}}」です。\n\n{{person}}が{{attrAff}}ことは分かっていますが、\n{{subNoun}}以外にも{{attrAff}}者はいるかもしれないので、\n{{person}}が{{subNoun}}かどうかは判断できません。\n\n【ポイント】\n・「AならばB」から確実に言えるのは対偶「BでないならばAでない」だけ\n・逆「BならばA」と裏「AでないならばBでない」は必ずしも成り立たない\n・「全員〜である」は片方向。反対向きに読み替えた瞬間に誤り",
    timeLimitSec: 120
  });

  // 推論: 条件からの絞り込み（WEBテスティング特有）
  // 「1つに決まらないが、候補の個数は決まる」タイプ。
  // 選択肢は常に 1つ〜4つ なので、target を変数にして正解の位置を一様にしている。
  QUESTION_TEMPLATES.push({
    id: "suiron_cond_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 3,
    templateText: "{{setup}}\n以下のことがわかっている。\n{{conds}}\n\n{{question}}",
    variables: {
      scene:   { type: "int", min: 0, max: 3, step: 1 },
      nameSet: { type: "int", min: 0, max: 3, step: 1 },
      target:  { type: "choice", options: [1, 2, 3, 4] }
    },
    answerType: "choice",
    resolve: function(v) { resolveCondPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._count; },
    buildChoices: function(v) {
      return { choices: ["1通り", "2通り", "3通り", "4通り"], correctIndex: v._count - 1 };
    },
    // 選択肢に大小の順序がある（1通り<2通り<…）ので、正解位置の偏り検査に載せる。
    // rankOf を渡さないと、この検査の対象から静かに外れる。
    rankOf: function(s) { return parseInt(String(s), 10); },
    unit: "",
    explanationTemplate: "条件をすべて満たす組み合わせを書き出すと、次の{{solCount}}通りです。\n\n{{solText}}\n\nこのうち{{askLabel}}は {{valueList}} のいずれかなので、考えられるものは{{count}}通りです。\n\n【ポイント】\n・「〜である」と言い切っている条件から先に埋める\n・大小関係だけでは並びが確定しないことがある\n・全体の並びが決まらなくても、問われている値の候補は数え上げられる",
    timeLimitSec: 150
  });

  // 推論: 発言の真偽
  QUESTION_TEMPLATES.push({
    id: "suiron_statement_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      return { liar: v._liar };
      return d;
    },
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 3,
    templateText: "{{names}} の{{n}}人のうち、1人だけが嘘をついている。\n{{stmts}}\n\n嘘をついているのは誰か。",
    variables: {
      nameSet: { type: "choice", options: [0, 1, 2, 3, 4] },
      n:       { type: "choice", options: [3, 3, 4] }
    },
    answerType: "choice",
    resolve: function(v) { resolveLiarPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._names.indexOf(v._liar); },
    buildChoices: function(v) {
      return { choices: v._names.slice(), correctIndex: v._names.indexOf(v._liar) };
    },
    unit: "",
    explanationTemplate: "「誰が嘘つきか」を1人ずつ仮定して、全員の発言と矛盾しないかを調べます。\n\n嘘つきが {{liar}} だと仮定すると、すべての発言が整合します。\n他の人を嘘つきと仮定すると、必ずどこかで矛盾が生じます。\n\n【ポイント】\n・正直者の発言は真、嘘つきの発言は偽\n・「Xは嘘つきだ」という発言は、Xが実際に嘘つきなら真\n・整合する仮定がちょうど1つになるまで全パターンを試す",
    timeLimitSec: 150
  });

  // 推論: 対戦（リーグ戦）
  // SPI推論の頻出パターン。一意性は勝敗表全体ではなく答えに課している
  // （詳細は _base.js の buildLeaguePuzzle の説明）。
  QUESTION_TEMPLATES.push({
    id: "suiron_league_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 3,
    templateText: "{{names}} の{{n}}チームが{{sport}}の総当たり戦を行った。どの試合にも引き分けはない。\n以下のことがわかっている。\n{{conds}}\n\n{{who}}の成績は何勝何敗か。",
    variables: {
      nSeed:      { type: "int", min: 0, max: 2, step: 1 },
      targetSeed: { type: "int", min: 0, max: 19, step: 1 },
      nameSet:    { type: "int", min: 0, max: 4, step: 1 },
      sport:      { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveLeaguePuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._correctIndex; },
    buildChoices: function(v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    // 「2勝1敗」の大小は勝ち数で決まる。正解の位置が偏っていないかを
    // 既存の検査に見てもらうために、順序の読み取り方を渡す。
    rankOf: function(s) { return parseInt(String(s), 10); },
    unit: "",
    explanationTemplate: "総当たり戦なので、各チームは他の{{nm1}}チームと1試合ずつ戦います。\n試合数は C({{n}}, 2) = {{games}} です。\n\n条件を満たす勝敗の組み合わせは、次の{{solCount}}通りです。\n{{solText}}\n\nどの場合でも{{who}}は{{answerText}}です。\n\n【ポイント】\n・総当たりの試合数は C(n, 2)。1試合に必ず1勝1敗が生まれる\n・全チームの勝ち数の合計は試合数に等しい。これで数え違いを検算できる\n・勝敗表が1通りに決まらなくても、問われたチームの成績だけは決まることがある",
    timeLimitSec: 150
  });

  // 推論: 位置関係（円卓）
  // 一意性は「座り方」ではなく「向かいが誰か」に課している。
  // 理由は _base.js の buildCirclePuzzle の説明を参照（鏡像が必ず解になるため、
  // 座り方の一意性を要求すると1問も作れない）。
  QUESTION_TEMPLATES.push({
    id: "suiron_position_01",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 3,
    templateText: "{{names}} の{{n}}人が{{scene}}。\n以下のことがわかっている。\n{{conds}}\n\n{{who}}の向かいに座っているのは誰か。",
    variables: {
      nameSet: { type: "int", min: 0, max: 4, step: 1 },
      scene:   { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveCirclePuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._names.indexOf(v._answerName); },
    buildChoices: function(v) {
      // 選択肢は本人以外から4人。正解を必ず含める。
      var others = v._names.filter(function (nm) { return nm !== v._whoName; });
      var pool = others.filter(function (nm) { return nm !== v._answerName; });
      shuffleArray(pool);
      var picks = [v._answerName].concat(pool.slice(0, 3));
      shuffleArray(picks);
      return { choices: picks, correctIndex: picks.indexOf(v._answerName) };
    },
    unit: "",
    explanationTemplate: "円卓は回転させても同じ並びなので、まず{{anchor}}の位置を固定して考えます。\n{{n}}人の円卓では「向かい合う」= {{half}}つ離れた席です。\n\n条件をすべて満たす座り方は、次の{{solCount}}通りです。\n{{solText}}\n\nどの場合でも{{who}}の向かいは{{answerName}}です。\n\n【ポイント】\n・円卓は誰か1人を固定してから考える（回転した並びを別と数えない）\n・「隣り合う」「向かい合う」は左右を入れ替えても成り立つので、\n  座り方そのものは1通りに決まらないことが多い\n・それでも「向かいは誰か」は左右を入れ替えても変わらないので答えは定まる",
    timeLimitSec: 150
  });

  // 推論: 順序推論（追加パターン）
  QUESTION_TEMPLATES.push({
    id: "suiron_order_03",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 2,
    templateText: "{{names}} の{{n}}人が{{scene}}。以下のことがわかっている。\n{{conds}}\n\n{{question}}",
    variables: {
      nameSet: { type: "choice", options: [0, 1, 2, 3, 4] },
      n:       { type: "choice", options: [4, 5, 5] },
      attr:    { type: "int", min: 0, max: 2, step: 1 },
      askPos:  { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveOrderPuzzle(v, ORDER_ATTRS.race); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._names.indexOf(v._answerName); },
    buildChoices: function(v) {
      return { choices: v._names.slice(), correctIndex: v._names.indexOf(v._answerName) };
    },
    unit: "",
    explanationTemplate: "条件を順につなぐと、並びは次のように1通りに決まります。\n\n{{orderText}}\n\nしたがって答えは {{answerName}} です。\n\n【ポイント】\n・相対的な条件は不等号でつないで1本にまとめる\n・つながった時点で全体の順序が確定する\n・条件を満たす並びが複数ある場合、その問いには答えられない",
    timeLimitSec: 120
  });

  // 推論: 対応問題（追加パターン）
  QUESTION_TEMPLATES.push({
    id: "suiron_match_02",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 2,
    templateText: "{{names}} の{{n}}人が、それぞれ異なる{{noun}}を1つずつ{{verb}}。\n以下のことがわかっている。\n{{conds}}\n\n{{who}}が{{verb2}}のはどれか。",
    variables: {
      nameSet: { type: "choice", options: [0, 1, 2, 3, 4] },
      n:       { type: "choice", options: [3, 3, 4] },
      theme:   { type: "int", min: 0, max: 4, step: 1 },
      askWho:  { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveMatchPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._items.indexOf(v._answerItem); },
    buildChoices: function(v) {
      return { choices: v._items.slice(), correctIndex: v._items.indexOf(v._answerItem) };
    },
    unit: "",
    explanationTemplate: "表を作り、否定条件に×を入れていきます。\n各行・各列に○がちょうど1つ入るので、×が埋まった行は残りが自動的に○になります。\n\n確定する組み合わせ:\n{{assignText}}\n\nしたがって答えは {{answerItem}} です。\n\n【ポイント】\n・頭で保持せず必ず表に落とす\n・「AもBも選んでいない」は2つ分の×",
    timeLimitSec: 150
  });

  // 推論: 命題（追加パターン）
  QUESTION_TEMPLATES.push({
    id: "suiron_prop_02",
    formats: ["webtesting", "testcenter"],
    category: "推論",
    categoryId: 1,
    difficulty: 2,
    templateText: "「{{premise}}」が正しいとき、必ず正しいと言えるものはどれか。",
    variables: {
      pair: { type: "int", min: 0, max: 7, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolvePropPuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._correctIndex; },
    buildChoices: function(v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "「A ならば B」から必ず言えるのは**対偶**「B でない ならば A でない」だけです。\n\n前提: {{p}} → {{q}}\n対偶: {{nq}} → {{np}}\n\n【必ずしも成り立たないもの】\n・逆「B ならば A」… {{q}}からといって{{p}}とは限らない\n・裏「A でない ならば B でない」… 逆と同じ内容なので同様\n\nしたがって答えは対偶「{{contra}}」です。",
    timeLimitSec: 120
  });


})();

// カテゴリ2: 場合の数・確率
// ============================================================
// この分野は答えが約分された分数なので、数値を振っても同じ分数に落ちやすく、
// 見た目の種類が増えにくい。変数の幅を広げるだけでは足りないので、
// ①場面（容器と中身）を差し替える ②問われ方（合計/差、奇数/偶数/3の倍数、
// 隣り合う人数）を増やす、の2つで種類を作っている。
//
// 分母は 200 以下でないとエンジンが問題を捨てる（generateTemplateQuestion）。
// 上限を広げるときは C(総数, 2) が 200 を超えないかを必ず確かめること。
// ============================================================

// 2色の玉を取り出す場面。色名は「赤玉」「赤いボール」のように
// 語形が変わるので、機械的に連結せず完成した名詞で持つ。
var BALL2_SCENES = [
  { box: "袋",   thing: "玉",       a: "赤玉",         b: "白玉" },
  { box: "箱",   thing: "ボール",   a: "赤いボール",   b: "青いボール" },
  { box: "かご", thing: "ボール",   a: "黄色いボール", b: "緑のボール" },
  { box: "缶",   thing: "ビー玉",   a: "青いビー玉",   b: "白いビー玉" }
];

// 3色の玉
var BALL3_SCENES = [
  { box: "袋",   thing: "玉",     a: "赤玉",       b: "白玉",       c: "青玉" },
  { box: "箱",   thing: "ボール", a: "赤いボール", b: "白いボール", c: "青いボール" },
  { box: "かご", thing: "ビー玉", a: "緑のビー玉", b: "黄色いビー玉", c: "紫のビー玉" }
];

// サイコロの振り方（問われ方は DICE_CASES 側で持つ）
var DICE_SCENES = [
  "2個のサイコロを同時に投げるとき、",
  "大小2つのサイコロを同時に投げるとき、",
  "1個のサイコロを2回続けて投げるとき、"
];

// サイコロで問える条件。全36通りを数え上げて作る。
// 「合計がちょうど」だけだと5種類しか作れなかったので、以上・以下・差を足した。
var DICE_CASES = (function () {
  var out = [];
  var add = function (kind, target, phrase) {
    var pairs = [];
    for (var i = 1; i <= 6; i++) {
      for (var j = 1; j <= 6; j++) {
        var hit = kind === 0 ? (i + j === target)
                : kind === 1 ? (i + j >= target)
                : kind === 2 ? (i + j <= target)
                :              (Math.abs(i - j) === target);
        if (hit) pairs.push("(" + i + ", " + j + ")");
      }
    }
    // 全部当たり・全部はずれの条件は問題にならない
    if (pairs.length === 0 || pairs.length === 36) return;
    out.push({ kind: kind, target: target, phrase: phrase, pairs: pairs });
  };
  for (var t = 3; t <= 11; t++) add(0, t, "出た目の合計が" + t + "になる");
  for (var u = 8; u <= 11; u++) add(1, u, "出た目の合計が" + u + "以上になる");
  for (var w = 4; w <= 6; w++)  add(2, w, "出た目の合計が" + w + "以下になる");
  for (var d = 0; d <= 5; d++)  add(3, d, "出た目の差が" + d + "になる");
  return out;
})();

// コイン投げの場面
var COIN_SCENES = [
  { text: function (n, k) { return "コインを" + n + "回投げるとき、表がちょうど" + k + "回出る確率を求めよ。"; } },
  { text: function (n, k) { return "1枚の硬貨を" + n + "回続けて投げるとき、表がちょうど" + k + "回出る確率を求めよ。"; } },
  { text: function (n, k) { return "コインを" + n + "回投げるとき、裏がちょうど" + k + "回出る確率を求めよ。"; } }
];

// カードから2枚引く場面。cond は「どんなカードか」の呼び名と判定。
var CARD_CONDS = [
  { name: "奇数",     test: function (x) { return x % 2 === 1; },  how: "1, 3, 5, ... と数える" },
  { name: "偶数",     test: function (x) { return x % 2 === 0; },  how: "2, 4, 6, ... と数える" },
  { name: "3の倍数",  test: function (x) { return x % 3 === 0; },  how: "3, 6, 9, ... と数える" }
];
var CARD_SCENES = [
  function (n, cond) {
    return "1から" + n + "までの数字が書かれたカードが1枚ずつある。この中から同時に2枚引くとき、2枚とも"
      + cond + "である確率を求めよ。";
  },
  function (n, cond) {
    return "1から" + n + "までの番号がついた札が1枚ずつ箱に入っている。同時に2枚取り出すとき、2枚とも"
      + cond + "である確率を求めよ。";
  }
];

// くじ引きの場面
var LOTTERY_SCENES = [
  function (t, w) { return t + "本のくじの中に当たりが" + w + "本入っている。このくじを2本引くとき、少なくとも1本当たる確率を求めよ。"; },
  function (t, w) { return t + "枚の抽選券のうち" + w + "枚が当選券である。2枚を同時に引くとき、少なくとも1枚が当選券である確率を求めよ。"; },
  function (t, w) { return "福引の箱に" + t + "個の玉があり、そのうち" + w + "個が当たり玉である。2個を同時に取り出すとき、少なくとも1個が当たり玉である確率を求めよ。"; }
];

// 「特定のいくつかが隣り合う」確率の場面
var ARRANGE_SCENES = [
  { items: "文字", pick: "特定の{k}文字", text: function (n, k, list) { return list + " の" + n + "文字を無作為に一列に並べるとき、特定の" + k + "文字が隣り合う確率を求めよ。"; } },
  { items: "人",   pick: "特定の{k}人",   text: function (n, k, list) { return n + "人が無作為に一列に並ぶとき、特定の" + k + "人が隣り合う確率を求めよ。"; } },
  { items: "本",   pick: "特定の{k}冊",   text: function (n, k, list) { return n + "冊の本を無作為に本棚に並べるとき、特定の" + k + "冊が隣り合う確率を求めよ。"; } },
  { items: "箱",   pick: "特定の{k}個",   text: function (n, k, list) { return n + "個の箱を無作為に一列に置くとき、特定の" + k + "個が隣り合う確率を求めよ。"; } }
];

// 条件付き確率（戻さずに2回取り出す）の場面
var COND_SCENES_P = [
  { box: "袋", a: "赤玉",       b: "白玉",       thing: "玉" },
  { box: "箱", a: "赤いボール", b: "青いボール", thing: "ボール" },
  { box: "かご", a: "白い碁石", b: "黒い碁石",   thing: "碁石" }
];

(function() {
  // 玉の取り出し
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_ball_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      var total = v.red + v.white;
      d.total = total;
      d.totalM1 = total - 1;
      d.redM1 = v.red - 1;
      d.den = total * (total - 1) / 2;
      d.num = v.red * (v.red - 1) / 2;
      return d;
    },
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["num", "den"],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      red:   { type: "int", min: 3, max: 8, step: 1 },
      white: { type: "int", min: 2, max: 7, step: 1 },
      scene: { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      var sc = BALL2_SCENES[v.scene % BALL2_SCENES.length];
      v.box = sc.box; v.thing = sc.thing; v.itemA = sc.a; v.itemB = sc.b;
      v.q = sc.box + "の中に" + sc.a + "が" + v.red + "個、" + sc.b + "が" + v.white
        + "個入っている。この" + sc.box + "から同時に2個の" + sc.thing + "を取り出すとき、2個とも"
        + sc.a + "である確率を求めよ。";
    },
    answerFormula: function(v) {
      var total = v.red + v.white;
      var num = v.red * (v.red - 1) / 2;
      var den = total * (total - 1) / 2;
      var g = gcd(num, den);
      return { numerator: num / g, denominator: den / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\n「同時に取り出す」問題は組み合わせ(C)を使います。\n確率 = 該当する場合の数 / 全体の場合の数\n\n【解法】\n全体の{{thing}}の数: {{red}} + {{white}} = {{total}}個\n\n① 全体から2個選ぶ場合の数（分母）:\n  C({{total}}, 2) = {{total}} × {{totalM1}} / 2 = {{den}}通り\n\n② {{itemA}}2個を選ぶ場合の数（分子）:\n  C({{red}}, 2) = {{red}} × {{redM1}} / 2 = {{num}}通り\n\n③ 確率 = ②÷① = {{probStep}}\n\n【ポイント】\n・C(n, r) = n! / (r! × (n-r)!) は「n個からr個選ぶ組み合わせ」\n・「同時に取り出す」= 順序を考えない = 組み合わせ",
    timeLimitSec: 120
  });

  // サイコロ
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_dice_01",
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["count", 36],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      idx:   { type: "int", min: 0, max: 40, step: 1 },
      scene: { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      var c = DICE_CASES[v.idx % DICE_CASES.length];
      v._count = c.pairs.length;
      v.count = c.pairs.length;
      v.phrase = c.phrase;
      v.q = DICE_SCENES[v.scene % DICE_SCENES.length] + c.phrase + "確率を求めよ。";
      // 該当する組が多いときに全部並べると解説が読めなくなる
      v.combinations = c.pairs.length <= 8
        ? c.pairs.join(", ")
        : c.pairs.slice(0, 8).join(", ") + " …（全" + c.pairs.length + "通り）";
    },
    answerFormula: function(v) {
      var g = gcd(v._count, 36);
      return { numerator: v._count / g, denominator: 36 / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\nサイコロ2個の問題は「全パターンを数えて条件に合うものを探す」が基本。\n全パターンは 6×6 = 36通り（順序を区別する）。\n\n【解法】\n① 全パターン: 6 × 6 = 36通り\n\n② {{phrase}}組み合わせを列挙:\n{{combinations}}\n→ 該当: {{count}}通り\n\n③ 確率 = {{probStep}}\n\n【ポイント】\n・2つのサイコロは区別して考える（(1,2)と(2,1)は別パターン）\n・合計7が最も出やすい（6通り）、合計2と12が最も出にくい（各1通り）\n・「以上」「以下」は境界を含む。数え落としに注意",
    timeLimitSec: 90
  });

  // コイン
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_coin_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.den = Math.pow(2, v.n);
      d.num = combination(v.n, v.k);
      return d;
    },
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["num", "den"],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 3, max: 8, step: 1 },
      kSeed: { type: "int", min: 0, max: 6, step: 1 },
      scene: { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      // k は n に依存する（1 〜 n-1）。generator.js 側の custom 分岐ではなく
      // ここで決める。resolve があると custom 分岐は呼ばれない。
      v.k = 1 + (v.kSeed % (v.n - 1));
      var sc = COIN_SCENES[v.scene % COIN_SCENES.length];
      v.q = sc.text(v.n, v.k);
      // 「裏がちょうどk回」も C(n,k)/2^n で同じ形になる
      v.face = v.scene % COIN_SCENES.length === 2 ? "裏" : "表";
    },
    answerFormula: function(v) {
      var num = combination(v.n, v.k);
      var den = Math.pow(2, v.n);
      var g = gcd(num, den);
      return { numerator: num / g, denominator: den / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\nコインの問題は「反復試行の確率」。\n全パターン = 2^(回数)、該当パターン = C(回数, {{face}}の回数)。\n\n【解法】\n① 全パターン: 2^{{n}} = {{den}}通り\n  （各回で表or裏の2通り × {{n}}回）\n\n② {{n}}回中{{k}}回だけ{{face}}が出る場合の数:\n  「{{n}}回のうちどの{{k}}回が{{face}}か」を選ぶ → C({{n}}, {{k}}) = {{num}}通り\n\n③ 確率 = {{probStep}}\n\n【ポイント】\n・反復試行: 各回が独立で同じ確率の試行を繰り返す場合\n・C(n,k) × p^k × (1-p)^(n-k) の公式（コインはp=1/2なので分母が2^n）\n・表と裏は対称なので、どちらを数えても同じ形になる",
    timeLimitSec: 120
  });

  // カードの問題
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_card_01",
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["num", "den"],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 5, max: 16, step: 1 },
      cond:  { type: "int", min: 0, max: 2, step: 1 },
      scene: { type: "int", min: 0, max: 1, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      var cd = CARD_CONDS[v.cond % CARD_CONDS.length];
      var hit = 0;
      for (var i = 1; i <= v.n; i++) if (cd.test(i)) hit++;
      v._hit = hit;
      v.condName = cd.name;
      v.how = cd.how;
      v.hitCount = hit;
      v.den = v.n * (v.n - 1) / 2;
      v.num = hit * (hit - 1) / 2;
      v.q = CARD_SCENES[v.scene % CARD_SCENES.length](v.n, cd.name);
    },
    validate: function(v) {
      // 該当が2枚未満だと確率0、全部該当だと確率1で問題にならない
      return v._hit >= 2 && v._hit <= v.n - 1;
    },
    answerFormula: function(v) {
      var num = v._hit * (v._hit - 1) / 2;
      var den = v.n * (v.n - 1) / 2;
      var g = gcd(num, den);
      return { numerator: num / g, denominator: den / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\nまず条件に合うもの（{{condName}}）の個数を数え、そこから2枚選ぶ組み合わせを求めます。\n\n【解法】\n① 1から{{n}}までの{{condName}}の個数: {{hitCount}}個\n  （{{how}}）\n\n② 全体から2枚選ぶ場合の数（分母）:\n  C({{n}}, 2) = {{den}}通り\n\n③ {{condName}}から2枚選ぶ場合の数（分子）:\n  C({{hitCount}}, 2) = {{num}}通り\n\n④ 確率 = {{probStep}}\n\n【ポイント】\n・「2枚とも○○」の確率 = C(○○の個数, 2) / C(全体, 2)\n・まず該当する個数を正確に数えるのが最優先",
    timeLimitSec: 120
  });

  // 当たりくじ
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_lottery_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.lose = v.total - v.win;
      d.allPairs = v.total * (v.total - 1) / 2;
      d.losePairs = d.lose * (d.lose - 1) / 2;
      return d;
    },
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      total: { type: "int", min: 6, max: 20, step: 1 },
      win:   { type: "int", min: 2, max: 5, step: 1 },
      scene: { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      v.q = LOTTERY_SCENES[v.scene % LOTTERY_SCENES.length](v.total, v.win);
    },
    validate: function(v) {
      // はずれが2本以上ないと「全部はずれ」が作れず、余事象で解く意味がなくなる
      return v.total - v.win >= 2;
    },
    answerFormula: function(v) {
      var lose = v.total - v.win;
      var allPairs = v.total * (v.total - 1) / 2;
      var losePairs = lose * (lose - 1) / 2;
      var num = allPairs - losePairs;
      var g = gcd(num, allPairs);
      return { numerator: num / g, denominator: allPairs / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\n「少なくとも1つ」の問題は余事象（=逆の場合）を使うのが定石。\n少なくとも1本当たる確率 = 1 - 全部はずれる確率\n\n【解法】\n① はずれの本数: {{total}} - {{win}} = {{lose}}本\n\n② 全体から2本選ぶ場合の数:\n  C({{total}}, 2) = {{allPairs}}通り\n\n③ はずれ2本を選ぶ場合の数:\n  C({{lose}}, 2) = {{losePairs}}通り\n\n④ 全部はずれる確率 = {{losePairs}} / {{allPairs}}\n\n⑤ 少なくとも1本当たる確率\n  = 1 - {{losePairs}}/{{allPairs}} = {{ansNum}}/{{ansDen}}\n\n【ポイント】\n・「少なくとも1つ」→ 余事象を使う（直接数えると場合分けが複雑になる）\n・余事象: P(A) = 1 - P(Aの逆) は確率の超重要テクニック",
    timeLimitSec: 120
  });

  // 色違いの玉（3色）
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_ball3_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.total = v.red + v.white + v.blue;
      d.allPairs = d.total * (d.total - 1) / 2;
      d.samePairs = v.red*(v.red-1)/2 + v.white*(v.white-1)/2 + v.blue*(v.blue-1)/2;
      d.diffPairs = d.allPairs - d.samePairs;
      return d;
    },
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["diffPairs", "allPairs"],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      red:   { type: "int", min: 2, max: 6, step: 1 },
      white: { type: "int", min: 2, max: 6, step: 1 },
      blue:  { type: "int", min: 2, max: 5, step: 1 },
      scene: { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      var sc = BALL3_SCENES[v.scene % BALL3_SCENES.length];
      v.thing = sc.thing; v.itemA = sc.a; v.itemB = sc.b; v.itemC = sc.c;
      v.q = sc.box + "の中に" + sc.a + v.red + "個、" + sc.b + v.white + "個、" + sc.c + v.blue
        + "個が入っている。この中から2個を同時に取り出すとき、異なる色の" + sc.thing + "が出る確率を求めよ。";
    },
    answerFormula: function(v) {
      var total = v.red + v.white + v.blue;
      var allPairs = total * (total - 1) / 2;
      var samePairs = v.red*(v.red-1)/2 + v.white*(v.white-1)/2 + v.blue*(v.blue-1)/2;
      var diffPairs = allPairs - samePairs;
      var g = gcd(diffPairs, allPairs);
      return { numerator: diffPairs / g, denominator: allPairs / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\n「異なる色」を直接数えると場合分けが多いので、\n余事象「同じ色」を使います。異なる色 = 全体 - 同じ色\n\n【解法】\n① 全体: {{red}}+{{white}}+{{blue}} = {{total}}個\n  全ペア数: C({{total}},2) = {{allPairs}}通り\n\n② 同色ペアを数える:\n  C({{red}},2) + C({{white}},2) + C({{blue}},2)\n  = {{samePairs}}通り\n\n③ 異なる色のペア:\n  {{allPairs}} - {{samePairs}} = {{diffPairs}}通り\n\n④ 確率 = {{probStep}}\n\n【ポイント】\n・3色以上ある場合は余事象（同色）から求める方が楽\n・同色の場合の数 = 各色のC(個数, 2)の合計",
    timeLimitSec: 120
  });

  // 並べ替え確率
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_arrange_01",
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["adjacent", "allPerm"],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 3,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 4, max: 10, step: 1 },
      k:     { type: "int", min: 2, max: 3, step: 1 },
      scene: { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      var alpha = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
      var list = alpha.slice(0, v.n).join(", ");
      v.letters = list;
      var sc = ARRANGE_SCENES[v.scene % ARRANGE_SCENES.length];
      v.q = sc.text(v.n, v.k, list);
      // 解説で使う値。k を可変にしたので generator.js 側の固定式では合わない
      v.allPerm = factorial(v.n);
      v.blocks = v.n - v.k + 1;
      v.blockPerm = factorial(v.n - v.k + 1);
      v.innerPerm = factorial(v.k);
      v.adjacent = factorial(v.n - v.k + 1) * factorial(v.k);
    },
    validate: function(v) {
      return v.k <= v.n - 1;
    },
    answerFormula: function(v) {
      // k個をまとめて1ブロック: (n-k+1)! × k! 通り / 全体 n! 通り
      var num = factorial(v.n - v.k + 1) * factorial(v.k);
      var den = factorial(v.n);
      var g = gcd(num, den);
      return { numerator: num / g, denominator: den / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\n「隣り合う確率」は、隣り合うものをまとめて1ブロックと見なすテクニックを使います。\n\n【解法】\n① 全体の並べ方: {{n}}! = {{allPerm}}通り\n\n② 特定の{{k}}つが隣り合う場合:\n  {{k}}つをひとまとめ（1ブロック）にする\n  → ブロック + 残り = {{blocks}}組の並び: {{blocks}}! = {{blockPerm}}通り\n  → ブロック内の並び順: {{k}}! = {{innerPerm}}通り\n  → 隣り合う場合: {{blockPerm}} × {{innerPerm}} = {{adjacent}}通り\n\n③ 確率 = {{probStep}}\n\n【ポイント】\n・「隣り合う」→ まとめて1つとして数え、内部の並びをかける\n・「隣り合わない」→ 1 - 隣り合う確率 で求めるのが楽\n・ブロック内の並び順を掛け忘れるのが最も多い間違い",
    timeLimitSec: 120
  });

  // 条件付き確率
  QUESTION_TEMPLATES.push({
    id: "kakuritsu_cond_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.redM1 = v.red - 1;
      d.denTotal = v.red + v.white - 1;
      return d;
    },
    // 解説の途中式「n / d = 約分」を作るための分子・分母。
    // 以前は generator.js の PROB_PAIRS というID表で持っていたが、
    // 出題範囲を足すたびに表が伸びるので、テンプレ側の宣言に移した。
    probPair: ["redM1", "denTotal"],
    formats: ["webtesting"],
    category: "場合の数・確率",
    categoryId: 2,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      red:   { type: "int", min: 3, max: 8, step: 1 },
      white: { type: "int", min: 2, max: 7, step: 1 },
      scene: { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "fraction",
    resolve: function(v) {
      var sc = COND_SCENES_P[v.scene % COND_SCENES_P.length];
      v.itemA = sc.a; v.itemB = sc.b; v.thing = sc.thing;
      v.q = sc.box + "に" + sc.a + "が" + v.red + "個と" + sc.b + "が" + v.white
        + "個入っている。1個取り出して色を確認し、戻さずにもう1個取り出す。1個目が"
        + sc.a + "だったとき、2個目も" + sc.a + "である確率を求めよ。";
    },
    answerFormula: function(v) {
      var num = v.red - 1;
      var den = v.red + v.white - 1;
      var g = gcd(num, den);
      return { numerator: num / g, denominator: den / g };
    },
    unit: "",
    explanationTemplate: "【考え方】\n「戻さずに取り出す」= 条件付き確率。1個目の結果で残りの状態が変わります。\n1個目が{{itemA}}と「わかっている」ので、その後の状態で考えます。\n\n【解法】\n① 1個目に{{itemA}}を取り出した後の残り:\n  {{itemA}}: {{red}}-1 = {{redM1}}個、{{itemB}}: {{white}}個 → 合計{{denTotal}}個\n\n② 2個目が{{itemA}}である確率 = {{probStep}}\n\n【ポイント】\n・条件付き確率: P(B|A) = 「Aが起きた後にBが起きる確率」\n・「戻さない」→ 毎回残りの状態が変わる → 全体の数も1個減る",
    timeLimitSec: 90
  });
})();

// カテゴリ3: 集合（ベン図）
// ============================================================
(function() {
  QUESTION_TEMPLATES.push({
    id: "shugo_2set_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.union = v.a + v.b - v.ab;
      return d;
    },
    formats: ["webtesting"],
    category: "集合",
    categoryId: 3,
    difficulty: 1,
    templateText: "{{total}}人のクラスで、英語が好きな人が{{a}}人、数学が好きな人が{{b}}人、両方好きな人が{{ab}}人いる。英語も数学も好きではない人は何人か。",
    variables: {
      total: { type: "int", min: 30, max: 50, step: 5 },
      a: { type: "int", min: 15, max: 30, step: 1 },
      b: { type: "int", min: 12, max: 25, step: 1 },
      ab: { type: "int", min: 3, max: 10, step: 1 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.total - (v.a + v.b - v.ab);
    },
    unit: "人",
    explanationTemplate: "【考え方】\n2つの集合の問題は「ベン図」を描いてイメージするのが基本。\n重複（両方好き）を引かないと二重カウントしてしまう点に注意。\n\n【解法】\n① ベン図の公式: A∪B = A + B - A∩B\n\n② 英語または数学が好きな人（和集合）:\n  {{a}} + {{b}} - {{ab}} = {{union}}人\n  ※ 両方好きな{{ab}}人を引かないと重複カウントしてしまう\n\n③ どちらも好きではない人:\n  全体 - 和集合 = {{total}} - {{union}} = {{answer}}人\n\n【ポイント】\n・A∪B = A + B - A∩B は集合問題の最重要公式\n・ベン図の外側 = 全体 - ベン図の内側",
    timeLimitSec: 90,
    validate: function(v) {
      var union = v.a + v.b - v.ab;
      return v.a <= v.total && v.b <= v.total && v.ab <= Math.min(v.a, v.b) && union <= v.total && (v.total - union) >= 0;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "shugo_2set_02",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.union = v.total - v.neither;
      return d;
    },
    formats: ["webtesting"],
    category: "集合",
    categoryId: 3,
    difficulty: 2,
    templateText: "{{total}}人にアンケートを取ったところ、商品Aを買ったことがある人が{{a}}人、商品Bを買ったことがある人が{{b}}人、どちらも買ったことがない人が{{neither}}人だった。両方買ったことがある人は何人か。",
    variables: {
      total: { type: "int", min: 50, max: 100, step: 10 },
      a: { type: "int", min: 20, max: 60, step: 5 },
      b: { type: "int", min: 15, max: 50, step: 5 },
      neither: { type: "int", min: 5, max: 20, step: 5 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.a + v.b - (v.total - v.neither);
    },
    unit: "人",
    explanationTemplate: "【考え方】\n「どちらも買っていない」人数から「どちらか買った（和集合）」を求め、\nそこからベン図の公式を変形して重複（両方買った）を逆算します。\n\n【解法】\n① どちらか一方以上を買った人（和集合）:\n  {{total}} - {{neither}} = {{union}}人\n\n② ベン図の公式: A∪B = A + B - A∩B を変形すると:\n  A∩B = A + B - A∪B\n\n③ 両方買った人:\n  {{a}} + {{b}} - {{union}} = {{answer}}人\n\n【ポイント】\n・和集合の公式は A∩B = の形に変形できる（逆算問題で頻出）\n・「どちらもない」が与えられたら、まず和集合を求める",
    timeLimitSec: 90,
    validate: function(v) {
      var union = v.total - v.neither;
      var both = v.a + v.b - union;
      return both > 0 && both <= Math.min(v.a, v.b);
    }
  });

  QUESTION_TEMPLATES.push({
    id: "shugo_3set_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.union = v.a + v.b + v.c - v.ab - v.bc - v.ac + v.abc;
      return d;
    },
    formats: ["webtesting"],
    category: "集合",
    categoryId: 3,
    difficulty: 3,
    templateText: "{{total}}人のクラスで、国語が好きな人が{{a}}人、数学が好きな人が{{b}}人、英語が好きな人が{{c}}人いる。国語と数学の両方が好きな人が{{ab}}人、数学と英語の両方が好きな人が{{bc}}人、国語と英語の両方が好きな人が{{ac}}人、3教科すべてが好きな人が{{abc}}人いる。3教科のどれも好きではない人は何人か。",
    variables: {
      total: { type: "int", min: 40, max: 60, step: 5 },
      a: { type: "int", min: 15, max: 30, step: 1 },
      b: { type: "int", min: 12, max: 25, step: 1 },
      c: { type: "int", min: 10, max: 20, step: 1 },
      ab: { type: "int", min: 3, max: 8, step: 1 },
      bc: { type: "int", min: 2, max: 6, step: 1 },
      ac: { type: "int", min: 2, max: 6, step: 1 },
      abc: { type: "int", min: 1, max: 3, step: 1 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.total - (v.a + v.b + v.c - v.ab - v.bc - v.ac + v.abc);
    },
    unit: "人",
    explanationTemplate: "【考え方】\n3つの集合の問題では「包除原理（ほうじょげんり）」を使います。\n2つずつの重複を引き、3つ全部の重複は引きすぎたので足し戻します。\n\n【解法】\n① 3集合のベン図の公式（包除原理）:\n  A∪B∪C = A + B + C - A∩B - B∩C - A∩C + A∩B∩C\n\n② 代入:\n  = {{a}} + {{b}} + {{c}} - {{ab}} - {{bc}} - {{ac}} + {{abc}}\n  = {{union}}人\n\n③ どれも好きではない人:\n  {{total}} - {{union}} = {{answer}}人\n\n【ポイント】\n・3集合の公式は「足す→2重複を引く→3重複を戻す」の手順\n・3重複を足し戻す理由: 2重複を引く段階で3回引いてしまうため、1回分戻す",
    timeLimitSec: 120,
    validate: function(v) {
      var union = v.a + v.b + v.c - v.ab - v.bc - v.ac + v.abc;
      return v.abc <= Math.min(v.ab, v.bc, v.ac) &&
             v.ab <= Math.min(v.a, v.b) &&
             v.bc <= Math.min(v.b, v.c) &&
             v.ac <= Math.min(v.a, v.c) &&
             union <= v.total && union > 0 && (v.total - union) >= 0;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "shugo_2set_03",
    formats: ["webtesting"],
    category: "集合",
    categoryId: 3,
    difficulty: 1,
    templateText: "ある会社の社員{{total}}人のうち、電車通勤の人が{{a}}人、バス通勤の人が{{b}}人いる。電車とバスの両方を使う人が最も多い場合、その人数は何人か。",
    variables: {
      total: { type: "int", min: 40, max: 80, step: 10 },
      a: { type: "int", min: 20, max: 45, step: 5 },
      b: { type: "int", min: 15, max: 40, step: 5 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.min(v.a, v.b);
    },
    unit: "人",
    explanationTemplate: "【考え方】\n「両方の最大」は、小さい方の集合が大きい方に完全に含まれる場合。\n全員が重複するのが最大のケースです。\n\n【解法】\n① 電車通勤: {{a}}人、バス通勤: {{b}}人\n\n② 両方使う人の最大値 = min({{a}}, {{b}}) = {{answer}}人\n\n③ 理由: 少ない方の全員が多い方にも含まれる場合が最大\n  （バス通勤者全員が電車通勤者でもある、というケース）\n\n【ポイント】\n・最大 = min(A, B)…小さい方を超えることはできない\n・最小 = max(0, A+B-全体)…鳩の巣原理で最低限の重複",
    timeLimitSec: 90,
    validate: function(v) {
      // 重なりの取りうる範囲は [a+b-total, min(a, b)]。
      // 片方が全員（max(a,b) === total）だと、この幅がゼロに潰れて
      // 重なりが1つに固定される。「最も多い場合」「少なくとも」と問うているのに
      // 選ぶ余地が無く、問いとして成立しない（実測13.5%がこれだった）。
      if (Math.max(v.a, v.b) >= v.total) return false;
      return v.a <= v.total && v.b <= v.total && v.a + v.b > v.total;
    }
  });

  // 集合: 最小値
  QUESTION_TEMPLATES.push({
    id: "shugo_min_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.sumAB = v.a + v.b;
      return d;
    },
    formats: ["webtesting"],
    category: "集合",
    categoryId: 3,
    difficulty: 2,
    templateText: "{{total}}人の社員のうち、英語ができる人が{{a}}人、中国語ができる人が{{b}}人いる。英語と中国語の両方ができる人は少なくとも何人いるか。",
    variables: {
      total: { type: "int", min: 40, max: 60, step: 5 },
      a: { type: "int", min: 15, max: 35, step: 5 },
      b: { type: "int", min: 15, max: 35, step: 5 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.max(0, v.a + v.b - v.total);
    },
    unit: "人",
    explanationTemplate: "【考え方】\n「少なくとも何人」= 重複の最小値。AとBの合計が全体を超える分は、\nどうしても重複せざるを得ません（鳩の巣原理）。\n\n【解法】\n① A∩Bの最小値の公式:\n  max(0, A + B - 全体)\n\n② 代入:\n  max(0, {{a}} + {{b}} - {{total}}) = {{answer}}人\n\n③ 理由: {{a}}+{{b}} = {{sumAB}} ですが、全体は{{total}}人しかいない\n  → {{a}}+{{b}}-{{total}}人分は必ずどちらにも属する\n\n【ポイント】\n・鳩の巣原理: n個の箱にn+1個入れると、必ずどこかに2つ入る\n・「少なくとも」→ 最小値の公式 max(0, A+B-全体)\n・「最大」→ min(A, B) とセットで覚える",
    timeLimitSec: 90,
    validate: function(v) {
      // 重なりの取りうる範囲は [a+b-total, min(a, b)]。
      // 片方が全員（max(a,b) === total）だと、この幅がゼロに潰れて
      // 重なりが1つに固定される。「最も多い場合」「少なくとも」と問うているのに
      // 選ぶ余地が無く、問いとして成立しない（実測13.5%がこれだった）。
      if (Math.max(v.a, v.b) >= v.total) return false;
      return v.a <= v.total && v.b <= v.total && v.a + v.b > v.total;
    }
  });

  // 集合: 割合から人数
  QUESTION_TEMPLATES.push({
    id: "shugo_percent_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.unionPct = v.pctA + v.pctB - v.pctAB;
      d.neitherPct = 100 - d.unionPct;
      return d;
    },
    formats: ["webtesting"],
    category: "集合",
    categoryId: 3,
    difficulty: 2,
    templateText: "{{total}}人にアンケートを取ったところ、スポーツが好きな人は全体の{{pctA}}%、音楽が好きな人は全体の{{pctB}}%、両方好きな人は全体の{{pctAB}}%だった。どちらも好きではない人は何人か。",
    variables: {
      total: { type: "int", min: 100, max: 500, step: 50 },
      pctA: { type: "int", min: 30, max: 70, step: 5 },
      pctB: { type: "int", min: 25, max: 60, step: 5 },
      pctAB: { type: "int", min: 5, max: 20, step: 5 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var unionPct = v.pctA + v.pctB - v.pctAB;
      return v.total * (100 - unionPct) / 100;
    },
    unit: "人",
    explanationTemplate: "【考え方】\n割合(%)で与えられた集合問題。まず%のまま和集合の公式で計算し、\n最後に人数に変換します。\n\n【解法】\n① どちらか好きな人の割合（和集合）:\n  {{pctA}} + {{pctB}} - {{pctAB}} = {{unionPct}}%\n\n② どちらも好きではない割合:\n  100 - {{unionPct}} = {{neitherPct}}%\n\n③ 人数に変換:\n  {{total}} × {{neitherPct}}/100 = {{answer}}人\n\n【ポイント】\n・割合(%やm分率)の問題でもベン図の公式はそのまま使える\n・先に%で計算してから最後に人数に変換するとスムーズ",
    timeLimitSec: 90,
    validate: function(v) {
      var unionPct = v.pctA + v.pctB - v.pctAB;
      // ⚠️ 答えだけでなく、問題文の「全体の45%」などが表す人数も整数にする。
      //    2026-10-04 に利用者から「350人の45%は157.5人で、人数として成立しない」と
      //    報告があった。答えが整数でも、途中の人数が小数になる問題は不自然。
      var whole = function (pct) { return (v.total * pct) % 100 === 0; };
      return v.pctAB <= Math.min(v.pctA, v.pctB) && unionPct <= 100 && unionPct > 0 &&
             whole(v.pctA) && whole(v.pctB) && whole(v.pctAB) &&
             Number.isInteger(v.total * (100 - unionPct) / 100);
    }
  });
})();

// カテゴリ4: 損益算
// ⚠️ 「利益はいくらか」「利益率は何%か」には（赤字の場合はマイナスを付ける）を明記している。
//    値引き次第で利益は負になる。実測で soneki_discount_01 は 17.9%、
//    soneki_profitrate_01 は 9.6% が負の正解。符号の指示が無いと、
//    利用者が絶対値で答えて不正解になる。
//    2026-08-26 の利用者報告（図表の増減率で同じ指摘）から横展開して発見した。
// ============================================================
(function() {
  QUESTION_TEMPLATES.push({
    id: "soneki_basic_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.multiplier = 1 + v.markupRate / 100;
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 1,
    templateText: "ある商品を原価{{cost}}円で仕入れ、原価の{{markupRate}}%の利益を見込んで定価をつけた。この商品の定価はいくらか。",
    variables: {
      cost: { type: "int", min: 500, max: 5000, step: 100 },
      markupRate: { type: "choice", options: [10, 20, 25, 30, 40, 50] }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.cost * (1 + v.markupRate / 100);
    },
    unit: "円",
    explanationTemplate: "【考え方】\n損益算の基本公式: 定価 = 原価 × (1 + 利益率)\n利益率は「原価の何%」なので、原価に掛けます。\n\n【解法】\n① 定価 = 原価 × (1 + 利益率/100)\n     = {{cost}} × (1 + {{markupRate}}/100)\n     = {{cost}} × {{multiplier}}\n     = {{answer}}円\n\n【ポイント】\n・「原価の○%の利益」= 原価 × (1 + ○/100)\n・定価・原価・利益の関係: 定価 = 原価 + 利益",
    timeLimitSec: 60
  });

  QUESTION_TEMPLATES.push({
    id: "soneki_discount_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.listPrice = Math.round(v.cost * (1 + v.markupRate / 100));
      d.salePrice = Math.round(d.listPrice * (1 - v.discountRate / 100));
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 2,
    templateText: "ある商品を原価{{cost}}円で仕入れ、原価の{{markupRate}}%の利益を見込んで定価をつけた。しかし売れなかったので、定価の{{discountRate}}%引きで販売した。このとき、利益はいくらか。（赤字の場合はマイナスを付ける）",
    variables: {
      // 1円未満が出る組を出さない制約を足したぶん、組み合わせが減った
      // （180組→146組、実測の種類数が163→140でベースラインの下限すれすれ）。
      // 刻みを細かくして取り戻す。同ファイルの他のテンプレートと同じ100円刻み。
      cost: { type: "int", min: 1000, max: 5000, step: 100 },
      markupRate: { type: "choice", options: [20, 25, 30, 40, 50] },
      discountRate: { type: "choice", options: [10, 15, 20, 25] }
    },
    answerType: "number",
    answerFormula: function(v) {
      var listPrice = v.cost * (1 + v.markupRate / 100);
      var salePrice = listPrice * (1 - v.discountRate / 100);
      return Math.round(salePrice - v.cost);
    },
    unit: "円",
    validate: function(v) {
      // 1円未満が出る組は出さない。解説に丸めて書くと、利用者が電卓で
      // 追ったときに合わなくなる（1250 × (1 - 25/100) = 938、真値は937.5）。
      // 丸めを許容するのではなく、割り切れる値だけを出す。
      return (v.cost * (100 + v.markupRate) * (100 - v.discountRate)) % 10000 === 0;
    },
    explanationTemplate: "【考え方】\n「定価で売れず値引き」は損益算の定番。順番に①定価→②売価→③利益を求めます。\n利益がマイナスなら赤字（損失）です。\n\n【解法】\n① 定価を求める:\n  定価 = {{cost}} × (1 + {{markupRate}}/100) = {{listPrice}}円\n\n② 売価を求める（定価から割引）:\n  売価 = {{listPrice}} × (1 - {{discountRate}}/100) = {{salePrice}}円\n\n③ 利益 = 売価 - 原価:\n  {{salePrice}} - {{cost}} = {{answer}}円\n\n【ポイント】\n・割引は「定価」に対する率、利益率は「原価」に対する率（基準が違う！）\n・利益 = 売価 - 原価（売価は値引き後の実際の販売価格）",
    timeLimitSec: 120
  });

  QUESTION_TEMPLATES.push({
    id: "soneki_loss_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      // 原価を 500〜3000円（100円刻み）で決め、listPrice = 原価 × (1+利益率)
      var baseCost = 500 + Math.floor(Math.random() * 26) * 100;
      v.listPrice = Math.round(baseCost * (1 + v.markupRate / 100));
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.multiplier = 1 + v.markupRate / 100;
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 2,
    templateText: "ある商品に原価の{{markupRate}}%の利益を見込んで{{listPrice}}円の定価をつけた。この商品の原価はいくらか。",
    variables: {
      markupRate: { type: "choice", options: [10, 20, 25, 30, 40, 50] },
      listPrice: { type: "custom" }  // markupRateに合わせて計算
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.round(v.listPrice / (1 + v.markupRate / 100));
    },
    unit: "円",
    explanationTemplate: "【考え方】\n定価から原価を逆算する問題。「定価 = 原価 × 倍率」の式を変形して原価を求めます。\n\n【解法】\n① 定価と原価の関係:\n  定価 = 原価 × (1 + {{markupRate}}/100)\n\n② 原価を求める（両辺を倍率で割る）:\n  原価 = 定価 / (1 + {{markupRate}}/100)\n       = {{listPrice}} / {{multiplier}}\n       = {{answer}}円\n\n【ポイント】\n・逆算の基本: 掛け算の逆は割り算\n・「○%増し」の倍率は (1+○/100)。例: 20%増し → 1.2倍",
    timeLimitSec: 90
  });

  QUESTION_TEMPLATES.push({
    id: "soneki_multiple_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      v.sold1 = Math.floor(v.quantity * (0.4 + Math.random() * 0.3));
      // sold1 は quantity より小さい正の整数
      if (v.sold1 >= v.quantity) v.sold1 = v.quantity - 1;
      if (v.sold1 < 1) v.sold1 = 1;
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.listPrice = Math.round(v.cost * (1 + v.markupRate / 100));
      d.discountPrice = Math.round(d.listPrice * (1 - v.discountRate / 100));
      d.sold2 = v.quantity - v.sold1;
      d.revenue = Math.round(d.listPrice * v.sold1 + d.discountPrice * d.sold2);
      d.totalCost = v.cost * v.quantity;
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 3,
    templateText: "ある商品を{{quantity}}個仕入れ、1個あたりの原価は{{cost}}円だった。そのうち{{sold1}}個を定価（原価の{{markupRate}}%増し）で売り、残りは定価の{{discountRate}}%引きで売った。全体の利益はいくらか。",
    variables: {
      quantity: { type: "choice", options: [10, 20, 50, 100] },
      cost: { type: "int", min: 200, max: 2000, step: 100 },
      sold1: { type: "custom" },
      markupRate: { type: "choice", options: [20, 25, 30, 40, 50] },
      discountRate: { type: "choice", options: [10, 20, 25] }
    },
    answerType: "number",
    answerFormula: function(v) {
      var listPrice = Math.round(v.cost * (1 + v.markupRate / 100));
      var discountPrice = Math.round(listPrice * (1 - v.discountRate / 100));
      var sold2 = v.quantity - v.sold1;
      var revenue = listPrice * v.sold1 + discountPrice * sold2;
      var totalCost = v.cost * v.quantity;
      return revenue - totalCost;
    },
    unit: "円",
    validate: function(v) {
      // 1円未満が出る組は出さない。解説に丸めて書くと、利用者が電卓で
      // 追ったときに合わなくなる（1250 × (1 - 25/100) = 938、真値は937.5）。
      // 丸めを許容するのではなく、割り切れる値だけを出す。
      return (v.cost * (100 + v.markupRate) * (100 - v.discountRate)) % 10000 === 0;
    },
    explanationTemplate: "【考え方】\n複数個の商品で一部を定価、残りを割引で売る問題。\n全体の利益 = 総売上 - 総仕入れ原価 で求めます。\n\n【解法】\n① 単価を計算:\n  定価 = {{cost}} × (1 + {{markupRate}}/100) = {{listPrice}}円\n  割引価格 = {{listPrice}} × (1 - {{discountRate}}/100) = {{discountPrice}}円\n\n② 総売上を計算:\n  定価販売: {{listPrice}} × {{sold1}}個\n  割引販売: {{discountPrice}} × {{sold2}}個\n  売上合計 = {{revenue}}円\n\n③ 総仕入れ原価:\n  {{cost}} × {{quantity}} = {{totalCost}}円\n\n④ 全体の利益 = {{revenue}} - {{totalCost}} = {{answer}}円\n\n【ポイント】\n・複数パターンの販売は、それぞれの売上を合計してから原価を引く\n・残り個数 = 仕入れ数 - 定価で売れた数 を忘れずに",
    timeLimitSec: 150
  });

  // 損益算: 売価から原価逆算
  QUESTION_TEMPLATES.push({
    id: "soneki_reverse_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      // 原価を 500〜3000円（100円刻み）で決め、salePrice = 原価 × (1+利益率)
      var baseCost = 500 + Math.floor(Math.random() * 26) * 100;
      v.salePrice = Math.round(baseCost * (1 + v.profitRate / 100));
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.multiplier = 1 + v.profitRate / 100;
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 2,
    templateText: "ある商品を{{salePrice}}円で売ったところ、原価の{{profitRate}}%の利益があった。この商品の原価はいくらか。",
    variables: {
      profitRate: { type: "choice", options: [10, 15, 20, 25, 30] },
      salePrice: { type: "custom" }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.round(v.salePrice / (1 + v.profitRate / 100));
    },
    unit: "円",
    explanationTemplate: "【考え方】\n売価と利益率から原価を逆算する問題。\n売価 = 原価 × (1+利益率) の関係式を変形します。\n\n【解法】\n① 売価と原価の関係:\n  売価 = 原価 × (1 + {{profitRate}}/100)\n\n② 原価を逆算:\n  原価 = 売価 / (1 + {{profitRate}}/100)\n       = {{salePrice}} / {{multiplier}}\n       = {{answer}}円\n\n【ポイント】\n・「○%の利益」= 売価が原価の(1+○/100)倍\n・検算: {{answer}} × {{multiplier}} = {{salePrice}} になればOK",
    timeLimitSec: 90
  });

  // 損益算: 割引後の利益率
  QUESTION_TEMPLATES.push({
    id: "soneki_profitrate_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.listPrice = Math.round(v.cost * (1 + v.markupRate / 100));
      d.salePrice = Math.round(d.listPrice * (1 - v.discountRate / 100));
      d.profit = d.salePrice - v.cost;
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 3,
    templateText: "原価{{cost}}円の商品に{{markupRate}}%の利益を見込んで定価をつけ、定価の{{discountRate}}%引きで売った。原価に対する利益率は何%か。（赤字の場合はマイナスを付ける）",
    variables: {
      cost: { type: "int", min: 1000, max: 5000, step: 500 },
      markupRate: { type: "choice", options: [20, 25, 30, 40, 50] },
      discountRate: { type: "choice", options: [10, 15, 20] }
    },
    answerType: "number",
    answerFormula: function(v) {
      var listPrice = Math.round(v.cost * (1 + v.markupRate / 100));
      var salePrice = Math.round(listPrice * (1 - v.discountRate / 100));
      var profit = salePrice - v.cost;
      return Math.round(profit / v.cost * 100);
    },
    unit: "%",
    explanationTemplate: "【考え方】\n値引き後の「原価に対する利益率」を求める問題。\n定価→売価→利益の順に求め、最後に利益率を計算します。\n\n【解法】\n① 定価 = {{cost}} × (1+{{markupRate}}/100) = {{listPrice}}円\n② 売価 = {{listPrice}} × (1-{{discountRate}}/100) = {{salePrice}}円\n③ 利益 = 売価 - 原価 = {{salePrice}} - {{cost}} = {{profit}}円\n④ 利益率 = 利益/原価 × 100 = {{profit}}/{{cost}} × 100 = {{answer}}%\n\n【ポイント】\n・利益率の基準は「原価」（定価ではない！）\n・値上げ率{{markupRate}}%で値引き{{discountRate}}%しても、利益率≠({{markupRate}}-{{discountRate}})%",
    timeLimitSec: 120,
    validate: function(v) {
      var listPrice = Math.round(v.cost * (1 + v.markupRate / 100));
      var salePrice = Math.round(listPrice * (1 - v.discountRate / 100));
      var profit = salePrice - v.cost;
      var rate = profit / v.cost * 100;
      return Math.abs(rate - Math.round(rate)) < 0.01;
    }
  });

  // 損益算: 2つの商品比較
  QUESTION_TEMPLATES.push({
    id: "soneki_compare_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.mA = 1 + v.markupA / 100;
      d.dA = 1 - v.discountA / 100;
      d.listA = Math.round(v.costA * d.mA);
      d.saleA = Math.round(d.listA * d.dA);
      d.profitA = d.saleA - v.costA;
      d.mB = 1 + v.markupB / 100;
      d.dB = 1 - v.discountB / 100;
      d.listB = Math.round(v.costB * d.mB);
      d.saleB = Math.round(d.listB * d.dB);
      d.profitB = d.saleB - v.costB;
      return d;
    },
    formats: ["webtesting"],
    category: "損益算",
    categoryId: 4,
    difficulty: 3,
    templateText: "商品Aは原価{{costA}}円、定価は原価の{{markupA}}%増しで、定価の{{discountA}}%引きで売った。商品Bは原価{{costB}}円、定価は原価の{{markupB}}%増しで、定価の{{discountB}}%引きで売った。2つの商品の利益の差額はいくらか。",
    variables: {
      costA: { type: "int", min: 1000, max: 3000, step: 500 },
      markupA: { type: "choice", options: [20, 30, 40] },
      discountA: { type: "choice", options: [10, 15, 20] },
      costB: { type: "int", min: 1000, max: 3000, step: 500 },
      markupB: { type: "choice", options: [20, 30, 40] },
      discountB: { type: "choice", options: [10, 15, 20] }
    },
    answerType: "number",
    answerFormula: function(v) {
      var profitA = v.costA * (1 + v.markupA/100) * (1 - v.discountA/100) - v.costA;
      var profitB = v.costB * (1 + v.markupB/100) * (1 - v.discountB/100) - v.costB;
      return Math.abs(Math.round(profitA) - Math.round(profitB));
    },
    unit: "円",
    explanationTemplate: "【考え方】\n2つの商品をそれぞれ独立に「定価→売価→利益」で計算し、比較します。\n\n【解法】\n＜商品A＞\n  定価 = {{costA}} × {{mA}} = {{listA}}円\n  売価 = {{listA}} × {{dA}} = {{saleA}}円\n  利益 = {{saleA}} - {{costA}} = {{profitA}}円\n\n＜商品B＞\n  定価 = {{costB}} × {{mB}} = {{listB}}円\n  売価 = {{listB}} × {{dB}} = {{saleB}}円\n  利益 = {{saleB}} - {{costB}} = {{profitB}}円\n\n差額 = |{{profitA}} - {{profitB}}| = {{answer}}円\n\n【ポイント】\n・比較問題は各商品を同じ手順で計算してから差を求める\n・原価、値上げ率、割引率すべてが異なるので慎重に",
    timeLimitSec: 150,
    validate: function(v) {
      var profitA = v.costA * (1+v.markupA/100) * (1-v.discountA/100) - v.costA;
      var profitB = v.costB * (1+v.markupB/100) * (1-v.discountB/100) - v.costB;
      // 1円未満が出る組は出さない。解説に「1950 × 0.85 = 1658」と丸めて書くと、
      // 利用者が電卓で追うと合わない（真値は1657.5）。
      // 丸めを許容するのではなく、割り切れる値だけを出す。
      var priceA = v.costA * (100 + v.markupA) * (100 - v.discountA);
      var priceB = v.costB * (100 + v.markupB) * (100 - v.discountB);
      if (priceA % 10000 !== 0 || priceB % 10000 !== 0) return false;
      return Math.round(profitA) !== Math.round(profitB);
    }
  });
})();

// カテゴリ5: 速度算
// ============================================================

// 速さの単位変換。答えが必ず整数になる値だけを列挙してある。
// 「小数点以下を四捨五入」と書いて誤魔化すと、四捨五入の有無で答えが
// 割れる問題が混ざるので、割り切れる値しか出さない方針にした。
var SPEED_CONVERT_CASES = (function () {
  var out = [];
  var a, b;
  // 時速km → 秒速m（÷3.6）。3.6で割り切れるのは18の倍数
  for (a = 18; a <= 180; a += 18) {
    out.push({
      q: "時速" + a + "kmは秒速何mか。", ans: a / 3.6, unit: "m/秒",
      calc: "時速" + a + "km\n  = " + a + " × 1000 ÷ 3600 m/秒\n  = " + a + " ÷ 3.6\n  = " + (a / 3.6) + " m/秒",
      tip: "時速から秒速へは 3.6 で割る"
    });
  }
  // 秒速m → 時速km（×3.6）。整数になるのは5の倍数
  for (b = 5; b <= 50; b += 5) {
    out.push({
      q: "秒速" + b + "mは時速何kmか。", ans: b * 3.6, unit: "km/時",
      calc: "秒速" + b + "m\n  = " + b + " × 3600 ÷ 1000 km/時\n  = " + b + " × 3.6\n  = " + (b * 3.6) + " km/時",
      tip: "秒速から時速へは 3.6 を掛ける"
    });
  }
  // 時速km → 分速m（×1000÷60）。整数になるのは3の倍数
  for (a = 3; a <= 60; a += 3) {
    out.push({
      q: "時速" + a + "kmは分速何mか。", ans: a * 1000 / 60, unit: "m/分",
      calc: "時速" + a + "km\n  = " + a + " × 1000 ÷ 60 m/分\n  = " + (a * 1000 / 60) + " m/分",
      tip: "時速から分速へは 1000 を掛けて 60 で割る"
    });
  }
  // 分速m → 時速km（×60÷1000）。整数になるのは50の倍数
  for (b = 50; b <= 600; b += 50) {
    out.push({
      q: "分速" + b + "mは時速何kmか。", ans: b * 60 / 1000, unit: "km/時",
      calc: "分速" + b + "m\n  = " + b + " × 60 ÷ 1000 km/時\n  = " + (b * 60 / 1000) + " km/時",
      tip: "分速から時速へは 60 を掛けて 1000 で割る"
    });
  }
  // 秒速m → 分速m（×60）
  for (b = 4; b <= 30; b += 2) {
    out.push({
      q: "秒速" + b + "mは分速何mか。", ans: b * 60, unit: "m/分",
      calc: "秒速" + b + "m\n  = " + b + " × 60 m/分\n  = " + (b * 60) + " m/分",
      tip: "秒速から分速へは 60 を掛ける（距離の単位は変わらない）"
    });
  }
  return out;
})();

// 追いかけっこの場面。a が先に出るほう、b が追いかけるほう。
// 解説でも同じ呼び名を使うので、名前を場面と一緒に持たせる。
var CHASE_SCENES = [
  {
    a: "A", b: "B",
    text: function (h, sa, sb) {
      return "Aが出発してから" + h + "分後にBが同じ方向に出発した。Aの速さは分速" + sa
        + "m、Bの速さは分速" + sb + "mである。BがAに追いつくのはBが出発してから何分後か。";
    }
  },
  {
    a: "兄", b: "弟",
    text: function (h, sa, sb) {
      return "兄が家を出てから" + h + "分後に、弟が同じ道を追いかけた。兄の速さは分速" + sa
        + "m、弟の速さは分速" + sb + "mである。弟が兄に追いつくのは弟が出発してから何分後か。";
    }
  },
  {
    a: "先頭のランナー", b: "後続のランナー",
    text: function (h, sa, sb) {
      return "先頭のランナーが通過してから" + h + "分後に、後続のランナーが同じ地点を通過した。先頭は分速" + sa
        + "m、後続は分速" + sb + "mで走り続ける。後続が先頭に追いつくのは通過から何分後か。";
    }
  },
  {
    a: "貨物列車", b: "回送列車",
    text: function (h, sa, sb) {
      return "貨物列車が駅を出発してから" + h + "分後に、同じ方向へ回送列車が出発した。貨物列車は分速" + sa
        + "m、回送列車は分速" + sb + "mで進む。回送列車が追いつくのは出発から何分後か。";
    }
  }
];

// すれ違い・追い越しの場面
var TRAIN_SCENES = [
  { a: "電車A", b: "電車B" },
  { a: "列車P", b: "列車Q" },
  { a: "特急列車", b: "普通列車" }
];

(function() {
  QUESTION_TEMPLATES.push({
    id: "sokudo_basic_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.hours = fracStr(v.distance, v.speed);
      d.hoursStep = stepStr(v.distance, v.speed);
      return d;
    },
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 1,
    templateText: "{{distance}}kmの道のりを時速{{speed}}kmで進むと、何分かかるか。",
    variables: {
      distance: { type: "int", min: 10, max: 100, step: 5 },
      speed: { type: "choice", options: [4, 5, 6, 10, 12, 15, 20] }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.round(v.distance / v.speed * 60);
    },
    unit: "分",
    explanationTemplate: "【考え方】\n速度の基本公式「距離 = 速さ × 時間」を変形して時間を求めます。\n\n【解法】\n① 時間 = 距離 / 速さ\n       = {{hoursStep}}時間\n\n② 分に変換: {{hours}} × 60 = {{answer}}分\n\n【ポイント】\n・速さの3公式: 距離=速さ×時間、速さ=距離/時間、時間=距離/速さ\n・単位を揃える（km/hならkm、分に変換するなら×60）",
    timeLimitSec: 60,
    validate: function(v) {
      return v.distance % v.speed === 0 || (v.distance * 60 % v.speed === 0);
    }
  });

  QUESTION_TEMPLATES.push({
    id: "sokudo_encounter_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.totalSpeed = v.speedA + v.speedB;
      d.hours = fracStr(v.distance, d.totalSpeed);
      return d;
    },
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 2,
    templateText: "AとBが{{distance}}km離れた2地点から同時に向かい合って出発した。Aの速さは時速{{speedA}}km、Bの速さは時速{{speedB}}kmである。2人が出会うのは出発してから何分後か。",
    variables: {
      distance: { type: "int", min: 10, max: 60, step: 5 },
      speedA: { type: "choice", options: [3, 4, 5, 6] },
      speedB: { type: "choice", options: [3, 4, 5, 6] }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.round(v.distance / (v.speedA + v.speedB) * 60);
    },
    unit: "分後",
    explanationTemplate: "【考え方】\n向かい合って進む（出会い）問題では、2人の速さの「和」を使います。\n2人の距離は毎時(速さA+速さB)ずつ縮まるからです。\n\n【解法】\n① 合計速度（距離が縮まる速さ）:\n  {{speedA}} + {{speedB}} = {{totalSpeed}} km/h\n\n② 出会うまでの時間 = 距離 / 合計速度:\n  {{distance}} / {{totalSpeed}} = {{hours}}時間 = {{answer}}分後\n\n【ポイント】\n・向かい合う → 速さの和（距離が縮まる）\n・同じ方向 → 速さの差（距離が縮まる / 広がる）\n・この2パターンを区別するのが速度算のコツ",
    timeLimitSec: 90,
    validate: function(v) {
      return v.speedA !== v.speedB && (v.distance * 60) % (v.speedA + v.speedB) === 0;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "sokudo_chase_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.gap = v.speedA * v.headStart;
      d.diff = v.speedB - v.speedA;
      return d;
    },
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      headStart: { type: "choice", options: [3, 4, 5, 6, 8, 10, 12, 15, 20] },
      speedA: { type: "choice", options: [50, 60, 70, 75, 80, 90, 100] },
      speedB: { type: "choice", options: [90, 100, 110, 120, 125, 140, 150, 160, 180, 200] },
      scene: { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var sc = CHASE_SCENES[v.scene % CHASE_SCENES.length];
      v.nameA = sc.a; v.nameB = sc.b;
      v.q = sc.text(v.headStart, v.speedA, v.speedB);
    },
    answerFormula: function(v) {
      var gap = v.speedA * v.headStart;
      return gap / (v.speedB - v.speedA);
    },
    unit: "分後",
    explanationTemplate: "【考え方】\n追いかけ問題は「先行者との距離差」を「速度の差」で割ります。\n同じ方向に進むので、速い方が速度差の分だけ毎分距離を詰めます。\n\n【解法】\n① {{nameB}}が動き出す時点で開いている距離（先行距離）:\n  {{speedA}} × {{headStart}} = {{gap}}m\n\n② 速度の差（毎分縮まる距離）:\n  {{speedB}} - {{speedA}} = {{diff}}m/分\n\n③ 追いつくまでの時間:\n  {{gap}} / {{diff}} = {{answer}}分後\n\n【ポイント】\n・追いかけ → 速さの差で距離を詰める\n・まず「差の距離」を求めてから「差の速度」で割る\n・先行距離は「先に出たほうの速さ × 先に出た時間」",
    timeLimitSec: 90,
    validate: function(v) {
      return v.speedB > v.speedA && (v.speedA * v.headStart) % (v.speedB - v.speedA) === 0;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "sokudo_round_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.totalDist = v.distance * 2;
      d.timeGo = fracStr(v.distance, v.speedGo);
      d.timeBack = fracStr(v.distance, v.speedBack);
      // 合計時間は、丸めた表示どうしを足すのではなく通分して1つの分数にする。
      // 丸めた値を足すと、そこから先の計算が全部ずれる。
      d.totalTime = fracStr(v.distance * (v.speedGo + v.speedBack),
                            v.speedGo * v.speedBack);
      // 分数のときだけ括弧を付ける。整数に (75) と書くと読みにくい。
      // 括弧が要るのは、÷ のあとに分数が来ると左から評価されて別の値になるため。
      d.totalTimeParen = d.totalTime.indexOf("/") >= 0 ? "(" + d.totalTime + ")" : d.totalTime;
      return d;
    },
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 2,
    templateText: "家から駅まで{{distance}}mある。行きは分速{{speedGo}}mで歩き、帰りは分速{{speedBack}}mで歩いた。往復の平均の速さは分速何mか。",
    // ⚠️ 往復の平均速度は調和平均 2ab/(a+b) で、**距離に依存しない**。
    //    以前は distance を 500〜3000 で振っていたが答えには一切影響せず、
    //    速度の組が「整数になる」条件を満たすのが2通りしかなかったため、
    //    **答えが48と75の2種類しか出なかった**（実測で最頻値51.5%＝2回解けば当たる）。
    //    距離が変わるので問題文は毎回違って見え、気づけない形だった（2026-09-06に発覚）。
    //    速度の組を「答えが整数になり、徒歩として現実的（分速45〜120m）で、
    //    速い側が遅い側の2倍を超えない」もので列挙し、そこから選ぶ形にした。
    variables: {
      distance: { type: "int", min: 500, max: 3000, step: 100 },
      pair: { type: "int", min: 0, max: 10, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var PAIRS = [
        [60, 40], [75, 50], [90, 45], [90, 60], [100, 60],
        [105, 45], [105, 70], [110, 90], [120, 60], [120, 80], [120, 105]
      ];
      var p = PAIRS[v.pair % PAIRS.length];
      v.speedGo = p[0];
      v.speedBack = p[1];
    },
    answerFormula: function(v) {
      var totalDist = v.distance * 2;
      var totalTime = v.distance / v.speedGo + v.distance / v.speedBack;
      return Math.round(totalDist / totalTime);
    },
    unit: "m/分",
    explanationTemplate: "【考え方】\n往復の平均速度は「総距離÷総時間」で求めます。\n速度の単純平均（(行き+帰り)÷2）ではないので注意！\n\n【解法】\n① 往復の総距離:\n  {{distance}} × 2 = {{totalDist}}m\n\n② 各区間の時間:\n  行き: {{distance}} / {{speedGo}} = {{timeGo}}分\n  帰り: {{distance}} / {{speedBack}} = {{timeBack}}分\n  合計: {{timeGo}} + {{timeBack}} = {{totalTime}}分\n\n③ 平均の速さ = 総距離 / 総時間:\n  {{totalDist}} ÷ {{totalTimeParen}} = {{answer}}m/分\n\n【ポイント】\n・平均速度 = 総距離÷総時間（速度の平均ではない！）\n・例: 行き60m/分、帰り40m/分 → 平均は50ではなく48m/分\n・公式: 2×v1×v2/(v1+v2) で一発計算も可能",
    timeLimitSec: 120,
    validate: function(v) {
      // PAIRS は整数になる組だけを並べてあるが、ここでも実際に確かめる。
      // 表を書き換えたときに、検算せずに通ってしまうのを防ぐ。
      var totalDist = v.distance * 2;
      var totalTime = v.distance / v.speedGo + v.distance / v.speedBack;
      var result = totalDist / totalTime;
      return v.speedGo > v.speedBack && Math.abs(result - Math.round(result)) < 0.01;
    }
  });

  // 速度算: 時速・分速・秒速の変換
  QUESTION_TEMPLATES.push({
    id: "sokudo_convert_01",
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 1,
    // 変換の向きを4通りに増やした。時速→秒速だけだと6種類しか作れず、
    // 実際の試験では逆向き（秒速→時速）や分速がらみも同じ頻度で出る。
    templateText: "{{q}}",
    variables: {
      idx: { type: "int", min: 0, max: 120, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var c = SPEED_CONVERT_CASES[v.idx % SPEED_CONVERT_CASES.length];
      v._case = c;
      v.q = c.q;
      v.calc = c.calc;
      v.tip = c.tip;
    },
    answerFormula: function(v) {
      return v._case.ans;
    },
    unit: function(v) {
      return v._case.unit;
    },
    explanationTemplate: "【考え方】\n単位変換は「距離の単位」と「時間の単位」をそれぞれ変換します。\nどちらを何倍・何分の1にするかを分けて考えると間違えません。\n\n【解法】\n{{calc}}\n\n【ポイント】\n・{{tip}}\n・時速(km/h) → 秒速(m/s): ÷3.6、その逆は ×3.6\n・3.6 = 3600 ÷ 1000（時→秒 と km→m をまとめた値）\n・よく出る値: 時速36km=秒速10m、時速72km=秒速20m",
    timeLimitSec: 60
  });

  // 速度算: 電車のすれ違い
  QUESTION_TEMPLATES.push({
    id: "sokudo_train_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.totalLen = v.lenA + v.lenB;
      d.totalSpeedKmh = v.speedA + v.speedB;
      d.totalSpeedMs = Math.round(d.totalSpeedKmh * 1000 / 3600 * 10) / 10;
      return d;
    },
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 3,
    templateText: "{{q}}",
    variables: {
      lenA: { type: "int", min: 80, max: 300, step: 20 },
      lenB: { type: "int", min: 80, max: 300, step: 20 },
      speedA: { type: "choice", options: [36, 54, 72, 90, 108, 126] },
      speedB: { type: "choice", options: [36, 54, 72, 90, 108, 126] },
      scene: { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var sc = TRAIN_SCENES[v.scene % TRAIN_SCENES.length];
      v.nameA = sc.a; v.nameB = sc.b;
      v.q = "長さ" + v.lenA + "mの" + sc.a + "が時速" + v.speedA + "kmで走っている。長さ"
        + v.lenB + "mの" + sc.b + "が反対方向から時速" + v.speedB
        + "kmで走ってきた。2つがすれ違い始めてからすれ違い終わるまで何秒かかるか。";
    },
    answerFormula: function(v) {
      var totalLen = v.lenA + v.lenB;
      var totalSpeed = (v.speedA + v.speedB) * 1000 / 3600; // m/秒
      return Math.round(totalLen / totalSpeed);
    },
    unit: "秒",
    explanationTemplate: "【考え方】\n電車のすれ違い問題は「進む距離」と「相対速度」がポイント。\n反対方向 → 速度の和、同じ方向 → 速度の差。\nすれ違う距離 = 2つの電車の長さの合計です。\n\n【解法】\n① すれ違う距離（先頭が出会ってから最後尾が離れるまで）:\n  {{nameA}} + {{nameB}} = {{lenA}} + {{lenB}} = {{totalLen}}m\n\n② 相対速度（反対方向なので速さの和）:\n  {{speedA}} + {{speedB}} = {{totalSpeedKmh}}km/h\n  秒速に変換: {{totalSpeedKmh}} / 3.6 = {{totalSpeedMs}}m/秒\n\n③ すれ違い時間 = 距離 / 速度:\n  {{totalLen}} / {{totalSpeedMs}} = {{answer}}秒\n\n【ポイント】\n・すれ違い → 進む距離 = 両方の長さの合計、速度 = 和\n・追い越し → 進む距離 = 両方の長さの合計、速度 = 差\n・単位変換（km/h → m/s）を忘れずに",
    timeLimitSec: 120,
    validate: function(v) {
      var totalLen = v.lenA + v.lenB;
      var totalSpeed = (v.speedA + v.speedB) * 1000 / 3600;
      var result = totalLen / totalSpeed;
      return Math.abs(result - Math.round(result)) < 0.01;
    }
  });

  // 速度算: 遅刻・早着
  QUESTION_TEMPLATES.push({
    id: "sokudo_late_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.timeDiff = v.late + v.early;
      return d;
    },
    formats: ["webtesting"],
    category: "速度算",
    categoryId: 5,
    difficulty: 2,
    templateText: "家から学校まで分速{{speedSlow}}mで歩くと始業に{{late}}分遅刻するが、分速{{speedFast}}mで歩くと始業{{early}}分前に着く。家から学校までの距離は何mか。",
    variables: {
      speedSlow: { type: "choice", options: [60, 70, 80] },
      speedFast: { type: "choice", options: [100, 120, 150] },
      late: { type: "choice", options: [3, 5, 8, 10] },
      early: { type: "choice", options: [5, 8, 10, 15] }
    },
    answerType: "number",
    answerFormula: function(v) {
      // 遅い速度: t分かかる → t = d/speedSlow
      // 速い速度: (t - late - early)分 = d/speedFast
      // d/speedSlow - d/speedFast = late + early
      var timeDiff = v.late + v.early;
      var d = timeDiff / (1/v.speedSlow - 1/v.speedFast);
      return Math.round(d);
    },
    unit: "m",
    explanationTemplate: "【考え方】\n同じ距離を2つの速度で歩いた時の「時間の差」から距離を逆算します。\n遅い方が到着遅れ分+早い方の余裕分 = 所要時間の差です。\n\n【解法】\n① 2つの速度での所要時間の差:\n  遅い方が{{late}}分遅く、速い方が{{early}}分早い\n  → 時間差 = {{late}} + {{early}} = {{timeDiff}}分\n\n② 距離をdとして方程式を立てる:\n  d/{{speedSlow}} - d/{{speedFast}} = {{timeDiff}}\n  d × (1/{{speedSlow}} - 1/{{speedFast}}) = {{timeDiff}}\n\n③ 距離を求める:\n  d = {{timeDiff}} / (1/{{speedSlow}} - 1/{{speedFast}})\n  d = {{answer}}m\n\n【ポイント】\n・「遅刻○分」と「早着△分」→ 時間差 = ○+△\n・同じ距離を異なる速度で移動 → 距離=(時間差)÷(1/遅-1/速)\n・SPI頻出パターン。公式として覚えてもOK",
    timeLimitSec: 120,
    validate: function(v) {
      var timeDiff = v.late + v.early;
      var d = timeDiff / (1/v.speedSlow - 1/v.speedFast);
      return v.speedFast > v.speedSlow && d > 0 && Math.abs(d - Math.round(d)) < 0.01;
    }
  });
})();

// カテゴリ6: 仕事算
// ============================================================
// 仕事算は「1日あたりの仕事量を足す」だけの単純な型なので、数値を変えても
// 同じ問題に見えてしまう。場面（誰が何をするか）を差し替えて、
// 利用者が別の問題と認識できるようにしている。
//
// 日数の組は validate で弾くのではなく、条件を満たすものをあらかじめ
// 列挙しておく。弾く方式は生成の試行を無駄にするうえ、
// 「結局何種類作れるのか」が読めない（実測で basic は7種類しかなかった）。
// ============================================================

// 1/a + 1/b の逆数が整数になる組（2人が同時に働くと整数日で終わる組）
var WORK_PAIRS_2 = (function () {
  var out = [];
  for (var a = 3; a <= 60; a++) {
    for (var b = a + 1; b <= 60; b++) {
      var h = a * b / (a + b);
      if (h === Math.round(h) && h >= 2 && h <= 20) out.push([a, b]);
    }
  }
  return out;
})();

// 3人版。1/a + 1/b + 1/c の逆数が整数になる組
var WORK_TRIPLES = (function () {
  var out = [];
  for (var a = 3; a <= 24; a++) {
    for (var b = a + 1; b <= 40; b++) {
      for (var c = b + 1; c <= 60; c++) {
        var d = 1 / (1 / a + 1 / b + 1 / c);
        if (Math.abs(d - Math.round(d)) < 1e-9 && Math.round(d) >= 2 && Math.round(d) <= 12) {
          out.push([a, b, c]);
        }
      }
    }
  }
  return out;
})();

// 途中合流。Aが alone 日働いた後、2人で tog 日で仕上げたとき、
// Bの単独日数がちょうど整数になる組み合わせ
var WORK_JOIN_CASES = (function () {
  var out = [];
  var As = [8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 24, 27, 30];
  var Bs = [5, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 24, 30, 36];
  for (var i = 0; i < As.length; i++) {
    for (var k = 1; k < As[i]; k++) {
      var rem = 1 - k / As[i];
      if (rem <= 0) continue;
      for (var j = 0; j < Bs.length; j++) {
        var tog = rem / (1 / As[i] + 1 / Bs[j]);
        if (Math.abs(tog - Math.round(tog)) < 1e-9 && Math.round(tog) >= 1 && Math.round(tog) <= 15) {
          out.push([As[i], k, Math.round(tog)]);
        }
      }
    }
  }
  return out;
})();

// 2人で1つの仕事をする場面。job は解説で「この○○」と受けるための名詞。
var WORK_SCENES_2 = [
  {
    a: "A", b: "B", job: "仕事",
    text: function (x, y) {
      return "ある仕事をAだけですると" + x + "日かかり、Bだけですると" + y
        + "日かかる。AとBが一緒にこの仕事をすると何日かかるか。";
    }
  },
  {
    a: "兄", b: "弟", job: "掃除",
    text: function (x, y) {
      return "ある倉庫の掃除を、兄1人ですると" + x + "日、弟1人ですると" + y
        + "日かかる。2人で一緒に掃除をすると何日かかるか。";
    }
  },
  {
    a: "Pさん", b: "Qさん", job: "入力作業",
    text: function (x, y) {
      return "ある原稿の入力作業を、Pさん1人では" + x + "日、Qさん1人では" + y
        + "日で終える。2人で同時に進めると何日かかるか。";
    }
  },
  {
    a: "機械A", b: "機械B", job: "作業",
    text: function (x, y) {
      return "ある畑を耕すのに、機械Aだけでは" + x + "日、機械Bだけでは" + y
        + "日かかる。2台を同時に使うと何日かかるか。";
    }
  },
  {
    a: "Xチーム", b: "Yチーム", job: "工事",
    text: function (x, y) {
      return "ある工事を、Xチームだけでは" + x + "日、Yチームだけでは" + y
        + "日かかる。2つのチームが合同で行うと何日かかるか。";
    }
  },
  {
    a: "職人", b: "見習い", job: "組み立て",
    text: function (x, y) {
      return "ある製品の組み立てを、職人1人では" + x + "日、見習い1人では" + y
        + "日かかる。2人で分担すると何日かかるか。";
    }
  }
];

// 水槽・タンクを満たす場面（単位が時間になる）
var WORK_SCENES_TANK = [
  {
    a: "ポンプA", b: "ポンプB", job: "水槽",
    text: function (x, y) {
      return "ある水槽を満水にするのにポンプAだけでは" + x + "時間、ポンプBだけでは" + y
        + "時間かかる。両方のポンプを同時に使うと何時間で満水になるか。";
    }
  },
  {
    a: "蛇口A", b: "蛇口B", job: "浴槽",
    text: function (x, y) {
      return "浴槽に湯をためるのに、蛇口Aだけでは" + x + "時間、蛇口Bだけでは" + y
        + "時間かかる。両方の蛇口を同時に開くと何時間でいっぱいになるか。";
    }
  },
  {
    a: "給水管P", b: "給水管Q", job: "貯水タンク",
    text: function (x, y) {
      return "貯水タンクを満たすのに、給水管Pだけでは" + x + "時間、給水管Qだけでは" + y
        + "時間かかる。2本の給水管を同時に使うと何時間かかるか。";
    }
  },
  {
    a: "ホースA", b: "ホースB", job: "プール",
    text: function (x, y) {
      return "プールに水を入れるのに、ホースAだけでは" + x + "時間、ホースBだけでは" + y
        + "時間かかる。2本のホースを同時に使うと何時間かかるか。";
    }
  },
  {
    a: "装置A", b: "装置B", job: "タンク",
    text: function (x, y) {
      return "薬液タンクを満たすのに、装置Aだけでは" + x + "時間、装置Bだけでは" + y
        + "時間かかる。2台を同時に稼働させると何時間かかるか。";
    }
  }
];

// 3人で1つの仕事をする場面
var WORK_SCENES_3 = [
  {
    job: "仕事",
    text: function (x, y, z) {
      return "ある仕事をAだけですると" + x + "日、Bだけですると" + y + "日、Cだけですると" + z
        + "日かかる。3人で一緒に仕事をすると何日かかるか。";
    }
  },
  {
    job: "袋詰め",
    text: function (x, y, z) {
      return "ある商品の袋詰めを、Pさん1人では" + x + "日、Qさん1人では" + y + "日、Rさん1人では" + z
        + "日で終える。3人で同時に進めると何日かかるか。";
    }
  },
  {
    job: "塗装",
    text: function (x, y, z) {
      return "ある建物の塗装を、甲組だけでは" + x + "日、乙組だけでは" + y + "日、丙組だけでは" + z
        + "日かかる。3組が合同で行うと何日かかるか。";
    }
  },
  {
    job: "点検",
    text: function (x, y, z) {
      return "工場の設備点検を、班Aだけでは" + x + "日、班Bだけでは" + y + "日、班Cだけでは" + z
        + "日かかる。3班で手分けすると何日かかるか。";
    }
  },
  {
    job: "写経",
    text: function (x, y, z) {
      return "ある資料の書き写しを、Xさんは" + x + "日、Yさんは" + y + "日、Zさんは" + z
        + "日で終える。3人で同時に取りかかると何日かかるか。";
    }
  }
];

(function() {
  QUESTION_TEMPLATES.push({
    id: "shigoto_basic_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.combined = "(" + v.daysA + " + " + v.daysB + ") / (" + v.daysA + " × " + v.daysB + ")";
      return d;
    },
    formats: ["webtesting"],
    category: "仕事算",
    categoryId: 6,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      pair:  { type: "int", min: 0, max: 200, step: 1 },
      swap:  { type: "choice", options: [0, 1] },
      scene: { type: "int", min: 0, max: 5, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var p = WORK_PAIRS_2[v.pair % WORK_PAIRS_2.length];
      v.daysA = v.swap ? p[1] : p[0];
      v.daysB = v.swap ? p[0] : p[1];
      var sc = WORK_SCENES_2[v.scene % WORK_SCENES_2.length];
      v.a = sc.a; v.b = sc.b; v.job = sc.job;
      v.q = sc.text(v.daysA, v.daysB);
    },
    answerFormula: function(v) {
      return v.daysA * v.daysB / (v.daysA + v.daysB);
    },
    unit: "日",
    explanationTemplate: "【考え方】\n仕事算の基本: {{job}}全体を「1」として、1日あたりの仕事量を分数で表します。\n2人で同時にやれば仕事量が足し算になります。\n\n【解法】\n① {{job}}全体を1とする\n\n② 1日あたりの仕事量:\n  {{a}}: 1/{{daysA}}\n  {{b}}: 1/{{daysB}}\n\n③ 2人の1日の合計仕事量:\n  1/{{daysA}} + 1/{{daysB}} = {{combined}}\n\n④ かかる日数 = 全体÷1日の仕事量:\n  1 ÷ ({{combined}}) = {{answer}}日\n\n【ポイント】\n・全体を1とおく → 「○日で完了」= 1日に1/○ずつ進む\n・公式: A×B/(A+B) 日で一発計算も可能\n・仕事算は「速さ」の問題と同じ構造（仕事量=速さ×時間）",
    timeLimitSec: 90
  });

  QUESTION_TEMPLATES.push({
    id: "shigoto_switch_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      // Aが何日か働いた後の残りをBが整数日で終えられるようにする
      for (var attempt = 0; attempt < 50; attempt++) {
        var dAlone = 1 + Math.floor(Math.random() * (v.daysA - 1)); // 1〜daysA-1
        var remaining = 1 - dAlone / v.daysA;
        var bDays = remaining * v.daysB;
        if (remaining > 0 && Math.abs(bDays - Math.round(bDays)) < 0.01) {
          v.daysAlone = dAlone;
          return;
        }
      }
      // フォールバック
      v.daysAlone = Math.floor(v.daysA / 2);
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.aDone = fracStr(v.daysAlone, v.daysA);
      d.aDoneStep = stepStr(v.daysAlone, v.daysA);
      d.remaining = fracStr(v.daysA - v.daysAlone, v.daysA);
      return d;
    },
    formats: ["webtesting"],
    category: "仕事算",
    categoryId: 6,
    difficulty: 2,
    templateText: "ある仕事をAだけですると{{daysA}}日、Bだけですると{{daysB}}日かかる。最初にAが{{daysAlone}}日間1人で仕事をし、残りをBが1人で仕上げた。Bが仕事をした日数は何日か。",
    variables: {
      daysA: { type: "choice", options: [6, 10, 12, 15, 20] },
      daysB: { type: "choice", options: [6, 10, 12, 15, 20] },
      daysAlone: { type: "custom" }
    },
    answerType: "number",
    answerFormula: function(v) {
      var remaining = 1 - v.daysAlone / v.daysA;
      return Math.round(remaining * v.daysB);
    },
    unit: "日",
    explanationTemplate: "【考え方】\n途中で作業者が交代する問題。\nまずAが進めた分を計算し、残りをBが仕上げる日数を求めます。\n\n【解法】\n① 仕事全体を1とする\n\n② Aが{{daysAlone}}日間で進めた仕事量:\n  1日の仕事量: 1/{{daysA}}\n  {{daysAlone}}日分: {{aDoneStep}}\n\n③ 残りの仕事量:\n  1 - {{aDone}} = {{remaining}}\n\n④ Bが残りを仕上げる日数:\n  Bの1日の仕事量: 1/{{daysB}}\n  日数 = ({{remaining}}) ÷ (1/{{daysB}}) = ({{remaining}}) × {{daysB}} = {{answer}}日\n\n【ポイント】\n・「途中交代」→ まず先の人の進捗を計算 → 残りを後の人で\n・残り = 1 - (先の人の日数/全体日数)",
    timeLimitSec: 120,
    validate: function(v) {
      var remaining = 1 - v.daysAlone / v.daysA;
      var result = remaining * v.daysB;
      return v.daysA !== v.daysB && v.daysAlone < v.daysA && remaining > 0 && Math.abs(result - Math.round(result)) < 0.01;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "shigoto_3people_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      var p3 = v.daysB * v.daysC + v.daysA * v.daysC + v.daysA * v.daysB;
      d.combined = fracStr(p3, v.daysA * v.daysB * v.daysC);
      return d;
    },
    formats: ["webtesting"],
    category: "仕事算",
    categoryId: 6,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      triple: { type: "int", min: 0, max: 200, step: 1 },
      order:  { type: "choice", options: [0, 1, 2] },
      scene:  { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var t = WORK_TRIPLES[v.triple % WORK_TRIPLES.length].slice();
      // 大きい順・小さい順が固定だと「一番左が一番速い」と覚えられてしまう
      if (v.order === 1) t.reverse();
      else if (v.order === 2) t = [t[1], t[2], t[0]];
      v.daysA = t[0]; v.daysB = t[1]; v.daysC = t[2];
      var sc = WORK_SCENES_3[v.scene % WORK_SCENES_3.length];
      v.job = sc.job;
      v.q = sc.text(v.daysA, v.daysB, v.daysC);
    },
    answerFormula: function(v) {
      var rate = 1/v.daysA + 1/v.daysB + 1/v.daysC;
      return Math.round(1 / rate);
    },
    unit: "日",
    explanationTemplate: "【考え方】\n2人の仕事算と同じ考え方を3人に拡張します。\n3人の1日の仕事量をすべて足し算します。\n\n【解法】\n① {{job}}全体を1とする\n\n② 1日あたりの仕事量:\n  1人目: 1/{{daysA}}\n  2人目: 1/{{daysB}}\n  3人目: 1/{{daysC}}\n\n③ 3人合計の1日の仕事量:\n  1/{{daysA}} + 1/{{daysB}} + 1/{{daysC}} = {{combined}}\n\n④ かかる日数:\n  1 ÷ ({{combined}}) = {{answer}}日\n\n【ポイント】\n・何人でも同じ方法: 全員の1日の仕事量を合計 → 逆数が日数\n・通分して計算する → 最小公倍数を使うと楽",
    timeLimitSec: 120
  });

  // 仕事算: 水槽
  QUESTION_TEMPLATES.push({
    id: "shigoto_tank_01",
    formats: ["webtesting"],
    category: "仕事算",
    categoryId: 6,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      pair:  { type: "int", min: 0, max: 200, step: 1 },
      swap:  { type: "choice", options: [0, 1] },
      scene: { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      // 水槽は「何時間で満水になるまでの時間」なので、日数の組より小さめの値を使う
      var pool = WORK_PAIRS_2.filter(function (p) { return p[1] <= 40; });
      var p = pool[v.pair % pool.length];
      v.hoursA = v.swap ? p[1] : p[0];
      v.hoursB = v.swap ? p[0] : p[1];
      var sc = WORK_SCENES_TANK[v.scene % WORK_SCENES_TANK.length];
      v.a = sc.a; v.b = sc.b; v.job = sc.job;
      v.q = sc.text(v.hoursA, v.hoursB);
    },
    answerFormula: function(v) {
      return v.hoursA * v.hoursB / (v.hoursA + v.hoursB);
    },
    unit: "時間",
    explanationTemplate: "【考え方】\n{{job}}の問題は仕事算の応用。満たす仕事を「1」として、\n1時間あたりの仕事量を足し合わせます。\n\n【解法】\n① {{job}}の容量を1とする\n\n② 1時間あたりの仕事量:\n  {{a}}: 1/{{hoursA}}\n  {{b}}: 1/{{hoursB}}\n\n③ 2つ同時の1時間の仕事量:\n  1/{{hoursA}} + 1/{{hoursB}} = ({{hoursA}}+{{hoursB}}) / ({{hoursA}}×{{hoursB}})\n\n④ 満たすまでの時間:\n  1 ÷ 合計仕事量 = {{answer}}時間\n\n【ポイント】\n・水槽問題 = 仕事算と完全に同じ解法\n・「注水」と「排水」が両方ある場合は引き算になる\n・公式: A×B/(A+B) で一発計算可能",
    timeLimitSec: 90
  });

  // 仕事算: 効率の違い
  QUESTION_TEMPLATES.push({
    id: "shigoto_efficiency_01",
    formats: ["webtesting"],
    category: "仕事算",
    categoryId: 6,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      daysA: { type: "choice", options: [6, 8, 10, 12, 15, 16, 18, 20, 21, 24, 28, 30, 32, 36, 40, 42, 45, 48, 54, 56, 60, 63, 72] },
      ratio: { type: "choice", options: [2, 3, 4, 5, 6, 7, 8, 9] },
      scene: { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var sc = WORK_EFFICIENCY_SCENES[v.scene % WORK_EFFICIENCY_SCENES.length];
      v.a = sc.a; v.b = sc.b;
      v.q = sc.text(v.daysA, v.ratio);
    },
    answerFormula: function(v) {
      return v.daysA / v.ratio;
    },
    unit: "日",
    explanationTemplate: "【考え方】\n「速さが○倍」= 「かかる時間は1/○倍」です。\n速さと時間は反比例の関係にあります。\n\n【解法】\n① {{b}}は{{a}}の{{ratio}}倍の速さで進められる\n  → 同じ量を 1/{{ratio}} の時間で終えられる\n\n② {{b}}の日数 = {{a}}の日数 / {{ratio}}\n  = {{daysA}} / {{ratio}} = {{answer}}日\n\n【ポイント】\n・速さ(効率)が○倍 → 時間は1/○倍（反比例）\n・例: 2倍速ければ半分の時間で終わる\n・逆に「○倍の時間がかかる」= 速さは1/○倍",
    timeLimitSec: 60,
    validate: function(v) {
      return Number.isInteger(v.daysA / v.ratio) && v.daysA / v.ratio >= 2;
    }
  });

  // 仕事算: 途中から合流
  QUESTION_TEMPLATES.push({
    id: "shigoto_join_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      var jA = v.daysA, jAl = v.daysAlone, jTg = v.daysTogether;
      d.aDone     = fracStr(jAl, jA);              // ② Aが進めた量
      d.remaining = fracStr(jA - jAl, jA);         // ③ 残り
      d.remPerDay = fracStr(jA - jAl, jA * jTg);   // ⑤ 残り ÷ 共同日数
      d.bRate     = fracStr(jA - jAl - jTg, jA * jTg); // ⑤ 1/B
      return d;
    },
    formats: ["webtesting"],
    category: "仕事算",
    categoryId: 6,
    difficulty: 3,
    templateText: "{{q}}",
    variables: {
      idx:   { type: "int", min: 0, max: 400, step: 1 },
      scene: { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var c = WORK_JOIN_CASES[v.idx % WORK_JOIN_CASES.length];
      v.daysA = c[0]; v.daysAlone = c[1]; v.daysTogether = c[2];
      var sc = WORK_JOIN_SCENES[v.scene % WORK_JOIN_SCENES.length];
      v.a = sc.a; v.b = sc.b;
      v.q = sc.text(v.daysA, v.daysAlone, v.daysTogether);
    },
    answerFormula: function(v) {
      // A単独でdaysAlone日: daysAlone/daysA 完了
      // 残り: 1 - daysAlone/daysA
      // 2人でdaysTogether日: daysTogether*(1/daysA + 1/daysB) = 残り
      // 1/daysB = (残り/daysTogether) - 1/daysA
      var remaining = 1 - v.daysAlone / v.daysA;
      var bRate = remaining / v.daysTogether - 1 / v.daysA;
      return Math.round(1 / bRate);
    },
    unit: "日",
    explanationTemplate: "【考え方】\n{{b}}の作業速度が未知の逆算問題。\n{{a}}の単独作業→2人の共同作業の情報から{{b}}の速度を求めます。\n\n【解法】\n① 全体を1とする（分数のまま計算します）\n\n② {{a}}が{{daysAlone}}日間で進めた量:\n  1/{{daysA}} × {{daysAlone}} = {{aDone}}\n\n③ 残りの量:\n  1 - {{aDone}} = {{remaining}}\n\n④ 2人で{{daysTogether}}日かけて残りを完了:\n  (1/{{daysA}} + 1/B) × {{daysTogether}} = {{remaining}}\n\n⑤ {{b}}の1日の仕事量を求める:\n  1/B = {{remaining}} ÷ {{daysTogether}} - 1/{{daysA}}\n  = {{remPerDay}} - 1/{{daysA}}\n  = {{bRate}}\n\n⑥ {{b}}だけでかかる日数:\n  B = 1 ÷ ({{bRate}}) = {{answer}}日\n\n【ポイント】\n・「途中から合流」→ 残りの量を方程式で立てる\n・1/B = (残り÷日数) - 1/A → B = その逆数",
    timeLimitSec: 150,
    validate: function(v) {
      var remaining = 1 - v.daysAlone / v.daysA;
      var bRate = remaining / v.daysTogether - 1 / v.daysA;
      return bRate > 0 && Math.abs(1/bRate - Math.round(1/bRate)) < 0.01 && Math.round(1/bRate) >= 2;
    }
  });
})();

// 効率比較の場面。a が基準、b が「a の○倍の速さ」で働くほう。
var WORK_EFFICIENCY_SCENES = [
  {
    a: "A", b: "B",
    text: function (d, r) {
      return "ある仕事を仕上げるのにAは" + d + "日かかる。BはAの" + r
        + "倍の速さで仕事ができる。Bだけでこの仕事をすると何日かかるか。";
    }
  },
  {
    a: "旧型の機械", b: "新型の機械",
    text: function (d, r) {
      return "ある部品の加工に、旧型の機械では" + d + "日かかる。新型の機械は旧型の" + r
        + "倍の速さで加工できる。新型の機械だけで加工すると何日かかるか。";
    }
  },
  {
    a: "見習い", b: "職人",
    text: function (d, r) {
      return "ある家具を作るのに見習いは" + d + "日かかる。職人は見習いの" + r
        + "倍の速さで作ることができる。職人だけで作ると何日かかるか。";
    }
  },
  {
    a: "手作業", b: "自動装置",
    text: function (d, r) {
      return "ある検品作業を手作業で行うと" + d + "日かかる。自動装置は手作業の" + r
        + "倍の速さで処理できる。自動装置だけで行うと何日かかるか。";
    }
  },
  {
    a: "Pチーム", b: "Qチーム",
    text: function (d, r) {
      return "ある調査をPチームだけで行うと" + d + "日かかる。QチームはPチームの" + r
        + "倍の速さで調査を進められる。Qチームだけで行うと何日かかるか。";
    }
  }
];

// 途中合流の場面
var WORK_JOIN_SCENES = [
  {
    a: "A", b: "B",
    text: function (dA, alone, tog) {
      return "ある仕事をAだけですると" + dA + "日かかる。Aが" + alone
        + "日間1人で仕事をした後、Bが加わって2人で残りを仕上げたところ、さらに" + tog
        + "日かかった。Bだけでこの仕事をすると何日かかるか。";
    }
  },
  {
    a: "兄", b: "弟",
    text: function (dA, alone, tog) {
      return "ある部屋の片付けを兄1人ですると" + dA + "日かかる。兄が" + alone
        + "日間1人で片付けた後、弟が手伝いに加わり、2人でさらに" + tog
        + "日かけて終えた。弟1人で片付けると何日かかるか。";
    }
  },
  {
    a: "Pさん", b: "Qさん",
    text: function (dA, alone, tog) {
      return "ある資料の作成をPさん1人ですると" + dA + "日かかる。Pさんが" + alone
        + "日間作業した後、Qさんが加わって2人で進め、さらに" + tog
        + "日で完成した。Qさん1人で作成すると何日かかるか。";
    }
  },
  {
    a: "機械A", b: "機械B",
    text: function (dA, alone, tog) {
      return "ある量の製品を作るのに機械Aだけでは" + dA + "日かかる。機械Aを" + alone
        + "日間動かした後、機械Bも動かして2台でさらに" + tog
        + "日かけて作り終えた。機械Bだけで作ると何日かかるか。";
    }
  },
  {
    a: "甲組", b: "乙組",
    text: function (dA, alone, tog) {
      return "ある工事を甲組だけで行うと" + dA + "日かかる。甲組が" + alone
        + "日間工事を進めた後、乙組が加わって2組でさらに" + tog
        + "日かけて完了した。乙組だけで行うと何日かかるか。";
    }
  }
];

// カテゴリ7: 濃度算
// ============================================================
(function() {
  QUESTION_TEMPLATES.push({
    id: "noudo_basic_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.total = v.water + v.salt;
      return d;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 1,
    templateText: "{{water}}gの水に{{salt}}gの食塩を溶かした。この食塩水の濃度は何%か。（小数第2位を四捨五入）",
    variables: {
      water: { type: "int", min: 100, max: 500, step: 50 },
      salt: { type: "int", min: 10, max: 50, step: 5 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.round(v.salt / (v.water + v.salt) * 1000) / 10;
    },
    unit: "%",
    explanationTemplate: "【考え方】\n濃度の基本公式: 濃度(%) = 食塩の量 / 食塩水の量 × 100\n食塩水の量 = 水 + 食塩（食塩も含むことに注意！）\n\n【解法】\n① 食塩水の総量:\n  水 + 食塩 = {{water}} + {{salt}} = {{total}}g\n\n② 濃度を計算:\n  濃度 = 食塩 / 食塩水 × 100\n       = {{salt}} / {{total}} × 100\n       = {{answer}}%\n\n【ポイント】\n・食塩水の量 = 水 + 食塩（分母に食塩も含む！）\n・「水の量」と「食塩水の量」は違う → よくあるひっかけ\n・濃度は常に0〜100%の範囲",
    // ⚠️ 90秒。難易度1だが60秒では足りない。
    //    答えの94.2%が無限小数（450g+40g → 8.1633…% を四捨五入）で、
    //    さらに「水の量」と「食塩水の量」の取り違えを誘う設計のため。
    //    2026-09-02 実測: 時間切れ14.2%（同難易度の中央値3.5%）。
    //    引っかけは本番SPIにある論点なので消さない。多様性も削らない。
    //    難易度1で90秒のテンプレは他に7件あり、特別扱いではない。
    timeLimitSec: 90
  });

  QUESTION_TEMPLATES.push({
    id: "noudo_mix_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.saltA = v.weightA * v.concA / 100;
      d.saltB = v.weightB * v.concB / 100;
      d.totalSalt = d.saltA + d.saltB;
      d.totalWeight = v.weightA + v.weightB;
      return d;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 2,
    templateText: "濃度{{concA}}%の食塩水{{weightA}}gと、濃度{{concB}}%の食塩水{{weightB}}gを混ぜると、濃度は何%になるか。（小数第2位を四捨五入）",
    variables: {
      concA: { type: "choice", options: [3, 4, 5, 6, 8, 10] },
      weightA: { type: "int", min: 100, max: 500, step: 50 },
      concB: { type: "choice", options: [8, 10, 12, 15, 20] },
      weightB: { type: "int", min: 100, max: 500, step: 50 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var saltA = v.weightA * v.concA / 100;
      var saltB = v.weightB * v.concB / 100;
      var totalSalt = saltA + saltB;
      var totalWeight = v.weightA + v.weightB;
      return Math.round(totalSalt / totalWeight * 1000) / 10;
    },
    unit: "%",
    explanationTemplate: "【考え方】\n混合問題は「食塩の量は足し算、食塩水の量も足し算」。\nそれぞれの食塩量を求めてから合計の濃度を計算します。\n\n【解法】\n① 各食塩水の食塩量を求める:\n  A: {{weightA}} × {{concA}}/100 = {{saltA}}g\n  B: {{weightB}} × {{concB}}/100 = {{saltB}}g\n\n② 合計:\n  食塩の合計: {{saltA}} + {{saltB}} = {{totalSalt}}g\n  食塩水の合計: {{weightA}} + {{weightB}} = {{totalWeight}}g\n\n③ 混合後の濃度:\n  {{totalSalt}} / {{totalWeight}} × 100 = {{answer}}%\n\n【ポイント】\n・混合後の濃度は必ず2つの濃度の間の値になる\n・「てんびん図」を使うと素早く解ける（重さの比で内分）\n・食塩の量 = 食塩水の量 × 濃度/100 は濃度算の超基本",
    timeLimitSec: 120,
    validate: function(v) {
      return v.concA < v.concB;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "noudo_evaporate_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.salt = v.weight * v.conc / 100;
      d.newWeight = v.weight - v.evap;
      return d;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 2,
    templateText: "濃度{{conc}}%の食塩水が{{weight}}gある。水を{{evap}}g蒸発させると、濃度は何%になるか。（小数第2位を四捨五入）",
    variables: {
      conc: { type: "choice", options: [5, 8, 10] },
      weight: { type: "int", min: 200, max: 500, step: 50 },
      evap: { type: "int", min: 50, max: 200, step: 50 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var salt = v.weight * v.conc / 100;
      var newWeight = v.weight - v.evap;
      return Math.round(salt / newWeight * 1000) / 10;
    },
    unit: "%",
    explanationTemplate: "【考え方】\n水を蒸発させると「食塩の量は変わらず、食塩水の量だけ減る」。\nよって濃度は上がります。\n\n【解法】\n① 元の食塩の量（蒸発しても変わらない）:\n  {{weight}} × {{conc}}/100 = {{salt}}g\n\n② 蒸発後の食塩水の量:\n  {{weight}} - {{evap}} = {{newWeight}}g\n\n③ 新しい濃度:\n  {{salt}} / {{newWeight}} × 100 = {{answer}}%\n\n【ポイント】\n・蒸発 → 水だけ減る → 食塩はそのまま → 濃度UP\n・水を加える → 水だけ増える → 食塩はそのまま → 濃度DOWN\n・どちらも「食塩の量は不変」がカギ",
    // ⚠️ 120秒。四捨五入が要るのに、同難易度で最短の90秒だった。
    //    2026-09-02 実測: 時間切れ 12.7%（難易度2の中央値 5.2%）。
    //    引っかけと多様性は削らず、時間で吸収する判断。
    timeLimitSec: 120,
    validate: function(v) {
      return v.evap < v.weight;
    }
  });

  // 濃度算: 水を追加
  QUESTION_TEMPLATES.push({
    id: "noudo_addwater_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.salt = v.weight * v.conc / 100;
      d.newWeight = v.weight + v.addWater;
      return d;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 1,
    templateText: "濃度{{conc}}%の食塩水{{weight}}gに水を{{addWater}}g加えると、濃度は何%になるか。（小数第2位を四捨五入）",
    variables: {
      conc: { type: "choice", options: [5, 8, 10, 12, 15] },
      weight: { type: "int", min: 200, max: 500, step: 50 },
      addWater: { type: "int", min: 50, max: 300, step: 50 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var salt = v.weight * v.conc / 100;
      var newWeight = v.weight + v.addWater;
      return Math.round(salt / newWeight * 1000) / 10;
    },
    unit: "%",
    explanationTemplate: "【考え方】\n水を加えると「食塩の量は変わらず、食塩水の量だけ増える」。\nよって濃度は下がります。\n\n【解法】\n① 食塩の量（水を加えても変わらない）:\n  {{weight}} × {{conc}}/100 = {{salt}}g\n\n② 水を加えた後の食塩水の量:\n  {{weight}} + {{addWater}} = {{newWeight}}g\n\n③ 新しい濃度:\n  {{salt}} / {{newWeight}} × 100 = {{answer}}%\n\n【ポイント】\n・水を加える → 食塩はそのまま、食塩水が増える → 濃度DOWN\n・食塩を加える場合は「食塩も食塩水も増える」ので別の計算になる",
    timeLimitSec: 90
  });

  // 濃度算: 食塩を追加
  QUESTION_TEMPLATES.push({
    id: "noudo_addsalt_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.origSalt = v.weight * v.conc / 100;
      d.totalSalt = d.origSalt + v.addSalt;
      d.newWeight = v.weight + v.addSalt;
      return d;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 2,
    templateText: "濃度{{conc}}%の食塩水{{weight}}gに食塩を{{addSalt}}g加えると、濃度は何%になるか。（小数第2位を四捨五入）",
    variables: {
      conc: { type: "choice", options: [3, 5, 8, 10] },
      weight: { type: "int", min: 200, max: 500, step: 50 },
      addSalt: { type: "int", min: 5, max: 30, step: 5 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var salt = v.weight * v.conc / 100 + v.addSalt;
      var newWeight = v.weight + v.addSalt;
      return Math.round(salt / newWeight * 1000) / 10;
    },
    unit: "%",
    explanationTemplate: "【考え方】\n食塩を加えると「食塩の量も食塩水の量も増える」。\n両方の変化を反映して新しい濃度を求めます。\n\n【解法】\n① 元の食塩の量:\n  {{weight}} × {{conc}}/100 = {{origSalt}}g\n\n② 食塩を加えた後:\n  新しい食塩の量: {{origSalt}} + {{addSalt}} = {{totalSalt}}g\n  新しい食塩水の量: {{weight}} + {{addSalt}} = {{newWeight}}g\n  ※食塩を加えると食塩水の量も増える！\n\n③ 新しい濃度:\n  {{totalSalt}} / {{newWeight}} × 100 = {{answer}}%\n\n【ポイント】\n・食塩を加える → 分子(食塩)も分母(食塩水)も増える → 濃度UP\n・水を加える場合は分母だけ増える → 濃度DOWN（区別する）",
    // ⚠️ 120秒。四捨五入が要るのに、同難易度で最短の90秒だった。
    //    2026-09-02 実測: 時間切れ 22.2%（母数18）（難易度2の中央値 5.2%）。
    //    引っかけと多様性は削らず、時間で吸収する判断。
    timeLimitSec: 120
  });

  // 濃度算: 目標濃度にするための混合量
  QUESTION_TEMPLATES.push({
    id: "noudo_target_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      // concA < concTarget < concB になるように設定
      v.concTarget = v.concA + Math.floor((v.concB - v.concA) * (0.3 + Math.random() * 0.4));
      if (v.concTarget <= v.concA) v.concTarget = v.concA + 1;
      if (v.concTarget >= v.concB) v.concTarget = v.concB - 1;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 3,
    templateText: "濃度{{concA}}%の食塩水{{weightA}}gに、濃度{{concB}}%の食塩水を何g混ぜると濃度{{concTarget}}%になるか。",
    variables: {
      concA: { type: "choice", options: [3, 4, 5] },
      weightA: { type: "int", min: 100, max: 400, step: 50 },
      concB: { type: "choice", options: [10, 12, 15, 20] },
      concTarget: { type: "custom" }
    },
    answerType: "number",
    answerFormula: function(v) {
      // concA * weightA + concB * x = concTarget * (weightA + x)
      // x = weightA * (concTarget - concA) / (concB - concTarget)
      return Math.round(v.weightA * (v.concTarget - v.concA) / (v.concB - v.concTarget));
    },
    unit: "g",
    explanationTemplate: "【考え方】\n目標の濃度にするために必要な量を求める逆算問題。\n食塩の量について方程式を立てて解きます。\n\n【解法】\n① 食塩水Bの量をxgとする\n\n② 食塩の量の等式（混合前=混合後）:\n  A由来 + B由来 = 混合後全体\n  {{weightA}}×{{concA}}/100 + x×{{concB}}/100 = ({{weightA}}+x)×{{concTarget}}/100\n\n③ 両辺を100倍して整理:\n  {{concA}}×{{weightA}} + {{concB}}×x = {{concTarget}}×({{weightA}}+x)\n  ({{concB}}-{{concTarget}})×x = {{concTarget}}×{{weightA}} - {{concA}}×{{weightA}}\n\n④ xを求める:\n  x = {{answer}}g\n\n【ポイント】\n・「食塩の量」で方程式を立てるのが濃度算の定石\n・混合前の食塩の合計 = 混合後の食塩の合計\n・「てんびん図」でも解ける: A×(目標-A濃度) = x×(B濃度-目標)",
    timeLimitSec: 150,
    validate: function(v) {
      var x = v.weightA * (v.concTarget - v.concA) / (v.concB - v.concTarget);
      return v.concTarget > v.concA && v.concTarget < v.concB && x > 0 && Math.abs(x - Math.round(x)) < 0.01;
    }
  });

  // 濃度算: 一部取り出して水を加える
  QUESTION_TEMPLATES.push({
    id: "noudo_replace_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.origSalt = v.weight * v.conc / 100;
      d.removedSalt = v.remove * v.conc / 100;
      d.newSalt = d.origSalt - d.removedSalt;
      return d;
    },
    formats: ["webtesting"],
    category: "濃度算",
    categoryId: 7,
    difficulty: 3,
    templateText: "濃度{{conc}}%の食塩水{{weight}}gから{{remove}}gを取り出し、代わりに同量の水を加えた。新しい濃度は何%か。（小数第2位を四捨五入）",
    variables: {
      conc: { type: "choice", options: [5, 8, 10, 12, 15] },
      weight: { type: "int", min: 200, max: 500, step: 50 },
      remove: { type: "int", min: 50, max: 200, step: 50 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var origSalt = v.weight * v.conc / 100;
      var removedSalt = v.remove * v.conc / 100;
      var newSalt = origSalt - removedSalt;
      return Math.round(newSalt / v.weight * 1000) / 10;
    },
    unit: "%",
    explanationTemplate: "【考え方】\n「取り出して水で補充」の問題。取り出した食塩水にも食塩が含まれるので、\nその分だけ食塩が減ります。全体の量は変わりません。\n\n【解法】\n① 元の食塩の量:\n  {{weight}} × {{conc}}/100 = {{origSalt}}g\n\n② 取り出した食塩水に含まれる食塩:\n  {{remove}} × {{conc}}/100 = {{removedSalt}}g\n  ※取り出す食塩水も元と同じ濃度！\n\n③ 残った食塩の量:\n  {{origSalt}} - {{removedSalt}} = {{newSalt}}g\n\n④ 水を{{remove}}g加えるので全体量は{{weight}}gのまま\n\n⑤ 新しい濃度:\n  {{newSalt}} / {{weight}} × 100 = {{answer}}%\n\n【ポイント】\n・取り出す食塩水は元の濃度と同じ（よく混ざっている前提）\n・全体量が変わらないのがこの問題のミソ\n・公式: 新濃度 = 元の濃度 × (1 - 取り出す量/全体量)",
    timeLimitSec: 120,
    validate: function(v) {
      return v.remove < v.weight;
    }
  });
})();

// カテゴリ8: 割合・比
// ============================================================

// 連続増減の向き。増→減 だけでなく 減→増・増→増・減→減 も出す。
// s は倍率の符号（+1 なら 1+r/100、-1 なら 1-r/100）。
var CONSEC_DIRECTIONS = [
  { s1:  1, s2: -1 },
  { s1: -1, s2:  1 },
  { s1:  1, s2:  1 },
  { s1: -1, s2: -1 }
];

// 何が増減するか。word() は向きに応じた動詞を返す。
// 「値上がり／値下がり」は価格にしか使えないので、対象ごとに語を分けている。
var CONSEC_SCENES = [
  { subject: "ある商品の価格", noun: "価格",   word: function (s) { return s > 0 ? "値上がり" : "値下がり"; } },
  { subject: "ある町の人口",   noun: "人口",   word: function (s) { return s > 0 ? "増加" : "減少"; } },
  { subject: "ある店の売上",   noun: "売上",   word: function (s) { return s > 0 ? "増加" : "減少"; } },
  { subject: "ある会の会員数", noun: "会員数", word: function (s) { return s > 0 ? "増加" : "減少"; } }
];

(function() {
  QUESTION_TEMPLATES.push({
    id: "wariai_basic_01",
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 1,
    templateText: "ある学校の生徒数は{{total}}人で、そのうち{{percent}}%が女子である。女子の人数は何人か。",
    variables: {
      total: { type: "int", min: 100, max: 800, step: 50 },
      percent: { type: "choice", options: [20, 25, 30, 35, 40, 45, 50, 55, 60] }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.total * v.percent / 100;
    },
    unit: "人",
    explanationTemplate: "【考え方】\n割合の基本: 全体 × 割合(%) / 100 = 該当する部分の量\n\n【解法】\n① 女子の人数 = 全体 × 割合:\n  {{total}} × {{percent}}/100 = {{answer}}人\n\n【ポイント】\n・割合の3公式: 量=全体×割合、割合=量/全体、全体=量/割合\n・%は÷100、割(わり)は÷10で計算",
    timeLimitSec: 60,
    validate: function(v) {
      return Number.isInteger(v.total * v.percent / 100);
    }
  });

  QUESTION_TEMPLATES.push({
    id: "wariai_change_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      var changeRate = [5, 10, 15, 20, 25, 30][Math.floor(Math.random() * 6)];
      v.changed = Math.round(v.original * (1 + changeRate / 100));
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.diff = v.changed - v.original;
      return d;
    },
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 2,
    templateText: "ある商品の価格が{{original}}円から{{changed}}円に変わった。値上がり率は何%か。（小数点以下を四捨五入して答えよ）",
    variables: {
      original: { type: "int", min: 500, max: 5000, step: 100 },
      changed: { type: "custom" }
    },
    answerType: "number",
    answerFormula: function(v) {
      return Math.round((v.changed - v.original) / v.original * 100);
    },
    unit: "%",
    explanationTemplate: "【考え方】\n変化率(増加率) = 変化量 / もとの量 × 100\n基準は必ず「もとの量（変化前）」です。\n\n【解法】\n① 変化量（値上がり額）:\n  {{changed}} - {{original}} = {{diff}}円\n\n② 値上がり率:\n  {{diff}} / {{original}} × 100 = {{answer}}%\n\n【ポイント】\n・変化率の基準は「変化前の値」（変化後ではない！）\n・値下がりの場合: (元-後)/元 × 100 で求める\n・「○円が△円に」→ 基準は○円",
    timeLimitSec: 90
  });

  QUESTION_TEMPLATES.push({
    id: "wariai_ratio_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      var sum = v.ratioA + v.ratioB;
      var multiplier = 10 + Math.floor(Math.random() * 10) * 10; // 10〜100（10刻み）
      v.total = sum * multiplier;
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.ratioSum = v.ratioA + v.ratioB;
      return d;
    },
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 2,
    templateText: "AとBの比が{{ratioA}}:{{ratioB}}で、合計が{{total}}のとき、Aはいくらか。",
    variables: {
      ratioA: { type: "int", min: 1, max: 7, step: 1 },
      ratioB: { type: "int", min: 1, max: 7, step: 1 },
      total: { type: "custom" }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.total * v.ratioA / (v.ratioA + v.ratioB);
    },
    unit: "",
    explanationTemplate: "【考え方】\n比で分ける問題は「比の合計」で割って「各部分の比」をかけます。\n\n【解法】\n① 比の合計:\n  A:B = {{ratioA}}:{{ratioB}}\n  合計 = {{ratioA}} + {{ratioB}} = {{ratioSum}}\n\n② Aの値:\n  A = {{total}} × {{ratioA}} / {{ratioSum}} = {{answer}}\n\n【ポイント】\n・比で分ける = 全体 × (自分の比 / 比の合計)\n・A:B = 2:3 なら Aは全体の 2/5\n・比の各要素は「全体に対する割合」と考えてもよい",
    timeLimitSec: 90,
    validate: function(v) {
      // 比は約分した形でしか書かない（「3:6」は「1:2」と書くのが正しい）。
      var gcd = function(x, y) { while (y) { var t = x % y; x = y; y = t; } return x; };
      if (gcd(v.ratioA, v.ratioB) !== 1) return false;
      return v.ratioA !== v.ratioB && Number.isInteger(v.total * v.ratioA / (v.ratioA + v.ratioB));
    }
  });

  QUESTION_TEMPLATES.push({
    id: "wariai_increase_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.multiplier = 1 + v.percent / 100;
      return d;
    },
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 1,
    templateText: "ある工場の先月の生産量は{{original}}個だった。今月は先月より{{percent}}%増加した。今月の生産量は何個か。",
    variables: {
      original: { type: "int", min: 200, max: 2000, step: 100 },
      percent: { type: "choice", options: [5, 10, 15, 20, 25, 30] }
    },
    answerType: "number",
    answerFormula: function(v) {
      return v.original * (1 + v.percent / 100);
    },
    unit: "個",
    explanationTemplate: "【考え方】\n「○%増加」= もとの値 × (1 + ○/100)。\n(1 + 増加率)が倍率になります。\n\n【解法】\n① 倍率を計算:\n  1 + {{percent}}/100 = {{multiplier}}\n\n② 今月の生産量:\n  {{original}} × {{multiplier}} = {{answer}}個\n\n【ポイント】\n・○%増加 → ×(1+○/100)、○%減少 → ×(1-○/100)\n・20%増 = 1.2倍、30%減 = 0.7倍\n・「○%の」と「○%増」は違う（30%の=×0.3、30%増=×1.3）",
    timeLimitSec: 60,
    validate: function(v) {
      return Number.isInteger(v.original * (1 + v.percent / 100));
    }
  });

  // 割合: 連続増減
  QUESTION_TEMPLATES.push({
    id: "wariai_consecutive_01",
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 3,
    templateText: "{{q}}",
    variables: {
      percent1: { type: "choice", options: [5, 10, 15, 20, 25, 30, 40, 50, 60] },
      percent2: { type: "choice", options: [5, 10, 15, 20, 25, 30, 40, 50, 60] },
      dir:      { type: "int", min: 0, max: 3, step: 1 },
      scene:    { type: "int", min: 0, max: 3, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var d = CONSEC_DIRECTIONS[v.dir % CONSEC_DIRECTIONS.length];
      var sc = CONSEC_SCENES[v.scene % CONSEC_SCENES.length];
      v._s1 = d.s1; v._s2 = d.s2;
      v.subject = sc.subject;
      v.noun = sc.noun;
      v.word1 = sc.word(d.s1);
      v.word2 = sc.word(d.s2);
      v.sign1 = d.s1 > 0 ? "+" : "-";
      v.sign2 = d.s2 > 0 ? "+" : "-";
      v.after1 = Math.round((1 + d.s1 * v.percent1 / 100) * 100 * 100) / 100;
      v.q = sc.subject + "が最初に" + v.percent1 + "%" + sc.word(d.s1) + "し、その後" + v.percent2
        + "%" + sc.word(d.s2) + "した。最終的な" + sc.noun + "は元の" + sc.noun + "の何%か。";
    },
    answerFormula: function(v) {
      return Math.round((1 + v._s1 * v.percent1/100) * (1 + v._s2 * v.percent2/100) * 100);
    },
    unit: "%",
    explanationTemplate: "【考え方】\n連続増減の問題。増減率を「倍率」に変換して順にかけます。\n同じ率で上がって下がっても元に戻らないことに注意！\n\n【解法】\n① 元の{{noun}}を100とする\n\n② {{percent1}}%{{word1}}した後:\n  100 × (1 {{sign1}} {{percent1}}/100) = {{after1}}\n\n③ さらに{{percent2}}%{{word2}}した後:\n  {{after1}} × (1 {{sign2}} {{percent2}}/100) = {{answer}}%\n\n【ポイント】\n・連続変化 = 倍率のかけ算。足し引きではない\n・20%増 → 20%減 = 100 × 1.2 × 0.8 = 96（元に戻らない!）\n・「同率の増減は必ず元より小さくなる」のがSPI定番のひっかけ",
    timeLimitSec: 90,
    validate: function(v) {
      var result = (1 + v._s1 * v.percent1/100) * (1 + v._s2 * v.percent2/100) * 100;
      // 100%ちょうどに戻る組は「元に戻らない」という論点が消えるので出さない
      return Math.abs(result - Math.round(result)) < 0.01 && Math.round(result) !== 100;
    }
  });

  // 割合: 3つの比
  QUESTION_TEMPLATES.push({
    id: "wariai_ratio3_01",
    // 変数生成の制約。以前は generator.js の resolveCustomVariables に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    resolve: function(v) {
      var a = v.ab1 * v.bc1;
      var b = v.ab2 * v.bc1;
      var c = v.ab2 * v.bc2;
      var sum = a + b + c;
      var mult = 100 + Math.floor(Math.random() * 10) * 100; // 100〜1000（100刻み）
      // 割り切れるようにする
      while (mult % sum !== 0 && mult < 10000) mult += 100;
      if (mult % sum !== 0) mult = sum * (10 + Math.floor(Math.random() * 10) * 10);
      v.total = mult;
    },
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.a = v.ab1 * v.bc1;
      d.b = v.ab2 * v.bc1;
      d.c = v.ab2 * v.bc2;
      return d;
    },
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 2,
    templateText: "A, B, C の3人でお金を分ける。A:B = {{ab1}}:{{ab2}}、B:C = {{bc1}}:{{bc2}} のとき、合計{{total}}円をこの比で分けると、Bの取り分はいくらか。",
    variables: {
      ab1: { type: "int", min: 1, max: 5, step: 1 },
      ab2: { type: "int", min: 1, max: 5, step: 1 },
      bc1: { type: "int", min: 1, max: 5, step: 1 },
      bc2: { type: "int", min: 1, max: 5, step: 1 },
      total: { type: "custom" }
    },
    answerType: "number",
    answerFormula: function(v) {
      // A:B = ab1:ab2, B:C = bc1:bc2
      // Bを揃える: A:B:C = ab1*bc1 : ab2*bc1 : ab2*bc2
      var a = v.ab1 * v.bc1;
      var b = v.ab2 * v.bc1;
      var c = v.ab2 * v.bc2;
      return Math.round(v.total * b / (a + b + c));
    },
    unit: "円",
    explanationTemplate: "【考え方】\n2つの比を「連比」にまとめる問題。\n共通の項（ここではB）の値を揃えます。\n\n【解法】\n① 2つの比を確認:\n  A:B = {{ab1}}:{{ab2}}\n  B:C = {{bc1}}:{{bc2}}\n\n② Bの値を揃える（最小公倍数に）:\n  A:B:C = {{a}}:{{b}}:{{c}}\n\n③ Bの取り分:\n  {{total}} × {{b}} / ({{a}}+{{b}}+{{c}}) = {{answer}}円\n\n【ポイント】\n・連比のコツ: 共通の文字（B）を最小公倍数に揃える\n・A:B=2:3、B:C=3:4 → B=3で揃う → A:B:C=2:3:4\n・A:B=2:3、B:C=2:5 → B=6に揃える → A:B:C=4:6:15",
    timeLimitSec: 120,
    validate: function(v) {
      // 比は約分した形でしか書かない。「A:B = 2:2」「3:3」「2:4」は
      // 比として書き方が誤っている（実測41.6%が未約分だった）。
      var gcd = function(x, y) { while (y) { var t = x % y; x = y; y = t; } return x; };
      if (gcd(v.ab1, v.ab2) !== 1) return false;
      if (gcd(v.bc1, v.bc2) !== 1) return false;
      var a = v.ab1 * v.bc1;
      var b = v.ab2 * v.bc1;
      var c = v.ab2 * v.bc2;
      return Number.isInteger(v.total * b / (a + b + c));
    }
  });

  // 割合: 人口増減
  QUESTION_TEMPLATES.push({
    id: "wariai_population_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.totalRatio = v.maleRatio + v.femaleRatio;
      d.male = Math.round(v.population * v.maleRatio / d.totalRatio);
      d.female = v.population - d.male;
      d.newMale = Math.round(d.male * (1 + v.maleChange/100));
      d.newFemale = Math.round(d.female * (1 - v.femaleChange/100));
      return d;
    },
    formats: ["webtesting"],
    category: "割合・比",
    categoryId: 8,
    difficulty: 3,
    templateText: "ある市の人口は去年{{population}}人だった。今年は男性が{{maleChange}}%増加し、女性が{{femaleChange}}%減少した。去年の男女比が{{maleRatio}}:{{femaleRatio}}のとき、今年の人口は何人か。",
    variables: {
      population: { type: "int", min: 10000, max: 50000, step: 5000 },
      maleChange: { type: "choice", options: [5, 8, 10] },
      femaleChange: { type: "choice", options: [3, 5, 8] },
      maleRatio: { type: "int", min: 1, max: 3, step: 1 },
      femaleRatio: { type: "int", min: 1, max: 3, step: 1 }
    },
    answerType: "number",
    answerFormula: function(v) {
      var totalRatio = v.maleRatio + v.femaleRatio;
      var male = v.population * v.maleRatio / totalRatio;
      var female = v.population - male;
      var newMale = Math.round(male * (1 + v.maleChange/100));
      var newFemale = Math.round(female * (1 - v.femaleChange/100));
      return newMale + newFemale;
    },
    unit: "人",
    explanationTemplate: "【考え方】\n「比で分けてから増減率をかける」複合問題。\n①比から人数を求める → ②各群に増減率を適用 → ③合計\n\n【解法】\n① 去年の男女の人数（比で分ける）:\n  男性: {{population}} × {{maleRatio}}/{{totalRatio}} = {{male}}人\n  女性: {{population}} × {{femaleRatio}}/{{totalRatio}} = {{female}}人\n\n② 今年の人数（増減率を適用）:\n  男性: {{male}} × (1+{{maleChange}}/100) = {{newMale}}人\n  女性: {{female}} × (1-{{femaleChange}}/100) = {{newFemale}}人\n\n③ 今年の人口:\n  {{newMale}} + {{newFemale}} = {{answer}}人\n\n【ポイント】\n・比 → 実数に変換してから増減を計算する\n・男女で増減率が違う → 全体の増減率は単純平均にならない\n・人口問題はSPIで頻出（比+割合の複合問題）",
    timeLimitSec: 150,
    validate: function(v) {
      // 男女比も約分した形でしか書かない（「3:3」は「1:1」）。
      var gcd = function(x, y) { while (y) { var t = x % y; x = y; y = t; } return x; };
      if (gcd(v.maleRatio, v.femaleRatio) !== 1) return false;
      var totalRatio = v.maleRatio + v.femaleRatio;
      var male = v.population * v.maleRatio / totalRatio;
      var female = v.population - male;
      return Number.isInteger(male) && Number.isInteger(male * (1 + v.maleChange/100)) && Number.isInteger(female * (1 - v.femaleChange/100));
    }
  });
})();

// 丸める前の増減率の表示。割り切れれば「= 47.5」、割り切れなければ「≒ 33.33」。
function fmtRaw(raw) {
  var r2 = Math.round(raw * 100) / 100;
  return (Math.abs(raw - r2) < 1e-9 ? "= " : "≒ ") + r2;
}

// 図表で使う語彙。⚠️ この型は templateText を持たないので、
// 「テンプレート文字列を訳す」方式が使えない。語彙をここに出して lang で引く。
// ⚠️ 日本語の側は既存の出力と1文字も変えないこと（test/generator.spec.js が検算する）。
var ZUHYO_WORDS = {
  ja: {
    departments: ["営業部", "開発部", "総務部", "企画部"],
    quarters: ["第1四半期", "第2四半期", "第3四半期", "第4四半期"],
    salesIntro: "次の表は各部門の四半期ごとの売上を示している。",
    salesAsk: function (d) { return d + "の年間売上の合計はいくらか。"; },
    salesExpLead: function (d) { return d + "の各四半期の売上:"; },
    money: function (n) { return n + "万円"; },
    total: "合計",
    // table_sales_02（増減率）
    products: ["商品A", "商品B", "商品C", "商品D"],
    years: ["2022年", "2023年", "2024年"],
    sales2Intro: "次の表は各商品の年間販売数を示している。",
    sales2Ask: function (p, y1, y2) { return p + "の" + y1 + "から" + y2 + "への増減率は何%か。（小数点以下を四捨五入。減少の場合はマイナスを付ける）"; },
    sales2ExpLead: function (p) { return p + "の販売数:"; },
    count: function (n) { return n + "個"; },
    // raw は丸める前の値。小数になるときは「どう丸めたか」まで見せる。
    //    結果の数字だけだと、47.5% を自分で 48 と丸めた利用者が答え合わせできない。
    sales2Rate: function (v2, v1, raw, r) {
      var head = "増減率 = (" + v2 + " - " + v1 + ") / " + v1 + " × 100";
      if (raw === r) return head + " = " + r + "%";
      return head + " " + fmtRaw(raw) + "%\n小数点以下を四捨五入して " + r + "%";
    },
    // table_composition_01（構成比）
    // ⚠️ 支出の総額の刻み。日本の月間家計は20万〜39万円なので10000刻み。
    //    英語版（英国）は £2,000〜£3,900 なので100刻みにする。
    //    ここを言語ごとに持たないと、英語版が「月間支出 £390,000」になる。
    expenseScale: 10000,
    // ⚠️ 単価の桁も言語で違う。日本は300〜1500円、英国は £3〜£15。
    //    ここを共通にすると「£1,500 の日用品」になる。
    priceScale: 100,
    expenseCats: ["食費", "住居費", "交通費", "教育費", "その他"],
    comp1Header: function (total) { return "【月間支出の内訳】 総額: " + total.toLocaleString() + "円\n\n"; },
    amountAsk: function (cat) { return cat + "の金額はいくらか。"; },
    comp1Share: function (cat, pct) { return cat + "の割合: " + pct + "%"; },
    comp1Calc: function (total, pct, amount) { return "金額 = " + total.toLocaleString() + " × " + pct + "/100 = " + amount.toLocaleString() + "円"; },
    // table_max_01（最大値）
    // ⚠️ 都市ごとの気候差（平年値からの目安）を持つ。以前は全都市を同じ乱数で
    //    作っていたため「札幌の7月が34℃で東京より暑い」「札幌の1月が8℃」など、
    //    日本の利用者には明らかに変な表が出ていた（2026-09-07に英語圏レビューで
    //    「データが実在しない」と指摘され、気象庁の平年値と照らして確認）。
    //    offset は [1月, 4月, 7月, 10月] の基準値からの差。
    // 気温の基準値（この言語圏の代表都市の平年値）と、都市ごとのずれ。
    // ⚠️ 5都市固定にすると「最も高い都市」の答えが福岡41%に偏り、
    //    表を読まずに当てられた（2,000回の実測）。10都市から毎回5つ選ぶ。
    // ⚠️ 那覇は入れない。他都市と10℃以上離れていて、出るたびに答えが確定するため。
    tempBase: [5, 14, 26, 19],
    cities: [
      { name: "東京",   offset: [0, 0, 0, 0] },
      { name: "大阪",   offset: [1, 1, 2, 1] },
      { name: "名古屋", offset: [0, 0, 1, 0] },
      { name: "福岡",   offset: [2, 1, 1, 2] },
      { name: "広島",   offset: [1, 0, 1, 1] },
      { name: "高松",   offset: [1, 1, 2, 1] },
      { name: "新潟",   offset: [-2, -3, -1, -2] },
      { name: "仙台",   offset: [-3, -3, -3, -3] },
      { name: "金沢",   offset: [-1, -1, 0, -1] },
      { name: "札幌",   offset: [-9, -7, -5, -7] }
    ],
    tempMonths: ["1月", "4月", "7月", "10月"],
    max1Intro: "次の表は各都市の月別平均気温を示している。",
    max1Ask: function (m) { return m + "の平均気温が最も高い都市はどこか。"; },
    max1ExpLead: function (m) { return m + "の各都市の気温:"; },
    temp: function (n) { return n + "℃"; },
    max1ExpEnd: function (city, val) { return "最も高いのは" + city + "の" + val + "℃です。"; },
    // table_diff_01（最大変動）
    stores: ["A店", "B店", "C店", "D店"],
    storeMonths: ["4月", "5月", "6月", "7月", "8月"],
    diff1Intro: "次の表は各店舗の月別売上を示している。",
    diff1Ask: function (s) { return s + "で前月比の売上変動額（絶対値）が最も大きかった変動の変動額はいくらか。（増加はプラス、減少はマイナスで答えよ）"; },
    diff1ExpLead: function (s) { return s + "の月別売上変動:"; },
    signedMoney: function (d) { return (d >= 0 ? "+" : "") + d + "万円"; },
    diff1ExpEnd: function (m) { return "最大変動: " + m + " で "; },
    // chart_bar_01（棒グラフ）
    // ⚠️ 呼び名（unit名）をセットごとに持つ。以前はラベルが「東京支店」でも
    //    設問文が「各部門」で固定だった（2026-09-07に英語版のレビューで発覚。
    //    日本語版にも同じ不整合があった）。
    barDeptSets: [
      { names: ["営業部", "開発部", "総務部", "企画部", "人事部"], word: "部門" },
      { names: ["東京支店", "大阪支店", "名古屋支店", "福岡支店", "札幌支店"], word: "支店" },
      { names: ["A事業部", "B事業部", "C事業部", "D事業部"], word: "事業部" }
    ],
    bar1Title: function (w) { return w + "別売上高（2024年度）"; },
    revenueLabel: "売上高",
    revenueAxis: "売上高（万円）",
    bar1Text: function (w) { return "次のグラフは各" + w + "の年間売上高を示している。\n\n売上が最も高い" + w + "と最も低い" + w + "の差額はいくらか。"; },
    bar1Exp: function (maxLabel, maxVal, minLabel, minVal, diff) {
      return "【考え方】\n棒グラフから最大値と最小値を読み取り、差を求めます。\n\n【解法】\n① 最大: " + maxLabel + " = " + maxVal + "万円\n② 最小: " + minLabel + " = " + minVal + "万円\n③ 差額 = " + maxVal + " - " + minVal + " = " + diff + "万円\n\n【ポイント】\n・棒グラフでは棒の高さで数値を比較\n・差額 = 最大値 − 最小値";
    },
    // chart_bar_compare_01（2系列棒グラフ）
    barCmpTitle: "商品別売上高の推移",
    prevYear: "前年",
    thisYear: "今年",
    barCmpText: "次のグラフは各商品の前年と今年の売上高を示している。\n\n前年からの売上増加額が最も大きい商品の増加額はいくらか。",
    barCmpDetail: function (label, prev, curr, d) { return label + ": " + prev + " → " + curr + "（" + (d >= 0 ? "+" : "") + d + "万円）"; },
    barCmpExp: function (details, maxLabel, maxIncrease) {
      return "【考え方】\n各商品の「今年 − 前年」を計算し、最大の増加額を求めます。\n\n【解法】\n各商品の増加額:\n" + details + "\n\n最大の増加額: " + maxLabel + " の +" + maxIncrease + "万円\n\n【ポイント】\n・2系列の棒グラフでは同じカテゴリの棒を比較\n・増加額 = 今年の値 − 前年の値";
    },
    // chart_line_01（折れ線グラフ）
    lineMonths: ["4月", "5月", "6月", "7月", "8月", "9月"],
    lineTitle: "月別売上高の推移",
    lineText: "次のグラフはある店舗の月別売上高の推移を示している。\n\n前月比の売上変動額（絶対値）が最も大きい期間の変動額はいくらか。（増加はプラス、減少はマイナスで答えよ）",
    lineExp: function (details, maxMonth, signed) {
      return "【考え方】\n折れ線グラフの各月間の変動額を計算し、絶対値が最大のものを求めます。\n\n【解法】\n各月間の変動額:\n" + details + "\n\n絶対値が最大: " + maxMonth + " の " + signed + "\n\n【ポイント】\n・折れ線の傾きが急なほど変動が大きい\n・増減の方向（プラス/マイナス）に注意";
    },
    // chart_pie_01（円グラフ）
    pie1Title: function (total) { return "月間支出の内訳（総額: " + total.toLocaleString() + "円）"; },
    pie1Label: "支出",
    pie1Intro: function (total) { return "次の円グラフは月間支出（総額 " + total.toLocaleString() + "円）の内訳を示している。"; },
    pie1Exp: function (cat, pct, total, amount) {
      return "【考え方】\n円グラフから割合を読み取り、総額に掛けて金額を求めます。\n\n【解法】\n① " + cat + "の割合: " + pct + "%\n② 金額 = " + total.toLocaleString() + " × " + pct + " / 100\n  = " + amount.toLocaleString() + "円\n\n【ポイント】\n・円グラフの各部分は全体に対する割合を表す\n・金額 = 総額 × 割合(%) / 100";
    },
    // chart_pie_compare_01（2つの円グラフ）
    costCats: ["人件費", "材料費", "広告費", "その他"],
    pieCmpNameSets: [["A部門", "B部門"], ["東日本", "西日本"], ["上半期", "下半期"]],
    pieCmpTitle: "部門別経費の内訳",
    // ⚠️ ja は pieSubtitle を持たない。円グラフ上のサブタイトル
    //    「A部門（計 3,200万円）」は _base.js の drawMultiPieChart が
    //    従来どおり組み立てる（ja の chartConfig を1バイトも変えないため）。
    pieCmpIntro: function (n0, t0, n1, t1) { return "次の2つの円グラフは" + n0 + "（計 " + t0.toLocaleString() + "万円）と" + n1 + "（計 " + t1.toLocaleString() + "万円）の経費内訳を示している。"; },
    pieCmpAsk: function (cat) { return cat + "の金額の差はいくらか。"; },
    // --- table_share_01（金額 → 全体に占める割合）---
    // ⚠️ 既存の table_composition_01 は「割合 → 金額」。向きが逆で、
    //    実際の資料解釈では両方向が出る。
    shareRows: ["国内事業", "海外事業", "法人向け", "個人向け"],
    shareCol: "年間売上",
    shareIntro: "次の表は各事業の年間売上を示している。",
    shareAsk: function (r) { return r + "の売上は、全体の何%を占めるか。"; },
    shareExp: function (r, v, total, pct) {
      return "【考え方】\nその事業の売上を全体の合計で割ります。\n\n【解法】\n① " + r + "の売上: " + v.toLocaleString() + "万円\n② 全体の合計: " + total.toLocaleString() + "万円\n③ 割合 = " + v.toLocaleString() + " ÷ " + total.toLocaleString() + " × 100 = " + pct + "%\n\n【ポイント】\n・分母は「全体の合計」。1つの行ではない\n・合計は表の全行を足して求める";
    },
    // --- table_ratio_01（何倍か）---
    ratioIntro: "次の表は各店舗の年間売上を示している。",
    ratioAsk: function (a, b) { return a + "の売上は、" + b + "の売上の何倍か。"; },
    ratioExp: function (a, va, b, vb, k) {
      return "【考え方】\n比べられる側（" + b + "）で割ります。\n\n【解法】\n① " + a + ": " + va.toLocaleString() + "万円\n② " + b + ": " + vb.toLocaleString() + "万円\n③ " + va.toLocaleString() + " ÷ " + vb.toLocaleString() + " = " + k + "倍\n\n【ポイント】\n・「AはBの何倍か」は A ÷ B。割る順番を逆にしない\n・差ではなく比を聞かれていることに注意";
    },
    // --- table_per_unit_01（1個あたりの単価）---
    unitPriceCols: ["販売数（個）", "売上高（円）"],
    unitPriceIntro: "次の表は各商品の販売数と売上高を示している。",
    unitPriceAsk: function (p) { return p + "の1個あたりの平均販売価格はいくらか。"; },
    unitPriceExp: function (p, units, rev, price) {
      return "【考え方】\n売上高を販売数で割ります。\n\n【解法】\n① " + p + "の売上高: " + rev.toLocaleString() + "円\n② " + p + "の販売数: " + units.toLocaleString() + "個\n③ 単価 = " + rev.toLocaleString() + " ÷ " + units.toLocaleString() + " = " + price.toLocaleString() + "円\n\n【ポイント】\n・「1つあたり」は必ず割り算。何で割るかを取り違えない\n・売上高が大きくても、販売数が多ければ単価は低い";
    },
    // --- table_index_01（基準年を100とした指数）---
    indexIntro: "次の表は各商品の売上の推移を示している。",
    indexAsk: function (p, y0, y1) { return p + "について、" + y0 + "を100としたときの" + y1 + "の指数はいくつか。"; },
    indexExp: function (p, y0, v0, y1, v1, idx) {
      return "【考え方】\n指数は「基準年を100としたときの比」です。基準年で割って100を掛けます。\n\n【解法】\n① " + p + "の" + y0 + ": " + v0.toLocaleString() + "（これが100）\n② " + p + "の" + y1 + ": " + v1.toLocaleString() + "\n③ 指数 = " + v1.toLocaleString() + " ÷ " + v0.toLocaleString() + " × 100 = " + idx + "\n\n【ポイント】\n・指数100は基準年と同じ。100を超えていれば増加、下回っていれば減少\n・指数から実額は分からない（基準年の値が分かって初めて計算できる）";
    },
    // --- table_forecast_01（同じ率で伸びたら）---
    forecastIntro: "次の表は各商品の売上を示している。",
    forecastAsk: function (p, y1, y2, y3) { return p + "が" + y1 + "から" + y2 + "と同じ増加率で" + y3 + "も伸びるとすると、" + y3 + "の売上はいくらになるか。"; },
    forecastExp: function (p, y1, v1, y2, v2, rate, y3, v3) {
      return "【考え方】\nまず増加率を出し、それを直近の値に掛けます。差を足すのではありません。\n\n【解法】\n① 増加率 = (" + v2.toLocaleString() + " - " + v1.toLocaleString() + ") ÷ " + v1.toLocaleString() + " × 100 = " + rate + "%\n② " + y3 + " = " + v2.toLocaleString() + " × (1 + " + rate + "/100) = " + v3.toLocaleString() + "万円\n\n【ポイント】\n・⚠️ 増加「額」を足すのではなく、増加「率」を掛ける\n  （額を足すと " + (v2 + (v2 - v1)).toLocaleString() + " になり、これは誤り）\n・もとの値が増えているので、同じ率でも増加額は大きくなる";
    },
    // --- table_growth_rate_01（伸び率が最も高いのはどれか）---
    growthIntro: "次の表は各商品の売上の推移を示している。",
    growthAsk: function (y1, y2) { return y1 + "から" + y2 + "にかけて、売上の伸び率が最も高い商品はどれか。"; },
    // ⚠️ **比べる量（伸び率）をラベルの直後に置く。**
    //    元の値を先に書くと、解説から答えを導き直す検査が
    //    「ラベル: 最初の数値」を拾って元の値の最大を答えだと判断する。
    //    検査に合わせて書式を変えたのではなく、比べている量を先に出すのが
    //    解説としても正しい（読み手も最初に見るべき数字がそれ）。
    growthLine: function (p, v1, v2, inc, pct) {
      return p + ": " + pct + "%（" + v1.toLocaleString() + " → " + v2.toLocaleString() + "・増加 " + inc.toLocaleString() + "）";
    },
    growthExp: function (lines, best, bestPct, absName, absInc) {
      return "【考え方】\n伸び率は「増加分 ÷ もとの値」です。増加額の大小とは一致しません。\n\n【解法】\n各商品の伸び率:\n" + lines + "\n\n伸び率が最も高いのは " + best + "（" + bestPct + "%）です。\n\n【ポイント】\n・⚠️ 増加額が最も大きいのは " + absName + "（" + absInc.toLocaleString() + "）で、伸び率の1位とは違う\n・もとの値が小さいほど、同じ増加額でも伸び率は高くなる";
    },
    pieCmpExp: function (p) {
      return "【考え方】\n各円グラフの割合からそれぞれの金額を算出し、差を求めます。\n\n【解法】\n① " + p.n0 + "の" + p.cat + ": " + p.t0.toLocaleString() + " × " + p.p0 + "% = " + p.a0 + "万円\n② " + p.n1 + "の" + p.cat + ": " + p.t1.toLocaleString() + " × " + p.p1 + "% = " + p.a1 + "万円\n③ 差額 = |" + p.a0 + " - " + p.a1 + "| = " + p.diff + "万円\n  （" + p.larger + "の方が大きい）\n\n【ポイント】\n・2つの円グラフの比較は割合ではなく金額で比較\n・総額が異なるため、同じ割合でも金額は異なる";
    }
  },
  en: {
    // ⚠️ ここも「Administration の売上」になっていた。売上を持ちうる単位にする。
    departments: ["Retail", "Wholesale", "Online", "Export"],
    quarters: ["Q1", "Q2", "Q3", "Q4"],
    salesIntro: "The table below shows quarterly revenue by department.",
    salesAsk: function (d) { return "What is the total annual revenue of the " + d + " department?"; },
    salesExpLead: function (d) { return "Quarterly revenue of the " + d + " department:"; },
    money: function (n) { return String(n); },
    total: "Total",
    // table_sales_02
    products: ["Product A", "Product B", "Product C", "Product D"],
    years: ["2022", "2023", "2024"],
    sales2Intro: "The table below shows the annual number of units sold for each product.",
    sales2Ask: function (p, y1, y2) { return "What is the percentage change in units sold for " + p + " from " + y1 + " to " + y2 + "? (Round to the nearest whole number. Use a minus sign for a decrease.)"; },
    sales2ExpLead: function (p) { return "Units sold for " + p + ":"; },
    count: function (n) { return n + " units"; },
    sales2Rate: function (v2, v1, raw, r) {
      var head = "Percentage change = (" + v2 + " - " + v1 + ") / " + v1 + " × 100";
      if (raw === r) return head + " = " + r + "%";
      return head + " " + fmtRaw(raw) + "%\nRounded to the nearest whole number: " + r + "%";
    },
    // table_composition_01
    // ⚠️ 英国の家計に「教育費」の費目は普通は立たない（公立が原則無償）。
    //    Education を Utilities（光熱・通信費）に替える。
    expenseScale: 100,
    priceScale: 1,
    expenseCats: ["Food", "Housing", "Transport", "Utilities", "Other"],
    comp1Header: function (total) { return "[Monthly Expenses] Total: £" + total.toLocaleString() + "\n\n"; },
    amountAsk: function (cat) { return "How much is spent on " + cat.toLowerCase() + " each month?"; },
    comp1Share: function (cat, pct) { return "Share of " + cat + ": " + pct + "%"; },
    comp1Calc: function (total, pct, amount) { return "Amount = £" + total.toLocaleString() + " × " + pct + "/100 = £" + amount.toLocaleString(); },
    // table_max_01
    // ⚠️ 英語版は英国の都市・英国の気温にする。日本の都市名と26℃の7月は
    //    英国の読み手には現実感が無く、ネイティブレビューで指摘された箇所。
    tempBase: [6, 10, 19, 13],
    cities: [
      { name: "London",     offset: [0, 0, 0, 0] },
      { name: "Bristol",    offset: [0, 0, -1, 0] },
      { name: "Cardiff",    offset: [0, 0, -1, 0] },
      { name: "Plymouth",   offset: [1, 1, -1, 1] },
      { name: "Birmingham", offset: [-1, -1, -2, -1] },
      { name: "Manchester", offset: [-1, -1, -2, -1] },
      { name: "Leeds",      offset: [-1, -1, -2, -1] },
      { name: "Newcastle",  offset: [-2, -2, -3, -2] },
      { name: "Glasgow",    offset: [-2, -2, -3, -2] },
      { name: "Edinburgh",  offset: [-2, -3, -4, -2] }
    ],
    tempMonths: ["January", "April", "July", "October"],
    max1Intro: "The table below shows the average monthly temperature in each city.",
    max1Ask: function (m) { return "Which city has the highest average temperature in " + m + "?"; },
    max1ExpLead: function (m) { return "Temperatures in " + m + ":"; },
    temp: function (n) { return n + "°C"; },
    max1ExpEnd: function (city, val) { return "The highest is " + city + " at " + val + "°C."; },
    // table_diff_01
    stores: ["Store A", "Store B", "Store C", "Store D"],
    storeMonths: ["April", "May", "June", "July", "August"],
    diff1Intro: "The table below shows monthly revenue for each store.",
    diff1Ask: function (s) { return "What was the largest month-on-month change in revenue at " + s + "?\nUse a minus sign if the change was a fall."; },
    diff1ExpLead: function (s) { return "Month-over-month revenue changes for " + s + ":"; },
    signedMoney: function (d) { return (d >= 0 ? "+" : "") + d; },
    diff1ExpEnd: function (m) { return "Largest change: " + m + " at "; },
    // chart_bar_01
    // ⚠️ 「Administration に売上がある」は英語圏の読み手には意味が通らない
    //    （管理部門は費用側で、売上を持たない）。ネイティブレビューの指摘。
    //    売上を持ちうる単位＝支店・地域・事業部だけにする。
    //    支店名も日本の都市ではなく英国の都市にする。
    barDeptSets: [
      { names: ["London", "Manchester", "Birmingham", "Leeds", "Glasgow"], word: "branch" },
      { names: ["North", "South", "East", "West", "Central"], word: "region" },
      { names: ["Division A", "Division B", "Division C", "Division D"], word: "division" }
    ],
    bar1Title: function (w) { return "Revenue by " + w.charAt(0).toUpperCase() + w.slice(1) + " (FY2024)"; },
    revenueLabel: "Revenue",
    revenueAxis: "Revenue (£000s)",
    bar1Text: function (w) { return "The chart below shows the annual revenue of each " + w + ".\n\nWhat is the difference between the highest and the lowest revenue?"; },
    bar1Exp: function (maxLabel, maxVal, minLabel, minVal, diff) {
      return "**How to approach it**\nRead the highest and lowest values from the bar chart and find the difference.\n\n**Working**\n1. Highest: " + maxLabel + " = " + maxVal + "\n2. Lowest: " + minLabel + " = " + minVal + "\n3. Difference = " + maxVal + " - " + minVal + " = " + diff + "\n\n**Tip**\n- Compare the bars by height\n- Difference = highest − lowest";
    },
    // chart_bar_compare_01
    barCmpTitle: "Revenue by Product",
    prevYear: "Last Year",
    thisYear: "This Year",
    barCmpText: "The chart below shows last year's and this year's revenue for each product.\n\nWhat is the largest increase in revenue from last year among the products?",
    barCmpDetail: function (label, prev, curr, d) { return label + ": " + prev + " → " + curr + " (" + (d >= 0 ? "+" : "") + d + ")"; },
    barCmpExp: function (details, maxLabel, maxIncrease) {
      return "**How to approach it**\nFor each product, compute this year minus last year and find the largest increase.\n\n**Working**\nIncrease for each product:\n" + details + "\n\nLargest increase: " + maxLabel + " at +" + maxIncrease + "\n\n**Tip**\n- Compare the paired bars for each product\n- Increase = this year's value − last year's value";
    },
    // chart_line_01
    lineMonths: ["April", "May", "June", "July", "August", "September"],
    lineTitle: "Monthly Revenue",
    lineText: "The chart below shows the monthly revenue of a store.\n\nWhat was the largest month-on-month change in revenue?\nUse a minus sign if the change was a fall.",
    lineExp: function (details, maxMonth, signed) {
      return "**How to approach it**\nCompute the change for each month-to-month interval and find the one with the largest absolute value.\n\n**Working**\nChanges between months:\n" + details + "\n\nLargest absolute change: " + maxMonth + " at " + signed + "\n\n**Tip**\n- A steeper line segment means a larger change\n- Mind the direction of the change (plus/minus)";
    },
    // chart_pie_01
    pie1Title: function (total) { return "Monthly Expenses (Total: £" + total.toLocaleString() + ")"; },
    pie1Label: "Expenses",
    pie1Intro: function (total) { return "The pie chart below shows the breakdown of monthly expenses (total £" + total.toLocaleString() + ")."; },
    pie1Exp: function (cat, pct, total, amount) {
      return "**How to approach it**\nRead the share from the pie chart and multiply it by the total.\n\n**Working**\n1. Share of " + cat + ": " + pct + "%\n2. Amount = £" + total.toLocaleString() + " × " + pct + " / 100\n  = £" + amount.toLocaleString() + "\n\n**Tip**\n- Each slice represents a share of the whole\n- Amount = total × share(%) / 100";
    },
    // chart_pie_compare_01
    // ⚠️ Labour は英国綴り。East/West Japan は英国向けに North/South にする。
    costCats: ["Labour", "Materials", "Advertising", "Other"],
    pieCmpNameSets: [["Division A", "Division B"], ["North Region", "South Region"], ["First Half", "Second Half"]],
    pieCmpTitle: "Expense Breakdown (£000s)",
    // en は円グラフ上のサブタイトルも語彙で持つ（Canvas に描かれるため）。
    // _base.js の drawMultiPieChart が ds.subtitle を優先して描く。
    pieSubtitle: function (name, total) { return name + " (total " + total.toLocaleString() + ")"; },
    // ⚠️ 数値だけ出すと単位が分からない。図の表題（£000s）を読まないと
    //    金額の桁が決まらないので、設問文の側にも1文で明示する。
    pieCmpIntro: function (n0, t0, n1, t1) { return "The two pie charts below show the expense breakdown of " + n0 + " (total " + t0.toLocaleString() + ") and " + n1 + " (total " + t1.toLocaleString() + "). All figures are in £000s."; },
    // ⚠️ 比較の相手は「上半期/下半期」とは限らず、Division A/B や North/South のこともある。
    //    "between the two halves" と固定すると、3組中2組で設問が図と食い違う。
    pieCmpAsk: function (cat, n0, n1) { return "What is the difference in spending on " + cat.toLowerCase() + " between " + n0 + " and " + n1 + "?"; },
    // --- table_share_01 ---
    shareRows: ["Domestic", "International", "Corporate", "Consumer"],
    shareCol: "Annual revenue",
    shareIntro: "The table below shows the annual revenue of each business area.",
    shareAsk: function (r) { return "What percentage of total revenue comes from " + r + "?"; },
    shareExp: function (r, v, total, pct) {
      return "**How to approach it**\nDivide the figure for that area by the total for all areas.\n\n**Working**\n1. Revenue from " + r + ": " + v.toLocaleString() + "\n2. Total revenue: " + total.toLocaleString() + "\n3. Share = " + v.toLocaleString() + " / " + total.toLocaleString() + " × 100 = " + pct + "%\n\n**Tip**\n- The denominator is the total of every row, not one of them\n- Add the column up before you divide";
    },
    // --- table_ratio_01 ---
    ratioIntro: "The table below shows the annual revenue of each store.",
    // ⚠️ 最初 "...is how many times the revenue of B?" と書いていたが、
    //    独立に解かせた検証で「日本語の直訳調で、英国の試験では見ない語順」と指摘された。
    //    2つ目の "the revenue of" を "that of" に受けるのが英語の普通の書き方。
    //    ⚠️ "how many times greater" は使わない。2倍を「2 times greater」と読むか
    //       「3倍」と読むかで割れる、英語圏でも有名な曖昧表現。
    ratioAsk: function (a, b) { return "The revenue of " + a + " is how many times that of " + b + "?"; },
    ratioExp: function (a, va, b, vb, k) {
      return "**How to approach it**\nDivide by the store you are comparing against (" + b + ").\n\n**Working**\n1. " + a + ": " + va.toLocaleString() + "\n2. " + b + ": " + vb.toLocaleString() + "\n3. " + va.toLocaleString() + " / " + vb.toLocaleString() + " = " + k + "\n\n**Tip**\n- Divide the figure named first in the question by the figure named second, in that order\n- The question asks for a ratio, not a difference";
    },
    // --- table_per_unit_01 ---
    unitPriceCols: ["Units sold", "Revenue (£)"],
    unitPriceIntro: "The table below shows the number of units sold and the revenue for each product.",
    unitPriceAsk: function (p) { return "What is the average price per unit for " + p + "?"; },
    unitPriceExp: function (p, units, rev, price) {
      return "**How to approach it**\nDivide the revenue by the number of units sold.\n\n**Working**\n1. Revenue for " + p + ": £" + rev.toLocaleString() + "\n2. Units sold for " + p + ": " + units.toLocaleString() + "\n3. Price per unit = " + rev.toLocaleString() + " / " + units.toLocaleString() + " = £" + price.toLocaleString() + "\n\n**Tip**\n- \u201cPer unit\u201d always means a division. Check which figure goes on top\n- A large revenue does not mean a high price if many units were sold";
    },
    // --- table_index_01 ---
    indexIntro: "The table below shows how revenue changed for each product.",
    indexAsk: function (p, y0, y1) { return "Taking " + y0 + " as 100, what is the index for " + p + " in " + y1 + "?"; },
    indexExp: function (p, y0, v0, y1, v1, idx) {
      return "**How to approach it**\nAn index sets the base year to 100. Divide by the base year and multiply by 100.\n\n**Working**\n1. " + p + " in " + y0 + ": " + v0.toLocaleString() + " (this is 100)\n2. " + p + " in " + y1 + ": " + v1.toLocaleString() + "\n3. Index = " + v1.toLocaleString() + " / " + v0.toLocaleString() + " × 100 = " + idx + "\n\n**Tip**\n- An index of 100 means no change from the base year\n- An index on its own tells you nothing about the actual amount";
    },
    // --- table_forecast_01 ---
    forecastIntro: "The table below shows the revenue of each product.",
    forecastAsk: function (p, y1, y2, y3) { return "If " + p + " grows from " + y2 + " to " + y3 + " at the same percentage rate as from " + y1 + " to " + y2 + ", what will its revenue be in " + y3 + "?"; },
    forecastExp: function (p, y1, v1, y2, v2, rate, y3, v3) {
      return "**How to approach it**\nFind the growth rate first, then apply it to the latest figure. Do not add the increase again.\n\n**Working**\n1. Growth rate = (" + v2.toLocaleString() + " - " + v1.toLocaleString() + ") / " + v1.toLocaleString() + " × 100 = " + rate + "%\n2. " + y3 + " = " + v2.toLocaleString() + " × (1 + " + rate + "/100) = " + v3.toLocaleString() + "\n\n**Tip**\n- Apply the rate, do not add the same increase again\n  (adding it would give " + (v2 + (v2 - v1)).toLocaleString() + ", which is wrong)\n- The starting figure is larger, so the same rate gives a larger increase";
    },
    // --- table_growth_rate_01 ---
    growthIntro: "The table below shows how revenue changed for each product.",
    growthAsk: function (y1, y2) { return "Which product had the highest percentage growth in revenue from " + y1 + " to " + y2 + "?"; },
    growthLine: function (p, v1, v2, inc, pct) {
      return p + ": " + pct + "% (" + v1.toLocaleString() + " to " + v2.toLocaleString() + ", an increase of " + inc.toLocaleString() + ")";
    },
    growthExp: function (lines, best, bestPct, absName, absInc) {
      return "**How to approach it**\nGrowth is the increase divided by the starting value. It is not the same as the size of the increase.\n\n**Working**\nGrowth for each product:\n" + lines + "\n\nThe highest growth is " + best + " at " + bestPct + "%.\n\n**Tip**\n- The largest increase in absolute terms is " + absName + " (" + absInc.toLocaleString() + "), which is a different product\n- The smaller the starting value, the higher the growth for the same increase";
    },
    pieCmpExp: function (p) {
      return "**How to approach it**\nCompute each amount from its share and total, then find the difference.\n\n**Working**\n1. " + p.cat + " for " + p.n0 + ": " + p.t0.toLocaleString() + " × " + p.p0 + "% = " + p.a0 + "\n2. " + p.cat + " for " + p.n1 + ": " + p.t1.toLocaleString() + " × " + p.p1 + "% = " + p.a1 + "\n3. Difference = |" + p.a0 + " - " + p.a1 + "| = " + p.diff + "\n  (" + p.larger + " is larger)\n\n**Tip**\n- Compare amounts, not shares\n- The totals differ, so the same share means a different amount";
    }
  }
};

// カテゴリ9: 図表の読み取り・資料解釈
// ============================================================
(function() {
  // 行の並びを毎回変える。
  //
  // ⚠️ これは**偏り対策ではない**（最初そう書いたが誤りだった）。
  //    この下の6本は値の割り当て自体が行ごとにランダムなので、
  //    並びを固定しても正解の位置は一様なまま。実際、並びを固定する変異を
  //    当ててもどの検査も落ちなかった（2026-09-07）。
  //    効いているのは見た目だけ——同じ順に並んだ表を繰り返し見せないこと。
  //    ⚠️ 偏りが問題になるのは、値が行（＝ラベル）に固定されている型。
  //       table_max_01 は都市ごとに気候差が固定されているのでそちら側で対処してある
  //       （都市プールから毎回5つ選ぶ）。並べ替えだけでは足りなかった。
  function shuffleRows(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // 合計100になる整数の割合を n 個作る（各要素は lo〜hi）。
  // ⚠️ 端数を出さないため、割合を先に決めて金額をあとから作る。
  function pickShares(n, lo, hi) {
    for (var t = 0; t < 200; t++) {
      var out = [], rest = 100, ok = true;
      for (var i = 0; i < n - 1; i++) {
        var cap = Math.min(hi, rest - lo * (n - 1 - i));
        if (cap < lo) { ok = false; break; }
        var v = lo + Math.floor(Math.random() * (cap - lo + 1));
        out.push(v); rest -= v;
      }
      if (!ok) continue;
      if (rest < lo || rest > hi) continue;
      out.push(rest);
      return out;
    }
    // 作れなかったときは均等割り（n が 100 を割り切らない場合は端数を先頭へ）
    var base = Math.floor(100 / n), even = [];
    for (var k = 0; k < n; k++) even.push(base);
    even[0] += 100 - base * n;
    return even;
  }

  QUESTION_TEMPLATES.push({
    id: "table_sales_01",
    // ⚠️ 英語化が済んだ印。test/english.spec.js はこの宣言があるものだけを
    //    英語で生成して検査する。引数に lang を足しただけでは宣言しない。
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 1,
    type: "table",
    tableGenerator: function(lang) {
      // ⚠️ 表のラベルと設問文は言語で引く。この型は templateText を持たないので、
      //    他の分野と同じ「テンプレート文字列を訳す」方式が使えない。
      //    語彙を表に出し、lang で選ぶ形にした（2026-09-07）。
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var departments = L.departments;
      var quarters = L.quarters;
      var data = {};
      departments.forEach(function(dept) {
        data[dept] = {};
        quarters.forEach(function(q) {
          data[dept][q] = (Math.floor(Math.random() * 40) + 10) * 10;
        });
      });
      return { rows: departments, cols: quarters, data: data, unit: "万円" };
    },
    questionGenerator: function(tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var dept = tableData.rows[Math.floor(Math.random() * tableData.rows.length)];
      var total = 0;
      tableData.cols.forEach(function(q) {
        total += tableData.data[dept][q];
      });
      return {
        text: L.salesIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.salesAsk(dept),
        answer: total,
        unit: "万円",
        explanation: L.salesExpLead(dept) + "\n" + tableData.cols.map(function(q) {
          return q + ": " + L.money(tableData.data[dept][q]);
        }).join("\n") + "\n\n" + L.total + " = " + L.money(total)
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  QUESTION_TEMPLATES.push({
    id: "table_sales_02",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "table",
    tableGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var products = L.products;
      var years = L.years;
      var data = {};
      products.forEach(function(p) {
        data[p] = {};
        var base = (Math.floor(Math.random() * 30) + 10) * 100;
        years.forEach(function(y, i) {
          data[p][y] = base + (Math.floor(Math.random() * 20) - 5) * 100 * (i + 1);
          if (data[p][y] < 500) data[p][y] = 500;
        });
      });
      return { rows: products, cols: years, data: data, unit: "個" };
    },
    // ⚠️ 設問に「減少ならマイナス」を明記している。
    //    2026-08-26 に利用者から報告があった（他の増減系では符号の指示があるのに
    //    この問題には無い、という指摘）。実測すると正解が負になるのは 33.7%（3000回中1012件）。
    //    符号の指示が無いと、減少のとき利用者が絶対値で答えて不正解になる。
    questionGenerator: function(tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var product = tableData.rows[Math.floor(Math.random() * tableData.rows.length)];
      var cols = tableData.cols;
      var val1 = tableData.data[product][cols[0]];
      var val2 = tableData.data[product][cols[cols.length - 1]];
      // ⚠️ 四捨五入は整数だけで計算する。2026-12-01 に利用者から「正解が違う」と
      //    報告があった。Math.round((val2 - val1) / val1 * 100) には2つの穴があった:
      //    ・浮動小数の誤差: 4000→6300 は 57.5% だが 57.49999… になり 57 と出していた
      //    ・負の .5 は 0 側に丸まる: Math.round(-47.5) は -47（正しくは -48）
      //    実測で出題の約1%（20万回中2059回）が誤った正解になっていた。
      var diff = val2 - val1;
      var absRate = Math.floor((Math.abs(diff) * 200 + val1) / (val1 * 2));
      var changeRate = diff < 0 ? -absRate : absRate;
      var rawRate = diff * 100 / val1;
      return {
        text: L.sales2Intro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.sales2Ask(product, cols[0], cols[cols.length - 1]),
        answer: changeRate,
        unit: "%",
        explanation: L.sales2ExpLead(product) + "\n" + cols[0] + ": " + L.count(val1) + "\n" + cols[cols.length - 1] + ": " + L.count(val2) + "\n\n" + L.sales2Rate(val2, val1, rawRate, changeRate)
      };
    },
    answerType: "number",
    timeLimitSec: 150
  });

  QUESTION_TEMPLATES.push({
    id: "table_composition_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "table",
    tableGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var categories = L.expenseCats;
      var data = {};
      var remaining = 100;
      categories.forEach(function(cat, i) {
        if (i === categories.length - 1) {
          data[cat] = remaining;
        } else {
          var val = Math.floor(Math.random() * 15) + 10;
          if (val > remaining - (categories.length - 1 - i) * 5) {
            val = Math.max(5, remaining - (categories.length - 1 - i) * 10);
          }
          data[cat] = val;
          remaining -= val;
        }
      });
      var totalAmount = (Math.floor(Math.random() * 20) + 20) * L.expenseScale;
      return { categories: categories, percentages: data, totalAmount: totalAmount };
    },
    questionGenerator: function(tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var cat = tableData.categories[Math.floor(Math.random() * (tableData.categories.length - 1))];
      var pct = tableData.percentages[cat];
      var amount = Math.round(tableData.totalAmount * pct / 100);
      var tableStr = L.comp1Header(tableData.totalAmount);
      tableData.categories.forEach(function(c) {
        tableStr += c + ": " + tableData.percentages[c] + "%\n";
      });
      return {
        text: tableStr + "\n" + L.amountAsk(cat),
        answer: amount,
        unit: "円",
        explanation: L.comp1Share(cat, pct) + "\n\n" + L.comp1Calc(tableData.totalAmount, pct, amount)
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  QUESTION_TEMPLATES.push({
    id: "table_max_01",
    i18n: true,
    formats: ["webtesting", "testcenter"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 1,
    type: "table",
    tableGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      // ⚠️ 並び順を混ぜるだけでは足りない。気候差は都市に固定されているので、
      //    5都市を毎回全部出すと「いちばん暖かい都市」が同じ答えに偏る
      //    （福岡41%・実測2,000回）。**どの5都市を出すかを毎回選び直す。**
      var pool = L.cities.slice();
      for (var sh = pool.length - 1; sh > 0; sh--) {
        var sw = Math.floor(Math.random() * (sh + 1));
        var tmp = pool[sh]; pool[sh] = pool[sw]; pool[sw] = tmp;
      }
      var citySpecs = pool.slice(0, 5);
      var cities = citySpecs.map(function (c) { return c.name; });
      var months = L.tempMonths;
      var data = {};
      // 基準はその言語圏の代表都市の平年値。offset を足して気候差を出す。
      var base = L.tempBase;
      citySpecs.forEach(function(spec) {
        data[spec.name] = {};
        months.forEach(function(m, i) {
          data[spec.name][m] = base[i] + spec.offset[i] + Math.floor(Math.random() * 5) - 2;
        });
      });
      return { rows: cities, cols: months, data: data, unit: "℃" };
    },
    questionGenerator: function(tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var month = tableData.cols[Math.floor(Math.random() * tableData.cols.length)];

      // ⚠️ 同点だと「最も高い都市」が2つ以上になり、正解が複数ある問題になる。
      //    気温は8通りしかないので同点は珍しくなく、実測で28.2%がそうだった。
      //    さらに元の実装は > で先頭優先に拾っていたため、同点のたびに
      //    表の上の都市が勝ち、正解の位置が [27,23,19,16,15]% と前に偏っていた
      //    （「最後の選択肢は選ばない」で当たりやすくなる）。
      //    同点のときは勝者を無作為に選び、その都市だけ1つ上げて一意にする。
      //    表はこのあと組み立てるので、表示と答えはずれない。
      var tiedMax = -Infinity;
      tableData.rows.forEach(function(city) {
        if (tableData.data[city][month] > tiedMax) tiedMax = tableData.data[city][month];
      });
      var tied = tableData.rows.filter(function(city) {
        return tableData.data[city][month] === tiedMax;
      });
      if (tied.length > 1) {
        var winner = tied[Math.floor(Math.random() * tied.length)];
        tableData.data[winner][month] = tiedMax + 1;
      }

      var maxCity = "";
      var maxVal = -100;
      tableData.rows.forEach(function(city) {
        if (tableData.data[city][month] > maxVal) {
          maxVal = tableData.data[city][month];
          maxCity = city;
        }
      });
      var choices = tableData.rows.slice();
      return {
        text: L.max1Intro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.max1Ask(month),
        answer: maxCity,
        choices: choices,
        explanation: L.max1ExpLead(month) + "\n" + tableData.rows.map(function(city) {
          return city + ": " + L.temp(tableData.data[city][month]);
        }).join("\n") + "\n\n" + L.max1ExpEnd(maxCity, maxVal)
      };
    },
    answerType: "choice",
    timeLimitSec: 90
  });

  QUESTION_TEMPLATES.push({
    id: "table_diff_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "table",
    tableGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var stores = L.stores;
      var months = L.storeMonths;
      var data = {};
      stores.forEach(function(store) {
        data[store] = {};
        var base = (Math.floor(Math.random() * 30) + 20) * 10;
        months.forEach(function(m, i) {
          data[store][m] = base + (Math.floor(Math.random() * 10) - 3) * 10;
          if (data[store][m] < 100) data[store][m] = 100;
        });
      });
      return { rows: stores, cols: months, data: data, unit: "万円" };
    },
    questionGenerator: function(tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var store = tableData.rows[Math.floor(Math.random() * tableData.rows.length)];
      var cols = tableData.cols;
      // ⚠️ 絶対値が同じ差が2つあると、正解が2つになる（+70 と -70 の両方が
      //    「絶対値が最大の変化」を満たす）。以前は先に見つけたほうを正解にして
      //    いたため、**もう一方を答えた人が不当に不正解になっていた**。
      //    実測で2,000問中401件（20.1%）がこの状態だった（2026-09-07）。
      //    タイが起きたら、その差を1つずらして一意にする。
      // ⚠️ 絶対値が同じ変化が2つあると「絶対値が最大の変化」を両方が満たし、
      //    正解が2つになる。以前は先に見つけたほうだけを正解にしていたため、
      //    もう一方を答えた人が不当に不正解になっていた（実測20.1%）。
      //
      //    ⚠️ 「ずらして消えるまで繰り返す」も試したが、収束しないことがある
      //       （差が0のとき+10ずらすと、最大が10なら新しいタイを作る。
      //        8回で抜けるとタイのまま出る）。**確実な作り方に変える。**
      //    最大にする1つを先に決め、他の差はその絶対値より必ず小さくする。
      // ⚠️ 差の列を先に決め、そこから値を組み立てる。値を先に決めて差を見る形だと、
      //    下限（50未満にしない）の補正が差を変えてしまい、タイが復活する
      //    （20,000問中16件残った。2026-09-07に実測）。
      var pickIdx = Math.floor(Math.random() * (cols.length - 1));
      var peak = (Math.floor(Math.random() * 4) + 5) * 10;        // 50〜80
      if (Math.random() < 0.5) peak = -peak;
      var steps = [];
      for (var s1 = 0; s1 < cols.length - 1; s1++) {
        if (s1 === pickIdx) { steps.push(peak); continue; }
        var lim = Math.floor((Math.abs(peak) - 10) / 10);
        steps.push((Math.floor(Math.random() * (lim * 2 + 1)) - lim) * 10);
      }
      // 差を固定したまま、全体を持ち上げて最小値が下限を割らないようにする。
      var run = [0], acc = 0;
      for (var s2 = 0; s2 < steps.length; s2++) { acc += steps[s2]; run.push(acc); }
      var lowest = Math.min.apply(null, run);
      var base = 100 - lowest;                       // 最小が100になるよう底上げ
      var vals = run.map(function (v) { return v + base; });
      for (var s4 = 0; s4 < cols.length; s4++) {
        tableData.data[store][cols[s4]] = vals[s4];
      }
      var diffs = [];
      for (var s3 = 1; s3 < cols.length; s3++) {
        diffs.push(tableData.data[store][cols[s3]] - tableData.data[store][cols[s3-1]]);
      }

      var maxDiff = 0;
      var maxMonth = "";
      for (var i3 = 0; i3 < diffs.length; i3++) {
        if (Math.abs(diffs[i3]) > Math.abs(maxDiff)) {
          maxDiff = diffs[i3];
          maxMonth = cols[i3] + "→" + cols[i3 + 1];
        }
      }
      return {
        text: L.diff1Intro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.diff1Ask(store),
        answer: maxDiff,
        unit: "万円",
        explanation: L.diff1ExpLead(store) + "\n" + (function() {
          var lines = [];
          for (var i = 1; i < cols.length; i++) {
            var d = tableData.data[store][cols[i]] - tableData.data[store][cols[i-1]];
            lines.push(cols[i-1] + "→" + cols[i] + ": " + L.signedMoney(d));
          }
          return lines.join("\n");
        })() + "\n\n" + L.diff1ExpEnd(maxMonth) + L.signedMoney(maxDiff)
      };
    },
    answerType: "number",
    timeLimitSec: 150
  });

  // --- グラフ問題 ---
  // ⚠️ グラフのタイトル・軸ラベル・凡例・サブタイトルは chartConfig に入り、
  //    _base.js の draw*Chart が Canvas に描く。問題文（text）には出てこないが
  //    画面には出るので、これらも語彙で引く。test/english.spec.js が
  //    chartConfig の文字列も検査する。

  // chart_bar_01: 棒グラフ（単一系列）- 合計/差額
  QUESTION_TEMPLATES.push({
    id: "chart_bar_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 1,
    type: "chart",
    chartGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var sets = L.barDeptSets;
      var chosen = sets[Math.floor(Math.random() * sets.length)];
      var labels = chosen.names;
      var word = chosen.word;
      var data = labels.map(function() {
        return (Math.floor(Math.random() * 40) + 10) * 10;
      });
      return {
        chartType: "bar",
        title: L.bar1Title(word),
        // ⚠️ 設問文でも同じ呼び名を使う必要があるので、chartConfig に載せて渡す。
        //    ここが無いと「東京支店」のグラフに「各部門の」という設問が付く。
        labelWord: word,
        labels: labels,
        datasets: [{ label: L.revenueLabel, data: data, color: "#4285f4" }],
        unit: "万円",
        yAxisLabel: L.revenueAxis
      };
    },
    questionGenerator: function(chartData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var data = chartData.datasets[0].data;
      var labels = chartData.labels;
      var maxVal = Math.max.apply(null, data);
      var minVal = Math.min.apply(null, data);
      var diff = maxVal - minVal;
      var maxLabel = labels[data.indexOf(maxVal)];
      var minLabel = labels[data.indexOf(minVal)];

      return {
        text: L.bar1Text(chartData.labelWord),
        answer: diff,
        unit: "万円",
        explanation: L.bar1Exp(maxLabel, maxVal, minLabel, minVal, diff),
        chartConfig: chartData
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  // chart_bar_compare_01: 棒グラフ（2系列比較）- 前年比増加額
  QUESTION_TEMPLATES.push({
    id: "chart_bar_compare_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "chart",
    chartGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var labels = L.products;
      var prevData = labels.map(function() {
        return (Math.floor(Math.random() * 30) + 15) * 10;
      });
      var currData = prevData.map(function(v) {
        var change = Math.floor(Math.random() * 15) - 3;
        return Math.max(50, v + change * 10);
      });
      // 少なくとも1つは増加を保証
      var hasIncrease = currData.some(function(v, i) { return v > prevData[i]; });
      if (!hasIncrease) {
        var ri = Math.floor(Math.random() * currData.length);
        currData[ri] = prevData[ri] + (Math.floor(Math.random() * 5) + 1) * 10;
      }
      return {
        chartType: "bar",
        title: L.barCmpTitle,
        labels: labels,
        datasets: [
          { label: L.prevYear, data: prevData, color: "#90caf9" },
          { label: L.thisYear, data: currData, color: "#1565c0" }
        ],
        unit: "万円",
        yAxisLabel: L.revenueAxis
      };
    },
    questionGenerator: function(chartData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var labels = chartData.labels;
      var prevData = chartData.datasets[0].data;
      var currData = chartData.datasets[1].data;

      // 増加額が最大の商品を特定
      var maxIncrease = -Infinity;
      var maxIdx = 0;
      labels.forEach(function(_, i) {
        var inc = currData[i] - prevData[i];
        if (inc > maxIncrease) {
          maxIncrease = inc;
          maxIdx = i;
        }
      });

      var details = labels.map(function(label, i) {
        var diff = currData[i] - prevData[i];
        return L.barCmpDetail(label, prevData[i], currData[i], diff);
      }).join("\n");

      return {
        text: L.barCmpText,
        answer: maxIncrease,
        unit: "万円",
        explanation: L.barCmpExp(details, labels[maxIdx], maxIncrease),
        chartConfig: chartData
      };
    },
    answerType: "number",
    timeLimitSec: 150
  });

  // chart_line_01: 折れ線グラフ - 最大変動期間
  QUESTION_TEMPLATES.push({
    id: "chart_line_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "chart",
    chartGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var labels = L.lineMonths;
      var base = (Math.floor(Math.random() * 20) + 20) * 10;
      var data = [base];
      for (var i = 1; i < labels.length; i++) {
        var change = (Math.floor(Math.random() * 10) - 4) * 10;
        data.push(Math.max(50, data[i - 1] + change));
      }
      return {
        chartType: "line",
        title: L.lineTitle,
        labels: labels,
        datasets: [{ label: L.revenueLabel, data: data, color: "#4285f4" }],
        unit: "万円",
        yAxisLabel: L.revenueAxis
      };
    },
    questionGenerator: function(chartData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var data = chartData.datasets[0].data;
      var labels = chartData.labels;

      // ⚠️ table_diff_01 と同じバグ。絶対値が同じ変化が2つあると正解が2つになり、
      //    もう一方を答えた人が不当に不正解になる（実測37.3%）。
      //    ずらして直す方式は収束しないので、**差の列を先に決めて値を組み立てる**。
      var pickIdx = Math.floor(Math.random() * (data.length - 1));
      var peak = (Math.floor(Math.random() * 4) + 5) * 10;
      if (Math.random() < 0.5) peak = -peak;
      var steps = [];
      for (var s1 = 0; s1 < data.length - 1; s1++) {
        if (s1 === pickIdx) { steps.push(peak); continue; }
        var lim = Math.floor((Math.abs(peak) - 10) / 10);
        steps.push((Math.floor(Math.random() * (lim * 2 + 1)) - lim) * 10);
      }
      var run = [0], acc = 0;
      for (var s2 = 0; s2 < steps.length; s2++) { acc += steps[s2]; run.push(acc); }
      var lowest = Math.min.apply(null, run);
      for (var s3 = 0; s3 < data.length; s3++) data[s3] = run[s3] - lowest + 150;

      var maxDiff = 0;
      var maxMonth = "";
      var maxDiffVal = 0;
      for (var i = 1; i < data.length; i++) {
        var diff = data[i] - data[i - 1];
        if (Math.abs(diff) > Math.abs(maxDiff)) {
          maxDiff = diff;
          maxMonth = labels[i - 1] + "→" + labels[i];
          maxDiffVal = diff;
        }
      }

      var details = [];
      for (var j = 1; j < data.length; j++) {
        var d = data[j] - data[j - 1];
        details.push(labels[j - 1] + "→" + labels[j] + ": " + L.signedMoney(d));
      }

      return {
        text: L.lineText,
        answer: maxDiffVal,
        unit: "万円",
        explanation: L.lineExp(details.join("\n"), maxMonth, L.signedMoney(maxDiffVal)),
        chartConfig: chartData
      };
    },
    answerType: "number",
    timeLimitSec: 150
  });

  // chart_pie_01: 円グラフ - 構成比から実数算出
  QUESTION_TEMPLATES.push({
    id: "chart_pie_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 1,
    type: "chart",
    chartGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var categories = L.expenseCats;
      var pcts = [];
      var remaining = 100;
      for (var i = 0; i < categories.length; i++) {
        if (i === categories.length - 1) {
          pcts.push(remaining);
        } else {
          var val = Math.floor(Math.random() * 12) + 12;
          if (val > remaining - (categories.length - 1 - i) * 8) {
            val = Math.max(8, remaining - (categories.length - 1 - i) * 12);
          }
          pcts.push(val);
          remaining -= val;
        }
      }
      var totalAmount = (Math.floor(Math.random() * 15) + 25) * L.expenseScale;
      return {
        chartType: "pie",
        title: L.pie1Title(totalAmount),
        labels: categories,
        datasets: [{ label: L.pie1Label, data: pcts }],
        unit: "%",
        totalAmount: totalAmount
      };
    },
    questionGenerator: function(chartData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var categories = chartData.labels;
      var pcts = chartData.datasets[0].data;
      var totalAmount = chartData.totalAmount;

      var idx = Math.floor(Math.random() * (categories.length - 1));
      var cat = categories[idx];
      var pct = pcts[idx];
      var amount = Math.round(totalAmount * pct / 100);

      return {
        text: L.pie1Intro(totalAmount) + "\n\n" + L.amountAsk(cat),
        answer: amount,
        unit: "円",
        explanation: L.pie1Exp(cat, pct, totalAmount, amount),
        chartConfig: chartData
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  // chart_pie_compare_01: 2つの円グラフ比較
  // ============================================================
  // 追加の4本（2026-09-07）
  // ============================================================
  // ⚠️ なぜ足したか: 英語版 /en/ は図表10本だけで組んでいるので、
  //    15問の試験を作ると**100%のセットで同じテンプレートが2回出る**
  //    （実測2,000セット）。日本語は103本あるので20問でも0%。
  //    「同じ問題が再び出ない」がこのサービスの中核価値なので、
  //    英語側でそれが崩れているのは看過できない。
  //
  // ⚠️ 既存10本の「推論の型」は 合計 / 変化率 / 割合→金額 / 最大 /
  //    最大変化 / 差 の6種類しかない。見た目を変えただけの水増しはしない。
  //    実際の numerical reasoning で頻出なのに無かった4型を足す。

  // 金額 → 全体に占める割合。既存 table_composition_01 の逆向き。
  QUESTION_TEMPLATES.push({
    id: "table_share_01",
    i18n: true,
    // ⚠️ テストセンターは選択式なので、数値入力の型は webtesting だけに出す。
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "table",
    tableGenerator: function (lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var rows = shuffleRows(L.shareRows.slice());
      // ⚠️ 割合を先に決めてから金額を作る。金額から割合を出すと端数が出て、
      //    「四捨五入するとどちらとも取れる」答えになる。
      var pcts = pickShares(rows.length, 12, 40);
      var total = (Math.floor(Math.random() * 16) + 10) * 100;   // 1,000〜2,500（100の倍数）
      var data = {};
      rows.forEach(function (r, i) {
        data[r] = {};
        data[r][L.shareCol] = total * pcts[i] / 100;
      });
      return { rows: rows, cols: [L.shareCol], data: data, unit: "万円", _pcts: pcts, _total: total };
    },
    questionGenerator: function (tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var i = Math.floor(Math.random() * tableData.rows.length);
      var row = tableData.rows[i];
      var pct = tableData._pcts[i];
      var val = tableData.data[row][tableData.cols[0]];
      return {
        text: L.shareIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.shareAsk(row),
        answer: pct,
        unit: "%",
        explanation: L.shareExp(row, val, tableData._total, pct)
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  // 何倍か。差ではなく比を問う型は既存に無かった。
  QUESTION_TEMPLATES.push({
    id: "table_ratio_01",
    i18n: true,
    // ⚠️ テストセンターは選択式なので、数値入力の型は webtesting だけに出す。
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 1,
    type: "table",
    tableGenerator: function (lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var rows = shuffleRows(L.stores.slice());
      // ⚠️ 倍率を先に決め、割り切れる値を作る。値から倍率を出すと
      //    2.3333... のような答えになり、四捨五入の指示が要る問題になる。
      var ks = [1.5, 2, 2.5, 3, 3.5, 4];
      var k = ks[Math.floor(Math.random() * ks.length)];
      var base = (Math.floor(Math.random() * 29) + 12) * 10;      // 120〜400（10の倍数）
      var ai = Math.floor(Math.random() * rows.length);
      var bi = (ai + 1 + Math.floor(Math.random() * (rows.length - 1))) % rows.length;
      // ⚠️ 埋め草の行は値が重複しうる（同じ売上の店が2つ並ぶことがある）。
      //    この設問は2店を名指しで比べるので答えは一意で、問題は起きない。
      //    **ただしこの表生成器に「最も大きいのはどこか」型を足すと同点問題になる。**
      //    独立検証で指摘された潜在的な危険なので、ここに残しておく
      //    （足すときは値の重複を禁止すること）。
      var data = {};
      rows.forEach(function (r) {
        data[r] = {};
        data[r][L.shareCol] = (Math.floor(Math.random() * 60) + 15) * 10;
      });
      data[rows[bi]][L.shareCol] = base;
      data[rows[ai]][L.shareCol] = base * k;
      return { rows: rows, cols: [L.shareCol], data: data, unit: "万円", _a: rows[ai], _b: rows[bi], _k: k };
    },
    questionGenerator: function (tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var col = tableData.cols[0];
      var va = tableData.data[tableData._a][col];
      var vb = tableData.data[tableData._b][col];
      return {
        text: L.ratioIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.ratioAsk(tableData._a, tableData._b),
        answer: tableData._k,
        unit: "倍",
        explanation: L.ratioExp(tableData._a, va, tableData._b, vb, tableData._k)
      };
    },
    answerType: "number",
    timeLimitSec: 90
  });

  // 1個あたりの単価。「〜あたり」の割り算は既存に無かった。
  QUESTION_TEMPLATES.push({
    id: "table_per_unit_01",
    i18n: true,
    // ⚠️ テストセンターは選択式なので、数値入力の型は webtesting だけに出す。
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "table",
    tableGenerator: function (lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var rows = shuffleRows(L.products.slice());
      var cols = L.unitPriceCols;
      var data = {};
      var priceOf = {};
      rows.forEach(function (r) {
        // ⚠️ 単価は言語ごとの桁で作る（日本は円、英国は£で100倍違う）
        var price = (Math.floor(Math.random() * 13) + 3) * L.priceScale;
        var units = (Math.floor(Math.random() * 27) + 4) * 50;    // 200〜1,500
        priceOf[r] = price;
        data[r] = {};
        data[r][cols[0]] = units;
        data[r][cols[1]] = price * units;
      });
      // ⚠️ 単位の注記は出さない。列ごとに単位が違うので、
      //    表の下に1つだけ出すと必ずどちらかが嘘になる（見出しに入れてある）。
      return { rows: rows, cols: cols, data: data, unit: "", _price: priceOf };
    },
    questionGenerator: function (tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var row = tableData.rows[Math.floor(Math.random() * tableData.rows.length)];
      var units = tableData.data[row][tableData.cols[0]];
      var rev = tableData.data[row][tableData.cols[1]];
      var price = tableData._price[row];
      return {
        text: L.unitPriceIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.unitPriceAsk(row),
        answer: price,
        unit: "円",
        explanation: L.unitPriceExp(row, units, rev, price)
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  // 基準年を100とした指数。実額と指数を混同させる型で、実際の試験に頻出。
  QUESTION_TEMPLATES.push({
    id: "table_index_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 2,
    type: "table",
    tableGenerator: function (lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var rows = shuffleRows(L.products.slice());
      var years = [L.years[0], L.years[L.years.length - 1]];
      var data = {}, idxOf = {};
      rows.forEach(function (r) {
        // ⚠️ 指数を先に決め、そこから後年の値を作る。値から指数を出すと
        //    端数が出て「四捨五入するとどちらとも取れる」答えになる。
        //    基準値を100の倍数にしてあるので、整数の指数なら必ず割り切れる。
        var base = (Math.floor(Math.random() * 18) + 3) * 100;      // 300〜2,000
        var idx = Math.floor(Math.random() * 121) + 60;             // 60〜180
        if (idx === 100) idx = 101;                                  // 変化なしは問いにならない
        idxOf[r] = idx;
        data[r] = {};
        data[r][years[0]] = base;
        data[r][years[1]] = base * idx / 100;
      });
      return { rows: rows, cols: years, data: data, unit: "万円", _idx: idxOf };
    },
    questionGenerator: function (tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var row = tableData.rows[Math.floor(Math.random() * tableData.rows.length)];
      var y0 = tableData.cols[0], y1 = tableData.cols[1];
      return {
        text: L.indexIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.indexAsk(row, y0, y1),
        answer: tableData._idx[row],
        unit: "",
        explanation: L.indexExp(row, y0, tableData.data[row][y0], y1, tableData.data[row][y1], tableData._idx[row])
      };
    },
    answerType: "number",
    timeLimitSec: 120
  });

  // 同じ増加率で伸びたら。
  // ⚠️ この型の値打ちは「増加額を足す」誤りを誘うところにある。
  //    解説で誤答（額を足した値）を名指しで否定している。
  QUESTION_TEMPLATES.push({
    id: "table_forecast_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 3,
    type: "table",
    tableGenerator: function (lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var rows = shuffleRows(L.products.slice());
      // ⚠️ 増加率は 10/20/30/40/50 に限る。基準値が100の倍数なら
      //    (1+r/100)^2 を掛けても必ず整数になる（1.21 / 1.44 / 1.69 / 1.96 / 2.25）。
      //    ここを広げると翌年の値に端数が出て、答えが割り切れない問題になる。
      var rates = [10, 20, 30, 40, 50];
      // ⚠️ 年の表記は言語で違う（ja は "2023年"）。数値に直して +1 すると NaN になる。
      //    実際 ja で「NaNも伸びるとすると」という問題文を出した。
      //    語彙が持っている3年目をそのまま使う。
      var years = [L.years[0], L.years[1], L.years[2]];
      var data = {}, rateOf = {};
      rows.forEach(function (r) {
        var base = (Math.floor(Math.random() * 16) + 5) * 100;       // 500〜2,000
        var rate = rates[Math.floor(Math.random() * rates.length)];
        rateOf[r] = rate;
        data[r] = {};
        data[r][years[0]] = base;
        data[r][years[1]] = base * (100 + rate) / 100;
      });
      return { rows: rows, cols: [years[0], years[1]], data: data, unit: "万円",
               _rate: rateOf, _next: years[2] };
    },
    questionGenerator: function (tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var row = tableData.rows[Math.floor(Math.random() * tableData.rows.length)];
      var y1 = tableData.cols[0], y2 = tableData.cols[1], y3 = tableData._next;
      var v1 = tableData.data[row][y1], v2 = tableData.data[row][y2];
      var rate = tableData._rate[row];
      var v3 = v2 * (100 + rate) / 100;
      return {
        text: L.forecastIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.forecastAsk(row, y1, y2, y3),
        answer: v3,
        unit: "万円",
        explanation: L.forecastExp(row, y1, v1, y2, v2, rate, y3, v3)
      };
    },
    answerType: "number",
    timeLimitSec: 150
  });

  // 伸び率が最も高いのはどれか。
  // ⚠️ この型の値打ちは「増加額の1位と伸び率の1位が違う」ことにある。
  //    実際の試験でいちばん狙われる引っかけなので、**必ず違うように作る**。
  QUESTION_TEMPLATES.push({
    id: "table_growth_rate_01",
    i18n: true,
    formats: ["webtesting", "testcenter"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 3,
    type: "table",
    tableGenerator: function (lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var rows = shuffleRows(L.products.slice());
      var years = [L.years[0], L.years[L.years.length - 1]];
      var data = null, info = null;
      // ⚠️ 条件（伸び率1位 ≠ 増加額1位・どちらも同点なし）を満たすまで作り直す。
      //    「作ってからずらして直す」は table_diff_01 で失敗した手なので取らない。
      for (var t = 0; t < 200 && !info; t++) {
        var bases = [], pcts = [], used = {}, usedP = {};
        var okDraw = true;
        for (var i = 0; i < rows.length; i++) {
          var b = (Math.floor(Math.random() * 18) + 3) * 100;      // 300〜2,000（100の倍数）
          var pc = Math.floor(Math.random() * 56) + 5;              // 5〜60%
          if (used[b] || usedP[pc]) { okDraw = false; break; }
          used[b] = 1; usedP[pc] = 1;
          bases.push(b); pcts.push(pc);
        }
        if (!okDraw) continue;
        var incs = bases.map(function (b, i2) { return b * pcts[i2] / 100; });
        if (incs.some(function (v) { return v !== Math.round(v); })) continue;
        var uniqInc = {}, dupInc = false;
        incs.forEach(function (v) { if (uniqInc[v]) dupInc = true; uniqInc[v] = 1; });
        if (dupInc) continue;
        var bestPct = pcts.indexOf(Math.max.apply(null, pcts));
        var bestInc = incs.indexOf(Math.max.apply(null, incs));
        if (bestPct === bestInc) continue;
        data = {};
        rows.forEach(function (r, i3) {
          data[r] = {};
          data[r][years[0]] = bases[i3];
          data[r][years[1]] = bases[i3] + incs[i3];
        });
        info = { bases: bases, pcts: pcts, incs: incs, bestPct: bestPct, bestInc: bestInc };
      }
      if (!info) return null;
      return { rows: rows, cols: years, data: data, unit: "万円", _info: info };
    },
    questionGenerator: function (tableData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var f = tableData._info;
      var y1 = tableData.cols[0], y2 = tableData.cols[1];
      var lines = tableData.rows.map(function (r, i) {
        return L.growthLine(r, f.bases[i], f.bases[i] + f.incs[i], f.incs[i], f.pcts[i]);
      }).join("\n");
      return {
        text: L.growthIntro + "\n\n" + formatTable(tableData, lang) + "\n\n" + L.growthAsk(y1, y2),
        answer: tableData.rows[f.bestPct],
        choices: tableData.rows.slice(),
        explanation: L.growthExp(lines, tableData.rows[f.bestPct], f.pcts[f.bestPct],
                                 tableData.rows[f.bestInc], f.incs[f.bestInc])
      };
    },
    answerType: "choice",
    timeLimitSec: 180
  });

  QUESTION_TEMPLATES.push({
    id: "chart_pie_compare_01",
    i18n: true,
    formats: ["webtesting"],
    category: "図表の読み取り",
    categoryId: 9,
    difficulty: 3,
    type: "chart",
    chartGenerator: function(lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var categories = L.costCats;
      var totals = [
        (Math.floor(Math.random() * 10) + 30) * 100,
        (Math.floor(Math.random() * 10) + 25) * 100
      ];
      var deptNames = L.pieCmpNameSets;
      var names = deptNames[Math.floor(Math.random() * deptNames.length)];
      var datasets = names.map(function(name, di) {
        var pcts = [];
        var remaining = 100;
        for (var i = 0; i < categories.length; i++) {
          if (i === categories.length - 1) {
            pcts.push(remaining);
          } else {
            var val = Math.floor(Math.random() * 15) + 15;
            if (val > remaining - (categories.length - 1 - i) * 10) {
              val = Math.max(10, remaining - (categories.length - 1 - i) * 15);
            }
            pcts.push(val);
            remaining -= val;
          }
        }
        var ds = { label: name, data: pcts, total: totals[di] };
        // ⚠️ ja は subtitle を持たせない（drawMultiPieChart が従来どおり
        //    「A部門（計 3,200万円）」を組み立てるので、chartConfig を変えない）。
        //    en だけ語彙から与え、描画側は subtitle があれば優先する。
        if (L.pieSubtitle) ds.subtitle = L.pieSubtitle(name, totals[di]);
        return ds;
      });
      return {
        chartType: "pie",
        title: L.pieCmpTitle,
        labels: categories,
        datasets: datasets,
        unit: "万円"
      };
    },
    questionGenerator: function(chartData, lang) {
      var L = ZUHYO_WORDS[lang === "en" ? "en" : "ja"];
      var categories = chartData.labels;
      var ds0 = chartData.datasets[0];
      var ds1 = chartData.datasets[1];

      var idx = Math.floor(Math.random() * (categories.length - 1));
      var cat = categories[idx];

      var amount0 = Math.round(ds0.total * ds0.data[idx] / 100);
      var amount1 = Math.round(ds1.total * ds1.data[idx] / 100);
      var diff = Math.abs(amount0 - amount1);

      var larger = amount0 > amount1 ? ds0.label : ds1.label;

      return {
        text: L.pieCmpIntro(ds0.label, ds0.total, ds1.label, ds1.total) + "\n\n" + L.pieCmpAsk(cat, ds0.label, ds1.label),
        answer: diff,
        unit: "万円",
        explanation: L.pieCmpExp({
          cat: cat,
          n0: ds0.label, t0: ds0.total, p0: ds0.data[idx], a0: amount0,
          n1: ds1.label, t1: ds1.total, p1: ds1.data[idx], a1: amount1,
          diff: diff, larger: larger
        }),
        chartConfig: chartData
      };
    },
    answerType: "number",
    timeLimitSec: 180
  });

})();

// カテゴリ10: 順列・組み合わせ
// ============================================================
// 公式が1本しかない型なので、数値だけを振っても「n人からr人」の
// 同じ文面が延々と出る。場面を差し替えて、同じ公式でも別の問題として
// 読めるようにしている。式そのものは変えていないので難易度は変わらない。
// ============================================================

// 選んで並べる（順列）場面
var PERM_PICK_SCENES = [
  function (n, r) { return n + "人の中から" + r + "人を選んで一列に並べる方法は何通りあるか。"; },
  function (n, r) { return n + "冊の本の中から" + r + "冊を選び、本棚に左から順に並べる方法は何通りあるか。"; },
  function (n, r) { return n + "人の部員の中から" + r + "人を選んで、リレーの走順を決める方法は何通りあるか。"; },
  function (n, r) { return n + "色の絵の具から" + r + "色を選び、旗を上から順に塗り分ける方法は何通りあるか。"; },
  function (n, r) { return n + "枚のカードから" + r + "枚を取り出して、左から並べる方法は何通りあるか。"; },
  function (n, r) { return n + "種類の料理から" + r + "品を選び、コースの提供順を決める方法は何通りあるか。"; },
  function (n, r) { return n + "曲の候補から" + r + "曲を選び、発表会の演奏順を決める方法は何通りあるか。"; }
];

// 選ぶだけ（組み合わせ）場面
var COMB_PICK_SCENES = [
  function (n, r) { return n + "人の中から" + r + "人を選ぶ方法は何通りあるか。"; },
  function (n, r) { return n + "種類のケーキから" + r + "種類を選ぶ方法は何通りあるか。"; },
  function (n, r) { return n + "人の候補者から" + r + "人の委員を選ぶ方法は何通りあるか。"; },
  function (n, r) { return n + "冊の本から" + r + "冊を借りる方法は何通りあるか。"; },
  function (n, r) { return n + "個の商品から" + r + "個をまとめて買う方法は何通りあるか。"; },
  function (n, r) { return n + "枚のカードから" + r + "枚を同時に引く方法は何通りあるか。"; },
  function (n, r) { return n + "か所の観光地から" + r + "か所を選んで訪れる方法は何通りあるか。（回る順は考えない）"; }
];

// 隣り合う条件つき順列の場面
var PERM_ADJACENT_SCENES = [
  function (n, k) { return n + "人を一列に並べるとき、特定の" + k + "人が隣り合う並べ方は何通りあるか。"; },
  function (n, k) { return n + "冊の本を本棚に並べるとき、特定の" + k + "冊が隣り合う並べ方は何通りあるか。"; },
  function (n, k) { return n + "人が横一列に並んで写真を撮るとき、特定の" + k + "人が隣り合う並び方は何通りあるか。"; },
  function (n, k) { return n + "個の箱を一列に置くとき、特定の" + k + "個が隣り合う置き方は何通りあるか。"; },
  function (n, k) { return n + "枚のカードを左から並べるとき、特定の" + k + "枚が隣り合う並べ方は何通りあるか。"; },
  function (n, k) { return n + "種類の料理を一列に配膳するとき、特定の" + k + "品が隣り合う並べ方は何通りあるか。"; },
  function (n, k) { return n + "両の車両を連結するとき、特定の" + k + "両が隣り合うつなぎ方は何通りあるか。"; }
];

// 円順列の場面
var PERM_CIRCLE_SCENES = [
  function (n) { return n + "人が円形のテーブルに座る方法は何通りあるか。"; },
  function (n) { return n + "人が丸いテーブルを囲んで座る座り方は何通りあるか。"; },
  function (n) { return n + "個の飾りを円形のリースに等間隔で取り付ける方法は何通りあるか。"; },
  function (n) { return n + "人が輪になって手をつなぐとき、並び方は何通りあるか。"; },
  function (n) { return n + "種類の料理を回転テーブルに等間隔で並べる方法は何通りあるか。"; },
  function (n) { return n + "人が円卓に着席する方法は何通りあるか。"; },
  function (n) { return n + "本の旗を円形の広場に等間隔で立てる方法は何通りあるか。"; },
  function (n) { return n + "色のランプを円形に等間隔で配置する方法は何通りあるか。"; },
  function (n) { return n + "個のケーキを円形の皿に等間隔で並べる方法は何通りあるか。"; },
  function (n) { return n + "枚の写真を円形のボードに等間隔で貼る方法は何通りあるか。"; }
];

// 役職を割り当てる（順列）場面
var PERM_ROLE_SCENES = [
  function (n) { return n + "人の中から委員長1人、副委員長1人、書記1人を選ぶ方法は何通りあるか。"; },
  function (n) { return n + "人の部員から部長1人、副部長1人、会計1人を選ぶ方法は何通りあるか。"; },
  function (n) { return n + "人の社員からリーダー1人、サブリーダー1人、記録係1人を選ぶ方法は何通りあるか。"; },
  function (n) { return n + "人の候補から会長1人、副会長1人、書記1人を選ぶ方法は何通りあるか。"; },
  function (n) { return n + "チームの中から優勝、準優勝、第3位を決める方法は何通りあるか。"; },
  function (n) { return n + "人の応募者から金賞1人、銀賞1人、銅賞1人を選ぶ方法は何通りあるか。"; },
  function (n) { return n + "人の中から主将1人、副主将1人、マネージャー1人を選ぶ方法は何通りあるか。"; },
  function (n) { return n + "点の作品から最優秀賞1点、優秀賞1点、佳作1点を選ぶ方法は何通りあるか。"; }
];

// 最短経路の場面
var PATH_SCENES = [
  function (r, u) { return "右に" + r + "回、上に" + u + "回進んで目的地に着く最短経路は何通りあるか。"; },
  function (r, u) { return "碁盤の目状の道を、東に" + r + "区画、北に" + u + "区画進んで目的地へ向かう最短経路は何通りあるか。"; },
  function (r, u) { return "格子状の通路を、右へ" + r + "マス、上へ" + u + "マス移動する最短の道順は何通りあるか。"; },
  function (r, u) { return "駅から図書館まで、東に" + r + "ブロック、北に" + u + "ブロック進む。遠回りをしない行き方は何通りあるか。"; },
  function (r, u) { return "マス目の左上から、右に" + r + "マス・下に" + u + "マス進んでゴールに着く最短経路は何通りあるか。"; }
];

// 「特定の1つが端に来ない」場面。pos は解説でそのまま使う位置の呼び名。
var PERM_EXCLUDE_SCENES = [
  { pos: "先頭",     thing: "人",   text: function (n) { return n + "人を一列に並べるとき、特定の1人が先頭にならない並べ方は何通りあるか。"; } },
  { pos: "左端",     thing: "本",   text: function (n) { return n + "冊の本を本棚に並べるとき、特定の1冊が左端にならない並べ方は何通りあるか。"; } },
  { pos: "第1走者",  thing: "人",   text: function (n) { return n + "人でリレーの走順を決めるとき、特定の1人が第1走者にならない決め方は何通りあるか。"; } },
  { pos: "一番左",   thing: "カード", text: function (n) { return n + "枚のカードを左から並べるとき、特定の1枚が一番左にならない並べ方は何通りあるか。"; } },
  { pos: "最後尾",   thing: "人",   text: function (n) { return n + "人が縦一列に並ぶとき、特定の1人が最後尾にならない並び方は何通りあるか。"; } },
  { pos: "右端",     thing: "箱",   text: function (n) { return n + "個の箱を一列に置くとき、特定の1個が右端にならない置き方は何通りあるか。"; } },
  { pos: "1曲目",    thing: "曲",   text: function (n) { return n + "曲の演奏順を決めるとき、特定の1曲が1曲目にならない決め方は何通りあるか。"; } },
  { pos: "最初",     thing: "議題", text: function (n) { return n + "件の議題を扱う順番を決めるとき、特定の1件が最初にならない決め方は何通りあるか。"; } },
  { pos: "1番目",    thing: "商品", text: function (n) { return n + "個の商品を陳列する順番を決めるとき、特定の1個が1番目にならない決め方は何通りあるか。"; } },
  { pos: "先発",     thing: "選手", text: function (n) { return n + "人の選手の登板順を決めるとき、特定の1人が先発にならない決め方は何通りあるか。"; } }
];

(function() {
  QUESTION_TEMPLATES.push({
    id: "junretsu_basic_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      var calc = [];
      for (var pi = 0; pi < v.r; pi++) calc.push(v.n - pi);
      d.calculation = calc.join(" × ");
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 4, max: 10, step: 1 },
      r:     { type: "int", min: 2, max: 5, step: 1 },
      scene: { type: "int", min: 0, max: 6, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      v.q = PERM_PICK_SCENES[v.scene % PERM_PICK_SCENES.length](v.n, v.r);
    },
    answerFormula: function(v) {
      return permutation(v.n, v.r);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n「選んで並べる」→ 順列(P)を使います。\n順番が区別される（1番目と2番目が違う）場合は順列。\n\n【解法】\n① 順列の公式: P(n, r) = n! / (n-r)!\n  = n × (n-1) × ... × (n-r+1)\n\n② P({{n}}, {{r}}) = {{calculation}} = {{answer}}通り\n\n【ポイント】\n・順列(P): 順番を区別する → 並べ方の数\n・組み合わせ(C): 順番を区別しない → 選び方の数\n・P(n,r) = C(n,r) × r!（並べ方 = 選び方 × 並べる順番）",
    timeLimitSec: 90,
    validate: function(v) {
      return v.r <= v.n - 1;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "kumiawase_basic_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      var kn = v.n, kr = v.r, topTerms = [];
      for (var ki = 0; ki < kr; ki++) topTerms.push(kn - ki);
      var kfact = 1;
      for (var kj = 2; kj <= kr; kj++) kfact *= kj;
      d.calculation = topTerms.join(" × ") + (kfact > 1 ? " / " + kfact : "");
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 5, max: 12, step: 1 },
      r:     { type: "int", min: 2, max: 5, step: 1 },
      scene: { type: "int", min: 0, max: 6, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      v.q = COMB_PICK_SCENES[v.scene % COMB_PICK_SCENES.length](v.n, v.r);
    },
    answerFormula: function(v) {
      return combination(v.n, v.r);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n「選ぶだけ（順番なし）」→ 組み合わせ(C)を使います。\n「委員を選ぶ」「チームを作る」などは組み合わせ。\n\n【解法】\n① 組み合わせの公式: C(n, r) = n! / (r! × (n-r)!)\n\n② C({{n}}, {{r}}) = {{calculation}} = {{answer}}通り\n\n【ポイント】\n・C(n,r) = P(n,r) / r!（順列を「順番の重複」で割る）\n・C(n,r) = C(n, n-r) の性質あり（例: C(7,5) = C(7,2)）\n・計算のコツ: 小さい方のrを使うと計算が楽",
    timeLimitSec: 90,
    validate: function(v) {
      return v.r <= v.n - 1;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "junretsu_cond_01",
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 4, max: 9, step: 1 },
      k:     { type: "int", min: 2, max: 3, step: 1 },
      scene: { type: "int", min: 0, max: 6, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      v.q = PERM_ADJACENT_SCENES[v.scene % PERM_ADJACENT_SCENES.length](v.n, v.k);
      // 解説で使う値。generator.js の computeDerivedVars ではなくここで作る
      // （k を可変にしたので、2人固定を前提にした式では合わなくなる）
      v.blocks = v.n - v.k + 1;
      v.blockPerm = factorial(v.n - v.k + 1);
      v.innerPerm = factorial(v.k);
    },
    answerFormula: function(v) {
      return factorial(v.n - v.k + 1) * factorial(v.k);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n「隣り合う」条件付き順列。隣り合うものを1つのブロックとみなして\nまとめて並べ、ブロック内の並び順を掛けます。\n\n【解法】\n① 特定の{{k}}つを1つのブロック（かたまり）として扱う\n  → 全体は「ブロック + 残り」= {{blocks}}組になる\n\n② {{blocks}}組の並べ方:\n  {{blocks}}! = {{blockPerm}}通り\n\n③ ブロック内の{{k}}つの並び順:\n  {{k}}! = {{innerPerm}}通り\n\n④ 合計: {{blockPerm}} × {{innerPerm}} = {{answer}}通り\n\n【ポイント】\n・「隣り合う」→ まとめて1ブロック → (n-k+1)! × k!\n・「隣り合わない」→ 全体 - 隣り合う で求めるのが楽\n・ブロック内の並び順を掛け忘れるのが最も多い間違い",
    timeLimitSec: 120,
    validate: function(v) {
      return v.k <= v.n - 1;
    }
  });

  QUESTION_TEMPLATES.push({
    id: "kumiawase_cond_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.boysComb = combination(v.boys, v.selectBoys);
      d.girlsComb = combination(v.girls, v.selectGirls);
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 2,
    templateText: "男子{{boys}}人と女子{{girls}}人の中から、男子{{selectBoys}}人と女子{{selectGirls}}人を選ぶ方法は何通りあるか。",
    variables: {
      boys: { type: "int", min: 3, max: 6, step: 1 },
      girls: { type: "int", min: 3, max: 6, step: 1 },
      selectBoys: { type: "int", min: 1, max: 3, step: 1 },
      selectGirls: { type: "int", min: 1, max: 3, step: 1 }
    },
    answerType: "number",
    answerFormula: function(v) {
      return combination(v.boys, v.selectBoys) * combination(v.girls, v.selectGirls);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n条件ごとに独立して選ぶ場合は「積の法則」を使います。\n男子の選び方 × 女子の選び方 = 全体の選び方。\n\n【解法】\n① 男子の選び方:\n  C({{boys}}, {{selectBoys}}) = {{boysComb}}通り\n\n② 女子の選び方:\n  C({{girls}}, {{selectGirls}}) = {{girlsComb}}通り\n\n③ 積の法則（独立なので掛け算）:\n  {{boysComb}} × {{girlsComb}} = {{answer}}通り\n\n【ポイント】\n・独立した選択 → かけ算（積の法則）\n・同時に起こる選択 → かけ算、どちらか → 足し算（和の法則）\n・「男子○人と女子△人」→ 別々に選んでかけ算",
    timeLimitSec: 120,
    validate: function(v) {
      return v.selectBoys <= v.boys && v.selectGirls <= v.girls;
    }
  });

  // 順列: 円順列
  QUESTION_TEMPLATES.push({
    id: "junretsu_circle_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.nMinus1 = v.n - 1;
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 4, max: 10, step: 1 },
      scene: { type: "int", min: 0, max: 9, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      v.q = PERM_CIRCLE_SCENES[v.scene % PERM_CIRCLE_SCENES.length](v.n);
    },
    answerFormula: function(v) {
      return factorial(v.n - 1);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n円形に並べる「円順列」は、回転を同一視するため1つを固定します。\n直線の順列(n!)から回転分(n通り)を割ります。\n\n【解法】\n① 円順列の公式: (n-1)!\n  1つを固定し、残り(n-1)個の並べ方を数える\n\n② ({{n}}-1)! = {{nMinus1}}! = {{answer}}通り\n\n【ポイント】\n・直線の順列: n!、円順列: (n-1)!\n・なぜ(n-1)!か: 回転して同じ並びはn通りあるので n!/n = (n-1)!\n・さらに裏返しも同じとする場合: (n-1)!/2（じゅず順列）",
    timeLimitSec: 90
  });

  // 組合せ: 役職の割り当て
  QUESTION_TEMPLATES.push({
    id: "kumiawase_committee_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.nM1 = v.n - 1;
      d.nM2 = v.n - 2;
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 5, max: 14, step: 1 },
      scene: { type: "int", min: 0, max: 7, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      v.q = PERM_ROLE_SCENES[v.scene % PERM_ROLE_SCENES.length](v.n);
    },
    answerFormula: function(v) {
      return v.n * (v.n - 1) * (v.n - 2);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n3つの役割が互いに異なるので、誰がどれになるかが区別されます。\nこれは「順列」の問題です（選んで割り当てる）。\n\n【解法】\n① 1つ目の選び方: {{n}}通り\n② 2つ目の選び方: {{nM1}}通り（1つ目以外）\n③ 3つ目の選び方: {{nM2}}通り（1つ目・2つ目以外）\n\n④ 合計: {{n}} × {{nM1}} × {{nM2}} = {{answer}}通り\n  = P({{n}}, 3)\n\n【ポイント】\n・役割が区別される → 順列（誰がどれかで区別）\n・区別しない（3人選ぶだけ）→ 組み合わせ C(n,3)\n・P(n,3) = C(n,3) × 3!（3つの役の並べ方6通り分の差）",
    timeLimitSec: 90
  });

  // 組合せ: 最短経路
  QUESTION_TEMPLATES.push({
    id: "kumiawase_path_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.total = v.right + v.up;
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 3,
    templateText: "{{q}}",
    variables: {
      right: { type: "int", min: 2, max: 7, step: 1 },
      up:    { type: "int", min: 2, max: 6, step: 1 },
      scene: { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      v.q = PATH_SCENES[v.scene % PATH_SCENES.length](v.right, v.up);
    },
    answerFormula: function(v) {
      return combination(v.right + v.up, v.up);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n最短経路問題は「2方向の移動をどの順に行うか」の組み合わせ。\n全移動回数の中から「片方の方向に進む回」を選ぶ問題に帰着します。\n\n【解法】\n① 全移動回数:\n  {{right}}回 + {{up}}回 = {{total}}回\n\n② この{{total}}回の中から、片方の方向に進む{{up}}回を選ぶ:\n  C({{total}}, {{up}}) = {{answer}}通り\n\n【ポイント】\n・最短経路 = 同じものを含む順列 = 組み合わせ\n・C(合計, 一方) = C(合計, もう一方) どちらで計算してもOK\n・途中に通過点がある場合: 「出発→通過点」×「通過点→目的地」\n・通れない交差点がある場合: 全体 - 通れない経路 で求める",
    timeLimitSec: 120
  });

  // 順列: 特定の1つを端から除外
  QUESTION_TEMPLATES.push({
    id: "junretsu_exclude_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      d.allPerm = factorial(v.n);
      d.headPerm = factorial(v.n - 1);
      return d;
    },
    formats: ["webtesting"],
    category: "順列・組み合わせ",
    categoryId: 10,
    difficulty: 2,
    templateText: "{{q}}",
    variables: {
      n:     { type: "int", min: 4, max: 10, step: 1 },
      scene: { type: "int", min: 0, max: 9, step: 1 }
    },
    answerType: "number",
    resolve: function(v) {
      var sc = PERM_EXCLUDE_SCENES[v.scene % PERM_EXCLUDE_SCENES.length];
      v.q = sc.text(v.n);
      v.pos = sc.pos;
      v.thing = sc.thing;
    },
    answerFormula: function(v) {
      return factorial(v.n) - factorial(v.n - 1);
    },
    unit: "通り",
    explanationTemplate: "【考え方】\n「○○にならない場合の数」= 全体 - ○○になる場合の数。\n余事象の考え方を使います。\n\n【解法】\n① 全体の並べ方（制約なし）:\n  {{n}}! = {{allPerm}}通り\n\n② 特定の{{thing}}が{{pos}}になる場合:\n  {{pos}}を固定 → 残り({{n}}-1)個の並べ方: ({{n}}-1)! = {{headPerm}}通り\n\n③ {{pos}}にならない場合（余事象）:\n  {{allPerm}} - {{headPerm}} = {{answer}}通り\n\n【ポイント】\n・「○○でない」→ 全体 - ○○ の余事象が楽\n・別解: {{pos}}は(n-1)通り × 残りは(n-1)! でも同じ\n・余事象は確率・場合の数どちらでも超重要テクニック",
    timeLimitSec: 90
  });
})();

// ============================================================
// カテゴリ11: 四則逆算（玉手箱形式）
// ============================================================
// 玉手箱の計数「四則逆算」は □ に入る数を求める形式。
// 9分50問＝1問あたり約10秒で、正確さより処理速度を問う。
//
// 誤答は必ず「よくある計算間違いの結果」にする。
// 近い値をランダムに散らすだけだと消去法で当たってしまい、
// 速度を測るテストとして成立しないため。
(function() {

  // □ × a = b × c
  QUESTION_TEMPLATES.push({
    id: "shisoku_mul_01",
    // 解説で使う右辺の値。以前は generator.js の computeDerivedVars に
    // categoryId === 11 でまとめて書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      return { rhs: v.b * v.c };
    },
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    difficulty: 1,
    templateText: "□ × {{a}} = {{b}} × {{c}}",
    variables: {
      a: { type: "choice", options: [2, 3, 4, 5, 6, 8] },
      b: { type: "int", min: 4, max: 24, step: 2 },
      c: { type: "choice", options: [3, 4, 5, 6, 8, 9, 12] }
    },
    answerType: "choice",
    validate: function(v) { return (v.b * v.c) % v.a === 0 && (v.b * v.c) / v.a !== v.a; },
    answerFormula: function(v) { return v.b * v.c / v.a; },
    distractors: function(v, ans) {
      return [v.b * v.c, ans * 2, ans + v.a * 2, Math.round(ans / 2), Math.round(ans / v.a), Math.abs(ans - v.a * 2)];
    },
    unit: "",
    explanationTemplate: "右辺を先に計算してから、左辺の係数で割ります。\n\n右辺 = {{b}} × {{c}} = {{rhs}}\n□ = {{rhs}} ÷ {{a}} = {{answer}}",
    timeLimitSec: 20
  });

  // □ ÷ a = b
  QUESTION_TEMPLATES.push({
    id: "shisoku_div_01",
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    difficulty: 1,
    templateText: "□ ÷ {{a}} = {{b}}",
    variables: {
      a: { type: "int", min: 3, max: 15, step: 1 },
      b: { type: "int", min: 4, max: 40, step: 2 }
    },
    answerType: "choice",
    validate: function(v) { return v.a !== v.b; },
    answerFormula: function(v) { return v.a * v.b; },
    distractors: function(v, ans) {
      return [Math.round(v.b / v.a), v.b, Math.round(ans / 2), ans * v.a, ans + v.b, ans * 2];
    },
    unit: "",
    explanationTemplate: "割り算の逆は掛け算です。\n\n□ = {{b}} × {{a}} = {{answer}}",
    timeLimitSec: 15
  });

  // a × □ = b + c
  QUESTION_TEMPLATES.push({
    id: "shisoku_add_01",
    // 解説で使う右辺の値。以前は generator.js の computeDerivedVars に
    // categoryId === 11 でまとめて書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      return { rhs: v.b + v.c };
    },
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    difficulty: 1,
    templateText: "{{a}} × □ = {{b}} + {{c}}",
    variables: {
      a: { type: "choice", options: [3, 4, 5, 6, 7, 8, 9] },
      b: { type: "int", min: 10, max: 90, step: 2 },
      c: { type: "int", min: 10, max: 90, step: 2 }
    },
    answerType: "choice",
    validate: function(v) { return (v.b + v.c) % v.a === 0; },
    answerFormula: function(v) { return (v.b + v.c) / v.a; },
    distractors: function(v, ans) {
      return [v.b + v.c, (v.b + v.c) * v.a, ans + v.a, Math.abs(Math.round((v.b - v.c) / v.a)), Math.round(ans / 2), ans * 2];
    },
    unit: "",
    explanationTemplate: "右辺の和を求めてから割ります。\n\n右辺 = {{b}} + {{c}} = {{rhs}}\n□ = {{rhs}} ÷ {{a}} = {{answer}}",
    timeLimitSec: 20
  });

  // □ - a = b × c
  QUESTION_TEMPLATES.push({
    id: "shisoku_sub_01",
    // 解説で使う右辺の値。以前は generator.js の computeDerivedVars に
    // categoryId === 11 でまとめて書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      return { rhs: v.b * v.c };
    },
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    difficulty: 2,
    templateText: "□ − {{a}} = {{b}} × {{c}}",
    variables: {
      a: { type: "int", min: 10, max: 80, step: 5 },
      b: { type: "choice", options: [3, 4, 6, 7, 8, 9] },
      c: { type: "choice", options: [4, 5, 6, 7, 8, 12] }
    },
    answerType: "choice",
    validate: function(v) { return v.b !== v.c; },
    answerFormula: function(v) { return v.b * v.c + v.a; },
    distractors: function(v, ans) {
      return [v.b * v.c - v.a, v.b * v.c, Math.abs(v.b * v.c - v.a * 2), ans + v.a, ans * 2, ans + v.b * v.c];
    },
    unit: "",
    explanationTemplate: "右辺を計算し、引かれていた数を足し戻します。\n\n右辺 = {{b}} × {{c}} = {{rhs}}\n□ = {{rhs}} + {{a}} = {{answer}}",
    timeLimitSec: 20
  });

  // □ ÷ a = b ÷ c
  QUESTION_TEMPLATES.push({
    id: "shisoku_ratio_01",
    // 解説で使う右辺の値。以前は generator.js の computeDerivedVars に
    // categoryId === 11 でまとめて書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      return { rhs: v.b / v.c };
    },
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    difficulty: 2,
    templateText: "□ ÷ {{a}} = {{b}} ÷ {{c}}",
    variables: {
      a: { type: "choice", options: [4, 6, 8, 9, 12, 15] },
      b: { type: "int", min: 12, max: 96, step: 4 },
      c: { type: "choice", options: [3, 4, 6, 8, 12] }
    },
    answerType: "choice",
    validate: function(v) { return v.b % v.c === 0 && (v.b / v.c) * v.a !== v.b; },
    answerFormula: function(v) { return v.b / v.c * v.a; },
    distractors: function(v, ans) {
      return [Math.round(v.b / v.c), Math.round(ans / v.a), Math.round(ans / 2), ans * 2, v.b * v.c, ans + v.a];
    },
    unit: "",
    explanationTemplate: "右辺の商を求め、左辺の除数を掛け戻します。\n\n右辺 = {{b}} ÷ {{c}} = {{rhs}}\n□ = {{rhs}} × {{a}} = {{answer}}",
    timeLimitSec: 25
  });

  // a% × □ = b
  QUESTION_TEMPLATES.push({
    id: "shisoku_percent_01",
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    difficulty: 2,
    templateText: "□ の {{a}}% = {{b}}",
    variables: {
      a: { type: "choice", options: [5, 10, 20, 25, 40, 50, 75] },
      b: { type: "int", min: 6, max: 90, step: 3 }
    },
    answerType: "choice",
    // {{a}}% を小数で書くと 5% は 0.05。"0." + a と機械的に繋ぐと
    // 1桁のパーセントで 0.5 になり、解説だけ10倍ずれる（実際に出ていた）。
    resolve: function(v) { v.aDecimal = v.a / 100; },
    validate: function(v) { return (v.b * 100) % v.a === 0; },
    answerFormula: function(v) { return v.b * 100 / v.a; },
    distractors: function(v, ans) {
      return [Math.round(v.b * v.a / 100), v.b, Math.round(ans / 2), v.b * v.a, ans * 2, ans + v.b];
    },
    unit: "",
    explanationTemplate: "「□の{{a}}%が{{b}}」なので、{{b}} を {{a}}% で割ります。\n\n□ = {{b}} ÷ {{aDecimal}} = {{b}} × 100 ÷ {{a}} = {{answer}}",
    timeLimitSec: 25
  });

  // □ × a/b = c
  QUESTION_TEMPLATES.push({
    id: "shisoku_frac_01",
    formats: ["webtesting", "testcenter"],
    category: "四則逆算",
    categoryId: 11,
    // 逆数を掛け戻す1手だけで、割合・比の逆算（difficulty 2）と手数が同じ。
    // 3にすると、複数の条件を組み合わせる問題と同じ重みで表示される。
    difficulty: 2,
    templateText: "□ × {{num}}/{{den}} = {{c}}",
    variables: {
      num: { type: "choice", options: [2, 3, 4, 5] },
      den: { type: "choice", options: [3, 4, 5, 6, 7, 8, 9] },
      c: { type: "int", min: 8, max: 80, step: 4 }
    },
    answerType: "choice",
    validate: function(v) {
      // 分数は約分した形でしか出さない。「4/6」「3/9」は
      // 四則逆算で問う形として誤っている（実測41.6%が未約分だった）。
      var gcd = function(x, y) { while (y) { var t = x % y; x = y; y = t; } return x; };
      if (gcd(v.num, v.den) !== 1) return false;
      return v.num < v.den && (v.c * v.den) % v.num === 0;
    },
    answerFormula: function(v) { return v.c * v.den / v.num; },
    distractors: function(v, ans) {
      return [Math.round(v.c * v.num / v.den), v.c, Math.round(ans / 2), ans * 2, v.c * v.num, ans + v.c];
    },
    unit: "",
    explanationTemplate: "分数を掛けた結果なので、逆数を掛け戻します。\n\n□ = {{c}} × {{den}}/{{num}} = {{answer}}",
    timeLimitSec: 30
  });

})();

// ============================================================
// 二語の関係 — 語ペア辞書
// ============================================================
// 設計上の絶対条件:
//   1ペアは1関係にしか属さない。曖昧なペアは採用しない。
//   これが「正解がちょうど1つ」を機械的に保証する唯一の担保。
//
//   例: 「自動車 : タイヤ」は "部分"（タイヤは自動車の構成要素）。
//       「果物 : りんご」は "包含"（りんごは果物の一種）。
//       この2つを取り違えると、誤答が正解になって問題が壊れる。
//
// 出題の作り方:
//   ある関係Rから例示ペアを1つ、正解ペアをもう1つ選ぶ。
//   誤答は R 以外の関係から選ぶ。→ 正解は構造的に1つだけになる。
//
// 多様性: 各関係 n ペアなら n×(n-1) 通り。6関係×22ペアで 2,772 通り。
//   ペアを足すと二乗で増えるので、辞書を育てることがそのまま商品価値になる。
//
// 意図的に採用しなかった関係:
//   同義 … 「手段:方法」のような近義語は境界が主観的で、
//          誤答に別の近義語を置くと正解が2つになりうる。
//
// ⚠️ 語を足すときは test/generator.spec.js の「語ペア辞書の不変条件」を必ず通すこと。
//    同じペアが2つの関係に現れた時点でテストが落ちる。
// ============================================================

var WORD_PAIRS = {

  // AはBの一種（is-a）。上位語 : 下位語
  // ⚠️「部分」と混同しないこと。りんごは果物の"一種"であって"部品"ではない。
  "包含": [
    ["果物", "りんご"], ["楽器", "トランペット"], ["昆虫", "トンボ"],
    ["鳥類", "ペンギン"], ["家具", "たんす"], ["文具", "消しゴム"],
    ["調味料", "醤油"], ["乗り物", "電車"], ["花", "ひまわり"],
    ["魚", "マグロ"], ["球技", "バレーボール"], ["天体", "惑星"],
    ["飲料", "緑茶"], ["穀物", "大麦"], ["哺乳類", "クジラ"],
    ["建物", "図書館"], ["衣類", "セーター"], ["工具", "ドライバー"],
    ["野菜", "キャベツ"], ["書物", "辞書"], ["犬", "柴犬"],
    ["爬虫類", "ヤモリ"]
  ],

  // AはBを構成要素として持つ（part-of）。全体 : 部分
  // ⚠️「包含」と混同しないこと。タイヤは自動車の"部品"であって"一種"ではない。
  "部分": [
    ["自動車", "タイヤ"], ["時計", "文字盤"], ["本", "表紙"],
    ["樹木", "幹"], ["靴", "靴底"], ["眼鏡", "レンズ"],
    ["階段", "踏み板"], ["ギター", "弦"], ["椅子", "脚"],
    ["手", "指"], ["飛行機", "主翼"], ["家", "屋根"],
    ["自転車", "ペダル"], ["カメラ", "シャッター"], ["船", "甲板"],
    ["ドア", "蝶番"], ["山", "山頂"], ["パソコン", "画面"],
    ["顔", "眉"], ["鉛筆", "芯"], ["扇子", "要"],
    ["城", "天守"]
  ],

  // 道具 : その道具で行うこと
  // ⚠️ 第一語が道具・器具に限られる。行為者は「行為の対象」側に置く。
  "用途": [
    ["はさみ", "切る"], ["定規", "測る"], ["石けん", "洗う"],
    ["ほうき", "掃く"], ["望遠鏡", "観察する"], ["包丁", "刻む"],
    ["のこぎり", "挽く"], ["釣り竿", "釣る"], ["ストーブ", "暖める"],
    ["電卓", "計算する"], ["冷蔵庫", "冷やす"], ["アイロン", "伸ばす"],
    ["顕微鏡", "拡大する"], ["筆", "描く"], ["鏡", "映す"],
    ["ろうそく", "照らす"], ["針", "縫う"], ["のり", "貼る"],
    ["やすり", "削る"], ["天秤", "量る"], ["じょうろ", "撒く"],
    ["斧", "割る"]
  ],

  // 意味が正反対の対
  // ⚠️ 因果（原因:結果）や時系列（出発:到着）は対義ではないので入れない。
  "対義": [
    ["需要", "供給"], ["収入", "支出"], ["拡大", "縮小"],
    ["楽観", "悲観"], ["義務", "権利"], ["単純", "複雑"],
    ["保守", "革新"], ["客観", "主観"], ["具体", "抽象"],
    ["積極", "消極"], ["上昇", "下降"], ["増加", "減少"],
    ["温暖", "寒冷"], ["豊作", "凶作"], ["集中", "分散"],
    ["建設", "破壊"], ["開放", "閉鎖"], ["生産", "消費"],
    ["前進", "後退"], ["歓喜", "悲哀"], ["軽視", "重視"],
    ["理想", "現実"]
  ],

  // 製品 : その原料
  // ⚠️ 同じ原料を持つ製品を複数入れない（選択肢に並ぶと紛らわしい）。
  //    大豆→豆腐のみ採用（味噌・醤油は不採用）。牛乳→チーズのみ（バターは不採用）。
  "材料": [
    ["パン", "小麦"], ["豆腐", "大豆"], ["ワイン", "ぶどう"],
    ["チーズ", "牛乳"], ["紙", "パルプ"], ["ガラス", "ケイ砂"],
    ["日本酒", "米"], ["砂糖", "サトウキビ"], ["陶器", "粘土"],
    ["鉄", "鉄鉱石"], ["蜂蜜", "花の蜜"], ["綿布", "綿花"],
    ["絹", "繭"], ["ビール", "麦芽"], ["木炭", "木材"],
    ["セメント", "石灰石"], ["アルミニウム", "ボーキサイト"], ["畳", "い草"],
    ["和紙", "こうぞ"], ["こんにゃく", "こんにゃく芋"], ["ゴム", "樹液"],
    ["漆器", "漆"]
  ],

  // 行為者 : その行為が向かう対象
  // ⚠️「客」のように複数の職業に共通する語は使わない（関係が特定できなくなる）。
  "行為の対象": [
    ["医師", "患者"], ["教師", "生徒"], ["弁護士", "依頼人"],
    ["農家", "作物"], ["漁師", "魚群"], ["指揮者", "楽団"],
    ["審判", "試合"], ["大工", "家屋"], ["調律師", "ピアノ"],
    ["翻訳者", "原文"], ["獣医", "動物"], ["保育士", "幼児"],
    ["学芸員", "展示品"], ["警察官", "容疑者"], ["消防士", "火災"],
    ["編集者", "原稿"], ["司書", "蔵書"], ["庭師", "庭木"],
    ["会計士", "帳簿"], ["美容師", "髪"], ["鑑定士", "骨董品"],
    ["写真家", "被写体"]
  ]
};

// 関係ごとの説明。解説で「なぜその関係と言えるのか」を短い文にして示す。
// tell() は語順に依存するので、辞書の [前の語, 後の語] の向きを崩さないこと。
var WORD_RELATIONS = [
  {
    key: "包含", desc: "後の語が前の語の一種である",
    tell: function (a, b) { return b + "は" + a + "の一種"; }
  },
  {
    key: "部分", desc: "後の語が前の語の一部分である",
    tell: function (a, b) { return b + "は" + a + "の一部"; }
  },
  {
    key: "用途", desc: "前の語が、後の語のために使う道具である",
    tell: function (a, b) { return a + "は" + b + "ための道具"; }
  },
  {
    key: "対義", desc: "二つの語が反対の意味である",
    tell: function (a, b) { return a + "と" + b + "は反対の意味"; }
  },
  {
    key: "材料", desc: "後の語が前の語の原料である",
    tell: function (a, b) { return b + "は" + a + "の原料"; }
  },
  {
    key: "行為の対象", desc: "前の語が働きかける対象が後の語である",
    tell: function (a, b) { return a + "が働きかける対象が" + b; }
  }
];

/** ペアを「果物 : りんご」の表示形にする。 */
function wordPairText(p) { return p[0] + " : " + p[1]; }

/** 解説用の1行。「・城 : 天守 … 部分（天守は城の一部）」 */
function wordPairAnalysis(rel, p) {
  return "・" + wordPairText(p) + " … " + rel.key + "（" + rel.tell(p[0], p[1]) + "）";
}

/**
 * 1問に登場する語がすべて異なるかを確かめる。
 *
 * 辞書は「1ペアは1関係だけ」を守っているので正解の一意性は壊れないが、
 * 「職業 : 教師」と「教師 : 生徒」が同じ問題に並ぶと読み手が混乱する。
 * 同じ語を含むペアを同居させないことで、辞書に手を入れずに防ぐ。
 */
function wordPairsAllDistinct(pairs) {
  var seen = {};
  for (var i = 0; i < pairs.length; i++) {
    for (var j = 0; j < pairs[i].length; j++) {
      var w = pairs[i][j];
      if (seen[w]) return false;
      seen[w] = true;
    }
  }
  return true;
}

/** 関係 key から WORD_RELATIONS の要素を引く。 */
function wordRelationOf(key) {
  for (var i = 0; i < WORD_RELATIONS.length; i++) {
    if (WORD_RELATIONS[i].key === key) return WORD_RELATIONS[i];
  }
  return null;
}

/**
 * 「同じ関係の組み合わせを選べ」の resolve。
 *
 * 正解は例示と同じ関係、誤答は3つとも別々の関係から取る。
 * 辞書の不変条件（1ペア=1関係）があるので、誤答が例示の関係を満たすことはない。
 * ＝正解は構造的にちょうど1つになる。
 */
function resolveWordRelation(v) {
  var rel = WORD_RELATIONS[v.rel % WORD_RELATIONS.length];
  var pairs = WORD_PAIRS[rel.key];
  var others = WORD_RELATIONS.filter(function (r) { return r.key !== rel.key; });

  for (var attempt = 0; attempt < 40; attempt++) {
    var exIdx = v.ex % pairs.length;
    // 正解は例示と必ず別のペアにする
    var ansIdx = (exIdx + 1 + (v.ans % (pairs.length - 1))) % pairs.length;
    var example = pairs[exIdx];
    var answer = pairs[ansIdx];

    var pool = others.slice();
    shuffleArray(pool);
    var wrongs = [];
    for (var i = 0; i < 3; i++) {
      var wr = pool[i];
      var wp = WORD_PAIRS[wr.key][Math.floor(Math.random() * WORD_PAIRS[wr.key].length)];
      wrongs.push({ rel: wr, pair: wp });
    }

    var all = [example, answer].concat(wrongs.map(function (w) { return w.pair; }));
    if (!wordPairsAllDistinct(all)) continue;

    var opts = [{ rel: rel, pair: answer, ok: true }].concat(
      wrongs.map(function (w) { return { rel: w.rel, pair: w.pair, ok: false }; }));
    shuffleArray(opts);

    var texts = opts.map(function (o) { return wordPairText(o.pair); });
    if (new Set(texts).size !== texts.length) continue;

    v._ok = true;
    v._choices = texts;
    v._correctIndex = opts.findIndex(function (o) { return o.ok; });
    v.example = wordPairText(example);
    v.relDesc = rel.desc;
    v.exTell = rel.tell(example[0], example[1]);
    v.answerPair = wordPairText(answer);
    v.analysis = opts.map(function (o) { return wordPairAnalysis(o.rel, o.pair); }).join("\n");
    return;
  }
  v._ok = false;
}

/**
 * 「関係が他と異なるものを選べ」の resolve。
 * 同じ関係から3ペア、別の関係から1ペア。異なるものは構造的に1つだけ。
 */
function resolveWordOddOne(v) {
  var rel = WORD_RELATIONS[v.rel % WORD_RELATIONS.length];
  var others = WORD_RELATIONS.filter(function (r) { return r.key !== rel.key; });
  var odd = others[v.odd % others.length];

  for (var attempt = 0; attempt < 40; attempt++) {
    var same = WORD_PAIRS[rel.key].slice();
    shuffleArray(same);
    same = same.slice(0, 3);
    var oddPool = WORD_PAIRS[odd.key];
    var oddPair = oddPool[Math.floor(Math.random() * oddPool.length)];

    if (!wordPairsAllDistinct(same.concat([oddPair]))) continue;

    var opts = same.map(function (p) { return { rel: rel, pair: p, ok: false }; });
    opts.push({ rel: odd, pair: oddPair, ok: true });
    shuffleArray(opts);

    var texts = opts.map(function (o) { return wordPairText(o.pair); });
    if (new Set(texts).size !== texts.length) continue;

    v._ok = true;
    v._choices = texts;
    v._correctIndex = opts.findIndex(function (o) { return o.ok; });
    v.relKey = rel.key;
    v.relDesc = rel.desc;
    v.oddKey = odd.key;
    v.oddDesc = odd.desc;
    v.oddPair = wordPairText(oddPair);
    v.analysis = opts.map(function (o) { return wordPairAnalysis(o.rel, o.pair); }).join("\n");
    return;
  }
  v._ok = false;
}

// ============================================================
// カテゴリ12: 語句の関係（言語）
// ============================================================
(function() {

  QUESTION_TEMPLATES.push({
    id: "gengo_relation_01",
    // 二語の関係が出題されるのはテストセンターとペーパーテスト。
    // WEBテスティングには出題されない（/language/ の説明もそう書いてある）。
    // ペーパーテストに相当する format 値は用意しない。今の2値で表せない区分を
    // 増やしても、参照側が無いうちは複雑さが増えるだけなので。
    formats: ["testcenter"],
    category: "語句の関係",
    categoryId: 12,
    difficulty: 1,
    templateText: "最初に示した二語の関係を考え、同じ関係になっている組み合わせを選べ。\n\n{{example}}",
    variables: {
      rel: { type: "int", min: 0, max: 5, step: 1 },
      ex:  { type: "int", min: 0, max: 21, step: 1 },
      ans: { type: "int", min: 0, max: 20, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveWordRelation(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._correctIndex; },
    buildChoices: function(v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "示された「{{example}}」は、{{relDesc}}という関係です。\n（{{exTell}}）\n\n選択肢の関係を1つずつ言葉にして確かめます。\n{{analysis}}\n\n同じ関係になっているのは「{{answerPair}}」です。\n\n【ポイント】\n・二語を「BはAの一種」のような短い文にしてから比べる\n・「一種」と「一部」は取り違えやすい。りんごは果物の一種、タイヤは自動車の一部\n・語の意味が近いかどうかではなく、二語のつながり方をそろえる",
    timeLimitSec: 60
  });

  QUESTION_TEMPLATES.push({
    id: "gengo_relation_02",
    formats: ["testcenter"],
    category: "語句の関係",
    categoryId: 12,
    difficulty: 2,
    templateText: "次の4つのうち、二語の関係が他の3つと異なるものはどれか。",
    variables: {
      rel: { type: "int", min: 0, max: 5, step: 1 },
      odd: { type: "int", min: 0, max: 4, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveWordOddOne(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._correctIndex; },
    buildChoices: function(v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "それぞれの二語の関係を言葉にして確かめます。\n{{analysis}}\n\n3つは「{{relKey}}」（{{relDesc}}）の関係ですが、\n「{{oddPair}}」だけは「{{oddKey}}」（{{oddDesc}}）の関係です。\n\n【ポイント】\n・4つすべてを短い文にしてから比べる。1つだけ文の形が変わる\n・多数派がどの関係かを先に決めると、外れが浮かび上がる",
    timeLimitSec: 60
  });

})();

// カテゴリ13: 規則性・方角
// ============================================================
// ⚠️ この2本は「SPIの推論」には出ない形式です。
//
// SPI推論の頻出パターンは 順序 / 位置 / 対戦 / 正誤（命題）/ 割合 /
// 平均 / 整数 / 内訳・集合 で、数列の規則性と方角・距離は含まれません。
// 2026-08-27の棚卸しで判明し、推論（categoryId 1）から切り出しました。
//
// ただし削除はしません。どちらも適性検査の問題としては妥当で、
// 玉手箱・TG-WEB・SCOA の系統で実際に出題されます。
// このサイトはSPI専用ではなく「適性検査」無限ドリルなので、
// 分類を正しくしたうえで残すのが正解です。
//
// 利用者が対策の優先順位を判断できるよう、出題分野の選択欄
// （index.html）にも「SPIの推論には出ない」旨を明記してあります。
// ============================================================

// ------------------------------------------------------------
// 数列の規則性の言い回し
// ------------------------------------------------------------
var SEQ_INTROS = [
  "ある規則にしたがって数が並んでいる。",
  "次の数の並びは、ある規則にしたがっている。",
  "ある法則で数字が並んでいる。",
  "以下の数列は、一定の規則で作られている。"
];
var SEQ_ASKS = [
  "?に入る数はどれか。",
  "?に当てはまる数はどれか。",
  "?の位置に入る数として正しいものはどれか。"
];

// ------------------------------------------------------------
// 方角と直線距離の素材
// ------------------------------------------------------------
// 2辺が直角をなす向きの組だけを置く。斜めの向きを混ぜると三平方が使えない。
var DIRECTION_PAIRS = [
  ["東", "北"], ["北", "西"], ["西", "南"], ["南", "東"],
  ["北", "東"], ["東", "南"], ["南", "西"], ["西", "北"]
];
// ピタゴラス数。答えが必ず整数になるので電卓なしでも解ける。
var DIRECTION_TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29]];

(function() {

  // 規則性: 数列
  // 「答えが2通りに読める数列」が最大の事故要因なので、示した6項に当てはまる
  // 規則の族を総当たりし、予測がちょうど1つのときだけ採用する（resolveSequencePuzzle）。
  QUESTION_TEMPLATES.push({
    id: "suiron_code_01",
    formats: ["webtesting", "testcenter"],
    category: "規則性・方角",
    categoryId: 13,
    difficulty: 3,
    templateText: "{{intro}}\n\n{{seq}}, ?\n\n{{ask}}",
    variables: {
      kind:    { type: "choice", options: [0, 1, 2, 3, 4] },
      intro_i: { type: "int", min: 0, max: 3, step: 1 },
      ask_i:   { type: "int", min: 0, max: 2, step: 1 }
    },
    answerType: "choice",
    resolve: function(v) { resolveSequencePuzzle(v); },
    validate: function(v) { return v._ok === true; },
    answerFormula: function(v) { return v._answer; },
    distractors: function(v) { return v._wrongs.slice(); },
    unit: "",
    explanationTemplate: "{{explainBody}}\n\n【ポイント】\n・まず隣り合う数の差を取る\n・差が一定なら等差、差そのものが等差なら二段構えの規則\n・差ではなく比が一定なら等比\n・前の2つの数の和になっていないかも確かめる",
    timeLimitSec: 120
  });

  // 方角: 直角に2辺進んだときの直線距離（三平方の定理）
  QUESTION_TEMPLATES.push({
    id: "suiron_direction_01",
    // 解説で使う派生変数。以前は generator.js の computeDerivedVars に
    // template.id で分岐して書かれていた（2026-09-06に移設）。
    derive: function(v, answer) {
      var d = {};
      return {
        sqA: v.a * v.a,
        sqB: v.b * v.b,
        sqC: v.a * v.a + v.b * v.b,
        wrongSum: v.a + v.b,
        answer: answer
      };
      return d;
    },
    formats: ["webtesting", "testcenter"],
    category: "規則性・方角",
    categoryId: 13,
    difficulty: 1,
    templateText: "{{person}}は自宅から{{dir1}}へ{{a}}m歩き、次に{{dir2}}へ{{b}}m歩いた。自宅からの直線距離は何mか。",
    variables: {
      person: { type: "choice", options: ["太郎", "花子", "Aさん", "Bさん", "健太", "美咲"] },
      pair:   { type: "choice", options: [0, 1, 2, 3, 4, 5, 6, 7] },
      triple: { type: "choice", options: [0, 1, 2, 3, 4] },
      scale:  { type: "choice", options: [10, 20, 50, 100] }
    },
    answerType: "choice",
    unit: "m",
    // 向きと辺の長さはここで確定させる。問題文の展開より前に決まっている必要がある
    // （以前は generator.js の resolveCustomVariables が持っていた）。
    resolve: function(v) {
      var d = DIRECTION_PAIRS[v.pair % DIRECTION_PAIRS.length];
      var t = DIRECTION_TRIPLES[v.triple % DIRECTION_TRIPLES.length];
      v.dir1 = d[0];
      v.dir2 = d[1];
      v.a = t[0] * v.scale;
      v.b = t[1] * v.scale;
    },
    answerFormula: function(v) {
      return Math.sqrt(v.a * v.a + v.b * v.b);
    },
    distractors: function(v, ans) {
      // 「足しただけ」「引いただけ」が最も多い誤り。斜辺より必ず大きい/小さいので
      // 大小の両側がそろう。
      return [v.a + v.b, Math.abs(v.b - v.a), v.a, v.b, ans * 2, Math.round(ans / 2)];
    },
    explanationTemplate: "{{dir1}}へ{{a}}m、{{dir2}}へ{{b}}m進むと、進んだ2辺が直角をなします。\n\n三平方の定理:\n距離 = √({{a}}² + {{b}}²) = √({{sqA}} + {{sqB}}) = √{{sqC}} = {{answer}}m\n\n【ポイント】\n・2辺を足すのは誤り（{{a}} + {{b}} = {{wrongSum}}m にはならない）\n・直角三角形の3辺は 3:4:5 や 5:12:13 の比になることが多い",
    timeLimitSec: 90
  });

})();

// カテゴリ14: 整数の性質（約数・倍数・剰余・N進法）
// ============================================================
// 公務員試験（数的推理）の頻出分野。SPIには出ないので koumuin プロファイルだけで使う。
//
// ⚠️ なぜ足したか（2026-09-06）
// 公務員プロファイルは難易度[2,3]を宣言しているのに、難易度3のテンプレが
// 全89本中18本しかなく、実測で**難易度3が全体の5%**しか出ていなかった。
// 「SPIより難しい」と宣言しただけで、中身は難易度2のままだった。
// test/profile.spec.js がこれを実データから指摘し続けていた。
//
// ⚠️ 生成上の注意
// 整数問題は「答えが整数になる」だけでなく「答えが一意に定まる」ことが要る。
// 剰余（中国剰余定理型）は解が周期的に無限にあるので、範囲を必ず区切る。
(function() {

  // 覆面算・魔方陣は図が要るので入れない（描画基盤が無い）。
  // ここは数値だけで完結する型に絞る。

  // --- 最大公約数・最小公倍数 ---
  // 場面。gcd/lcm を「何の話か」に落とす。数字だけだと公務員の出題文と離れる。
  var GCDLCM_SCENES = [
    { text: function (a, b) { return "縦" + a + "cm、横" + b + "cmの長方形の紙を、余りが出ないように同じ大きさの正方形に切り分ける。正方形の1辺を最大何cmにできるか。"; }, kind: "gcd", unit: "cm" },
    { text: function (a, b) { return "赤いランプは" + a + "秒ごと、青いランプは" + b + "秒ごとに点灯する。同時に点灯した後、次に同時に点灯するのは何秒後か。"; }, kind: "lcm", unit: "秒後" },
    { text: function (a, b) { return "鉛筆" + a + "本とノート" + b + "冊を、余りが出ないように何人かに同じ数ずつ配る。最大何人に配れるか。"; }, kind: "gcd", unit: "人" },
    { text: function (a, b) { return "A駅からは" + a + "分ごと、B駅からは" + b + "分ごとにバスが出る。同時に出発した後、次に同時に出発するのは何分後か。"; }, kind: "lcm", unit: "分後" }
  ];

  GCDLCM_SCENES.forEach(function (sc, i) {
    QUESTION_TEMPLATES.push({
      id: "seisu_gcdlcm_0" + (i + 1),
      formats: ["webtesting"],
      category: "整数の性質",
      categoryId: 14,
      difficulty: 2,
      templateText: "{{q}}",
      variables: {
        a: { type: "int", min: 12, max: 96, step: 2 },
        b: { type: "int", min: 15, max: 90, step: 3 }
      },
      answerType: "number",
      resolve: function (v) {
        v.q = sc.text(v.a, v.b);
      },
      derive: function (v) {
        var d = {};
        d.g = gcd(v.a, v.b);
        d.l = v.a / d.g * v.b;
        // 素因数分解を解説に出す。公務員はここを問われる。
        d.factA = factorize(v.a);
        d.factB = factorize(v.b);
        d.kindLabel = sc.kind === "gcd" ? "最大公約数" : "最小公倍数";
        // ⚠️ {{unit}} はエンジンが展開しない（unit はテンプレの属性で変数ではない）。
        //    解説で単位を出したいので派生変数として渡す。
        d.unitLabel = sc.unit;
        // 「{{g}} × {{l}} = {{a}} × {{b}}」と書くと左右が同じ式になり、
        // 解説の検算が「同語反復」として弾く。実際の積を出す。
        d.product = v.a * v.b;
        return d;
      },
      answerFormula: function (v) {
        var g = gcd(v.a, v.b);
        return sc.kind === "gcd" ? g : (v.a / g * v.b);
      },
      unit: sc.unit,
      explanationTemplate: "【考え方】\n「余りが出ないように分ける」→ 最大公約数。\n「次に同時になる」→ 最小公倍数。\nどちらを聞かれているかを、問題文の言葉で見分けます。\n\n【解法】\n① 素因数分解する\n  {{a}} = {{factA}}\n  {{b}} = {{factB}}\n\n② 最大公約数（共通する素因数の積）: {{g}}\n  最小公倍数（{{a}} ÷ 最大公約数 × {{b}}）: {{l}}\n\n③ この問題が聞いているのは{{kindLabel}}なので {{answer}}{{unitLabel}}\n\n【ポイント】\n・最大公約数 × 最小公倍数 = 2数の積（{{g}} × {{l}} = {{product}}）\n・「分ける・配る・切る」→ 最大公約数\n・「同時になる・そろう」→ 最小公倍数",
      timeLimitSec: 120,
      validate: function (v) {
        var g = gcd(v.a, v.b);
        // 公約数が1だと「最大1cm」のような、考える余地のない問題になる。
        if (g === 1) return false;
        // 最小公倍数が大きすぎると計算が作業になる。
        if (v.a / g * v.b > 3000) return false;
        return v.a !== v.b;
      }
    });
  });

  // --- 剰余（余りが同じになる数） ---
  // ⚠️ 解が周期的に無限にあるので、必ず範囲で区切って一意にする。
  QUESTION_TEMPLATES.push({
    id: "seisu_remainder_01",
    formats: ["webtesting"],
    category: "整数の性質",
    categoryId: 14,
    difficulty: 3,
    templateText: "{{d1}}で割ると{{r1}}余り、{{d2}}で割ると{{r2}}余る整数のうち、{{lo}}以上{{hi}}以下のものはいくつあるか。",
    variables: {
      d1: { type: "int", min: 4, max: 9, step: 1 },
      d2: { type: "int", min: 5, max: 11, step: 1 },
      r1: { type: "int", min: 1, max: 3, step: 1 },
      r2: { type: "int", min: 1, max: 4, step: 1 },
      lo: { type: "int", min: 100, max: 300, step: 100 }
    },
    answerType: "number",
    resolve: function (v) {
      v.hi = v.lo + 599;
      v.lcm = v.d1 / gcd(v.d1, v.d2) * v.d2;
    },
    derive: function (v) {
      var d = {};
      // 条件を満たす最小の非負整数を総当たりで探す。
      // ⚠️ 総当たりにするのは、中国剰余定理の実装を間違えても
      //    答えだけは正しくなる形にしたいから。周期は lcm。
      var first = -1;
      for (var n = 0; n < v.lcm; n++) {
        if (n % v.d1 === v.r1 && n % v.d2 === v.r2) { first = n; break; }
      }
      d.base = first;
      d.lcmv = v.lcm;
      var list = [];
      for (var m = first; m <= v.hi && list.length < 8; m += v.lcm) {
        if (m >= v.lo) list.push(m);
      }
      d.examples = list.slice(0, 4).join("、") + (list.length > 4 ? "、…" : "");
      return d;
    },
    answerFormula: function (v) {
      var first = -1;
      for (var n = 0; n < v.lcm; n++) {
        if (n % v.d1 === v.r1 && n % v.d2 === v.r2) { first = n; break; }
      }
      if (first < 0) return null;
      var count = 0;
      for (var m = first; m <= v.hi; m += v.lcm) {
        if (m >= v.lo) count++;
      }
      return count;
    },
    unit: "個",
    explanationTemplate: "【考え方】\n2つの「割った余り」の条件を同時に満たす数は、\n**最小公倍数ごとに繰り返し現れます**。\n最初の1つを見つけ、そこから最小公倍数ずつ足していきます。\n\n【解法】\n① 条件を満たす最小の数を探す: {{base}}\n  （{{base}} ÷ {{d1}} = 余り{{r1}} / {{base}} ÷ {{d2}} = 余り{{r2}}）\n\n② 次に現れるのは {{d1}}と{{d2}}の最小公倍数 {{lcmv}} を足した数\n  条件を満たす数: {{examples}}\n\n③ {{lo}}以上{{hi}}以下に入るものを数えて {{answer}}個\n\n【ポイント】\n・余りの条件が2つ → 周期は2数の最小公倍数\n・「最小の1つ」さえ見つかれば、あとは等差数列\n・範囲の指定が無いと答えは無限にある。必ず範囲を確認する",
    timeLimitSec: 180,
    validate: function (v) {
      if (v.r1 >= v.d1 || v.r2 >= v.d2) return false;
      if (v.d1 === v.d2) return false;
      // ⚠️ 余りが同じだと「割り切れる数-差」で即答できてしまい、難易度3にならない。
      //    実測で29.7%がこの形だった（2026-09-06）。
      if (v.r1 === v.r2) return false;
      // 割る数の一方が他方の倍数だと、条件が実質1つに潰れる。
      if (v.d1 % v.d2 === 0 || v.d2 % v.d1 === 0) return false;
      var lcm = v.d1 / gcd(v.d1, v.d2) * v.d2;
      // 条件を満たす数が存在しない組み合わせを弾く（互いに素でないと解無しがある）
      var found = -1;
      for (var n = 0; n < lcm; n++) {
        if (n % v.d1 === v.r1 && n % v.d2 === v.r2) { found = n; break; }
      }
      if (found < 0) return false;
      // 答えが0個や1個だと「数える」問題にならない
      var hi = v.lo + 599, count = 0;
      for (var m = found; m <= hi; m += lcm) { if (m >= v.lo) count++; }
      return count >= 2;
    }
  });

  // --- N進法 ---
  QUESTION_TEMPLATES.push({
    id: "seisu_base_01",
    formats: ["webtesting"],
    category: "整数の性質",
    categoryId: 14,
    difficulty: 3,
    templateText: "{{base}}進法で表された数 {{repr}} を10進法で表すといくつか。",
    variables: {
      base: { type: "int", min: 3, max: 8, step: 1 },
      n: { type: "int", min: 40, max: 500, step: 1 }
    },
    answerType: "number",
    resolve: function (v) {
      v.repr = toBase(v.n, v.base);
    },
    derive: function (v) {
      var d = {};
      var digits = String(v.repr).split("");
      var terms = [];
      for (var i = 0; i < digits.length; i++) {
        var p = digits.length - 1 - i;
        terms.push(digits[i] + "×" + v.base + "^" + p);
      }
      d.expansion = terms.join(" + ");
      var vals = [];
      for (var j = 0; j < digits.length; j++) {
        var pw = Math.pow(v.base, digits.length - 1 - j);
        vals.push(String(Number(digits[j]) * pw));
      }
      d.values = vals.join(" + ");
      d.digitCount = digits.length;
      return d;
    },
    answerFormula: function (v) {
      return v.n;
    },
    unit: "",
    explanationTemplate: "【考え方】\nN進法は「各桁がNの累乗を表す」という約束です。\n10進法で1234が 1×10³ + 2×10² + 3×10¹ + 4×10⁰ なのと同じ理屈。\n\n【解法】\n① {{base}}進法の {{repr}} は{{digitCount}}桁。右から{{base}}⁰, {{base}}¹, {{base}}² … の位\n\n② 展開する:\n  {{expansion}}\n\n③ 計算する:\n  {{values}} = {{answer}}\n\n【ポイント】\n・N進法で使える数字は 0 〜 (N-1) まで。{{base}}進法に{{base}}は出てこない\n・逆（10進法→N進法）は、Nで割った余りを下から並べる\n・公務員試験では「何進法か」を推理させる問題も出る",
    timeLimitSec: 150,
    validate: function (v) {
      // 2桁だと簡単すぎ、5桁以上だと作業になる
      var len = String(toBase(v.n, v.base)).length;
      return len >= 3 && len <= 4;
    }
  });

  // --- 約数の個数 ---
  QUESTION_TEMPLATES.push({
    id: "seisu_divisors_01",
    formats: ["webtesting"],
    category: "整数の性質",
    categoryId: 14,
    difficulty: 3,
    templateText: "{{n}}の正の約数は全部でいくつあるか。",
    variables: {
      n: { type: "int", min: 60, max: 900, step: 2 }
    },
    answerType: "number",
    derive: function (v) {
      var d = {};
      d.fact = factorize(v.n);
      // 「(指数+1)の積」を式として見せる
      var f = primeFactors(v.n), parts = [];
      for (var i = 0; i < f.length; i++) parts.push("(" + f[i].exp + "+1)");
      d.formula = parts.join(" × ");
      var nums = [];
      for (var j = 0; j < f.length; j++) nums.push(String(f[j].exp + 1));
      d.numbers = nums.join(" × ");
      return d;
    },
    answerFormula: function (v) {
      var f = primeFactors(v.n), c = 1;
      for (var i = 0; i < f.length; i++) c *= (f[i].exp + 1);
      return c;
    },
    unit: "個",
    explanationTemplate: "【考え方】\n約数を1つずつ数えると時間が足りません。\n**素因数分解して「指数+1」を掛ける**のが定石です。\n\n【解法】\n① 素因数分解する:\n  {{n}} = {{fact}}\n\n② 約数の個数 = (各指数 + 1) の積\n  {{formula}} = {{numbers}} = {{answer}}個\n\n【ポイント】\n・なぜこの式か: 各素因数を「0個使う〜exp個使う」の(exp+1)通りから選ぶため\n・約数の総和も素因数分解から出せる\n・平方数は約数の個数が奇数になる（唯一の見分け方）",
    timeLimitSec: 150,
    validate: function (v) {
      var f = primeFactors(v.n);
      // 素数だと約数2個で問題にならない。素因数が多すぎても作業になる。
      if (f.length < 2) return false;
      var c = 1;
      for (var i = 0; i < f.length; i++) c *= (f[i].exp + 1);
      return c >= 6 && c <= 30;
    }
  });

})();

// --- 整数の性質で使う道具 ---
// ⚠️ _base.js ではなくここに置く。この分野でしか使わないので、
//    共有の場所に置くと「どこで使われているか」が追えなくなる。

/** 素因数分解を [{p, exp}, ...] で返す */
function primeFactors(n) {
  var out = [], m = n;
  for (var p = 2; p * p <= m; p++) {
    var e = 0;
    while (m % p === 0) { m /= p; e++; }
    if (e > 0) out.push({ p: p, exp: e });
  }
  if (m > 1) out.push({ p: m, exp: 1 });
  return out;
}

/** 素因数分解を "2^2 × 3 × 5" の形の文字列にする */
function factorize(n) {
  var f = primeFactors(n), parts = [];
  for (var i = 0; i < f.length; i++) {
    parts.push(f[i].exp === 1 ? String(f[i].p) : f[i].p + "^" + f[i].exp);
  }
  return parts.join(" × ");
}

/** 10進の n を base 進法の文字列にする。base は 2〜9 のみ（A以降を使わない） */
function toBase(n, base) {
  if (n === 0) return "0";
  var s = "";
  var m = n;
  while (m > 0) { s = String(m % base) + s; m = Math.floor(m / base); }
  return s;
}

// カテゴリ15: 操作と手順（年齢算・時計算・油分け算・ニセ金貨）
// ============================================================
// 公務員試験（判断推理）の頻出分野。SPIには出ないので koumuin プロファイルだけで使う。
//
// ⚠️ なぜこの4型か（2026-09-06）
// 候補は 油分け算・川渡り・天秤・年齢算・時計算 の5型だった。
// 川渡りは入れていない。古典（オオカミ・ヤギ・キャベツ等）は答えが固定で
// 「パラメータランダム生成」にならず、制約を乱数で振ると
// 「全員を渡せない」「最小回数の定義が曖昧」な盤面が簡単にできるため。
// 時計算も「重なる時刻」は答えが分数（60h/11分）になり数値入力と相性が
// 悪いので、答えが必ず整数になる「角度」だけにした。
//
// ⚠️ 生成上の注意
// ・年齢算は「答えの年数・年齢から逆算して問題文の数値を作る」。
//   先に答えを整数で決めるので、割り切れない組は原理的に出ない。
// ・油分け算の最少回数は BFS（幅優先探索）で全手順を調べて出す。
//   公式が存在しない型なので、探索以外の実装はどれも当て推量になる。
//   validate で最少回数 4〜10 回に絞る（3回以下は見た瞬間に解ける）。
(function() {

  // --- 年齢算: 何年後 ---
  QUESTION_TEMPLATES.push({
    id: "sousa_nenrei_01",
    formats: ["webtesting"],
    category: "操作と手順",
    categoryId: 15,
    difficulty: 2,
    templateText: "現在、父は{{f}}歳、子どもは{{c}}歳である。父の年齢が子どもの年齢のちょうど{{k}}倍になるのは何年後か。",
    variables: {
      c: { type: "int", min: 4, max: 15, step: 1 },
      k: { type: "int", min: 3, max: 4, step: 1 },
      x: { type: "int", min: 2, max: 18, step: 1 }
    },
    answerType: "number",
    resolve: function (v) {
      // 答え x を先に決めて父の年齢を逆算する。割り切れない組は出ない。
      v.f = v.k * (v.c + v.x) - v.x;
    },
    answerFormula: function (v) {
      return (v.f - v.k * v.c) / (v.k - 1);
    },
    derive: function (v, answer) {
      var d = {};
      d.kc = v.k * v.c;
      d.km1 = v.k - 1;
      d.diff = v.f - d.kc;
      d.fx = v.f + answer;
      d.cx = v.c + answer;
      d.gap = v.f - v.c;
      return d;
    },
    unit: "年後",
    explanationTemplate: "【考え方】\n求める年数をx年とおき、x年後の2人の年齢で等式を作ります。\n2人とも同じだけ年をとるので、**年齢の差は何年たっても変わらない**のが年齢算の軸です。\n\n【解法】\n① x年後、父は({{f}} + x)歳、子どもは({{c}} + x)歳\n\n② 「父が子どもの{{k}}倍」を式にして解く\n  {{f}} + x = {{k}} × ({{c}} + x)\n  {{f}} + x = {{k}}x + {{kc}}\n  {{km1}}x = {{f}} - {{kc}} = {{diff}}\n  x = {{diff}} ÷ {{km1}} = {{answer}}\n\n③ 検算: {{answer}}年後は父 {{f}} + {{answer}} = {{fx}}歳、子ども {{c}} + {{answer}} = {{cx}}歳\n  {{k}} × {{cx}} = {{fx}} となり、確かに{{k}}倍。\n\n【ポイント】\n・2人の年齢の差 {{gap}}歳は何年たっても不変\n・「{{k}}倍になる」とき、差は（そのときの子どもの年齢）の{{km1}}倍\n・倍率は年がたつほど小さくなる（差が一定のまま2人とも増えるため）",
    timeLimitSec: 120,
    validate: function (v) {
      var gap = v.f - v.c;
      // 親子の年齢差が不自然な組は出さない
      if (gap < 20 || gap > 45) return false;
      if (v.f > 60) return false;
      return true;
    }
  });

  // --- 年齢算: 何年前 ---
  QUESTION_TEMPLATES.push({
    id: "sousa_nenrei_02",
    formats: ["webtesting"],
    category: "操作と手順",
    categoryId: 15,
    difficulty: 2,
    templateText: "現在、母は{{f}}歳、子どもは{{c}}歳である。母の年齢が子どもの年齢のちょうど{{k}}倍だったのは何年前か。",
    variables: {
      c: { type: "int", min: 8, max: 20, step: 1 },
      k: { type: "int", min: 3, max: 4, step: 1 },
      x: { type: "int", min: 1, max: 12, step: 1 }
    },
    answerType: "number",
    resolve: function (v) {
      v.f = v.k * (v.c - v.x) + v.x;
    },
    answerFormula: function (v) {
      return (v.k * v.c - v.f) / (v.k - 1);
    },
    derive: function (v, answer) {
      var d = {};
      d.kc = v.k * v.c;
      d.km1 = v.k - 1;
      d.diff = d.kc - v.f;
      d.fmx = v.f - answer;
      d.cmx = v.c - answer;
      d.gap = v.f - v.c;
      return d;
    },
    unit: "年前",
    explanationTemplate: "【考え方】\n求める年数をx年とおき、x年前の2人の年齢で等式を作ります。\n「何年前」でも軸は同じ、**年齢の差は変わらない**こと。\n\n【解法】\n① x年前、母は({{f}} - x)歳、子どもは({{c}} - x)歳\n\n② 「母が子どもの{{k}}倍だった」を式にして解く\n  {{f}} - x = {{k}} × ({{c}} - x)\n  {{f}} - x = {{kc}} - {{k}}x\n  {{km1}}x = {{kc}} - {{f}} = {{diff}}\n  x = {{diff}} ÷ {{km1}} = {{answer}}\n\n③ 検算: {{answer}}年前は母 {{f}} - {{answer}} = {{fmx}}歳、子ども {{c}} - {{answer}} = {{cmx}}歳\n  {{k}} × {{cmx}} = {{fmx}} となり、確かに{{k}}倍。\n\n【ポイント】\n・2人の年齢の差 {{gap}}歳は何年前でも不変\n・過去にさかのぼるほど倍率は大きくなる（子どもの年齢が小さくなるため）\n・「◯年前に子どもが生まれていたか」（年齢が正か）は確かめる癖をつける",
    timeLimitSec: 120,
    validate: function (v) {
      if (v.c - v.x < 2) return false;   // x年前に子どもが2歳以上いること
      var gap = v.f - v.c;
      if (gap < 20 || gap > 45) return false;
      if (v.f > 58) return false;
      return true;
    }
  });

  // --- 年齢算: 和と倍率（2条件） ---
  QUESTION_TEMPLATES.push({
    id: "sousa_nenrei_03",
    formats: ["webtesting"],
    category: "操作と手順",
    categoryId: 15,
    difficulty: 3,
    templateText: "現在、父と子どもの年齢の和は{{s}}歳である。{{y}}年後には、父の年齢が子どもの年齢のちょうど{{k}}倍になるという。現在の子どもの年齢は何歳か。",
    variables: {
      c: { type: "int", min: 5, max: 15, step: 1 },
      k: { type: "int", min: 2, max: 4, step: 1 },
      y: { type: "int", min: 3, max: 10, step: 1 }
    },
    answerType: "number",
    resolve: function (v) {
      v.f = v.k * (v.c + v.y) - v.y;
      v.s = v.f + v.c;
    },
    answerFormula: function (v) {
      // f + c = s と f + y = k(c + y) から c を解いた式
      return (v.s + v.y - v.k * v.y) / (v.k + 1);
    },
    derive: function (v, answer) {
      var d = {};
      d.sy = v.s + 2 * v.y;
      d.kp1 = v.k + 1;
      d.cy = d.sy / d.kp1;
      d.fnow = v.s - answer;
      d.fy = d.fnow + v.y;
      return d;
    },
    unit: "歳",
    explanationTemplate: "【考え方】\n2人とも1年に1歳ずつ年をとるので、{{y}}年後の年齢の和は 2 × {{y}} だけ増えます。\nそのとき父:子ども = {{k}}:1 だから、**和を ({{k}} + 1) 等分**すればそのときの子どもの年齢が出ます。\n\n【解法】\n① {{y}}年後の2人の年齢の和: {{s}} + 2 × {{y}} = {{sy}}\n\n② そのとき父:子ども = {{k}}:1 なので、子どもの年齢は\n  {{sy}} ÷ {{kp1}} = {{cy}}\n\n③ 現在の子どもの年齢: {{cy}} - {{y}} = {{answer}}\n\n④ 検算: 父は現在 {{s}} - {{answer}} = {{fnow}}歳。{{y}}年後は父{{fy}}歳・子ども{{cy}}歳で、\n  {{k}} × {{cy}} = {{fy}} となり、確かに{{k}}倍。\n\n【ポイント】\n・「和」は毎年 2 ずつ増える（2人分）。ここを 1 と数えるのが定番の誤り\n・「◯倍になる」→ 比に直して和を等分するのが速い\n・連立方程式（f + c = {{s}}, f + {{y}} = {{k}}(c + {{y}})）でも同じ答えになる",
    timeLimitSec: 180,
    validate: function (v) {
      var gap = v.f - v.c;
      if (gap < 20 || gap > 45) return false;
      if (v.f > 60) return false;
      return true;
    }
  });

  // --- 時計算: 長針と短針のつくる角 ---
  // ⚠️ 「重なる時刻」は答えが 60h/11 分の分数になるので出さない。
  //    分を偶数に限れば短針の角度（0.5度/分）も必ず整数になり、答えは整数。
  QUESTION_TEMPLATES.push({
    id: "sousa_tokei_01",
    formats: ["webtesting"],
    category: "操作と手順",
    categoryId: 15,
    difficulty: 2,
    templateText: "時計の針が{{h}}時{{m}}分を指している。長針と短針がつくる角のうち、小さいほうの角の大きさは何度か。",
    variables: {
      h: { type: "int", min: 1, max: 11, step: 1 },
      m: { type: "int", min: 2, max: 58, step: 2 }
    },
    answerType: "number",
    answerFormula: function (v) {
      var hourAngle = 30 * v.h + v.m / 2;
      var minAngle = 6 * v.m;
      var diff = Math.abs(hourAngle - minAngle);
      return Math.min(diff, 360 - diff);
    },
    derive: function (v) {
      var d = {};
      d.hourAngle = 30 * v.h + v.m / 2;
      d.minAngle = 6 * v.m;
      d.bigA = Math.max(d.hourAngle, d.minAngle);
      d.smallA = Math.min(d.hourAngle, d.minAngle);
      d.diff = d.bigA - d.smallA;
      d.rest = 360 - d.diff;
      d.h30 = 30 * v.h;
      return d;
    },
    unit: "度",
    explanationTemplate: "【考え方】\n短針は1時間に30度（1分に0.5度）、長針は1分に6度進みます。\nそれぞれの針の「12時の位置からの角度」を出して、差をとります。\n\n【解法】\n① 短針: {{h}}時{{m}}分の位置は 30 × {{h}} + 0.5 × {{m}} = {{hourAngle}}度\n\n② 長針: 6 × {{m}} = {{minAngle}}度\n\n③ 差をとる: {{bigA}} - {{smallA}} = {{diff}}度\n  2つの針がつくる角は{{diff}}度と、その反対側の 360 - {{diff}} = {{rest}}度\n  小さいほうの角は {{answer}}度\n\n【ポイント】\n・短針も動く（1分で0.5度）。{{h}}時ちょうどの位置 30 × {{h}} = {{h30}}度のまま計算するのが定番の誤り\n・差が180度を超えたら、360度から引いた側が「小さいほうの角」\n・「重なる・直角になる時刻」も同じ道具で解ける（差が1分あたり 5.5度 縮まる/開く）",
    timeLimitSec: 150,
    validate: function (v) {
      var hourAngle = 30 * v.h + v.m / 2;
      var diff = Math.abs(hourAngle - 6 * v.m);
      var small = Math.min(diff, 360 - diff);
      // 0度（重なる）や180度（一直線）ちょうど付近は問題として単調なので外す
      return small >= 8 && small <= 172;
    }
  });

  // --- 油分け算: 最少の移し替え回数 ---
  QUESTION_TEMPLATES.push({
    id: "sousa_abura_01",
    formats: ["webtesting"],
    category: "操作と手順",
    categoryId: 15,
    difficulty: 3,
    templateText: "容量{{a}}Lの容器Aにちょうど{{a}}Lの油が入っており、ほかに空の容器B（容量{{b}}L）と容器C（容量{{c}}L）がある。どの容器にも目盛りは無く、できるのは「容器から容器へ、移す側が空になるか受ける側が満杯になるまで注ぐ」操作だけである。いずれかの容器にちょうど{{t}}Lの油を量り取るには、最少で何回の操作が必要か。",
    variables: {
      a: { type: "int", min: 8, max: 16, step: 1 },
      b: { type: "int", min: 5, max: 9, step: 1 },
      c: { type: "int", min: 3, max: 5, step: 1 },
      t: { type: "int", min: 2, max: 8, step: 1 }
    },
    answerType: "number",
    answerFormula: function (v) {
      return sousaAburaMin(v.a, v.b, v.c, v.t);
    },
    derive: function (v, answer) {
      var d = {};
      var path = sousaAburaPath(v.a, v.b, v.c, v.t);
      var lines = [];
      for (var i = 0; i < path.length; i++) {
        lines.push("  " + (i + 1) + "回目: " + path[i].move + " → (" + path[i].state.join(", ") + ")");
      }
      d.steps = lines.join("\n");
      return d;
    },
    unit: "回",
    explanationTemplate: "【考え方】\n3つの容器の油の量を（A, B, C）の組で表し、1回の操作でどの状態に移れるかを順にたどります。\nできるのは「移す側が空になる」か「受ける側が満杯になる」まで注ぐことだけ。中途半端な量では止められません。\n\n【解法】\n最初の状態は ({{a}}, 0, 0)。最短手順の一例:\n{{steps}}\n{{answer}}回目の操作で、ちょうど{{t}}Lの油が現れます。\nすべての手順をしらみつぶしに調べても、{{answer}}回より少ない操作では{{t}}Lは作れません。\n\n【ポイント】\n・「A→B→C→A…」のように一方向の循環で注ぐのが基本の型\n・直前の状態に戻る操作（注いだ相手にすぐ注ぎ返す）は回数の無駄\n・一度出た状態をメモしておくと、堂々めぐりに気づける",
    timeLimitSec: 240,
    validate: function (v) {
      if (!(v.c < v.b && v.b < v.a)) return false;
      if (v.t >= v.a) return false;
      // 1回で作れる量（B・Cの容量そのまま）は問題にならない
      if (v.t === v.b || v.t === v.c) return false;
      var r = sousaAburaMin(v.a, v.b, v.c, v.t);
      // 3回以下は見た瞬間に解ける。11回以上は制限時間内の作業にならない。
      return r >= 4 && r <= 10;
    }
  });

  // --- ニセ金貨: 天秤の最少回数 ---
  // ⚠️ 「偽物が軽いと分かっている」場合に限る。軽重不明の型は最少回数の
  //    公式が変わる（情報量の勘定に「偽物の軽重」も入る）ので混ぜない。
  QUESTION_TEMPLATES.push({
    id: "sousa_tenbin_01",
    formats: ["webtesting"],
    category: "操作と手順",
    categoryId: 15,
    difficulty: 3,
    templateText: "{{n}}枚の{{item}}の中に、見た目は同じで本物より少しだけ軽い偽物が1枚だけまざっている。上皿天秤を1回使うと、左右の皿にのせたものの重さを比べられる。偽物を確実に見つけ出すには、最少で何回天秤を使えばよいか。",
    // ⚠️ 答えは ⌈log₃n⌉ なので、枚数を一様に振ると帯の幅が3倍ずつ増えて
    //    必ず偏る（5〜45枚だと答え3種で最頻43.9%、範囲を広げても悪化した）。
    //    **先に答えの帯を選び、その中から枚数を決める**形にして散らす。
    //    2026-09-06に「答えの偏り」の検査（上限40%）が捕まえたので直した。
    variables: {
      band: { type: "int", min: 2, max: 6, step: 1 },
      offset: { type: "int", min: 0, max: 999, step: 1 },
      item: { type: "choice", options: ["金貨", "メダル", "硬貨", "おもり"] }
    },
    answerType: "number",
    resolve: function (v) {
      // 答えが band 回になる枚数の範囲は 3^(band-1)+1 〜 3^band
      var lo = Math.pow(3, v.band - 1) + 1;
      var hi = Math.pow(3, v.band);
      v.n = lo + (v.offset % (hi - lo + 1));
    },
    answerFormula: function (v) {
      var k = 0, p = 1;
      while (p < v.n) { p *= 3; k++; }
      return k;
    },
    derive: function (v, answer) {
      var d = {};
      // 候補の枚数が 1/3（端数切り上げ）ずつ減っていく列
      var seq = [v.n], m = v.n;
      while (m > 1) { m = Math.ceil(m / 3); seq.push(m); }
      d.shrink = seq.join("枚 → ") + "枚";
      d.ansm1 = answer - 1;
      d.lowChain = sousaPow3Chain(answer - 1);
      d.highChain = sousaPow3Chain(answer);
      return d;
    },
    unit: "回",
    explanationTemplate: "【考え方】\n天秤に同じ枚数ずつのせると、結果は「左が軽い・右が軽い・つり合う」の**3通り**。\nつり合ったら「のせなかった残り」に偽物がいるので、1回で候補を約3分の1に絞れます。\n\n【解法】\n① {{n}}枚をできるだけ均等に3つの山に分け、同じ枚数の2つの山を天秤にのせる\n  ・傾いたら軽いほうの山、つり合ったら残りの山に偽物がいる\n\n② これを繰り返すと候補は {{shrink}} と減り、{{answer}}回で1枚に決まる\n\n③ {{ansm1}}回では足りない理由: {{ansm1}}回の計量で起こりうる結果の並びは {{lowChain}}通り。\n  候補が{{n}}通りあると、結果と偽物の対応をつけきれない。\n  {{answer}}回なら {{highChain}}通りあり、{{n}}通りをすべて区別できる。\n\n【ポイント】\n・「半分に分けて比べる」より3等分が速い。**つり合い＝第3の結果**を捨てない\n・3を掛けていって候補の枚数以上になる最小の回数が答え（3, 9, 27, 81, …）\n・偽物が「重いか軽いか分からない」場合は、この回数では足りないことがある",
    timeLimitSec: 150,
    validate: function (v) {
      return v.n >= 5;
    }
  });

})();

// --- 操作と手順で使う道具 ---
// ⚠️ _base.js ではなくここに置く。この分野でしか使わないので、
//    共有の場所に置くと「どこで使われているか」が追えなくなる。

/**
 * 油分け算の最少操作回数を幅優先探索で求める。作れなければ -1。
 * 状態は (Aの油, Bの油, Cの油)。合計は常に a で不変。
 */
function sousaAburaMin(a, b, c, t) {
  return sousaAburaSearch(a, b, c, t).count;
}

/** 最短手順を [{move, state}, ...] で返す（解説用）。 */
function sousaAburaPath(a, b, c, t) {
  return sousaAburaSearch(a, b, c, t).path;
}

function sousaAburaSearch(a, b, c, t) {
  var caps = [a, b, c];
  var names = ["A", "B", "C"];
  var start = a * 10000;              // (a, 0, 0) を a*10000 + y*100 + z で符号化
  var dist = {}, prev = {};
  dist[start] = 0;
  var queue = [start], head = 0;
  var goal = -1;
  while (head < queue.length) {
    var s = queue[head++];
    var st = [Math.floor(s / 10000), Math.floor(s / 100) % 100, s % 100];
    if (st[0] === t || st[1] === t || st[2] === t) { goal = s; break; }
    for (var i = 0; i < 3; i++) {
      for (var j = 0; j < 3; j++) {
        if (i === j) continue;
        var amt = Math.min(st[i], caps[j] - st[j]);
        if (amt <= 0) continue;
        var ns = st.slice();
        ns[i] -= amt;
        ns[j] += amt;
        var key = ns[0] * 10000 + ns[1] * 100 + ns[2];
        if (dist[key] === undefined) {
          dist[key] = dist[s] + 1;
          prev[key] = { from: s, move: names[i] + "から" + names[j] + "へ" };
          queue.push(key);
        }
      }
    }
  }
  if (goal < 0) return { count: -1, path: [] };
  var path = [];
  var cur = goal;
  while (cur !== start) {
    var p = prev[cur];
    path.unshift({
      move: p.move,
      state: [Math.floor(cur / 10000), Math.floor(cur / 100) % 100, cur % 100]
    });
    cur = p.from;
  }
  return { count: dist[goal], path: path };
}

/** 3の累乗を「3 × 3 = 9」の形の式の文字列にする。k=1 は「3」だけ（同語反復を書かない）。 */
function sousaPow3Chain(k) {
  if (k <= 0) return "1";
  if (k === 1) return "3";
  var parts = [];
  for (var i = 0; i < k; i++) parts.push("3");
  return parts.join(" × ") + " = " + Math.pow(3, k);
}

// ============================================================
// 熟語の成り立ち — 二字熟語の構成辞書
// ============================================================
// 設計上の絶対条件（12-gengo.js の語ペア辞書と同じ）:
//   1つの熟語は1つの構成にしか属さない。曖昧な熟語は採用しない。
//   これが「正解がちょうど1つ」を機械的に保証する唯一の担保。
//
//   例: 「増加」は"似た意味"（増す・加わる、どちらも増える）。
//       「増減」は"反対の意味"（増す ⇄ 減る）。
//       1字違いで構成が変わるので、採用時に必ず読み下してから入れる。
//
// 出題の作り方:
//   熟語を1つ選び、5つの構成から選ばせる。誤答は残り4つの構成そのもの。
//   → 正解は構造的に1つだけになる。
//
// 多様性: 構成5種 × n語。選択肢の並びも毎回変わる。
//   ⚠️ 語彙そのものが問われる分野なので、数値問題のように
//      「値を変えて無限に作る」ことはできない。辞書を育てることが
//      そのまま出題の幅になる（語ペア辞書と同じ性質）。
//
// 意図的に採用しなかった熟語:
//   「家出」… 「家を出る」（動詞＋目的語）とも「家が出る」とも読めてしまう。
//   「心配」… 構成の説明が辞書によって割れる。
//   「着手」「着目」… 「手を着ける」の比喩で、字面の構成と意味がずれる。
//
// ⚠️ 語を足すときは test/generator.spec.js の「熟語辞書の不変条件」を必ず通すこと。
//    同じ熟語が2つの構成に現れた時点でテストが落ちる。
// ============================================================

var JUKUGO_KINDS = [
  {
    name: "似た意味の漢字を重ねる",
    tell: "2字が同じような意味を持つ",
    words: [
      ["温暖", "温かい・暖かい"], ["豊富", "豊か・富む"], ["岩石", "岩・石"],
      ["河川", "河・川"], ["道路", "道・路"], ["永久", "永い・久しい"],
      ["思考", "思う・考える"], ["絵画", "絵・画"], ["森林", "森・林"],
      ["救助", "救う・助ける"], ["寒冷", "寒い・冷たい"], ["堅固", "堅い・固い"],
      ["巨大", "巨きい・大きい"], ["清潔", "清い・潔い"], ["増加", "増す・加わる"],
      ["削減", "削る・減らす"], ["身体", "身・体"], ["金銭", "金・銭"],
      ["樹木", "樹・木"], ["衣服", "衣・服"], ["階段", "階・段"],
      ["皮膚", "皮・膚"]
    ]
  },
  {
    name: "反対の意味の漢字を重ねる",
    tell: "2字の意味が逆になっている",
    words: [
      ["増減", "増える ⇄ 減る"], ["明暗", "明るい ⇄ 暗い"], ["往復", "行く ⇄ 帰る"],
      ["売買", "売る ⇄ 買う"], ["多少", "多い ⇄ 少ない"], ["大小", "大きい ⇄ 小さい"],
      ["高低", "高い ⇄ 低い"], ["長短", "長い ⇄ 短い"], ["公私", "公 ⇄ 私"],
      ["天地", "天 ⇄ 地"], ["南北", "南 ⇄ 北"], ["東西", "東 ⇄ 西"],
      ["開閉", "開ける ⇄ 閉める"], ["需給", "需要 ⇄ 供給"], ["攻防", "攻める ⇄ 防ぐ"],
      ["進退", "進む ⇄ 退く"], ["賞罰", "賞 ⇄ 罰"], ["有無", "有る ⇄ 無い"],
      ["送迎", "送る ⇄ 迎える"], ["貸借", "貸す ⇄ 借りる"], ["出欠", "出席 ⇄ 欠席"],
      ["寒暖", "寒い ⇄ 暖かい"], ["集散", "集まる ⇄ 散る"], ["硬軟", "硬い ⇄ 軟らかい"]
    ]
  },
  {
    name: "主語と述語の関係",
    tell: "前が主語、後ろが述語になっている",
    words: [
      ["日没", "日が没する"], ["地震", "地が震える"], ["雷鳴", "雷が鳴る"],
      ["頭痛", "頭が痛む"], ["腹痛", "腹が痛む"], ["国立", "国が立てる"],
      ["市営", "市が営む"], ["県立", "県が立てる"], ["人造", "人が造る"],
      ["日照", "日が照る"], ["骨折", "骨が折れる"], ["私製", "私が製する"],
      ["官製", "官が製する"], ["民営", "民が営む"], ["年少", "年が少ない"],
      ["気絶", "気が絶える"], ["市立", "市が立てる"], ["国営", "国が営む"]
    ]
  },
  {
    name: "動詞の後に目的語をおく",
    tell: "後ろから前へ「〜を（に）〜する」と読める",
    words: [
      ["読書", "書を読む"], ["登山", "山に登る"], ["着席", "席に着く"],
      ["投票", "票を投じる"], ["消火", "火を消す"], ["帰国", "国へ帰る"],
      ["握手", "手を握る"], ["乗車", "車に乗る"], ["開会", "会を開く"],
      ["就職", "職に就く"], ["避難", "難を避ける"], ["作文", "文を作る"],
      ["退場", "場を退く"], ["求人", "人を求める"], ["洗顔", "顔を洗う"],
      ["断水", "水を断つ"], ["失業", "業を失う"], ["点火", "火を点ける"],
      ["着陸", "陸に着く"], ["殺菌", "菌を殺す"], ["募金", "金を募る"],
      ["貯金", "金を貯める"], ["採血", "血を採る"], ["加熱", "熱を加える"]
    ]
  },
  {
    name: "前の漢字が後ろの漢字を修飾する",
    tell: "前から後ろへ「〜な〜」「〜の〜」と読める",
    words: [
      ["急流", "急な流れ"], ["猛暑", "猛烈な暑さ"], ["美人", "美しい人"],
      ["青空", "青い空"], ["黒板", "黒い板"], ["新品", "新しい品"],
      ["高層", "高い層"], ["白紙", "白い紙"], ["幼児", "幼い児"],
      ["鉄橋", "鉄の橋"], ["温泉", "温かい泉"], ["大木", "大きい木"],
      ["細道", "細い道"], ["深海", "深い海"], ["老人", "老いた人"],
      ["洋服", "西洋の服"], ["和室", "和風の室"], ["濃霧", "濃い霧"],
      ["微風", "微かな風"], ["巨木", "巨大な木"], ["名作", "名高い作"],
      ["熱湯", "熱い湯"], ["冷水", "冷たい水"]
    ]
  }
];

// 構成の名前だけを並べた配列（選択肢に使う）。
var JUKUGO_KIND_NAMES = JUKUGO_KINDS.map(function (k) { return k.name; });

/** 熟語を1つ選び、その構成を答えさせる。選択肢は5つの構成そのもの。 */
function resolveJukugoKind(v) {
  var kind = JUKUGO_KINDS[v.kind % JUKUGO_KINDS.length];
  var entry = kind.words[v.word % kind.words.length];

  // 選択肢は構成5つ。並びだけ毎回変える。
  // ⚠️ 誤答を「他の構成の名前」にできるのは、1熟語が1構成にしか属さないから。
  //    辞書に曖昧な語を入れた瞬間、正解が2つになる。
  var opts = JUKUGO_KINDS.map(function (k) {
    return { name: k.name, ok: k.name === kind.name };
  });
  shuffleArray(opts);

  v._ok = true;
  v._choices = opts.map(function (o) { return o.name; });
  v._correctIndex = opts.findIndex(function (o) { return o.ok; });
  v.word = entry[0];
  v.tell = entry[1];
  v.kindName = kind.name;
  v.kindTell = kind.tell;
  // 他の構成も一覧で見せる。名前だけだと違いが分からないため。
  v.kindList = JUKUGO_KINDS.map(function (k) {
    return (k.name === kind.name ? "・【" + k.name + "】" : "・" + k.name)
      + "… " + k.tell + "（例: " + k.words[0][0] + " = " + k.words[0][1] + "）";
  }).join("\n");
}

/** 構成を示し、当てはまる熟語を選ばせる。resolveJukugoKind の逆向き。 */
function resolveJukugoWord(v) {
  var kind = JUKUGO_KINDS[v.kind % JUKUGO_KINDS.length];
  var answer = kind.words[v.ans % kind.words.length];
  var others = JUKUGO_KINDS.filter(function (k) { return k.name !== kind.name; });

  var pool = others.slice();
  shuffleArray(pool);
  var wrongs = [];
  for (var i = 0; i < 3; i++) {
    var k = pool[i];
    wrongs.push({ kind: k, entry: k.words[Math.floor(Math.random() * k.words.length)] });
  }

  var opts = [{ kind: kind, entry: answer, ok: true }].concat(
    wrongs.map(function (w) { return { kind: w.kind, entry: w.entry, ok: false }; }));
  shuffleArray(opts);

  var texts = opts.map(function (o) { return o.entry[0]; });
  // 同じ熟語が2つ並ぶことは辞書の作りから起きないが、起きたら問題にしない。
  if (new Set(texts).size !== texts.length) { v._ok = false; return; }

  v._ok = true;
  v._choices = texts;
  v._correctIndex = opts.findIndex(function (o) { return o.ok; });
  v.kindName = kind.name;
  v.kindTell = kind.tell;
  v.answerWord = answer[0];
  v.analysis = opts.map(function (o) {
    return "・" + o.entry[0] + " = " + o.entry[1] + " → " + o.kind.name;
  }).join("\n");
}

// ============================================================
// カテゴリ16: 熟語の成り立ち（言語）
// ============================================================
(function () {

  QUESTION_TEMPLATES.push({
    id: "jukugo_kind_01",
    // 熟語の成り立ちはテストセンターとペーパーテストで出る。
    // WEBテスティングには出題されない（二語の関係と同じ扱い）。
    formats: ["testcenter"],
    category: "熟語の成り立ち",
    categoryId: 16,
    difficulty: 1,
    templateText: "次の熟語の成り立ち方として当てはまるものを選べ。\n\n{{word}}",
    variables: {
      kind: { type: "int", min: 0, max: 4,  step: 1 },
      word: { type: "int", min: 0, max: 23, step: 1 }
    },
    answerType: "choice",
    resolve: function (v) { resolveJukugoKind(v); },
    validate: function (v) { return v._ok === true; },
    answerFormula: function (v) { return v._correctIndex; },
    buildChoices: function (v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "「{{word}}」は「{{tell}}」と読み下せます。\nつまり{{kindTell}}ので、答えは【{{kindName}}】です。\n\n5つの構成を並べると次のようになります。\n{{kindList}}\n\n【ポイント】\n・まず2字を1字ずつ訓読みして、意味を声に出してみる\n・後ろから前へ「〜を〜する」と読めたら目的語型\n・前から後ろへ「〜な〜」と読めたら修飾型\n・「増加（似た意味）」と「増減（反対）」のように1字違いで変わるので、字面で覚えない",
    timeLimitSec: 45
  });

  QUESTION_TEMPLATES.push({
    id: "jukugo_kind_02",
    formats: ["testcenter"],
    category: "熟語の成り立ち",
    categoryId: 16,
    difficulty: 2,
    templateText: "次の成り立ち方をしている熟語を選べ。\n\n{{kindName}}",
    variables: {
      kind: { type: "int", min: 0, max: 4,  step: 1 },
      ans:  { type: "int", min: 0, max: 23, step: 1 }
    },
    answerType: "choice",
    resolve: function (v) { resolveJukugoWord(v); },
    validate: function (v) { return v._ok === true; },
    answerFormula: function (v) { return v._correctIndex; },
    buildChoices: function (v) {
      return { choices: v._choices.slice(), correctIndex: v._correctIndex };
    },
    unit: "",
    explanationTemplate: "求めるのは【{{kindName}}】、つまり{{kindTell}}ものです。\n\n選択肢を1つずつ読み下します。\n{{analysis}}\n\n当てはまるのは「{{answerWord}}」です。\n\n【ポイント】\n・選択肢は必ず全部読み下す。1つ目が合っていそうでも最後まで確かめる\n・読み下せない熟語は、2字それぞれの訓読みを思い出すところから始める",
    timeLimitSec: 45
  });

})();

// 英語テンプレートの試作（1本だけ）
// ============================================================
// ⚠️ これは**英語展開が現実的かを確かめるための試作**であって、公開用ではない。
//    どのプロファイルの examCategories にも入れていないので、出題には出ない。
//    test/english.spec.js が拾って、英語の破綻を機械で捕まえられるかを検証する。
//
// なぜ1本だけか（2026-09-06）:
//   英語版は explanationTemplate 28,371文字 + 関数内の日本語129件 +
//   シーンプールの文化置換が要る。**翻訳する前に「品質を機械で守れるか」を
//   確かめないと、無限に破綻を出すことになる。**
//   調査では英語をいちばん期待値の低い展開先と評価しているので、
//   物量を投じる前に1本で試す。
//
// ⚠️ わざと「英語で壊れやすい形」を選んでいる:
//   ・数と名詞の一致（1 hour / 2 hours）
//   ・冠詞（a / an）が変数の値で変わる
//   ・割り算の結果が割り切れないと浮動小数の誤差が出る
//   この3つを通せるなら、他の型も通せる見込みが立つ。
(function() {

  // 乗り物。冠詞が語頭の母音で変わる（an express / a bus）。
  // ⚠️ ここが英語特有の落とし穴。日本語には無い。
  // ⚠️ 多様性の下限（50種）を満たすため、組み合わせを増やしてある。
  //    5台×8時間=40種では test/generator.spec.js の多様性検査に届かなかった。
  var VEHICLES = [
    { name: "express train", speed: 90 },
    { name: "bus",           speed: 40 },
    { name: "airplane",      speed: 600 },
    { name: "bicycle",       speed: 15 },
    { name: "ferry",         speed: 30 },
    { name: "electric scooter", speed: 20 },
    { name: "ambulance",     speed: 70 },
    { name: "helicopter",    speed: 250 },
    { name: "cargo ship",    speed: 35 },
    { name: "motorcycle",    speed: 55 }
  ];

  // 語頭が母音字なら an、そうでなければ a。
  // ⚠️ hour / university のような発音由来の例外はここには入れていない。
  //    入れるなら例外表が要る（test/english.spec.js 側にも同じ表がある）。
  function article(word) {
    return /^[aeiou]/i.test(word) ? "an" : "a";
  }

  // 数に応じた単複。1 なら単数、それ以外は複数。
  function plural(n, word) {
    return n === 1 ? word : word + "s";
  }

  QUESTION_TEMPLATES.push({
    id: "en_speed_01",
    lang: "en",                  // ⚠️ これが無いと test/english.spec.js が拾わない
    // ⚠️ 試作。どのプロファイルにも入れず、出題には出さない。
    //    test/profile.spec.js は probe: true の分野を「載っていない」と落とさないが、
    //    プロファイルに載っていたら逆に落とす（試作が本番に出る事故を防ぐ）。
    probe: true,
    formats: ["webtesting"],
    category: "Speed and Distance",
    categoryId: 90,
    difficulty: 1,
    templateText: "{{q}}",
    variables: {
      idx:   { type: "int", min: 0, max: 9, step: 1 },
      hours: { type: "int", min: 1, max: 12, step: 1 }
    },
    answerType: "number",
    resolve: function (v) {
      var veh = VEHICLES[v.idx % VEHICLES.length];
      v.vehicle = veh.name;
      v.speed = veh.speed;
      // ⚠️ 冠詞と単複を、値から組み立てる。固定文に埋め込まない。
      v.q = "How far does " + article(veh.name) + " " + veh.name
          + " travel in " + v.hours + " " + plural(v.hours, "hour")
          + " at a constant speed of " + veh.speed + " km per hour?";
    },
    derive: function (v) {
      return {
        vehicleArticle: article(v.vehicle),
        hourWord: plural(v.hours, "hour")
      };
    },
    answerFormula: function (v) {
      return v.speed * v.hours;
    },
    unit: "km",
    explanationTemplate: "**How to approach it**\nDistance = speed × time.\nKeep the units consistent: the speed is given in km per hour, and the time is in hours, so the result is in kilometers.\n\n**Working**\n1. Speed: {{speed}} km per hour\n2. Time: {{hours}} {{hourWord}}\n3. Distance = {{speed}} × {{hours}} = {{answer}} km\n\n**Tip**\nWhen the units do not match, convert before multiplying.\nFor example, 30 minutes is 0.5 hours, not 30.",
    timeLimitSec: 60,
    validate: function (v) {
      return v.speed * v.hours <= 5000;
    }
  });

})();

// ============================================================
// 出題プロファイル
// ============================================================
// 「どの分野を・どういう形式で出すか」の宣言。ここが唯一の出所。
//
// ⚠️ なぜ作ったか（2026-09-06）
// 出題範囲を増やす方針が決まった（国内の公務員試験、英国のSHL型、以後も追加）。
// そのとき「新しい展開先を足すのに generator.js と app.js を1行も触らずに済むか」
// を判定基準に置いた。生成側は derive/resolve の移設で達成したが、
// **分野の一覧が index.html（チェックボックス11個）と app.js（CATEGORY_PAGES 13件）に
// 二重に書かれていた。** 片方だけ直すと静かにずれる。実際、index.html には
// 四則逆算と語句の関係が無く、app.js には有るという食い違いが既にあった
// （前者は玉手箱モード・後者は言語モードで別ページのため意図的だが、
//   コードからはその意図が読めなかった）。
//
// 2026-09-07: 言語をプロファイルが持つ形にした（lang）。単位はテンプレートが
//    持つ「単位キー」を UNIT_LABELS（src/questions/_base.js）で言語ごとの表記に
//    引く。英語版を足すときは (1) lang: "en" のプロファイルと (2) UNIT_LABELS の
//    en 列を足す。**テンプレート側は書き換えない**（それがこの器の判定基準）。
//    翻訳（templateText / explanationTemplate / 関数内の文字列）は未着手。
var QUESTION_PROFILES = {

  // 現行のSPI対策。いまの挙動をそのまま宣言に写したもの。
  // ⚠️ 挙動を変えないことが最優先。test/profile.spec.js が
  //    index.html・categories/ の実体と突き合わせる。
  spi: {
    id: "spi",
    name: "SPI非言語 模擬試験",

    // 出題の言語。単位の表記（UNIT_LABELS）をこの言語で引く。
    // 英語版（SHL型）を足すときは "en" のプロファイルを足す。
    // ⚠️ 無いと test/profile.spec.js が落とす。エンジンに黙って "ja" 扱い
    //    させると、英語のプロファイルを足したとき単位だけ日本語で出る。
    lang: "ja",

    // このプロファイルを出している画面。null は「まだ画面を作っていない」。
    // test/profile.spec.js は page が "/" のものだけ index.html と突き合わせる。
    page: "/",

    // 出す難易度帯。SPIは全帯（画面のチェックボックスで利用者が選ぶ）。
    difficulties: [1, 2, 3],

    // 模擬試験に出す分野。index.html のチェックボックスと一致していること。
    // slug は categories/<slug>/ の解説ページ。null は「ページを作っていない」。
    examCategories: [
      { id: 1,  name: "推論",           slug: "suiron" },
      { id: 2,  name: "場合の数・確率",   slug: "kakuritsu" },
      { id: 3,  name: "集合",           slug: "shugo" },
      { id: 4,  name: "損益算",         slug: "soneki" },
      { id: 5,  name: "速度算",         slug: "sokudo" },
      { id: 6,  name: "仕事算",         slug: "shigoto" },
      { id: 7,  name: "濃度算",         slug: "noudo" },
      { id: 8,  name: "割合・比",       slug: "wariai" },
      { id: 9,  name: "図表の読み取り",  slug: "zuhyo" },
      { id: 10, name: "順列・組み合わせ", slug: "junretsu" },
      { id: 13, name: "規則性・方角",    slug: "kisokusei" }
    ],

    // 模擬試験には出さないが、解説ページと専用モードを持つ分野。
    // 四則逆算は玉手箱形式（tamatebako-shisoku/）、語句の関係と熟語の成り立ちは言語分野（language/）。
    // ⚠️ ここを examCategories に混ぜると、模擬試験の出題に入ってしまう。
    extraCategories: [
      { id: 11, name: "四則逆算",       slug: "shisoku" },
      { id: 12, name: "語句の関係",     slug: "goku" },
      { id: 16, name: "熟語の成り立ち", slug: "jukugo" }
    ],

    // 設定画面で選べる問題数。index.html の data-value と一致していること。
    questionCounts: [10, 20, 30],
    defaultQuestionCount: 20,

    // 「10問だけもう一度」で使う問題数。
    shortRetryCount: 10,

    // 結果のシェア文言。試験ごとに変える。
    // ⚠️ 就活のタグは公務員には付けない。実態と違う相手に届く。
    shareLabel: "SPI非言語 模擬試験",
    shareTags: "#SPI #就活 #WEBテスティング",

    // 結果画面にアフィリエイト枠を出すか。
    // ⚠️ affiliate.js が持っている案件・見出し・PR表記は**全部日本語**で、
    //    対象も日本の就活・転職サービス。英語のプロファイルで出すと、
    //    英国の利用者に読めない広告を見せることになる（成果にもならない）。
    //    プロファイル側の宣言にして、面を足すたびに明示的に決めさせる。
    showAffiliate: true
  },

  // 公務員試験の数的処理・判断推理。
  //
  // ⚠️ まだ画面が無い（page: null）。プロファイルの器が2つ目を受けられるかを
  //    確かめるために先に宣言だけ置いた。画面を作る前でも
  //    test/profile.spec.js が「宣言と実体が合っているか」を見る。
  //
  // なぜこの分野構成か:
  //   数的推理（損益・速度・仕事・濃度・割合比・場合の数・順列組合せ）と
  //   判断推理（推論・集合）と資料解釈（図表）が、公務員試験の教養択一で
  //   32〜50%を占める。既存テンプレの大半がそのまま対応する。
  //   四則逆算(11)は玉手箱形式なので入れない。語句の関係(12)は言語分野なので入れない。
  //
  // ⚠️ 難易度は2〜3に絞る。公務員はSPIより難しく、難易度1では練習にならない。
  //    ただし現状の難易度3は18本しかないので、2も含めないと問題数が足りない。
  //    新規テンプレ（整数の性質・操作手順・暗号など20〜22本）を足すのは次段階。
  koumuin: {
    id: "koumuin",
    name: "公務員試験 数的処理・判断推理",
    lang: "ja",
    page: "/koumuin/",
    difficulties: [2, 3],

    examCategories: [
      { id: 1,  name: "推論",           slug: "suiron" },
      { id: 2,  name: "場合の数・確率",   slug: "kakuritsu" },
      { id: 3,  name: "集合",           slug: "shugo" },
      { id: 4,  name: "損益算",         slug: "soneki" },
      { id: 5,  name: "速度算",         slug: "sokudo" },
      { id: 6,  name: "仕事算",         slug: "shigoto" },
      { id: 7,  name: "濃度算",         slug: "noudo" },
      { id: 8,  name: "割合・比",       slug: "wariai" },
      { id: 9,  name: "図表の読み取り",  slug: "zuhyo" },
      { id: 10, name: "順列・組み合わせ", slug: "junretsu" },
      // 公務員だけの分野。SPIには出ないので spi プロファイルには入れない。
      { id: 14, name: "整数の性質",     slug: "seisu" },
      { id: 15, name: "操作と手順",     slug: "sousa" }
    ],
    extraCategories: [],

    // 公務員の教養択一は1問3〜5分。SPIより1問が重いので少なめの選択肢にする。
    questionCounts: [10, 20, 30],
    defaultQuestionCount: 20,
    shortRetryCount: 10,

    shareLabel: "公務員試験 数的処理の練習",
    shareTags: "#公務員試験 #数的処理 #判断推理",
    showAffiliate: true
  },

  // 英国型（SHL等）の Numerical Reasoning。
  //
  // ⚠️ なぜ図表1分野だけで出すのか（2026-09-07）
  //   英国の適性検査で最も一般的なのが Numerical Reasoning（表・グラフを
  //   読んで計算する）で、これは既存の「図表の読み取り」10本とほぼ同じもの。
  //   他分野の解説本文（28,371字）は未訳だが、**それを待つ理由が無い。**
  //   1分野で成立する商品なので、翻訳の完了ではなく集客の検証を先に回す。
  //
  // ⚠️ 難易度は絞らない。SHL型は易しい読み取りから割合の比較まで幅がある。
  //
  // ⚠️ 分野の表示名は categoryId から CATEGORY_LABELS（src/questions/_base.js）で
  //    引く。ここの name は画面のチェックボックスと突き合わせる用で、
  //    出題される問題の分野名とは出所が違う。両方を英語にしないと片方が日本語で出る。
  en: {
    id: "en",
    name: "Numerical Reasoning Practice",
    lang: "en",
    page: "/en/",
    difficulties: [1, 2, 3],

    examCategories: [
      { id: 9, name: "Numerical Reasoning", slug: null }
    ],
    extraCategories: [],

    // 実物のSHL型は18問前後・時間制限つき。10/15/20 を選べるようにする。
    questionCounts: [10, 15, 20],
    defaultQuestionCount: 15,
    shortRetryCount: 10,

    shareLabel: "Numerical Reasoning Practice",
    shareTags: "#NumericalReasoning #AptitudeTest #Practice",

    // ⚠️ 日本の就活・転職案件しか無いので出さない。
    //    英語圏向けの収益手段は、集客が立ってから別に考える。
    showAffiliate: false
  }
};

// プロファイルから試験セットの設定を作る。
// ⚠️ ここを通さずに generateExamSet を直接呼ぶと、プロファイルの難易度帯が効かない。
function profileExamConfig(profileId, opt) {
  opt = opt || {};
  var p = QUESTION_PROFILES[profileId];
  if (!p) return null;
  return {
    totalQuestions: opt.totalQuestions || p.defaultQuestionCount,
    // 出題の言語。generateExamSet が単位の表記（UNIT_LABELS）を引くのに使う。
    // ⚠️ ここで渡し忘れると、英語のプロファイルでも単位が日本語で出る。
    lang: p.lang,
    // 利用者が画面で分野を選んだらそれを優先し、無ければプロファイルの全分野。
    selectedCategories: opt.selectedCategories && opt.selectedCategories.length
      ? opt.selectedCategories
      : p.examCategories.map(function (c) { return c.id; }),
    selectedDifficulties: opt.selectedDifficulties && opt.selectedDifficulties.length
      ? opt.selectedDifficulties
      : p.difficulties
  };
}

// 分野名 → 解説ページの slug。app.js の CATEGORY_PAGES はこれを使う。
function profileCategoryPages(profileId) {
  var p = QUESTION_PROFILES[profileId];
  if (!p) return {};
  var map = {};
  p.examCategories.concat(p.extraCategories || []).forEach(function (c) {
    if (c.slug) map[c.name] = c.slug;
  });
  return map;
}

