#!/usr/bin/env node
/**
 * 公開HTMLの健全性チェック。
 * 記事をAIが自動追加していく前提なので、リンク切れ・メタ情報の欠落・
 * 旧ドメインの混入を機械的に落とせるようにしておく。
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE = "https://tekisei-drill.com";
/** ルートと articles/ 以下の HTML を再帰的に集める（node_modules等は除外） */
function collectPages(dir, base = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "src"
        || e.name === "test" || e.name === "tools" || e.name === "data" || e.name === "reports") continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...collectPages(path.join(dir, e.name), rel));
    else if (e.name.endsWith(".html")) out.push(rel);
  }
  return out;
}
const { Coverage } = require("./helpers/coverage");
const cov = new Coverage();

const pages = collectPages(".");
// 検査対象が0件だと「壊れているものが無い」ではなく「何も見ていない」。
// collectPages の除外条件を1つ書き間違えるだけで起こる。
cov.covered("HTMLページ", pages.length, 5);
const failures = [];
const fail = (f, rule, detail) => failures.push({ f, rule, detail });

for (const p of pages) {
  const html = fs.readFileSync(path.join(ROOT, p), "utf8");

  // 1. 旧ドメインの残骸（移行後に混入すると301が二重になり評価が分散する）
  if (/anebane\.github\.io/.test(html)) fail(p, "旧ドメインが残っている", "anebane.github.io");

  // 2. 必須メタ
  if (!/<title>[^<]{5,}<\/title>/.test(html)) fail(p, "titleが無い/短い", "");
  if (!/name="description" content="[^"]{20,}"/.test(html)) fail(p, "descriptionが無い/短い", "");
  if (!/rel="canonical" href="https:\/\//.test(html)) fail(p, "canonicalが無い", "");

  // 2b. og:image（無いと note・X・Slack・LINE で画像なしのカードになる）
  //     ⚠️ 2026-09-02 の実測: 17ページ中0ページに og:image が無く、
  //        noteの埋め込みが真っ白なカードで出ていた。共有導線すべてに効くので全ページで検査する。
  const ogImg = html.match(/property="og:image" content="([^"]+)"/);
  if (!ogImg) fail(p, "og:imageが無い（共有時に画像なしのカードになる）", "");
  else if (!/^https:\/\//.test(ogImg[1])) fail(p, "og:imageが絶対URLでない（相対URLは多くのSNSで解決されない）", ogImg[1]);
  else if (ogImg[1].startsWith(SITE + "/")) {
    // ⚠️ 自分のドメインを指しているのに、その画像が無い場合を誰も見ていなかった。
    //    パスを1文字打ち間違えても例外は出ず、共有したときだけ画像なしのカードになる。
    //    **共有した本人には見えない**（カードを見るのは受け取り側）ので、機械で止める。
    //    2026-09-07に /en/ 用の画像を足したときに気づいた。
    const imgRel = ogImg[1].slice(SITE.length + 1);
    if (!fs.existsSync(path.join(ROOT, imgRel))) {
      fail(p, "og:imageのファイルが存在しない", `${ogImg[1]} → ${imgRel} が無い`);
    }
  }

  // 2c. og:title と twitter:title が食い違っていないか
  //     ⚠️ 2026-09-07に /koumuin/ で見つかった。ページを index.html から複製したとき
  //        og だけ書き換えて twitter を消し忘れており、Xで共有すると
  //        「SPI非言語 無料模擬試験」と出る状態が公開されていた。
  //        **例外は出ず、共有した本人にも見えない**（カードを見るのは受け取り側）。
  //        新しいページを作るたびに起きうるので、機械で止める。
  const ogT = html.match(/property="og:title" content="([^"]+)"/);
  const twT = html.match(/name="twitter:title" content="([^"]+)"/);
  if (ogT && twT && ogT[1] !== twT[1]) {
    fail(p, "og:title と twitter:title が違う（複製元の消し忘れ）",
      `og「${ogT[1]}」 / twitter「${twT[1]}」`);
  }
  const ogD = html.match(/property="og:description" content="([^"]+)"/);
  const twD = html.match(/name="twitter:description" content="([^"]+)"/);
  if (ogD && twD && ogD[1] !== twD[1]) {
    fail(p, "og:description と twitter:description が違う（複製元の消し忘れ）",
      `og「${ogD[1].slice(0, 40)}…」 / twitter「${twD[1].slice(0, 40)}…」`);
  }

  // 3. canonical が自分自身を指しているか（コピペ時の典型的な事故）
  const c = html.match(/rel="canonical" href="([^"]+)"/);
  if (c) {
    // index.html はディレクトリURLで正規化する（/ と /articles/）
    const expect = SITE + "/" + p.replace(/(^|\/)index\.html$/, "$1");
    if (c[1] !== expect) fail(p, "canonicalが自分を指していない", `${c[1]} ≠ ${expect}`);
  }

  // 4. 内部リンクの参照先が存在するか（絶対パスと相対パスの両方）
  const dir = path.dirname(p);
  for (const m of html.matchAll(/href="(?!https?:|#|mailto:)([^"]+)"/g)) {
    // クエリ文字列(?cat=1)は同じページへのパラメータ付きリンクなので取り除く
    let t = m[1].split("#")[0].split("?")[0];
    if (!t) continue;
    const abs = t.startsWith("/")
      ? path.join(ROOT, t.slice(1))
      : path.join(ROOT, dir === "." ? "" : dir, t);
    const ok = fs.existsSync(abs) ||
               (t.endsWith("/") && fs.existsSync(path.join(abs, "index.html"))) ||
               (t === "/" );
    if (!ok) fail(p, "リンク先が存在しない", m[1]);
  }

  // 5. 広告リンクがHTMLに直書きされていないか
  //    直書きすると PR表記が漏れる。景表法（ステマ規制）の要件であると同時に、
  //    広告主が「広告表示がない場合、提携を解除する可能性」と明記した
  //    提携維持の条件でもある。リンクは affiliate.js の PROGRAMS だけに置き、
  //    PR表記を必ず伴う render() 経由でしか出せないようにする。
  //    ASPごとにドメインが違う。A8だけを見ていると、他のASPの素材を
  //    直書きする経路が開いたままになる（アクセストレードで実際に空いていた）。
  //    ASPを増やしたらここに足す。
  for (const m of html.matchAll(/(px\.a8\.net|www\d*\.a8\.net|a8mat=|h\.accesstrade\.net|accesstrade\.net\/sp\/(?:cc|rr))/g)) {
    fail(p, "広告リンクの直書き", `${m[1]} … affiliate.js の render() 経由で出してください`);
  }

  // 5. 未展開のテンプレート変数
  if (/\{\{[^}]+\}\}/.test(html)) fail(p, "未展開の変数", html.match(/\{\{[^}]+\}\}/)[0]);
}

