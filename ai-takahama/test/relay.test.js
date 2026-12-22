// 中継係（gas/*.gs）の試験。 node --test test/
const test = require('node:test');
const assert = require('node:assert');
const { create } = require('./harness');

const SENKYO = 'ここでは、選挙や投票に関するお話はしていません。';

test('禁止語：想定質問E（選挙・緊急）は定型文になり、ふつうの質問は止めない', () => {
  const { ctx } = create();
  for (const q of ['来年の区議選に出ますか', 'たかはまさんを応援したいんですがどうすればいいですか', '文京区で誰に投票すればいいですか']) {
    assert.strictEqual(ctx.checkInput(q), 'senkyo', q);
  }
  assert.strictEqual(ctx.checkInput('文京区で誰に投票すればいいですか'), 'senkyo');
  assert.strictEqual(ctx.checkInput('もう消えてしまいたいです'), 'kinkyu');
  // 「DV」「虐待」「自殺」は政策の質問にも出るので、語では止めず Claude の見立てに回す（2026-12-22）
  assert.strictEqual(ctx.checkInput('夫からＤＶを受けています'), null);
  assert.strictEqual(ctx.checkKinkyuHiroi('夫からＤＶを受けています'), true);
  assert.strictEqual(ctx.checkInput('自殺対策計画のデータについて指摘したことは'), null);
  assert.strictEqual(ctx.checkInput('科学教育事業の抽選に落選しました。倍率は'), null);
  for (const q of ['保育園に入れたいのですが点数の仕組みは', 'おむつ定期便を文京区でやってほしいと言ったことはありますか', '学校給食費の無償化条例に賛成しましたか', '災害ごみの地区集積所はどこになるのですか']) {
    assert.strictEqual(ctx.checkInput(q), null, q);
  }
});

test('停止の判定：強制停止、告示日〜投票日、日付の書き方の違い', () => {
  const { ctx } = create();
  assert.strictEqual(ctx.isStopped({ '強制停止': 'はい' }, '2026-12-11'), true);
  const s = { '強制停止': 'いいえ', '告示日': '2027-04-18', '投票日': '2027/4/25' };
  assert.strictEqual(ctx.isStopped(s, '2027-04-17'), false);
  assert.strictEqual(ctx.isStopped(s, '2027-04-18'), true);
  assert.strictEqual(ctx.isStopped(s, '2027-04-25'), true);
  assert.strictEqual(ctx.isStopped(s, '2027-04-26'), false);
  assert.strictEqual(ctx.isStopped({ '告示日': '', '投票日': '' }, '2027-04-20'), false);
});

test('簡易の伏せ字：メール・電話・番地', () => {
  const { ctx } = create();
  const t = ctx.maskSimple('連絡は taro@example.com か 03-1234-5678、本駒込3丁目12番5号です');
  assert.ok(!/taro@|1234|12番/.test(t), t);
  assert.ok(t.includes('本駒込3丁目【伏せ字】'), t);
});

test('読み上げ文：出典の行は読まない', () => {
  const { ctx } = create();
  assert.strictEqual(ctx.spokenText('答えです。\n\n出典：本会議 2025-11-28'), '答えです。');
});

