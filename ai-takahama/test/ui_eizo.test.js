// 映像つき（声なし）の試験。 node test/ui_eizo.test.js  （ffmpeg で色だけの動画を作って使う）
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-'));
for (const [n, c] of [['idle', 'green'], ['think', 'orange'], ['talk', 'blue']]) {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=${c}:s=160x160:d=1:r=10`, '-c:v', 'libvpx', path.join(dir, n + '.webm')]);
}
process.env.VIDEO_DIR = dir;
const { start } = require('./mock_server');

(async () => {
  const { server } = await start(8792);
  const browser = await chromium.launch();
  const errors = [];
  const shown = p => p.evaluate(() => ['idle', 'think', 'talk'].filter(n => getComputedStyle(document.getElementById('at-v-' + n)).display !== 'none' && document.querySelector('.at-face').offsetHeight > 0).join());
  const open = async (q, opt) => {
    const p = await browser.newPage(Object.assign({ viewport: { width: 390, height: 844 } }, opt));
    p.on('pageerror', e => errors.push(String(e)));
    await p.goto('http://localhost:8792/?mode=video' + (q || ''));
    await p.waitForSelector('.at-a');
    return p;
  };
  const ask = async (p, t) => { const n = await p.locator('.at-a').count(); await p.fill('#at-input', t); await p.click('#at-send'); return () => p.waitForFunction(k => document.querySelectorAll('.at-a').length > k, n); };
  try {
    let p = await open();
    const notice = await p.textContent('#at-notice');
    assert.ok(notice.includes('事前に撮影した本人の実写') && !notice.includes('声はAIで合成'));
    assert.strictEqual(await shown(p), 'idle');
    assert.ok(await p.evaluate(() => !document.getElementById('at-v-idle').paused));
    let done = await ask(p, 'おむつ定期便について教えて');
    assert.strictEqual(await shown(p), 'think');
    await done();
    assert.strictEqual(await shown(p), 'talk');
    assert.strictEqual(await p.textContent('#at-status'), '');
    await p.waitForFunction(() => document.querySelector('#ai-takahama').dataset.state === 'idle', null, { timeout: 8000 });
    assert.strictEqual(await shown(p), 'idle');
    // 緊急の相談では、話している動画を出さない
    done = await ask(p, 'もう消えてしまいたいです'); await done();
    assert.strictEqual(await shown(p), 'idle');
    assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
    await p.screenshot({ path: path.join(__dirname, 'shots', '5_eizo.png'), fullPage: true });
    // 動画が開けないときは文字だけで続ける
    p = await open('&broken=1');
    await p.waitForFunction(() => document.querySelector('.at-face').style.display === 'none');
    assert.ok(!(await p.textContent('#at-notice')).includes('実写'));
    done = await ask(p, 'おむつ定期便について教えて'); await done();
    // 「動きを減らす」設定では動かさない
    p = await open('', { reducedMotion: 'reduce' });
    assert.ok(await p.evaluate(() => document.getElementById('at-v-idle').paused));
    done = await ask(p, 'おむつ定期便について教えて'); await done();
    assert.strictEqual(await shown(p), 'idle');
    assert.deepStrictEqual(errors, []);
    console.log('映像つきの試験：すべて合格');
  } finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true }); }
})().catch(e => { console.error(e); process.exit(1); });