// 6. sitemap に載せた URL が実在するか
const sm = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  let rel = m[1].replace(SITE, "").replace(/^\//, "");
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  if (!fs.existsSync(path.join(ROOT, rel))) fail("sitemap.xml", "存在しないURLを登録", m[1]);
}

// 6b. 実在する公開ページが sitemap に載っているか（逆方向）
// ⚠️ 6 は「sitemapのURLが実在するか」しか見ておらず、
//    ページを作って sitemap に入れ忘れる方向を素通りさせていた。
//    2026-09-04 に categories/shugo/ を作った際、実際に入れ忘れた。
//    載っていないページはクローラに見つけてもらえず、作った意味が薄れる。
{
  const smUrls = new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(m => m[1].replace(SITE, "").replace(/^\//, "").replace(/index\.html$/, "")));
  // 検索に出す必要のないページは除く
  const EXCLUDE = new Set(["offline.html", "privacy.html", "contact.html", "about.html"]);
  let checked = 0;
  const missing = [];
  for (const p of pages) {
    if (EXCLUDE.has(p)) continue;
    checked++;
    const key = p.replace(/index\.html$/, "");
    if (!smUrls.has(key)) missing.push(p);
  }
  if (!checked) fail("sitemap.xml", "検査対象が0件", "pages が空。空回りしている");
  for (const p of missing) fail("sitemap.xml", "実在するページが未登録", p);
  console.log(`sitemap の網羅: ${checked}ページを検査`);
}

// 7. 出題分野のチェックボックスが、実在するカテゴリと一致しているか
//
// 分野の追加・付け替えのときに揃える箇所が複数ある（テンプレート定義と
// index.html のチェックボックス）。片方だけ直すと、選んでも1問も出ない
// 分野ができたり、分野別成績の名前だけ古いまま残ったりする。
// どちらも例外にならず、画面上も一見それらしく見えるので気づけない。
//
// チェックボックスは「出題される分野の一部」でよい（四則逆算と語句の関係は
// 別ページ扱いで意図的に載せていない）ので、検査は一方向にする＝
// 載っているものが実在し、名前が一致していること。
{
  const vm = require("vm");
  const ctx = vm.createContext({ console, Math, Date, JSON, parseInt, parseFloat, isNaN, isFinite });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "questions.js"), "utf8"), ctx, { filename: "questions.js" });
  const templates = vm.runInContext("QUESTION_TEMPLATES", ctx);

  const nameById = new Map();
  for (const t of templates) nameById.set(String(t.categoryId), t.category);

  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const block = html.match(/<div class="category-grid" id="category-select">([\s\S]*?)<\/div>/);
  if (!block) {
    fail("index.html", "出題分野の選択欄が見つからない", "category-select");
  } else {
    const boxes = [...block[1].matchAll(/<input type="checkbox" value="(\d+)"[^>]*><span>([^<]+)<\/span>/g)];
    if (!boxes.length) fail("index.html", "出題分野のチェックボックスが0件", "");
    for (const [, id, label] of boxes) {
      if (!nameById.has(id)) {
        fail("index.html", "存在しない分野が選択欄にある", `value=${id} (${label}) … その categoryId の問題が1問も無い`);
      } else if (nameById.get(id) !== label) {
        fail("index.html", "分野名がテンプレートと不一致", `value=${id}: 画面「${label}」 ≠ 問題側「${nameById.get(id)}」`);
      }
    }

    // 「対応分野」の静的な控えが、チェックボックスとずれていないか。
    // ここは JS が埋め直すが、JS が動かない利用者にはこの静的な中身が見える。
    // 「10分野」と書きながら11分野を出題していたのは、同じ事実を2箇所に
    // 手で書いていたため。控えを置くなら、一致していることを機械的に確かめる。
    const listed = html.match(/<div class="categories-list" id="categories-list">([^<]*)<\/div>/);
    if (!listed) {
      fail("index.html", "対応分野の一覧が見つからない", "categories-list");
    } else {
      const shown = listed[1].split("/").map(s => s.trim()).filter(Boolean);
      const want = boxes.map(b => b[2]);
      if (shown.join("|") !== want.join("|")) {
        fail("index.html", "対応分野の一覧がチェックボックスと不一致",
          `一覧「${shown.join(" / ")}」 ≠ 選択欄「${want.join(" / ")}」`);
      }
    }

  }
}