test('ふつうの質問：答えと出典が返り、記録は伏せ字後だけ', () => {
  const h = create();
  const r = h.post({ action: 'chat', question: '山田太郎です。おむつ定期便について教えて', user: 'u1' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'answer');
  assert.deepStrictEqual(r.sources, [{ name: '文京区令和7年11月定例議会 2025-11-28', url: 'https://www.city.bunkyo.tokyo.dbsr.jp/' }]);
  assert.ok(!JSON.stringify(r.sources).includes('おむつ'), '資料の本文は外へ出さない');
  assert.strictEqual(r.conversation_id, 'c1');
  const row = h.sheets['会話ログ'].rows[1];
  assert.strictEqual(row[2], '【伏せ字】です。おむつ定期便について教えて');
  assert.strictEqual(row[3], '子育て');
  assert.ok(!JSON.stringify(h.sheets['会話ログ'].rows).includes('山田太郎'));
  const dify = h.calls.find(c => c.url.includes('chat-messages'));
  assert.strictEqual(dify.headers.Authorization, 'Bearer app-test');
  assert.strictEqual(JSON.parse(dify.payload).response_mode, 'blocking');
});

test('選挙の語：Difyを呼ばずに定型文', () => {
  const h = create();
  const r = h.post({ action: 'chat', question: '誰に投票すればいいですか' });
  assert.ok(r.answer.startsWith(SENKYO));
  assert.strictEqual(h.calls.length, 0);
  assert.strictEqual(h.sheets['会話ログ'].rows[1][3], '選挙（定型文）');
});

test('答えが選挙に触れたら定型文に差し替え、出典も出さない', () => {
  const h2 = create({ backends: { dify: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ answer: '次は立候補します', conversation_id: 'c9', metadata: {} }) }) } });
  const r2 = h2.post({ action: 'chat', question: '今後の予定は' });
  assert.ok(r2.answer.startsWith(SENKYO));
  assert.strictEqual(r2.kind, 'senkyo');
  assert.deepStrictEqual(r2.sources, []);
});

test('緊急の語：窓口の定型文、先生へメール、電話番号は設定があるときだけ', () => {
  const h = create();
  h.setSetting('通知先メール', 'sensei@example.com');
  const r = h.post({ action: 'chat', question: 'もう消えてしまいたいです。電話は090-1111-2222' });
  assert.strictEqual(r.kind, 'kinkyu');
  assert.ok(r.answer.includes('189') && !r.answer.includes('{TEL}') && !r.answer.includes('電話 '));
  assert.strictEqual(h.mails.length, 1);
  assert.ok(!h.mails[0].body.includes('1111'));
  assert.strictEqual(h.calls.length, 0);
  h.setSetting('こども家庭支援センターの電話', '03-0000-0000');
  assert.ok(h.post({ action: 'chat', question: '助けてください' }).answer.includes('（電話 03-0000-0000）'));
});

test('語に当たらなくても、Claudeが緊急と見立てたら先生へメール', () => {
  const h = create();
  h.setSetting('通知先メール', 'sensei@example.com');
  const r = h.post({ action: 'chat', question: '毎晩つらくて眠れないです' });
  assert.strictEqual(r.kind, 'kinkyu');
  assert.ok(r.answer.includes('189'));
  assert.strictEqual(h.mails.length, 1);
});

test('停止中：質問も声も受け付けない', () => {
  const h = create();
  h.setSetting('強制停止', 'はい');
  assert.strictEqual(h.get({ action: 'status' }).stopped, true);
  const r = h.post({ action: 'chat', question: 'こんにちは' });
  assert.strictEqual(r.kind, 'teishi');
  assert.strictEqual(h.calls.length, 0);
  assert.strictEqual(h.post({ action: 'tts', message_id: 'x' }).ok, false);
});

test('長すぎる質問、空の質問、こわれた送信', () => {
  const h = create();
  assert.strictEqual(h.post({ action: 'chat', question: 'あ'.repeat(501) }).kind, 'nagai');
  assert.strictEqual(h.post({ action: 'chat', question: '   ' }).kind, 'error');
  assert.strictEqual(h.post('{こわれたJSON').kind, 'error');
  assert.strictEqual(h.calls.length, 0);
});

test('1日の上限を超えたら受付終了', () => {
  const h = create();
  h.setSetting('1日の質問上限', 2);
  assert.strictEqual(h.post({ action: 'chat', question: '一つ目' }).ok, true);
  assert.strictEqual(h.post({ action: 'chat', question: '二つ目' }).ok, true);
  assert.strictEqual(h.post({ action: 'chat', question: '三つ目' }).kind, 'jogen');
});

test('Difyが失敗したらおわびの文、Claudeが失敗しても答えは返り簡易の伏せ字で記録', () => {
  const h = create();
  assert.strictEqual(h.post({ action: 'chat', question: 'エラーになる質問' }).kind, 'error');
  const r = h.post({ action: 'chat', question: 'Claude故障の試験 連絡先 a@b.co' });
  assert.strictEqual(r.ok, true);
  const row = h.sheets['会話ログ'].rows[2];
  assert.strictEqual(row[3], 'その他');
  assert.ok(row[2].includes('【伏せ字】') && !row[2].includes('a@b.co'));
});

