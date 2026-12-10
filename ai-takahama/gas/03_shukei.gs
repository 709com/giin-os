/**
 * 03_shukei.gs … 「みなさんの関心事」の集計と、停止・再開の記録
 *
 * 公開のしかた（安全側）
 *   分類ごとの件数は自動で公開する。
 *   代表的な質問の要約は、「関心事集計」シートで先生が「はい」にした行だけ公開する。
 *   質問の原文・日時・会話IDは公開しない。「緊急」「選挙」の行は集計に入れない。
 */

/** 毎週月曜に動かす。過去30日ぶんを数えて「関心事集計」に書く。 */
function weeklyAggregate() {
  var rows = sheet_(SHEETS.LOG).getDataRange().getValues();
  var since = Utilities.formatDate(new Date(Date.now() - 30 * 86400000), TZ, 'yyyy-MM-dd');
  var result = aggregate(rows.slice(1).map(function (r) {
    var d = r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd') : String(r[0]);
    return { date: d, category: String(r[3]), summary: String(r[4] || '') };
  }), since);

  var week = today_();
  var sh = sheet_(SHEETS.AGG);
  var out = CATEGORIES.map(function (c) {
    var x = result[c];
    return [week, c, x.count, x.summaries[0] || '', x.summaries[1] || '', x.summaries[2] || '', 'いいえ'];
  });
  sh.getRange(sh.getLastRow() + 1, 1, out.length, out[0].length).setValues(out);
  CacheService.getScriptCache().remove('kanshin');
}

/** 数えるだけの部分（通信なし。test で確かめている）。 */
function aggregate(logs, since) {
  var result = {};
  CATEGORIES.forEach(function (c) { result[c] = { count: 0, summaries: [] }; });
  for (var i = logs.length - 1; i >= 0; i--) {
    var l = logs[i];
    if (!l.date || l.date < since) continue;
    var slot = result[l.category];
    if (!slot) continue; // 「緊急（定型文）」「選挙（定型文）」などは数えない
    slot.count++;
    if (l.summary && slot.summaries.length < 3 && slot.summaries.indexOf(l.summary) === -1) {
      slot.summaries.push(l.summary);
    }
  }
  return result;
}

/** サイトの「関心事」ページに渡す中身。最新の週だけ。 */
function kanshinPublic_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('kanshin');
  if (hit) return JSON.parse(hit);
  var rows = sheet_(SHEETS.AGG).getDataRange().getValues().slice(1);
  var out = toPublic(rows.map(function (r) {
    return {
      week: r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd') : String(r[0]),
      category: String(r[1]), count: Number(r[2] || 0),
      summaries: [r[3], r[4], r[5]].map(String).filter(function (x) { return x; }),
      publish: String(r[6] || '').trim() === 'はい'
    };
  }));
  cache.put('kanshin', JSON.stringify(out), 600);
  return out;
}

function toPublic(rows) {
  var latest = '';
  rows.forEach(function (r) { if (r.week > latest) latest = r.week; });
  var items = rows.filter(function (r) { return r.week === latest; }).map(function (r) {
    return { category: r.category, count: r.count, summaries: r.publish ? r.summaries : [] };
  });
  items.sort(function (a, b) { return b.count - a.count; });
  return { ok: true, as_of: latest, period_days: 30, items: items };
}

/**
 * 毎日0時すぎに動かす。停止・再開が切り替わった日に、履歴を残して先生にメールする。
 * 実際に止めるのは chat_() の中の判定で、こちらは記録と通知だけ。
 */
function dailyStopCheck() {
  var s = settings_();
  var now = isStopped(s, today_()) ? '停止' : '稼働';
  var props = PropertiesService.getScriptProperties();
  var before = props.getProperty('last_state') || '稼働';
  if (now === before) return;
  props.setProperty('last_state', now);
  var what = now === '停止' ? '停止' : '再開';
  var why = stopReason(s, today_()) || '日付';
  sheet_(SHEETS.HIST).appendRow([Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), what, why, '']);
  var to = String(s['通知先メール'] || '').trim();
  if (to) {
    MailApp.sendEmail(to, '【AIたかはま】' + what + 'しました',
      'AIたかはまを' + what + 'しました（きっかけ：' + why + '）。\n' +
      '公式サイトのページは、' + (now === '停止' ? '「お休みしています」の表示' : '対話できる表示') + 'になっています。');
  }
}