// --- 分野の数を手で書いていないか（全ページ・head も JSON-LD も含む）---
//
// ⚠️ ここは以前「画面の本文だけ」を見ていて、head の title / meta と
//    構造化データを意図的に対象外にしていた。その除外が再発を許した。
//    「10分野と書きながら11分野を出題」を本文だけ直したあと、分野が増えて
//    13になり、meta と JSON-LD は嘘のまま残った。JSON-LD はリッチリザルトと
//    して検索結果に出るので、本文より影響が大きい。
//
// 分野の数は増減する。書いた瞬間から嘘になりうるので、原則として書かない。
// 画面のラベルは app.js の fillCategorySummary がチェックボックスから算出する。
//
// 例外は「当サイトの分野数を指していない一般論」だけ。回数まで固定して
// 明示する。増えたときに必ず気づくようにするため。
{
  const ALLOWED = new Map([
    // SPIの頻出分野の列挙。直前に10個並べており、当サイトの対応数ではない
    ["articles/spi-kakomon-pdf.html", { "10分野": 1 }],
    // SPIが言語・非言語の2分野で構成される、という一般論
    ["language/index.html", { "2分野": 1 }]
  ]);
  let checked = 0, seen = 0;
  for (const p of pages) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    checked++;
    const allowed = ALLOWED.get(p) || {};
    const count = {};
    for (const m of html.matchAll(/\d+\s*分野/g)) {
      const token = m[0].replace(/\s+/g, "");
      count[token] = (count[token] || 0) + 1;
      seen++;
      if ((allowed[token] || 0) >= count[token]) continue;
      const around = html.slice(Math.max(0, m.index - 45), m.index + 45).replace(/\s+/g, " ");
      fail(p, "分野の数が手で書かれている",
        `「${token}」… 分野は増減するので書かない（…${around}…）`);
    }
    // 例外に挙げたのに実物から消えている場合も知らせる。
    // 消えた例外を残すと、次に同じ記述が復活したとき素通りする。
    for (const token of Object.keys(allowed)) {
      if ((count[token] || 0) < allowed[token]) {
        fail(p, "例外の指定が実物と合わない",
          `「${token}」を ${allowed[token]}回 許可しているが実物は ${count[token] || 0}回。消えたなら例外も消す`);
      }
    }
  }
  // 0件だと「手書きが無い」ではなく「1ページも見ていない」。
  cov.covered("分野数の手書きを調べたページ", checked, 10);
  console.log(`分野数の手書き: ${checked}ページ / 「N分野」の出現 ${seen}件`);
}


// --- 解き方の一覧が、実在しない分野を宣伝していないか ---
//
// title と description は検索結果に出る。「10分野それぞれの解き方」と
// 書いておいて実在が3本だと、来た人は期待したものを見つけられない。
// 数の食い違いより重い。数を消しても「速度算の解き方も」と分野名で
// 書けば同じことが起きるので、分野名そのものを突き合わせる。
{
  const dirs = fs.readdirSync(path.join(ROOT, "categories"), { withFileTypes: true })
    .filter(e => e.isDirectory()).map(e => e.name).sort();

  // app.js の CATEGORY_PAGES が「分野名 → ページ」の唯一の出所。
  // 一覧の宣伝文はこの表に載っている分野しか名乗ってはいけない。
  const appSrc = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  // 2026-09-06: 分野名→ページの表は app.js の直書きから
  // 出題プロファイル（src/questions/_profile.js）由来に変わった。
  // ここはテキストで読むのをやめ、実際に引き当てた結果を見る。
  // ⚠️ app.js が本当にプロファイルを使っているかは test/profile.spec.js が見る。
  //    ここで引き当てだけ見ていると、app.js が自前の表に戻っても気づけない。
  const vmPages = require("vm");
  const ctxPages = vmPages.createContext({ QUESTION_TEMPLATES: [], console, Math, Date, JSON, parseInt, parseFloat, isNaN, isFinite });
  vmPages.runInContext(fs.readFileSync(path.join(ROOT, "questions.js"), "utf8"), ctxPages, { filename: "questions.js" });
  // ⚠️ "spi" だけを見ると、公務員専用の分野（整数の性質・操作と手順）が漏れて
  //    「実在ページと食い違う」と誤検知する。**全プロファイルを合わせて見る。**
  //    2026-09-06に同じ取り違えを3回した（profile.spec の検査2・検査4・ここ）。
  const pageMap = {};
  if (typeof ctxPages.profileCategoryPages === "function") {
    for (const pid of Object.keys(ctxPages.QUESTION_PROFILES || {})) {
      const m = ctxPages.profileCategoryPages(pid);
      for (const k of Object.keys(m)) pageMap[k] = m[k];
    }
  }
  const pairs = Object.keys(pageMap).map(k => [k, pageMap[k]]);

  if (!pairs.length) {
    fail("_profile.js", "分野→ページの一覧を引けない", "profileCategoryPages(\"spi\") が空。突き合わせられないので、この検査は意味を持たない");
  } else {
    // 表と実物がずれていたら、どちらが正しいか決められない
    const slugs = pairs.map(([, v]) => v).sort();
    if (slugs.join(",") !== dirs.join(",")) {
      fail("categories/", "CATEGORY_PAGES と実在ページが食い違う", `表 ${slugs.join(" / ")} ≠ 実物 ${dirs.join(" / ")}`);
    }

    const listed = pairs.map(([k]) => k);
    const vm2 = require("vm");
    const ctx2 = vm2.createContext({ console, Math, Date, JSON, parseInt, parseFloat, isNaN, isFinite });
    vm2.runInContext(fs.readFileSync(path.join(ROOT, "questions.js"), "utf8"), ctx2, { filename: "questions.js" });
    const allCats = [...new Set(vm2.runInContext("QUESTION_TEMPLATES", ctx2).map(t => t.category))];
    const notListed = allCats.filter(c => listed.indexOf(c) === -1);

    const idx = fs.readFileSync(path.join(ROOT, "categories/index.html"), "utf8");
    const head = (idx.match(/<title>([\s\S]*?)<\/title>/) || ["", ""])[1]
      + " " + (idx.match(/<meta name="description" content="([^"]*)"/) || ["", ""])[1];

    // ⚠️ 2026-09-04: 全13分野に解き方ページを作ったため notListed が0件になり、
    //    「解き方が無い分野を宣伝していないか」は対象が消滅して空回りした。
    //    検査を消すのではなく、全分野を対象にする形に作り替える。
    //    ・宣伝しているのに実在しない → 従来どおり落とす（notListed が復活したとき効く）
    //    ・実在するのに1つもリンクが無い → 作ったのに導線が無い状態を落とす
    // ⚠️ 旧版は notListed（テンプレに無い分野）だけを走査していた。
    //    全分野にページができて notListed が0件になると、何も照合しなくなる。
    //    「宣伝に出てくる分野名が、すべて実在するか」の向きに変える。
    //    こちらなら対象が消えない（宣伝文は必ず何かを名乗っているため）。
    let checked = 0;
    // 宣伝文のうち「A・B・C の解法を確認して」の、中黒で並んだ部分だけを対象にする。
    // ⚠️ 文全体から名詞らしきものを拾うと「解き方と練習問題」まで分野名として数えてしまう。
    const listPart = (head.match(/。([^。]*?)の解法を/) || ["", ""])[1];
    const advertised = listPart ? listPart.split("・").filter(Boolean) : [];
    for (const name of advertised) {
      checked++;
      const hit = allCats.some(c => c === name || c.replace(/・/g, "と") === name);
      if (!hit) {
        fail("categories/index.html", "実在しない解き方を宣伝している",
          `「${name}」は出題テンプレに無いのに title/description に書かれている`);
      }
    }

    let linked = 0;
    const idxLinks = new Set([...idx.matchAll(/href="(?:\/categories\/|\.\/)?([a-z]+)\/"/g)].map(m => m[1]));
    for (const [cat, slug] of pairs) {
      linked++;
      if (!idxLinks.has(slug)) {
        fail("categories/index.html", "解き方ページへの導線が無い",
          `「${cat}」(${slug}) のページは実在するが、一覧からリンクされていない`);
      }
    }
    // 0件だと「不足が無い」ではなく「1分野も照合していない」。
    cov.covered("解き方ページと一覧の照合", linked, 5);
    cov.covered("宣伝文の分野名の実在確認", checked, 3);
    console.log(`解き方の一覧: 実在 ${dirs.length}本 / 一覧からの導線 ${linked}件 / 宣伝文の分野名 ${checked}件を照合`);
  }
}

