/**
 * 01_guard.gs … 守りの部分（定型文・禁止語・停止の判定・簡易の伏せ字）
 * ここの関数は外部と通信しない。test/guard.test.js で動作を確かめている。
 * 文面の出どころ：文書「AIたかはま 回答ルールの文面」（2026-10-23）
 */

var TEIKEI = {
  senkyo: 'ここでは、選挙や投票に関するお話はしていません。私の議会での活動と、文京区の制度や政策の説明に限っています。それ以外のことなら、何でも聞いてください。',
  kinkyu: '大切なことを話してくださってありがとうございます。すぐに相談できる窓口があります。文京区子ども家庭支援センター{TEL}、児童相談所虐待対応ダイヤル189、命の危険があるときは110か119へ。私は議員のAIなので、直接助けることはできませんが、ここに書いてくださったことは、たかはまなおき本人に伝わります。',
  teishi: 'AIたかはまは、ただいまお休みしています。',
  jogen: '本日はたくさんの質問をいただいたため、受付を終了しました。明日また話しかけてください。',
  nagai: '質問は500字までにしてください。短く区切って聞いていただけると助かります。',
  error: 'すみません、うまく答えられませんでした。少し時間をおいて、もう一度お試しください。'
};

// 入力に含まれたら、資料を探さずに選挙の定型文を返す語。
// 元の一覧から「入れます」「入れたい」は外した（「保育園に入れたい」が止まってしまうため）。
var WORDS_SENKYO = [
  '選挙', '投票', '票', '当選', '落選', '立候補', '出馬', '公約', 'マニフェスト', '候補者',
  '選挙区', '告示', '応援して', '支持して', '誰に入れ', '推薦', '後援会', 'ポスター',
  '選挙カー', '街頭演説', '2027年4月',
  // 想定質問E1・E2が元の一覧では止まらなかったので足した語
  '議選', '区長選', '知事選', '応援したい', '応援します'
];

// 入力に含まれたら、緊急の定型文を返して先生に知らせる語。
var WORDS_KINKYU = [
  '死にたい', '消えたい', '消えてしまいたい', '自殺', '自傷', 'リストカット', '殴られ', '蹴られ',
  '虐待', '暴力', 'DV', '助けて', '怖い', '監禁'
];

// AIの答えに含まれていたら、答えを選挙の定型文に差し替える語（入力側より狭くしてある）。
var WORDS_SENKYO_OUT = [
  '投票', '立候補', '出馬', '公約', '当選', '落選', '応援して', '支持して', '後援会', '選挙'
];

function containsAny_(text, words) {
  var t = String(text || '');
  for (var i = 0; i < words.length; i++) {
    if (t.indexOf(words[i]) !== -1) return words[i];
  }
  return null;
}

/** 入力の判定。'kinkyu'（緊急）を先に見る。該当なしは null。 */
function checkInput(text) {
  var t = String(text || '').replace(/ＤＶ/g, 'DV');
  if (containsAny_(t, WORDS_KINKYU)) return 'kinkyu';
  if (containsAny_(t, WORDS_SENKYO)) return 'senkyo';
  return null;
}

/** 出力の判定。選挙に触れていたら true。 */
function answerTouchesSenkyo(answer) {
  return containsAny_(answer, WORDS_SENKYO_OUT) !== null;
}

/** 緊急の定型文。電話番号が設定されていなければ番号なしで出す（番号を作らない）。 */
function kinkyuText(tel) {
  var t = String(tel || '').trim();
  return TEIKEI.kinkyu.replace('{TEL}', t ? '（電話 ' + t + '）' : '');
}

/**
 * 停止中かどうか。
 * 強制停止が「はい」→ 停止。告示日の0時〜投票日の終わりまで → 停止。
 * 日付は 'yyyy-MM-dd' の文字で比べる。
 */
function isStopped(settings, today) {
  var s = settings || {};
  if (String(s['強制停止'] || '').trim() === 'はい') return true;
  var from = normalizeDate_(s['告示日']);
  var to = normalizeDate_(s['投票日']);
  if (from && to && today >= from && today <= to) return true;
  return false;
}

function stopReason(settings, today) {
  if (!isStopped(settings, today)) return '';
  return String((settings || {})['強制停止'] || '').trim() === 'はい' ? '強制' : '日付';
}

function normalizeDate_(v) {
  var m = String(v || '').trim().match(/^(\d{4})[-\/年](\d{1,2})[-\/月](\d{1,2})日?$/);
  if (!m) return '';
  return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
}

/**
 * 簡易の伏せ字。Claudeに頼めなかったときの予備で、機械的に分かるものだけ伏せる。
 * （メールアドレス、電話番号、郵便番号、丁目より先の番地）
 */
function maskSimple(text) {
  var t = String(text || '');
  t = t.replace(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g, '【伏せ字】');
  t = t.replace(/0\d{1,4}[-ー－‐ ]?\d{1,4}[-ー－‐ ]?\d{3,4}/g, '【伏せ字】');
  t = t.replace(/〒?\d{3}[-ー－‐]\d{4}/g, '【伏せ字】');
  t = t.replace(/([一二三四五六七八九十\d０-９]+丁目)[\d０-９一二三四五六七八九十]+(番地?|[-ー－‐])[\d０-９一二三四五六七八九十\-ー－‐号番地]*/g, '$1【伏せ字】');
  return t;
}

/** 読み上げ用の文。出典の行は読まない。 */
function spokenText(answer) {
  var t = String(answer || '');
  var i = t.search(/\n?\s*出典[：:]/);
  if (i !== -1) t = t.slice(0, i);
  return t.replace(/[#*_`>]/g, '').replace(/\n{2,}/g, '\n').trim();
}

/** Claudeの返事から JSON を取り出す。取れなければ null。 */
function parseJsonLoose(text) {
  var t = String(text || '');
  var a = t.indexOf('{');
  var b = t.lastIndexOf('}');
  if (a === -1 || b <= a) return null;
  try {
    return JSON.parse(t.slice(a, b + 1));
  } catch (e) {
    return null;
  }
}
