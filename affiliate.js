/**
 * アフィリエイト導線。
 *
 * 設計方針: 広告リンクのURLはこのファイルの PROGRAMS 以外に書かない。
 * HTML に直接 <a href="https://px.a8.net/..."> を書くと PR表記が漏れる。
 * test/html.spec.js が HTML 内の a8.net URL を検出して落とすので、
 * 「手で貼る」経路は機械的に塞がれている。
 *
 * PR表記は景表法（ステマ規制・2023-10〜）の要件であると同時に、
 * 広告主が「広告表示がない場合、提携を解除する可能性」と明記した
 * 提携維持の条件でもある。だから render() は必ず表記を出す。
 */
var Affiliate = (function () {

  // ASPから配布されたリンクは改変しない（rel・referrerpolicy・1x1の計測imgはセットで必須）。
  //
  // ⚠️ note（対象の注記）は案件ごとに持つ。枠で1つにしてはいけない。
  //    同じ「既卒」の枠でも、ウズウズITは20代のIT志望、UZUZは第二新卒全般と
  //    成果条件が違う。枠共通の注記にすると、ウズウズITに非IT志望が申し込む
  //    経路が残り、否認される。表記をリンクごとに出す構成にした理由と同じで、
  //    「1つにまとめると、まとめた分だけ嘘になる」。
  var PROGRAMS = {
    kimisuka_spi: {
      program: "kimisuka",
      audience: "student",          // 成果条件が「学生からのお申し込み」限定
      years: ["2027", "2028"],
      value: 661,                   // 700円 × 確定率94.48%（2026-11-28 A8）
      conversion: "signup",         // 登録で成果。面談は不要
      active: true,
      anchor: "キミスカのSPI対策",
      href: "https://px.a8.net/svt/ejp?a8mat=4BAEXK+6FLN3M+24ZO+HZ2R6",
      pixel: "https://www14.a8.net/0.gif?a8mat=4BAEXK+6FLN3M+24ZO+HZ2R6",
      lead: "適性検査の対策コンテンツが使えるスカウト型の就活サービスです。",
      note: "対象は2027年卒・2028年卒の学生の方です。既卒・転職活動中の方はお申し込みいただけません。"
    },
    kimisuka_general: {
      program: "kimisuka",
      years: ["2027", "2028"],
      audience: "student",
      conversion: "signup",
      active: false,                // 予備の素材。いまはどの帯にも出していない
      anchor: "就活",
      href: "https://px.a8.net/svt/ejp?a8mat=4BAEXK+6FLN3M+24ZO+HV7V6",
      pixel: "https://www12.a8.net/0.gif?a8mat=4BAEXK+6FLN3M+24ZO+HV7V6",
      lead: "企業からスカウトが届く就活サービスです。",
      note: "対象は2027年卒・2028年卒の学生の方です。既卒・転職活動中の方はお申し込みいただけません。"
    },
    // A8（2026-10-01提携、2026-11-28にリンク取得）。登録＋30日以内の本人確認で成果。
    // 報酬900円・確定率91.87%（実効約827円）。キミスカ（700円）より実効が高い。
    // 素材049を使う（EPC 10.56）。EPC最高は001（15.85）だが「OfferBox」の1語だけで、
    // 何のサービスか分からない。049は配布物の文言が適性検査の文脈に合う。
    // ⚠️ 広告主のNG表現: 断定・最上級（「必ずオファーが届く」「No.1」「大手企業から
    //    スカウトが届く」等）。lead は配布物の文言のまま、言い足さない。
    // ⚠️ 登録を条件にしたインセンティブ（デジタル資料含む）は禁止。
    //    有料教材・特典と組み合わせて「登録したら〇〇」にしないこと。
    // 公開後に A8「広告掲載URL管理」へ掲載URLを提出する（広告主の指定）。
    offerbox: {
      program: "offerbox",
      years: ["2027", "2028"],
      value: 827,                   // 900円 × 確定率91.87%
      audience: "student",
      conversion: "signup",
      active: true,
      anchor: "OfferBox",
      href: "https://px.a8.net/svt/ejp?a8mat=4BAEXK+6EERW2+48ZS+68U4Y",
      pixel: "https://www13.a8.net/0.gif?a8mat=4BAEXK+6EERW2+48ZS+68U4Y",
      lead: "適性診断から始まるあなたの「強み」を生かした就活",
      // 対象: 2027年卒・2028年卒予定の学生（大学・大学院・専門学校、卒業後1年以内の既卒を含む）。
      // 否認: 連絡不通・入力不備・利用意思なし（ログインしない）・重複など。
      note: "対象は2027年卒・2028年卒予定の学生の方です（卒業後1年以内の既卒の方を含みます）。登録後30日以内に本人確認が必要です。",
      verified: {
        date: "2026-11-28",
        anchor: "OfferBox",
        years: ["2027", "2028"]
      }
    },
    // A8。成果条件が「面談実施」＝登録だけでは成果にならない面談型。
    // 素材001（クリック率3.65%）を使う。素材002「就職エージェントneo」は0.99%。
    // ※2026-09-03に管理画面で再確認した実測値。以前ここには「承認率5%以上／
    //   0.92%」と書いてあったが、管理画面のその列は承認率ではなくクリック率。
    // 確定率（申込のうち成果として承認される割合）は 35.71%。
    // 額面22,500円 × 35.71% ＝ 実効8,035円。面談型なので登録型より確定率が低い。
    //
    // ⚠️ アンカーは配布物の文言をそのまま使うこと。2026-09-03まで
    //    「最短1日で内定獲得可能！」と書かれていたが、配布物は「最短10日」。
    //    10倍に誇張した表示になっていた（優良誤認・素材改変の両面で問題）。
    // referrerpolicy はA8の配布物には無いので付けない。
    neo: {
      program: "neo",
      years: ["2027", "2028"],
      // 学年で報酬が違う（同じリンク。学年は申込内容で判定される）。確定率24.27%は学年共通。
      // value は通常の報酬（27卒 22,500円 / 28卒 2,000円）での実効単価。
      // 2026-11-23〜2027-01-23 はキャンペーン（30,000円 / 7,000円）で campaign.value を使う。
      // 期限が過ぎると自動で value に戻り、28卒は OfferBox（827）より後ろに下がる。
      // ⚠️ 手で戻す運用にすると、戻し忘れても画面上は何も壊れて見えない。
      value: { "2027": 5461, "2028": 485 },
      campaign: { until: "2027-01-23", value: { "2027": 7281, "2028": 1699 } },
      audience: "student",
      conversion: "interview",      // 面談を実施して初めて成果になる
      active: true,
      anchor: "最短10日で内定獲得可能！就職エージェントneo",
      href: "https://px.a8.net/svt/ejp?a8mat=4BAEXK+71MOHE+3Y6M+BWVTE",
      pixel: "https://www12.a8.net/0.gif?a8mat=4BAEXK+71MOHE+3Y6M+BWVTE",
      lead: "キャリアアドバイザーとの面談を通じて、選考対策や企業の紹介を受けられます。相談は無料です。",
      // 成果条件（2026-09-03にA8の管理画面で確認）:
      //   ・広告主新規 ・WEB申込後30日以内の面談実施完了
      //   ・対象は2026年卒・2027年卒 ← 2028年卒と書いていたのは誤りだった
      //   ・希望勤務地は東京/神奈川/千葉/埼玉/大阪/京都/兵庫
      // 2026-11-28に再確認: 対象は2027年卒・2028年卒に変わっていた（26卒は対象外）。
      //   成果地点は申込後90日以内の面談完了。否認: 1世帯2回以上・就職意思のない面談・外国籍・リスティング違反
      // 対象外の人に申し込ませると全件否認になるので、学年と勤務地の両方を書く。
      note: "対象は2027年卒・2028年卒の学生で、希望勤務地が東京・神奈川・千葉・埼玉・大阪・京都・兵庫の方です。登録後にキャリアアドバイザーとの面談があります。",
      // ASPの管理画面で実際に確認した事実。test/affiliate.spec.js がこれと
      // anchor / note を突き合わせる。手で書いた文言が配布物や成果条件から
      // ずれても、目視では気づけないため（実際に「最短1日」「2028年卒」の
      // 2箇所がずれたまま本番で動いていた）。
      verified: {
        date: "2026-11-28",
        anchor: "最短10日で内定獲得可能！就職エージェントneo",  // 配布物の文言そのまま
        years: ["2027", "2028"]                                  // 成果条件の対象学年
      }
    },
    // アクセストレード。配布物に referrerpolicy が含まれる（A8には無い）。
    uzuz_it: {
      program: "uzuz_it",
      audience: "career",
      conversion: "signup",
      active: true,
      anchor: "ITエンジニアの就職ならIT特化型就職支援サービス【ウズウズIT】",
      href: "https://h.accesstrade.net/sp/cc?rk=0100omb800oxvd",
      pixel: "https://h.accesstrade.net/sp/rr?rk=0100omb800oxvd",
      referrerpolicy: "no-referrer-when-downgrade",
      lead: "未経験からITエンジニアを目指す方向けの就職支援サービスです。会員登録は無料です。",
      note: "対象は20代でITエンジニアを目指す方です。"
    },
    uzuz_second: {
      program: "uzuz",
      audience: "career",
      conversion: "signup",
      active: true,
      anchor: "第二新卒・既卒・フリーター・ニートの就職サポート【UZUZ】",
      href: "https://h.accesstrade.net/sp/cc?rk=0100pw7e00oxvd",
      pixel: "https://h.accesstrade.net/sp/rr?rk=0100pw7e00oxvd",
      referrerpolicy: "no-referrer-when-downgrade",
      lead: "第二新卒・既卒の方向けの就職サポートです。会員登録は無料です。",
      note: "対象は第二新卒・既卒・フリーターの方です。"
    }
  };

  // スコア帯。GA4に送って「どの層に何が効いたか」を後から分析する。
  // A8の管理画面ではクリック数と成果数しか見えず、この分解ができない。
  function scoreBand(percent) {
    if (typeof percent !== "number" || isNaN(percent)) return "unknown";
    if (percent >= 70) return "high";
    if (percent >= 40) return "mid";
    return "low";
  }

  function track(name, params) {
    if (typeof gtag !== "function") return;
    var p = params || {};
    if (p.profile === undefined) {
      p.profile = (typeof ACTIVE_PROFILE !== "undefined" && ACTIVE_PROFILE) ? ACTIVE_PROFILE : "spi";
    }
    // ABテストの群を乗せる。app.js の trackEvent は一括で付けているが、
    // ここは gtag を直接呼ぶので素通りしていた（2026-09-30に発覚。
    // affiliate_* だけ ab_group が (not set) で、群別のクリック率が出せなかった）。
    if (p.ab_group === undefined && typeof abGroup === "function") {
      p.ab_group = abGroup();
    }
    gtag("event", name, p);
  }

  /**
   * 枠が実際に画面に入ったときだけ affiliate_visible を1回送る。
   *
   * なぜ要るか: affiliate_view は「描画した瞬間」に飛ぶ。結果画面のこの枠は
   * 分野別成績より下にあるので、そこまでスクロールしていない人も分母に入る。
   * 2026-09-03に実測した CTR 0.148%（affiliate_view 677 に対しクリック1）は
   * その分母で割った値で、「見られていない」のか「見られたが押されない」のかを
   * 区別できていなかった。打ち手が正反対になるので、ここを分ける。
   *
   * affiliate_view は消さない。消すと過去分と比較できなくなる。
   *
   * 「50%以上が1秒以上」を見られたとする。一瞬かすめただけを数えると、
   * 結局 affiliate_view と同じものを測ることになる。
   */
  function observeVisible(host, params) {
    if (!host || typeof IntersectionObserver !== "function") return;
    var timer = null, done = false;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (done) return;
        if (e.isIntersecting && e.intersectionRatio >= 0.5) {
          if (timer) return;
          timer = setTimeout(function () {
            done = true;
            io.disconnect();
            track("affiliate_visible", params);
          }, 1000);
        } else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      });
    }, { threshold: [0, 0.5, 1] });
    io.observe(host);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  /**
   * 広告枠を描画する。PR表記は引数で消せない（意図的に）。
   * @param {Element} host   差し込み先
   * @param {Object} opt     { programs: [id...], band: "high"|"mid"|"low", placement: "result" 等,
   *                           heading: 見出し }
   *   対象の注記は PROGRAMS[].note が唯一の出所。引数では渡さない
   *   （渡す形にすると「渡し忘れた枠」を作れてしまう）。
   */
  function render(host, opt) {
    if (!host) return false;
    opt = opt || {};
    var ids = (opt.programs || []).filter(function (id) { return PROGRAMS[id]; });
    if (!ids.length) { host.style.display = "none"; return false; }

    // 対象の注記が無い案件は出さない。これは見た目の問題ではなく収益の問題で、
    // キミスカ（学生限定）に既卒が申し込むと全件否認される。
    // 1件でも欠けていたら枠ごと描かない。開いたまま出すより、出さないほうが損が小さい。
    var missing = ids.filter(function (id) {
      return PROGRAMS[id].audience && !PROGRAMS[id].note;
    });
    if (missing.length) {
      if (typeof console !== "undefined" && console.error) {
        console.error("Affiliate.render: audience を持つ案件には note が要ります: " + missing.join(", "));
      }
      host.style.display = "none";
      return false;
    }

    host.innerHTML = "";
    host.className = "af-block";
    host.style.display = "";

    // 1) 枠の見出し。属性は推定せず、利用者に選ばせる。
    //    キミスカの成果条件は学生限定で、既卒・転職者に出すと全件否認される。
    var aud = PROGRAMS[ids[0]].audience;
    var head = el("p", "af-head", opt.heading || AUD_HEADINGS[aud] || "ご案内");
    host.appendChild(head);

    ids.forEach(function (id) {
      var p = PROGRAMS[id];
      var item = el("div", "af-item");

      // 2) PR表記。枠の先頭に1つではなく、リンクごとに出す。
      //    枠に2本置いたとき、先頭の1つは2本目のリンクに隣接しない。
      //    要件は「リンクの直上」なので、リンクと同じ数だけ出すのが正しい。
      //    ここは分岐なしで必ず出す（消せる引数を作らない）。
      item.appendChild(el("p", "af-pr", "PR：以下はアフィリエイト広告です。"));

      // 3) 便益の説明はリンクより先に置く。読んでから押す順序にするため。
      if (p.lead) item.appendChild(el("p", "af-lead", p.lead));

      var a = document.createElement("a");
      a.href = p.href;
      a.rel = "nofollow";                 // 配布されたまま。改変しない
      // referrerpolicy はアクセストレードの配布物に含まれる（A8には無い）。
      // 素材ごとに持たせる。落とすと計測が壊れる側の属性。
      if (p.referrerpolicy) a.setAttribute("referrerpolicy", p.referrerpolicy);
      a.target = "_blank";
      a.className = "af-link";
      a.textContent = p.anchor;
      a.addEventListener("click", function () {
        track("affiliate_click", {
          program: p.program,
          creative: id,
          score_band: opt.band || "unknown",
          placement: opt.placement || "unknown",
          audience: p.audience,
          segment: opt.segment || "none"
        });
      });
      item.appendChild(a);

      // 案件ごとの表示を1件ずつ記録する。
      // ⚠️ affiliate_view は「枠が描画された回数」で、1枠に複数案件が並ぶと
      //    どの案件が何回出たかが分からない。クリック側は program/creative を
      //    送っているのに表示側が送っていないため、案件別のCTRが出せなかった
      //    （2026-09-06に発覚。30日ぶんの program/creative が全件 (not set)）。
      //    枠単位の affiliate_view は残す。消すと過去と比較できなくなる。
      track("affiliate_impression", {
        program: p.program,
        creative: id,
        score_band: opt.band || "unknown",
        placement: opt.placement || "unknown",
        audience: p.audience,
        segment: opt.segment || "none"
      });

      // 計測用の1x1。落とすとASP側の計測が壊れるので必ずセットで入れる。
      var img = document.createElement("img");
      img.src = p.pixel;
      img.width = 1; img.height = 1; img.alt = "";
      img.setAttribute("border", "0");
      item.appendChild(img);

      // 4) 対象の注記はリンクの「下」。上に置くと、対象である人にまで
      //    「自分は対象外かも」と先に読ませてしまい、クリックを潰す。
      //    ただし否認条件の回避に必要なので、消さない・リンクに隣接させる。
      //    案件ごとに置くのは、同じ枠でも成果条件が違うため
      //    （ウズウズIT=20代のIT志望 / UZUZ=第二新卒全般）。
      if (p.note) item.appendChild(el("p", "af-note", p.note));

      host.appendChild(item);
    });

    // audience を乗せないと「どちらの層が反応したか」を後から言えない。
    // 出し分けの効果測定はこの1個のパラメータに乗っている。
    var viewParams = {
      score_band: opt.band || "unknown",
      placement: opt.placement || "unknown",
      creative_count: ids.length,
      audience: aud || "unknown",
      segment: opt.segment || "none"
    };
    track("affiliate_view", viewParams);
    // 描画した回数（上）と、実際に見られた回数（下）を分けて測る。
    observeVisible(host, viewParams);
    return true;
  }

  /**
   * スコアに応じた出し分け。案件が未承認の帯は空配列を返し、枠ごと出さない。
   * 承認され次第ここに creative id を足すだけで反映される。
   */
  function selectByScore(percent) {
    // 高スコア → 登録完了型 / 低スコア → 面談型 の想定だが、
    // 承認済みの3件はいずれも登録型なので現状は帯で差を付けていない。
    // 面談型（新卒就職エージェントneo / UZUZ 28新卒）はリンクコード待ち。
    // 既卒枠はウズウズITを先に置く（登録型で単価が最も高い）。
    // 枠の中の並び順は、登録型を先・面談型を後ろにする。
    // 面談型は成果条件が重いぶん成果率が低いので、軽いほうを先に見せる。
    // ⚠️ 置き換えではなく並べる。どちらの期待値が上かは測って決める。
    var all = ["kimisuka_spi", "offerbox", "neo", "uzuz_it", "uzuz_second"];

    // ⚠️ 「点数が無い面」と「点数を取ろうとして失敗した」を区別する。
    //    記事ページには試験の点数が存在しない（undefined）。これを
    //    「不明だから出さない」に倒すと、記事側の枠が永久に空になる。
    //    一方 NaN や null は、結果画面で点数を取り損ねた＝バグなので出さない。
    //    区別せずに扱うと、バグのときだけ静かに広告が消えるか、
    //    記事に永久に出ないかの、どちらかが起きる。
    if (percent === undefined) return { band: "none", programs: all };

    var band = scoreBand(percent);
    var map = {
      high: all,
      mid:  all,
      low:  all,
      unknown: []
    };
    return { band: band, programs: map[band] || [] };
  }

  // ============================================================
  // 属性ごとの出し分け
  // ============================================================
  // 出し分けの主軸は「属性」で、スコア帯は二次。
  // 属性は推定しない。推定してはいけない理由は収益上のもので、
  // キミスカ（成果条件が学生限定）に既卒を送ると全件否認され、
  // それまでの成果まで失いかねない。だから枠を並べて利用者に選ばせる。
  //
  // 注記はここに持たない。案件ごとに成果条件が違うので、枠共通にすると
  // まとめた分だけ嘘になる（PROGRAMS[].note が唯一の出所）。
  // 見出しの文言は audience から引く。ここ以外に見出しを書かない。
  // 以前は AUDIENCES と render() のフォールバックの2箇所に手書きがあり、
  // 入れ替え事故（学生⇄既卒）の面が2つあった。1箇所の中での入れ替えは
  // コードからは正誤を決められないので、test/affiliate.spec.js が
  // audience と語（学生）で突き合わせる。
  var AUD_HEADINGS = {
    student: "学生の方（2027年卒・2028年卒）",
    career: "既卒・第二新卒・転職をお考えの方"
  };
  var AUDIENCES = [
    { audience: "student", heading: AUD_HEADINGS.student },
    { audience: "career",  heading: AUD_HEADINGS.career }
  ];

  /**
   * スコア帯を決め、属性ごとの枠を組み立てる。
   * 素材が1件も無い属性の枠は返さない（空の見出しだけが残るのを防ぐ）。
   */
  function selectByAudience(percent) {
    var sel = selectByScore(percent);
    var band = sel.band;
    var blocks = [];
    AUDIENCES.forEach(function (a) {
      var ids = sel.programs.filter(function (id) {
        return PROGRAMS[id] && PROGRAMS[id].audience === a.audience;
      });
      if (!ids.length) return;
      blocks.push({ audience: a.audience, heading: a.heading, programs: ids });
    });
    return { band: band, blocks: blocks };
  }

  // ============================================================
  // 利用者が選ぶ区分（卒業年 / 既卒）
  // ============================================================
  // 同じ「学生」でも、卒業年で成果条件と単価が大きく違う（neo は学年で報酬が違い、
  // 対象外の学年が申し込むと全件否認）。区分を1タップで選んでもらい、その区分で
  // 成果になる案件だけを、1件あたりの実効単価（value）の高い順に出す。
  // ⚠️ 推定はしない（AUDIENCES の注意どおり）。選ばれるまでは従来どおり全部の枠を出す。
  //    ストレージが使えない環境では毎回全部を出すだけで、壊れない。
  // 学生の区分は PROGRAMS[].years で絞る。years は注記の学年と一致することを
  // test/affiliate.spec.js が確かめる（手書きの2箇所がずれると否認経路ができる）。
  var SEGMENTS = [
    { id: "y2027", audience: "student", year: "2027", label: "2027年卒",
      heading: "2027年卒の学生の方" },
    { id: "y2028", audience: "student", year: "2028", label: "2028年卒",
      heading: "2028年卒の学生の方" },
    { id: "career", audience: "career", label: "既卒・第二新卒・転職",
      heading: AUD_HEADINGS.career }
  ];
  var SEG_KEY = "af_segment_v1";
  function findSegment(id) {
    for (var i = 0; i < SEGMENTS.length; i++) if (SEGMENTS[i].id === id) return SEGMENTS[i];
    return null;
  }
  function loadSegment() {
    try { return findSegment(window.localStorage.getItem(SEG_KEY)) ? window.localStorage.getItem(SEG_KEY) : null; }
    catch (e) { return null; }
  }
  function saveSegment(v) {
    try {
      if (v) window.localStorage.setItem(SEG_KEY, v);
      else window.localStorage.removeItem(SEG_KEY);
    } catch (e) { /* 保存できなくても表示は続ける */ }
  }

  // 1件あたりの実効単価（額面 × 確定率）。学年で報酬が違う案件は { "2027": n } で持つ。
  /** 今日の日付（日本時間）を "YYYY-MM-DD" で返す。キャンペーンの期限と比べる。 */
  function todayJst() {
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  // today は検査から日付を差し替えるためのもの。省略すると今日（日本時間）。
  function valueFor(p, year, today) {
    var v = p && p.value;
    var c = p && p.campaign;
    if (c && (today || todayJst()) <= c.until) v = c.value;   // until の日まではキャンペーン
    if (v && typeof v === "object") return v[year] || 0;
    return v || 0;
  }

  /**
   * 区分に合う枠を1つだけ返す。合う案件が無ければ null（呼び出し側で全部の枠に戻す）。
   * 並びは実効単価の高い順。value が無い案件は後ろ。
   */
  function selectBySegment(percent, segId, today) {
    var seg = findSegment(segId);
    if (!seg) return null;
    var sel = selectByScore(percent);
    var ids = sel.programs.filter(function (id) {
      var p = PROGRAMS[id];
      if (!p || p.audience !== seg.audience) return false;
      if (seg.year) return (p.years || []).indexOf(seg.year) !== -1;
      return true;
    });
    if (!ids.length) return null;
    var pos = {};
    ids.forEach(function (id, i) { pos[id] = i; });
    ids.sort(function (a, b) {
      var d = valueFor(PROGRAMS[b], seg.year, today) - valueFor(PROGRAMS[a], seg.year, today);
      return d || pos[a] - pos[b];
    });
    return { band: sel.band, segment: seg.id,
             blocks: [{ audience: seg.audience, heading: seg.heading, programs: ids }] };
  }

  // スコア帯ごとの一言。枠の先頭に置き、自分の結果と次の一手をつなぐ。
  // ⚠️ 広告主のNG表現（断定・最上級・「必ず」「No.1」）を書かない。
  //    ここはサイトの地の文で、特定の案件の効果をうたわない。
  var BAND_INTROS = {
    high: "この調子で、自己分析や企業探しも早めに進めておきましょう。",
    mid:  "苦手分野の練習と並行して、就活の準備も進めておくと安心です。",
    low:  "選考対策をひとりで進めるのが不安なら、無料で相談できるサービスもあります。"
  };

  /**
   * 枠をまとめて描く。枠ごとに子要素を作って render() に渡すので、
   * PR表記も注記も枠の数だけ出る（1つにまとめない）。
   *
   * 区分が選ばれていれば（opt.segment か保存済みの値）その区分の枠だけを出す。
   * 関係のないリンクとPR表記の壁が消え、成果になる案件だけが単価順に並ぶ。
   * 選ばれていなければ、区分を選ぶボタンと属性ごとの全部の枠を出す（従来どおり）。
   */
  function renderAll(host, opt) {
    if (!host) return 0;
    opt = opt || {};
    var all = selectByAudience(opt.percent);
    host.innerHTML = "";
    if (!all.blocks.length) { host.style.display = "none"; return 0; }
    host.style.display = "";

    var segId = opt.segment !== undefined ? opt.segment : loadSegment();
    var sel = (segId && selectBySegment(opt.percent, segId)) || all;
    var chosen = sel !== all;

    if (BAND_INTROS[sel.band]) host.appendChild(el("p", "af-intro", BAND_INTROS[sel.band]));

    var picker = el("div", "af-picker");
    if (chosen) {
      var sw = el("button", "af-switch", "卒業年を選び直す");
      sw.type = "button";
      sw.addEventListener("click", function () {
        saveSegment(null);
        renderAll(host, { percent: opt.percent, placement: opt.placement, segment: null });
      });
      picker.appendChild(sw);
    } else {
      picker.appendChild(el("p", "af-picker-q", "卒業年を選ぶと、対象になる案内だけを表示します"));
      SEGMENTS.forEach(function (sg) {
        if (!selectBySegment(opt.percent, sg.id)) return;   // 案件の無い区分のボタンは出さない
        var btn = el("button", "af-pick", sg.label);
        btn.type = "button";
        btn.addEventListener("click", function () {
          saveSegment(sg.id);
          track("affiliate_segment_select", {
            segment: sg.id,
            score_band: all.band,
            placement: opt.placement || "unknown"
          });
          renderAll(host, { percent: opt.percent, placement: opt.placement, segment: sg.id });
        });
        picker.appendChild(btn);
      });
    }
    host.appendChild(picker);

    var drawn = 0;
    sel.blocks.forEach(function (b) {
      var slot = document.createElement("div");
      host.appendChild(slot);
      var ok = render(slot, {
        programs: b.programs,
        band: sel.band,
        placement: opt.placement,
        heading: b.heading,
        segment: sel.segment || "none"
      });
      if (ok) drawn++;
    });
    if (!drawn) host.style.display = "none";
    return drawn;
  }

  return {
    render: render,
    renderAll: renderAll,
    selectByAudience: selectByAudience,
    selectBySegment: selectBySegment,
    _segments: SEGMENTS,
    _valueFor: valueFor,
    selectByScore: selectByScore,
    scoreBand: scoreBand,
    _programs: PROGRAMS      // テスト用
  };
})();