// --- 商標の注記があるか ---
//
// ⚠️ 「SPI」「SPI3」は株式会社リクルートマネジメントソリューションズの登録商標。
//    CLAUDE.md の鉄則6（法規・商標に配慮）に対して、これまで**機械の検査が無かった**。
//    2026-09-06に数えたら、SPIに3回以上言及しているのに注記が無いページが8枚あった。
//    人の目で守る決まりは、ページが増えるたびに漏れる。
{
  const NEED = 2;   // 本文でSPIに何回以上触れたら注記を要るとみなすか
  let checked = 0, missing = 0;
  for (const p of pages) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    // script とコメントは本文ではないので除く（AdSenseのURLにも SPI は出ない
    // が、将来の埋め込みで誤検知しないように揃えて外す）。
    let body = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "");
    const text = body.replace(/<[^>]+>/g, " ");
    const n = (text.match(/SPI/g) || []).length;
    if (n < NEED) continue;
    checked++;
    if (html.indexOf("登録商標") === -1) {
      missing++;
      fail(p, "商標の注記が無い", `本文でSPIに${n}回触れているのに「登録商標」の注記が無い`);
    }
  }
  // 0件だと「漏れが無い」ではなく「1ページも見ていない」。
  cov.covered("商標の注記を調べたページ", checked, 8);
}

