/**
 * 04_blog.gs … ブログの新着を Dify のナレッジに入れる（毎朝）
 *
 * 文書の数を増やさないため、1か月ぶんを1つの文書にまとめる。
 * 記事に「#AI非掲載」と書いてあれば入れない。
 * ※ 公式サイトの実物では、まだ試していない（鍵とナレッジができてから試す）。
 */

var SEPARATOR = '\n=====\n'; // Dify側の「区切り記号」と合わせる

function dailyBlogIngest() {
  var feedUrl = prop_('BLOG_FEED_URL', 'https://takahamanaoki.com/feed');
  var res = UrlFetchApp.fetch(feedUrl, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('RSSを読めませんでした：' + res.getResponseCode());
  var items = parseFeed_(res.getContentText());

  var sh = sheet_(SHEETS.BLOG);
  var rows = sh.getDataRange().getValues().slice(1);
  var known = {};
  rows.forEach(function (r) { known[String(r[0])] = true; });

  var touchedMonths = {};
  var stamp = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  items.forEach(function (it) {
    if (known[it.url]) return;
    var excluded = it.body.indexOf('#AI非掲載') !== -1;
    sh.appendRow([it.url, it.date, it.title, it.date.slice(0, 7), '', excluded ? '除外' : '投入待ち', stamp,
      excluded ? '' : blogChunk(it).slice(0, 45000)]);
    if (!excluded) touchedMonths[it.date.slice(0, 7)] = true;
  });

  Object.keys(touchedMonths).forEach(function (month) { upsertMonth_(month); });
}

/** 1記事ぶんの文。先頭に共通の見出しを付ける。 */
function blogChunk(it) {
  return ['種別：活動報告', '日付：' + it.date, 'タイトル：' + it.title, 'URL：' + it.url, '', it.body].join('\n');
}

/** その月の記事をまとめて、Difyの文書を作るか書き換える。 */
function upsertMonth_(month) {
  var sh = sheet_(SHEETS.BLOG);
  var data = sh.getDataRange().getValues();
  var parts = [];
  var docId = '';
  var targets = [];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][3]) !== month || String(data[i][5]) === '除外') continue;
    if (data[i][7]) parts.push(String(data[i][7]));
    if (data[i][4]) docId = String(data[i][4]);
    targets.push(i + 1);
  }
  if (!parts.length) return;

  var base = prop_('DIFY_BASE_URL', 'https://api.dify.ai/v1') + '/datasets/' + prop_('DIFY_DATASET_ID');
  var name = '活動報告_' + month;
  var body = {
    name: name,
    text: parts.join(SEPARATOR),
    process_rule: {
      mode: 'custom',
      rules: {
        pre_processing_rules: [{ id: 'remove_extra_spaces', enabled: true }],
        segmentation: { separator: '=====', max_tokens: 1500 }
      }
    }
  };
  var url;
  if (docId) {
    url = base + '/documents/' + docId + '/update-by-text';
  } else {
    url = base + '/document/create-by-text';
    body.indexing_technique = 'high_quality';
  }
  var res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('DIFY_DATASET_KEY') },
    payload: JSON.stringify(body), muteHttpExceptions: true
  });
  var ok = res.getResponseCode() === 200;
  var newId = docId;
  if (ok) {
    try { newId = JSON.parse(res.getContentText()).document.id || docId; } catch (e) { /* そのまま */ }
  } else {
    console.error('Dify ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300));
  }
  targets.forEach(function (row) {
    sh.getRange(row, 5, 1, 2).setValues([[newId, ok ? (docId ? '更新' : '投入') : '失敗']]);
  });
}

function parseFeed_(xml) {
  var doc = XmlService.parse(xml);
  var channel = doc.getRootElement().getChild('channel');
  var ns = XmlService.getNamespace('content', 'http://purl.org/rss/1.0/modules/content/');
  return channel.getChildren('item').map(function (item) {
    var encoded = item.getChild('encoded', ns);
    var html = encoded ? encoded.getText() : (item.getChildText('description') || '');
    var d = new Date(item.getChildText('pubDate'));
    return {
      url: item.getChildText('link'),
      title: item.getChildText('title'),
      date: Utilities.formatDate(d, TZ, 'yyyy-MM-dd'),
      body: htmlToText(html)
    };
  });
}

/** 装飾を取り除いて本文だけにする（通信なし。test で確かめている）。 */
function htmlToText(html) {
  return String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#8217;|&#039;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