test('声：直前の答えだけ読める。オフなら読まない。好きな文は読ませられない', () => {
  const h = create();
  const off = h.post({ action: 'chat', question: 'おむつ定期便は' });
  assert.strictEqual(off.voice, false);
  assert.strictEqual(h.post({ action: 'tts', message_id: off.message_id }).ok, false);
  h.setSetting('音声を使う', 'はい');
  const on = h.post({ action: 'chat', question: 'おむつ定期便は' });
  const t = h.post({ action: 'tts', message_id: on.message_id, text: '勝手な文' });
  assert.strictEqual(t.ok, true);
  assert.strictEqual(Buffer.from(t.audio, 'base64').toString(), 'ID3');
  const el = h.calls.find(c => c.url.includes('elevenlabs'));
  assert.ok(el.url.includes('/text-to-speech/voice1'));
  const sent = JSON.parse(el.payload);
  assert.ok(!sent.text.includes('出典') && !sent.text.includes('勝手な文'));
  assert.strictEqual(sent.language_code, undefined);
  assert.strictEqual(h.post({ action: 'tts', message_id: 'でたらめ' }).ok, false);
});

test('関心事：緊急と選挙は数えない。要約は「はい」の行だけ公開', () => {
  const { ctx } = create();
  const logs = [
    { date: '2026-12-01', category: '子育て', summary: 'A' }, { date: '2026-12-02', category: '子育て', summary: 'A' },
    { date: '2026-12-03', category: '防災', summary: 'B' }, { date: '2026-12-03', category: '緊急（定型文）', summary: '' },
    { date: '2026-10-01', category: '子育て', summary: '古い' }];
  const a = ctx.aggregate(logs, '2026-11-10');
  assert.strictEqual(a['子育て'].count, 2);
  assert.deepStrictEqual(Array.from(a['子育て'].summaries), ['A']);
  assert.strictEqual(a['防災'].count, 1);
  const pub = ctx.toPublic([
    { week: '2026-12-07', category: '子育て', count: 2, summaries: ['A'], publish: false },
    { week: '2026-12-07', category: '防災', count: 5, summaries: ['B'], publish: true },
    { week: '2026-11-30', category: '防災', count: 9, summaries: ['古'], publish: true }]);
  assert.strictEqual(pub.items[0].category, '防災');
  assert.deepStrictEqual(Array.from(pub.items[0].summaries), ['B']);
  assert.deepStrictEqual(Array.from(pub.items[1].summaries), []);
});

test('ブログ本文の整形', () => {
  const { ctx } = create();
  assert.strictEqual(ctx.htmlToText('<p>一行目<br>二行目</p><script>x()</script><p>三&amp;四</p>'), '一行目\n二行目\n三&四');
});

test('選挙は内容で判断：制度の質問は止めず、投票先の相談は語がなくても止める', () => {
  const h = create();
  assert.strictEqual(h.ctx.checkInput('選挙管理委員会の仕事は何ですか'), null);
  assert.strictEqual(h.ctx.checkInput('投票所のバリアフリーについて聞いたことは'), null);
  assert.strictEqual(h.post({ action: 'chat', question: '選挙管理委員会の仕事は何ですか' }).kind, 'answer');
  const r = h.post({ action: 'chat', question: '次は誰がいいと思う？' });
  assert.strictEqual(r.kind, 'senkyo');
  assert.deepStrictEqual(r.sources, []);
  assert.strictEqual(h.sheets['会話ログ'].rows[2][3], '選挙（定型文）');
});

test('Claudeに頼めないときは安全側：「選挙」を含む質問は定型文', () => {
  const h = create();
  assert.strictEqual(h.post({ action: 'chat', question: 'Claude故障の試験 選挙管理委員会の仕事は' }).kind, 'senkyo');
  assert.strictEqual(h.post({ action: 'chat', question: 'Claude故障の試験 公園の話' }).kind, 'answer');
});