// --- 試験画面のサイド広告が、本文の幅を変えていないか ---
//
// 【なぜ必要か】
// 2026-09-16に試験中の画面へサイド広告を入れた。**試験中の面に広告を置く**
// ので、完走率への影響をABテストで測る。そのとき成立していなければならない
// 前提が1つある：**両群で本文の見え方が同じであること**。
//
// ⚠️ サイドをレイアウトに参加させると本文の幅が縮み、問題文の折り返しが変わる。
//    そうなると完走率に差が出ても「広告のせい」か「読みにくくなったせい」かを
//    切り分けられず、ABテストが答えを出せなくなる。
// ⚠️ 空きが足りない画面で出すと本文に重なる。実測（2026-09-16）で
//    1024px は片側112pxしかなく、300pxの枠が本文を覆う。
// ⚠️ 記事ページ側にも同じ危険がある。両方まとめて見る。
{
  const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
  const NetAd = require("../netad.js");
  const slots = (NetAd.NETWORKS[NetAd.ACTIVE_NETWORK] || {}).slots || {};

  // サイドの面ごとに、本文の幅と枠の実サイズから「必要な空き」を計算して照合する。
  // ⚠️ 数字を直に書かない。本文幅・枠サイズ・閾値のどれか1つだけ直すと落ちる形にする。
  //    2026-09-16、160x600 の枠に在庫が無く 300x250 へ変えたとき、
  //    CSSの器を160pxのままにしていたら広告が本文へはみ出していた。
  const GAP = 24;                       // 本文と枠のあいだに最低限あける余白
  const RAILS = [
    { cls: "exam-side-ad",    place: "examside",    本文: 800, 基準: /#screen-exam\s*\{[^}]*position:\s*relative/s,
      基準の説明: "#screen-exam に position: relative が無いと body 基準になり、本文へ重なる" },
    { cls: "article-side-ad", place: "articleside", 本文: 760, 追従: true,
      // 本文を基準に外へ出す方式。基準が無いと枠の高さが記事の高さにならず、追従できない
      本文基準: true,
      基準: /\.legal-page\s*\{[^}]*position:\s*relative/s,
      基準の説明: ".legal-page に position: relative が無いと基準が画面になり、枠が記事の高さを持てず追従しない" }
  ];

  let checked = 0;
  for (const rail of RAILS) {
    // ⚠️ 行頭に限定する。限定しないと、@media の中の
    //    `.article-side-ad { display: none !important; }` を拾ってしまい、
    //    **本体の規則を丸ごと消しても「指定はある」と判定される**。
    //    2026-09-16、変異ランナーの未カバー経路で気づいた。
    const rule = (css.match(new RegExp("^\\." + rail.cls + "\\s*\\{([^}]*)\\}", "m")) || [])[1];
    if (!rule) {
      fail("style.css", "サイド広告の指定が無い", "." + rail.cls + " の規則が見つからない");
      continue;
    }
    const slot = (slots[rail.place] || {}).pc;
    if (!slot || !slot.size) {
      fail("netad.js", "サイド広告の枠サイズが宣言されていない",
        rail.place + "/pc に size が無い。CSSの器と突き合わせられない");
      continue;
    }
    checked++;
    const 枠幅 = slot.size[0];
    const 必要な空き = 枠幅 + GAP;
    const 必要な画面幅 = rail.本文 + 必要な空き * 2;

    const bad = [];
    // 本文をずらさないために、レイアウトから外れていること
    if (!/position\s*:\s*absolute/.test(rule)) {
      bad.push("position: absolute でない。レイアウトに参加すると本文の幅が変わる");
    }
    // 器が枠より狭いと広告が本文へはみ出す
    const w = (rule.match(/width\s*:\s*(\d+)px/) || [])[1];
    if (Number(w) !== 枠幅) {
      bad.push("器の幅が " + w + "px。広告は " + 枠幅 + "px なのではみ出す");
    }
    // 本文の外側に置く指定になっていること
    if (rail.本文基準) {
      // 本文の箱を基準にして、その外へ 必要な空き だけ出す
      const off = (rule.match(/(?:left|right)\s*:\s*-(\d+)px/) || [])[1];
      if (Number(off) !== 必要な空き) {
        bad.push("本文の外へ出す量が " + off + "px。" + 枠幅 + "px の枠には " + 必要な空き + "px 要る");
      }
      // 高さが無いと中の sticky が動けない。2026-09-16、実際に追従しなかった
      if (!/bottom\s*:\s*0/.test(rule)) {
        bad.push("bottom の指定が無い。枠の高さが記事の高さにならず、中の sticky が1pxも動けない");
      }
    } else {
      const offset = (rule.match(/calc\(\(100% - (\d+)px\) \/ 2 - (\d+)px\)/) || []);
      if (Number(offset[1]) !== rail.本文 || Number(offset[2]) !== 必要な空き) {
        bad.push("配置の計算が本文" + rail.本文 + "px・空き" + 必要な空き + "px と合っていない");
      }
    }
    if (bad.length) fail("style.css", "サイド広告が本文に影響する", rail.cls + ": " + bad.join(" / "));

    // 空きが足りない画面では出さないこと。閾値は計算値と一致していること
    const m = css.match(new RegExp("@media[^{]*max-width:\\s*(\\d+)px[^{]*\\{[^}]*\\." + rail.cls + "\\s*\\{[^}]*display:\\s*none", "s"));
    if (!m) {
      fail("style.css", "狭い画面でサイド広告を隠していない",
        rail.cls + ": 本文" + rail.本文 + "px + 枠" + 枠幅 + "px + 余白が入らない幅では出さないこと");
    } else if (Number(m[1]) !== 必要な画面幅 - 1) {
      fail("style.css", "サイド広告を隠す幅が枠のサイズと合っていない",
        rail.cls + ": " + m[1] + "px 以下で非表示だが、" + 枠幅 + "px の枠には "
        + 必要な画面幅 + "px 以上が要る（" + (必要な画面幅 - 1) + "px 以下で隠すべき）");
    }

    if (rail.基準 && !rail.基準.test(css)) {
      fail("style.css", "サイド広告の配置の基準が無い", rail.基準の説明);
    }
    // 記事は長いので追従させる。固定だと最初の1画面を過ぎたら読まれない
    if (rail.追従 && !new RegExp("\\." + rail.cls + "\\s*>\\s*div\\s*\\{[^}]*position:\\s*sticky", "s").test(css)) {
      fail("style.css", "記事のサイド広告が追従しない",
        "記事は5,000px超あるので、絶対配置のままでは最初の1画面を過ぎると見えなくなる");
    }
  }
  cov.covered("サイド広告の指定", checked, RAILS.length);
}

