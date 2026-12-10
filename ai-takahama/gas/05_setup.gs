/**
 * 05_setup.gs … 最初に1回だけ動かすもの
 *   setup()          シートを作る（すでにあるシートや値は消さない）
 *   installTriggers() 毎日・毎週の自動実行を登録する（ブログの投入は含めない）
 *   installBlogTrigger() ブログの自動投入を登録する（Difyの鍵とナレッジができてから）
 *   selfCheck()      鍵と設定がそろっているかを一覧で出す（鍵の中身は表示しない）
 */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS[name]);
      sh.setFrozenRows(1);
    }
  });
  var set = ss.getSheetByName(SHEETS.SET);
  var have = {};
  set.getDataRange().getValues().forEach(function (r) { have[String(r[0])] = true; });
  DEFAULT_SETTINGS.forEach(function (row) {
    if (!have[row[0]]) set.appendRow(row);
  });
}

function installTriggers() {
  removeTriggers_(['weeklyAggregate', 'dailyStopCheck']);
  ScriptApp.newTrigger('weeklyAggregate').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).create();
  ScriptApp.newTrigger('dailyStopCheck').timeBased().everyDays(1).atHour(0).nearMinute(5).create();
}

function installBlogTrigger() {
  removeTriggers_(['dailyBlogIngest']);
  ScriptApp.newTrigger('dailyBlogIngest').timeBased().everyDays(1).atHour(5).create();
}

function removeTriggers_(names) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (names.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
}

function selfCheck() {
  var keys = ['DIFY_APP_KEY', 'ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID',
    'DIFY_DATASET_KEY', 'DIFY_DATASET_ID'];
  var lines = keys.map(function (k) { return k + '：' + (prop_(k) ? '入っています' : '未設定'); });
  var s = settings_();
  lines.push('停止中か：' + (isStopped(s, today_()) ? 'はい' : 'いいえ'));
  lines.push('音声を使う：' + (s['音声を使う'] || '未設定'));
  lines.push('通知先メール：' + (s['通知先メール'] ? '入っています' : '未設定'));
  lines.push('告示日〜投票日：' + (s['告示日'] || '未設定') + ' 〜 ' + (s['投票日'] || '未設定'));
  console.log(lines.join('\n'));
  return lines.join('\n');
}
