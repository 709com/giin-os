// GASの部品をまねた試験台。gas/*.gs をそのまま読み込み、外部（Dify・Claude・ElevenLabs）は偽物に差し替える。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function fmt(date, pattern) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(date).reduce((a, x) => (a[x.type] = x.value, a), {});
  const d = `${p.year}-${p.month}-${p.day}`;
  return pattern === 'yyyy-MM-dd' ? d : `${d} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}

function makeSheet(name) {
  const rows = [];
  return {
    name, rows,
    appendRow(r) { rows.push(r.slice()); },
    getLastRow() { return rows.length; },
    setFrozenRows() {},
    getDataRange() { return { getValues: () => rows.map(r => r.slice()) }; },
    getRange(row, col, nr, nc) {
      return { setValues(vals) { for (let i = 0; i < nr; i++) { while (rows.length < row + i) rows.push([]); for (let j = 0; j < nc; j++) rows[row - 1 + i][col - 1 + j] = vals[i][j]; } } };
    }
  };
}

function resp(code, body, bytes) {
  return { getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body), getBlob: () => ({ getBytes: () => bytes || [] }) };
}

function create(opts = {}) {
  const props = Object.assign({ DIFY_APP_KEY: 'app-test', ANTHROPIC_API_KEY: 'sk-test', ELEVENLABS_API_KEY: 'el-test', ELEVENLABS_VOICE_ID: 'voice1' }, opts.props);
  const cache = {};
  const sheets = {};
  const mails = [];
  const calls = [];
  const backends = Object.assign({
    dify(body) {
      if (/エラー/.test(body.query)) return resp(500, { message: 'boom' });
      if (/選挙に触れる答え/.test(body.query)) return resp(200, { answer: '次の区議選に立候補します。', conversation_id: 'c1', metadata: {} });
      return resp(200, {
        answer: '区は「他自治体の事例を研究する」と答えました。\n\n出典：本会議 2025-11-28 一般質問', conversation_id: 'c1',
        metadata: { retriever_resources: [
          { document_name: '本会議_2025-11-28.txt', dataset_name: '01_議会質問答弁', content: '会議：文京区令和7年11月定例議会（本会議）\n開催日：2025-11-28\n出典：文京区議会会議録 文京区令和7年11月定例議会 2025-11-28／https://www.city.bunkyo.tokyo.dbsr.jp/\n文章ID：kaigiroku:x:1\n\n【たかはまなおきの質問：たかはまなおき議員】\nおむつ定期便について  区長の見解を伺います', score: 0.9 },
          { document_name: '本会議_2025-11-28.txt', dataset_name: '01_議会質問答弁', content: '会議：文京区令和7年11月定例議会（本会議）\n開催日：2025-11-28\n出典：x／https://www.city.bunkyo.tokyo.dbsr.jp/\n\n重複', score: 0.8 }] }
      });
    },
    claude(body) {
      const q = body.messages[0].content.replace('質問文：\n', '');
      if (/Claude故障/.test(q)) return resp(529, { error: 'overloaded' });
      return resp(200, { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({
        masked: q.replace(/山田太郎/g, '【伏せ字】'), category: /おむつ|保育/.test(q) ? '子育て' : 'その他', summary: 'おむつ定期便の提案', urgent: /つらくて眠れない/.test(q), senkyo: /誰がいいと思う|情勢/.test(q) }) }] });
    },
    eleven() { return resp(200, '', [73, 68, 51]); }
  }, opts.backends);

  function route(req) {
    calls.push(req);
    const body = req.payload ? JSON.parse(req.payload) : {};
    if (req.url.includes('/chat-messages')) return backends.dify(body, req);
    if (req.url.includes('api.anthropic.com')) return backends.claude(body, req);
    if (req.url.includes('elevenlabs.io')) return backends.eleven(body, req);
    return resp(404, 'not found');
  }

  const ctx = {
    console: opts.quiet === false ? console : { log() {}, error() {} },
    JSON, Math, Date, String, Number, Object, Array, encodeURIComponent,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n)) }) },
    Utilities: { formatDate: (d, tz, p) => fmt(d, p), sleep() {}, getUuid: () => 'm-' + Math.random().toString(36).slice(2), base64Encode: b => Buffer.from(b).toString('base64') },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
    UrlFetchApp: { fetchAll: reqs => reqs.map(route), fetch: (url, o) => route(Object.assign({ url }, o)) },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({}) }
  };
  vm.createContext(ctx);
  const dir = path.join(__dirname, '..', process.env.GAS_DIR || 'gas');
  fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort().forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  ctx.setup();
  const setSetting = (key, value) => { const r = sheets['設定'].rows.find(x => x[0] === key); r[1] = value; delete cache.settings; };
  return {
    ctx, sheets, mails, calls, props, cache, setSetting,
    get: params => JSON.parse(ctx.doGet({ parameter: params || {} }).text),
    post: body => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text)
  };
}
module.exports = { create };