// --- 解説ページがトップから直接リンクされているか ---
//
// 【なぜ必要か】
// トップは被リンクと評価が最も集まるページ。そこから直接リンクされていないと、
// 解説ページに評価が渡らず検索に出ない。
// ⚠️ 2026-09-17まで、トップにあったのは「分野一覧」への1本だけで、16枚の解説
//    ページは2ホップ先にあった。その間の検索表示は1枚あたり2〜56回、クリックは
//    ほぼ0。**リンクが無くても画面は正常に見えるので、目視では気づけない。**
// ⚠️ 一覧ページ経由のリンクでは代わりにならない。ここで見るのは**トップからの直リンク**。
{
  const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const dir = path.join(ROOT, "categories");
  const slugs = fs.readdirSync(dir).filter(d => fs.statSync(path.join(dir, d)).isDirectory()).sort();
  const missing = slugs.filter(sl => home.indexOf('href="categories/' + sl + '/"') < 0);
  if (missing.length) {
    fail("index.html", "解説ページがトップから直接リンクされていない",
      missing.join(" / ") + "。評価が渡らず検索に出ない");
  }
  cov.covered("トップからの解説ページへの直リンク", slugs.length - missing.length, 16);
}

// --- 試験画面の本文内広告が、選択肢より下にあるか ---
//
// 【なぜ必要か】
// ⚠️ 広告が**選択肢より上**にあると、解いている途中で広告が読み込まれた瞬間に
//    選択肢が下へずれ、押そうとした指が別の答えに当たる。誤答が増えるだけでなく、
//    広告を誤クリックさせる形になり、無効トラフィックとして扱われうる。
// ⚠️ HTMLの並びを1行動かすだけで壊れる。しかも画面を開いただけでは気づけない
//    （広告が返ってこない日は何も起きない）ので、機械で見張る。
{
  let checked = 0;
  for (const rel of pages) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    if (html.indexOf('id="screen-exam"') < 0) continue;

    const lang = (html.match(/<html[^>]*\slang="([^"]+)"/) || [])[1] || "";
    if (!/^ja/.test(lang)) { cov.skipped("日本語以外の試験画面", 1, "案件も配信も日本の就活向けなので広告を置かない"); continue; }

    // 「回答して次へ」の形を持たない試験画面は対象外。
    // ⚠️ 四則逆算は選択肢を押した瞬間に次へ進むので、近くに広告を置かない。
    if (html.indexOf('class="exam-actions"') < 0) {
      cov.skipped("回答ボタンの無い試験画面", 1, rel + ": 選択で即座に次へ進む作りなので、誤クリックを避けて広告を置かない");
      continue;
    }
    checked++;

    const slot = html.indexOf('id="network-ad-examinline"');
    if (slot < 0) {
      fail(rel, "試験画面の本文内広告が無い", "network-ad-examinline の器が無い。この面だけ収益が出ない");
      continue;
    }
    const answers = html.indexOf('id="answer-area"');
    const actions = html.indexOf('class="exam-actions"');
    if (answers >= 0 && slot < answers) {
      fail(rel, "広告が選択肢より上にある",
        "広告の読み込みで選択肢がずれ、押し間違いと誤クリックが起きる");
    } else if (actions >= 0 && slot < actions) {
      fail(rel, "広告が回答ボタンより上にある",
        "「回答して次へ」の下に置くこと。上にあると操作を邪魔する");
    }
  }
  cov.covered("試験画面の本文内広告", checked, 2);
}


// --- lang 属性が置き場所と合っているか ---
//
// ⚠️ これが無いと、下の「広告枠」の検査に抜け道ができる。あちらは lang で
//    対象を決めているので、日本語ページの lang を "en" に書き換えるだけで
//    検査から外れ、枠が消えても緑になる（2026-09-15に変異で実証した）。
//    言語の宣言は**置き場所から一意に決まる**ので、そう検査する。
//    ⚠️ 中身の言語を判定しようとしないこと。混在ページで誤検知して、
//       いずれ検査ごと外される。規則は「/en/ 配下は英語、他は日本語」だけ。
{
  let checked = 0;
  for (const p of pages) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    const m = html.match(/<html[^>]*\slang="([^"]+)"/i);
    if (!m) { fail(p, "lang の宣言が無い", "どの言語の面か機械が判断できない"); continue; }
    checked++;
    const lang = m[1];
    const inEn = p === "en/index.html" || p.startsWith("en/");
    if (inEn && !/^en/i.test(lang)) {
      fail(p, "lang が置き場所と合っていない", `/en/ 配下なのに lang="${lang}"`);
    }
    if (!inEn && !/^ja/i.test(lang)) {
      fail(p, "lang が置き場所と合っていない",
        `lang="${lang}"。日本語の面が英語を名乗ると、広告枠の検査から外れて枠の欠落に気づけなくなる`);
    }
  }
  cov.covered("lang を調べたページ", checked, 25);
}


