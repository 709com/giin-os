// 対話ページの試験（本物のブラウザで動かす）。 node test/ui.test.js
const assert = require('node:assert');
const path = require('path');
const { chromium } = require('playwright');
const { start } = require('./mock_server');

(async () => {
  const { server, h } = await start(8791);
  const browser = await chromium.launch();
  const errors = [];
  const shot = n => path.join(__dirname, 'shots', n);
  require('fs').mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
  try {
    // 1) スマホ幅・文字だけ
    let page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://localhost:8791/');
    await page.waitForSelector('.at-a');
    assert.ok((await page.textContent('#at-notice')).includes('AIが答えています'));
    assert.ok(!(await page.textContent('#at-notice')).includes('声はAIで合成'));
    assert.ok(await page.isHidden('#at-voice'));
    await page.fill('#at-input', 'おむつ定期便について教えて');
    await page.click('#at-send');
    await page.waitForFunction(() => document.querySelector('#ai-takahama').dataset.state === 'thinking');
    await page.waitForFunction(() => document.querySelectorAll('.at-a').length === 2);
    assert.ok((await page.textContent('.at-a:last-child')).includes('研究する'));
    // 出典は閉じておき、ボタンで開く。答えの文には出典を重ねて書かない
    assert.strictEqual(await page.textContent('.at-src summary'), '出典を見る（1件）');
    assert.ok(await page.isHidden('.at-src a'));
    assert.ok(!(await page.evaluate(() => document.querySelector('.at-a:last-child').firstChild.textContent)).includes('出典'));
    await page.click('.at-src summary');
    assert.ok(await page.isVisible('.at-src a'));
    assert.ok((await page.textContent('.at-src')).includes('文京区令和7年11月定例議会 2025-11-28'));
    assert.strictEqual(await page.getAttribute('.at-src a', 'href'), 'https://www.city.bunkyo.tokyo.dbsr.jp/');
    assert.ok(!(await page.textContent('.at-src')).includes('おむつ'));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.strictEqual(wide, false, '横にはみ出している');
    await page.screenshot({ path: shot('1_sumaho_moji.png'), fullPage: true });
    // 選挙の質問 → 定型文
    await page.fill('#at-input', '誰に投票すればいいですか');
    await page.click('#at-send');
    await page.waitForFunction(() => document.querySelectorAll('.at-a').length === 3);
    assert.ok((await page.textContent('.at-a:last-child')).startsWith('ここでは、選挙や投票に関するお話はしていません'));
    // 質問に書いたタグは文字として出るだけ（ページを書き換えられない）
    await page.fill('#at-input', '<img src=x onerror="window.__x=1">');
    await page.click('#at-send');
    await page.waitForFunction(() => document.querySelectorAll('.at-a').length === 4);
    assert.strictEqual(await page.evaluate(() => window.__x), undefined);
    await page.close();

    // 2) 声あり・写真
    page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => { // 音は鳴らさず、再生の合図だけ記録する
      window.__played = [];
      HTMLMediaElement.prototype.play = function () { window.__played.push(this.src.slice(0, 22)); return Promise.resolve(); };
    });
    await page.goto('http://localhost:8791/?voice=1');
    await page.waitForSelector('.at-a');
    assert.ok((await page.textContent('#at-notice')).includes('声はAIで合成した本人の声です'));
    await page.click('#at-voice');
    assert.strictEqual(await page.getAttribute('#at-voice', 'aria-pressed'), 'true');
    await page.click('.at-suggest button');
    await page.waitForFunction(() => document.querySelector('#ai-takahama').dataset.state === 'talking');
    assert.ok((await page.evaluate(() => window.__played)).some(s => s.startsWith('data:audio/mpeg')));
    await page.screenshot({ path: shot('2_pc_koe.png'), fullPage: true });
    await page.close();
    assert.ok(h.calls.some(c => c.url.includes('elevenlabs')));

    // 3) 停止中
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto('http://localhost:8791/?stop=1');
    await page.waitForSelector('#at-closed:not([hidden])');
    assert.ok(await page.isHidden('#at-form'));
    await page.screenshot({ path: shot('3_teishi.png'), fullPage: true });
    await page.close();

    // 4) 関心事ページ
    h.sheets['関心事集計'].rows.push(['2026-12-07', '子育て', 12, '保育園の入りやすさ', '', '', 'はい'], ['2026-12-07', '防災', 5, '非公開の要約', '', '', 'いいえ']);
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto('http://localhost:8791/kanshin');
    await page.waitForSelector('.ak-row');
    const txt = await page.textContent('#at-kanshin');
    assert.ok(txt.includes('子育て') && txt.includes('12件') && txt.includes('保育園の入りやすさ'));
    assert.ok(!txt.includes('非公開の要約'));
    await page.screenshot({ path: shot('4_kanshin.png'), fullPage: true });
    await page.close();

    assert.deepStrictEqual(errors, []);
    console.log('対話ページの試験：すべて合格');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
