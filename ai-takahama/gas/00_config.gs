/**
 * AIたかはま 中継係（Google Apps Script）
 * 00_config.gs … 共通の設定と小道具
 *
 * 鍵（APIキー）はここに書かない。GASの「スクリプト プロパティ」に入れる。
 *   DIFY_APP_KEY          Difyアプリの鍵（会話用）
 *   DIFY_DATASET_KEY      Difyナレッジの鍵（ブログ投入用。使わないなら不要）
 *   DIFY_DATASET_ID       ブログを入れるナレッジのID（同上）
 *   ANTHROPIC_API_KEY     Claudeの鍵（伏せ字と分類用）
 *   ELEVENLABS_API_KEY    ElevenLabsの鍵（声。文字だけなら不要）
 *   ELEVENLABS_VOICE_ID   先生の声のID（同上）
 * 任意：CLAUDE_MODEL / ELEVENLABS_MODEL / DIFY_BASE_URL / BLOG_FEED_URL
 */

var TZ = 'Asia/Tokyo';

var SHEETS = {
  LOG: '会話ログ',
  AGG: '関心事集計',
  BLOG: '投入済み記事',
  SET: '設定',
  HIST: '切替え履歴'
};

var HEADERS = {
  '会話ログ': ['日付', '会話ID', '質問文（伏せ字後）', '分類', '要約', '使った出典', '文字数'],
  '関心事集計': ['週の開始日', '分類', '件数', '要約1', '要約2', '要約3', '要約を公開（はい／いいえ）'],
  '投入済み記事': ['記事URL', '公開日', 'タイトル', '月（yyyy-MM）', 'Dify文書ID', '結果', '処理日時', '本文（AI用）'],
  '設定': ['項目', '値', '説明'],
  '切替え履歴': ['日時', '停止か再開か', 'きっかけ', 'メモ']
};

// 「設定」シートの初期値。先生が触るのはこのシートだけ。
var DEFAULT_SETTINGS = [
  ['告示日', '', '例：2027-04-18。この日の0時から止まる'],
  ['投票日', '', '例：2027-04-25。翌日の0時に再開する'],
  ['強制停止', 'いいえ', '「はい」にすると1分以内に止まる'],
  ['通知先メール', '', '緊急の相談や切替えを知らせる先'],
  ['音声を使う', 'いいえ', '「はい」で声の読み上げを出す'],
  ['1日の質問上限', 500, 'これを超えたら翌日まで受付を止める'],
  ['1日の音声文字数上限', 60000, '声の利用料の使いすぎ防止'],
  ['こども家庭支援センターの電話', '', '緊急の定型文に入れる番号。区の公式サイトで確認したものを入れる'],
  ['本人への連絡先の案内', '公式サイトのお問い合わせフォームか、LINE公式アカウントからご連絡ください。', '「本人と話したい」への案内']
];

var CATEGORIES = ['子育て', '防災', 'まちづくり', 'DX', '福祉', '教育', '財政', 'その他'];

var LIMITS = {
  QUESTION_MAX_CHARS: 500,
  SETTINGS_CACHE_SEC: 60,
  ANSWER_CACHE_SEC: 600,
  RETRY_WAIT_MS: 3000,     // 断られたとき、やり直すまで待つ時間
  RETRY_WITHIN_MS: 40000   // 1回目がこれより長くかかったら、やり直さない
};

function prop_(key, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return (v === null || v === '') ? (fallback === undefined ? '' : fallback) : v;
}

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) throw new Error('シート「' + name + '」がありません。setup() を先に実行してください。');
  return sh;
}

/** 「設定」シートを {項目: 値} の形で読む。60秒だけ覚えておく（停止を1分以内に効かせるため）。 */
function settings_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('settings');
  if (hit) return JSON.parse(hit);
  var rows = sheet_(SHEETS.SET).getDataRange().getValues();
  var out = {};
  for (var i = 1; i < rows.length; i++) {
    var key = String(rows[i][0] || '').trim();
    if (!key) continue;
    var val = rows[i][1];
    if (val instanceof Date) val = Utilities.formatDate(val, TZ, 'yyyy-MM-dd');
    out[key] = val;
  }
  cache.put('settings', JSON.stringify(out), LIMITS.SETTINGS_CACHE_SEC);
  return out;
}

function today_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** その日の利用量を数える（質問の回数、音声の文字数）。上限を超えたら false。 */
function countUp_(name, amount, limit) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = 'count_' + name + '_' + today_();
    var now = Number(props.getProperty(key) || 0);
    if (limit && now + amount > Number(limit)) return false;
    props.setProperty(key, String(now + amount));
    return true;
  } finally {
    lock.releaseLock();
  }
}