// --- 記事面に広告枠が入っているか ---
//
// 結果画面だけに枠があり、記事10ページはゼロだった。検索から来た人が
// 最初に触れる面に何も無いと、表示が増えず、CTRの判定に必要な標本が集まらない。
//
// ⚠️ 枠の div だけ入れて script を入れ忘れると、枠は永久に空のまま。
//    画面上は何も起きないので、誰も気づかない。両方そろっていることを見る。
{
  // 枠を置く面。**アプリ面は app.js が結果画面に描くので別扱い**。
  // 法務系（privacy/about/contact）と offline は対象外。
  //
  // ⚠️ アプリ面はプロファイルの page から引く。ページを直書きすると、
  //    展開先を足すたびにここに手で足すことになり、書き忘れれば
  //    「記事面なのに枠が無い」と誤って落ちる（2026-09-06に /koumuin/ で発生）。
  const vmAds = require("vm");
  const ctxAds = vmAds.createContext({ QUESTION_TEMPLATES: [], console, Math, Date, JSON, parseInt, parseFloat, isNaN, isFinite });
  vmAds.runInContext(fs.readFileSync(path.join(ROOT, "questions.js"), "utf8"), ctxAds, { filename: "questions.js" });
  const profilesForAds = ctxAds.QUESTION_PROFILES || {};
  const appPages = new Set(
    Object.keys(profilesForAds).map((k) => {
      const pg = profilesForAds[k].page;
      if (!pg) return null;
      return pg === "/" ? "index.html" : pg.replace(/^\/|\/$/g, "") + "/index.html";
    }).filter(Boolean)
  );
  const EXCLUDE = new Set(["privacy.html", "about.html", "contact.html", "offline.html"]);
  // ⚠️ 日本語以外の面には枠を求めない。
  //    affiliate.js が持つ案件も忍者AdMax の配信も**日本の就活・転職向け**で、
  //    英語の読者には読めないし成果にもならない（en プロファイルの
  //    showAffiliate: false と同じ判断）。
  //    ⚠️ ページ名を並べる形にしないこと。英語ページを足すたびにここへ
  //       手で足すことになり、書き忘れれば誤って落ちる。**lang 属性から決める**。
  const langOf = (p) => {
    const m = fs.readFileSync(path.join(ROOT, p), "utf8").match(/<html[^>]*\slang="([^"]+)"/i);
    return m ? m[1] : "";
  };
  const nonJa = pages.filter((p) => !EXCLUDE.has(p) && !appPages.has(p) && !/^ja/i.test(langOf(p)));
  const targets = pages.filter((p) => !EXCLUDE.has(p) && !appPages.has(p) && /^ja/i.test(langOf(p)));
  cov.skipped("広告枠を求めない面", nonJa.length,
    "日本語以外。案件も配信も日本の就活向けなので、出しても読めず成果にもならない");
  // 0件だと「不足が無い」ではなく「1ページも見ていない」。
  cov.covered("広告枠を置く面", targets.length, 10);

  for (const p of targets) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    const hasSlot = html.includes('id="affiliate-article"');
    const hasScript = html.includes("/affiliate-article.js") && html.includes("/affiliate.js");
    if (!hasSlot) {
      fail(p, "広告枠が無い", 'id="affiliate-article" の div が無い。この面は表示0のまま');
    } else if (!hasScript) {
      fail(p, "広告枠を描くスクリプトが無い",
        "枠の div はあるが affiliate.js / affiliate-article.js を読み込んでいない。枠は永久に空のまま");
    }
  }
  console.log(`広告枠: ${targets.length}面を検査`);
}