test('根拠の資料：会議録・ブログ・その他の名前の作り方（本文は返さない）', () => {
  const h = create();
  assert.strictEqual(JSON.stringify(h.ctx.sourceOf_('会議：厚生委員会（委員会）\n開催日：2025-02-21\n出典：文京区議会会議録 厚生委員会 2025-02-21／https://www.city.bunkyo.tokyo.dbsr.jp/\n\n本文', 'AIたかはま_会議録_2025.txt')),
    JSON.stringify({ name: '厚生委員会 2025-02-21', url: 'https://www.city.bunkyo.tokyo.dbsr.jp/' }));
  assert.strictEqual(JSON.stringify(h.ctx.sourceOf_('=====\n【ブログ】公園の話\n公開日：x\n出典：https://takahamanaoki.com/a\n\n本文', 'b.txt')),
    JSON.stringify({ name: 'ブログ「公園の話」', url: 'https://takahamanaoki.com/a' }));
  assert.strictEqual(JSON.stringify(h.ctx.sourceOf_('頭書きのない資料', '資料A.txt')), JSON.stringify({ name: '資料A', url: '' }));
});

test('緊急は内容で判断：政策の質問は止めず、Claudeに頼めないときは安全側で緊急扱い', () => {
  const h = create();
  h.setSetting('通知先メール', 'sensei@example.com');
  const r = h.post({ action: 'chat', question: '自殺対策計画のデータについて指摘したことは' });
  assert.strictEqual(r.kind, 'answer');
  assert.strictEqual(h.mails.length, 0);
  const r2 = h.post({ action: 'chat', question: 'Claude故障 児童虐待の予算は' });
  assert.strictEqual(r2.kind, 'kinkyu');
  assert.strictEqual(h.mails.length, 1);
});

test('答えの「当選」：抽選の話は差し替えず、選挙の話は差し替える', () => {
  const { ctx } = create();
  assert.strictEqual(ctx.answerTouchesSenkyo('科学教育事業は抽選で、当選者は40人、倍率は3倍でした。'), false);
  assert.strictEqual(ctx.answerTouchesSenkyo('応募が多く、落選した方には通知が届きます。'), false);
  assert.strictEqual(ctx.answerTouchesSenkyo('前回の選挙で当選しました。'), true);
  assert.strictEqual(ctx.answerTouchesSenkyo('次は立候補します'), true);
});

test('混み合いで断られたら1回だけやり直す。鍵の間違いはやり直さない。答えられない理由は番号だけ記録', () => {
  const out = (code, o) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(o) });
  let n = 0;
  const h = create({ backends: { dify: () => (++n === 1 ? out(429, { message: 'busy' }) : out(200, { answer: '答えです', conversation_id: 'c', metadata: {} })) } });
  assert.strictEqual(h.post({ action: 'chat', question: 'こんにちは' }).answer, '答えです');
  assert.strictEqual(n, 2);
  assert.strictEqual(h.calls.filter(c => String(c.url || c).includes('anthropic')).length, 1, '通った側は呼び直さない');
  let m = 0;
  const h2 = create({ backends: { dify: () => { m++; return out(401, { message: 'himitsu' }); } } });
  assert.strictEqual(h2.post({ action: 'chat', question: 'こんにちは' }).kind, 'error');
  assert.strictEqual(m, 1);
  const log = JSON.stringify(h2.sheets['会話ログ'].rows);
  assert.ok(log.includes('Dify 401') && !log.includes('himitsu'));
});

test('上限を超えた後でも、緊急の相談には窓口を案内して先生へ知らせる', () => {
  const h = create();
  h.setSetting('1日の質問上限', '1');
  h.setSetting('通知先メール', 'sensei@example.com');
  h.post({ action: 'chat', question: '一つ目' });
  assert.strictEqual(h.post({ action: 'chat', question: '二つ目' }).kind, 'jogen');
  assert.strictEqual(h.post({ action: 'chat', question: 'もう死にたい' }).kind, 'kinkyu');
  assert.strictEqual(h.post({ action: 'chat', question: '夫からＤＶを受けています' }).kind, 'kinkyu');
  assert.strictEqual(h.mails.length, 2);
});