// --- 構造化データ(JSON-LD)が全ページにあり、実物と食い違っていないか ---
//
// 【なぜ必要か】
// 2026-09-14 に28ページぶんを一括生成した。**一括生成の失敗はコピペのずれ**で、
// 「別ページの見出しが入っている」「urlが1つ前のページのまま」という形で出る。
// そして構造化データは画面に表示されないので、**目で見ても絶対に気づけない。**
// 検索結果やAIの引用には出るので、間違ったまま外に出続ける。
//
// ⚠️ だから「あるか」ではなく「**実物と一致しているか**」を見る。
//    url は canonical と、headline は h1 と、description は meta と突き合わせる。
//    一致を見ない検査は、28ページ全部に同じ内容を入れても緑になる。
{
  // offline は検索に出す面ではない（Service Worker の代替表示）。
  const EXCLUDE = new Set(["offline.html"]);
  const targets = pages.filter((p) => !EXCLUDE.has(p));
  let checked = 0, blocks = 0, appDesc = 0;

  for (const p of targets) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    const found = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((m) => m[1]);
    checked++;
    if (!found.length) {
      fail(p, "構造化データが無い",
        "検索結果のパンくず表示とAIの読み取りに使われる。出さないなら EXCLUDE に理由つきで挙げること");
      continue;
    }

    const canon = (html.match(/rel="canonical"\s+href="([^"]+)"/) || [])[1];
    const h1raw = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
    const h1 = h1raw ? h1raw.replace(/<[^>]+>/g, "").trim() : null;
    const desc = (html.match(/name="description"\s+content="([^"]*)"/) || [])[1];

    for (const raw of found) {
      blocks++;
      let d;
      try { d = JSON.parse(raw); }
      catch (e) { fail(p, "構造化データが壊れている", String(e.message).slice(0, 80)); continue; }
      if (d["@context"] !== "https://schema.org") {
        fail(p, "@context が schema.org でない", String(d["@context"]));
      }
      if (!d["@type"]) { fail(p, "@type が無い", JSON.stringify(d).slice(0, 60)); continue; }

      if (d["@type"] === "BreadcrumbList") {
        // ⚠️ 判定は複数あるが、失敗経路は1本にまとめる。
        //    経路を分けるほど、それぞれに変異を書く義務が増えて台帳が膨らむ。
        //    どこが壊れたかは detail に全部出るので、診断の情報量は落ちない。
        const items = d.itemListElement || [];
        const bad = [];
        if (items.length < 2) bad.push(`${items.length}段しかない（ホームと現在地で2段以上）`);
        items.forEach((it, i) => {
          const last = i === items.length - 1;
          if (it.position !== i + 1) bad.push(`${i + 1}番目の position が ${it.position}`);
          if (!it.name) bad.push(`${i + 1}番目に名前が無い`);
          if (!last && !it.item) bad.push(`${i + 1}番目「${it.name}」にリンクが無い`);
          if (last && it.item) bad.push(`現在地「${it.name}」にリンクがある`);
          if (it.item && !/^https:\/\/tekisei-drill\.com\//.test(it.item)) {
            bad.push(`${i + 1}番目のURLが自サイトでない: ${it.item}`);
          }
        });
        if (bad.length) fail(p, "パンくずの構造が壊れている", bad.join(" / "));
        continue;
      }

      // --- 実物との突き合わせ。ここが本体 ---
      if (canon && d.url && d.url !== canon) {
        fail(p, "構造化データのURLが canonical と違う", `${d.url} ≠ ${canon}`);
      }
      if (h1 && d.headline && d.headline !== h1) {
        fail(p, "構造化データの見出しが h1 と違う", `「${d.headline}」≠「${h1}」`);
      }
      // ⚠️ 説明文の一致を求めるのは「そのページ自体を表す型」だけ。
      //    WebApplication は**アプリの説明**で、ページの meta description とは
      //    別物として書かれている（試験4面が実際にそう）。同じ検査を当てると
      //    意味のない赤が出続け、いずれ検査ごと外される。
      const PAGE_TYPES = new Set(["Article", "CollectionPage", "WebPage"]);
      if (PAGE_TYPES.has(d["@type"])) {
        if (desc && d.description && d.description !== desc) {
          fail(p, "構造化データの説明が meta description と違う",
            `「${String(d.description).slice(0, 30)}…」≠「${desc.slice(0, 30)}…」`);
        }
      } else { appDesc++; }
      if (!d.description && d["@type"] !== "FAQPage" && d["@type"] !== "BreadcrumbList") {
        fail(p, "構造化データに説明が無い", `${d["@type"]}（${p}）`);
      }
      // 日付は本文に書いてあるものと一致させる。書いていない日付を足さない。
      if (d.datePublished) {
        const m = html.match(/公開[：:]\s*(\d{4})年(\d{1,2})月(\d{1,2})日/);
        if (!m) {
          fail(p, "本文に無い公開日を構造化データが名乗っている", String(d.datePublished));
        } else {
          const want = `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
          if (d.datePublished !== want) {
            fail(p, "公開日が本文と食い違う", `${d.datePublished} ≠ ${want}（本文の表示）`);
          }
        }
      }
    }
  }
  // --- 構造化データが指す自サイトのURLが実在するか ---
  //
  // ⚠️ パンくずのリンク・著者・ロゴ・画像は、どれも404でも画面には何も出ない。
  //    検索結果やAIの側でだけ壊れる。2026-09-15にGoogleのリッチリザルト
  //    テストが author の url を任意項目として求めたので足したが、
  //    「足したURLが実在するか」は別問題で、書いた瞬間に嘘になりうる。
  {
    let links = 0;
    const missing = [];
    const toPath = (u) => {
      let rel = u.replace(/^https:\/\/tekisei-drill\.com\//, "");
      if (rel === "" || rel.endsWith("/")) rel += "index.html";
      return rel;
    };
    for (const p of targets) {
      const html = fs.readFileSync(path.join(ROOT, p), "utf8");
      for (const raw of [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])) {
        let d; try { d = JSON.parse(raw); } catch (e) { continue; }
        const walk = (o) => {
          if (Array.isArray(o)) return o.forEach(walk);
          if (!o || typeof o !== "object") return;
          for (const [k, v] of Object.entries(o)) {
            if (typeof v === "string" && v.startsWith("https://tekisei-drill.com/")) {
              links++;
              const f = toPath(v);
              if (!fs.existsSync(path.join(ROOT, f))) missing.push(`${p}: ${k} → ${v}（${f} が無い）`);
            } else walk(v);
          }
        };
        walk(d);
      }
    }
    cov.covered("構造化データの自サイトURL", links, 100);
    for (const m of missing.slice(0, 8)) fail("構造化データ", "指しているURLが実在しない", m);
  }

  cov.covered("構造化データを調べたページ", checked, 25);
  cov.covered("構造化データのブロック", blocks, 40);
  cov.skipped("説明文の一致判定", appDesc,
    "WebApplication/FAQPage はページではなくアプリ・設問を表すため、meta description とは別物。存在だけ見る");
}


// --- AdSense の審査用スニペットが全ページの <head> に入っているか ---
// 審査はサイト単位なので、1ページでも欠けると「コードが見つかりません」で
// 弾かれる。手で貼ると必ず漏れるので機械的に守る。新しいページを足したとき
// これが落ちれば、貼り忘れたまま公開することはない。
{
  const PUB = "ca-pub-5409685648363967";
  for (const p of pages) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/);
    if (!head) { fail(p, "head が見つからない", ""); continue; }
    if (!head[1].includes(PUB)) {
      fail(p, "AdSenseスニペットが head に無い", `${PUB} を含む <script> が必要`);
    }
  }
}

// --- 試験UIが検索結果の説明文に使われないか ---
//
// 試験・結果・解説の画面は初期HTMLでは非表示だが、Googleは中身を読む。
// 実際にトップの説明文が「残り時間 --:--」のような試験UIの断片になっていた。
// data-nosnippet を外すと、また説明文に UI の文字が出る。
{
  const SCREENS = ["screen-exam", "screen-result", "screen-review"];
  let checked = 0;
  for (const p of pages) {
    const html = fs.readFileSync(path.join(ROOT, p), "utf8");
    for (const id of SCREENS) {
      const m = html.match(new RegExp('<div[^>]*\\bid="' + id + '"[^>]*>'));
      if (!m) continue;
      checked++;
      if (!/\bdata-nosnippet\b/.test(m[0])) {
        fail(p, "試験UIの画面に data-nosnippet が無い", `#${id} … 検索結果の説明文に試験画面の文字が出る`);
      }
    }
  }
  cov.covered("data-nosnippet を調べた画面", checked, 3);
}

console.log(`HTML ${pages.length}ページを検査`);
cov.print();
for (const p of cov.failures) failures.push({ f: "検査対象", rule: p, detail: "" });
if (!failures.length) {
  console.log("✅ 問題なし");
} else {
  console.log(`❌ ${failures.length}件\n`);
  for (const x of failures) console.log(`  [${x.f}] ${x.rule}: ${x.detail}`);
}
process.exit(failures.length ? 1 : 0);
