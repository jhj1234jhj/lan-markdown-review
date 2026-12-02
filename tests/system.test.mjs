import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';

const tempDir = () => mkdtempSync(join(tmpdir(), 'lan-system-'));
const launch = async dataDir => { const app = createApp({ dataDir, seed: false }); await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.url = `http://127.0.0.1:${app.server.address().port}`; return app; };
const request = async (app, path, method = 'GET', body, cookie, headers = {}) => {
  const r = await fetch(app.url + path, { method, headers: { 'Content-Type': 'application/json', 'X-Review-Request': '1', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const isJson = r.headers.get('content-type')?.includes('application/json');
  return { status: r.status, body: isJson ? await r.json() : await r.text(), headers: r.headers };
};
const session = async (app, name) => (await request(app, '/api/session', 'POST', { name })).headers.get('set-cookie').split(';')[0];
const comment = (app, id, cookie, body) => request(app, `/api/documents/${id}/comments`, 'POST', {
  version: body.version, body: body.body, quote: body.quote, selectors: [{ type: 'TextQuoteSelector', exact: body.quote, prefix: body.prefix ?? '', suffix: body.suffix ?? '' }], sourceLine: body.sourceLine ?? 3,
}, cookie);

test('system: 评审全链路（提交 → 批注 → 修改 → 导出/全量接口）', async () => {
  const app = await launch(tempDir());
  try {
    const account = await request(app, '/api/accounts', 'POST', { account: 'sysdemo', name: '系统测试' });
    const auth = { Authorization: `Bearer ${account.body.token}` };
    const created = await request(app, '/api/service/documents', 'POST', { filename: '方案.md', markdown: '# 方案\n\n第一版正文。\n\n请评审。\n' }, undefined, auth);
    assert.equal(created.status, 201);
    const id = created.body.id, short = created.body.shortId;
    const cookie = await session(app, '审阅者');

    const c1 = await comment(app, id, cookie, { version: 1, body: '这句要改。', quote: '第一版正文。', sourceLine: 3 });
    const c2 = await comment(app, id, cookie, { version: 1, body: '整体再紧凑些。', quote: '请评审。', sourceLine: 5 });
    assert.equal(c1.status, 201); assert.equal(c2.status, 201);
    await request(app, `/api/comments/${c1.body.id}`, 'PATCH', { status: 'agreed' }, cookie);
    await request(app, `/api/comments/${c2.body.id}`, 'PATCH', { status: 'rejected' }, cookie);
    await request(app, `/api/comments/${c1.body.id}/replies`, 'POST', { body: '同意，我来改。' }, cookie);

    const v2 = await request(app, `/api/service/documents/${short}/revisions`, 'POST', { baseVersion: 1, markdown: '# 方案\n\n第二版正文。\n' }, undefined, auth);
    assert.equal(v2.status, 201);
    const c3 = await comment(app, id, cookie, { version: 2, body: '第二版还有个小问题。', quote: '第二版正文。', sourceLine: 3 });
    assert.equal(c3.status, 201);

    const bundle = await request(app, `/api/service/documents/${short}?include=all`);
    assert.equal(bundle.status, 200);
    assert.match(bundle.body.content, /第二版正文/);
    assert.equal(bundle.body.changes.length, 1);
    assert.equal(bundle.body.versions.length, 2);
    assert.equal(bundle.body.comments.length, 1);
    assert.equal(bundle.body.comments[0].status, 'pending');

    const md = await request(app, `/api/documents/${id}/export?v=2&format=md`);
    assert.match(md.body, /## 当前正文/);
    assert.match(md.body, /## 文档修改/);
    assert.match(md.body, /## 评审意见/);
    assert.match(md.body, /第二版还有个小问题/);
    assert.doesNotMatch(md.body, /这句要改/);
    assert.match(md.body, /批注：第二版还有个小问题/);

    const json = await request(app, `/api/documents/${id}/export?v=2&format=json`);
    assert.equal(json.body.schema, 'lan-review/2');
    assert.equal(json.body.comments[0].status, 'pending');
    assert.equal(json.body.comments[0].context.line, 3);
    assert.equal(json.body.changes[0].from, 1);
    assert.equal(json.body.changes[0].to, 2);
  } finally { await app.close(); }
});

test('system: 全部意见都导出，包含未批注且带状态与上下文', async () => {
  const app = await launch(tempDir());
  try {
    const cookie = await session(app, '状态审阅');
    const created = await request(app, '/api/documents', 'POST', { filename: '状态.md', markdown: '# 状态\n\n甲句。\n\n乙句。\n\n丙句。\n' }, cookie);
    const id = created.body.id;
    const items = [
      { body: '未批注意见', quote: '甲句。', sourceLine: 3 },
      { body: '同意意见', quote: '乙句。', sourceLine: 5 },
      { body: '拒绝意见', quote: '丙句。', sourceLine: 7 },
    ];
    const ids = [];
    for (const item of items) ids.push((await comment(app, id, cookie, { version: 1, ...item })).body.id);
    await request(app, `/api/comments/${ids[1]}`, 'PATCH', { status: 'agreed' }, cookie);
    await request(app, `/api/comments/${ids[2]}`, 'PATCH', { status: 'rejected' }, cookie);

    const md = await request(app, `/api/documents/${id}/export?v=1&format=md`);
    assert.match(md.body, /未批注意见/);
    assert.match(md.body, /同意意见/);
    assert.match(md.body, /拒绝意见/);
    assert.match(md.body, /【甲句。】/);
    assert.match(md.body, /上下文（原文第 3 行）/);

    const json = await request(app, `/api/documents/${id}/export?v=1&format=json`);
    assert.deepEqual(json.body.comments.map(c => c.status).sort(), ['agreed', 'pending', 'rejected']);
    for (const item of json.body.comments) assert.ok(item.context && item.context.before !== undefined);
  } finally { await app.close(); }
});

test('system: 重复出现的引用按 sourceLine 选取最近的上下文', async () => {
  const app = await launch(tempDir());
  try {
    const cookie = await session(app, '重复引用');
    const markdown = '# 重复\n\n目标。\n\n中间段落。\n\n目标。\n';
    const created = await request(app, '/api/documents', 'POST', { filename: '重复.md', markdown }, cookie);
    const id = created.body.id;
    const first = await comment(app, id, cookie, { version: 1, body: '第一个目标', quote: '目标。', sourceLine: 3 });
    const second = await comment(app, id, cookie, { version: 1, body: '第二个目标', quote: '目标。', sourceLine: 7 });
    assert.equal(first.status, 201); assert.equal(second.status, 201);

    const json = await request(app, `/api/documents/${id}/export?v=1&format=json`);
    const firstContext = json.body.comments[0].context;
    const secondContext = json.body.comments[1].context;
    assert.equal(firstContext.line, 3);
    assert.equal(secondContext.line, 7);
    assert.match(secondContext.before, /中间段落/);
  } finally { await app.close(); }
});

test('system: 引用在当前版本找不到时回退选择器前后缀', async () => {
  const app = await launch(tempDir());
  try {
    const cookie = await session(app, '旧引用');
    const created = await request(app, '/api/documents', 'POST', { filename: '旧.md', markdown: '# 旧\n\n新版文字。\n' }, cookie);
    const id = created.body.id;
    const made = await comment(app, id, cookie, { version: 1, body: '旧文字的意见', quote: '旧版文字。', prefix: '前面', suffix: '后面', sourceLine: 3 });
    assert.equal(made.status, 201);

    const json = await request(app, `/api/documents/${id}/export?v=1&format=json`);
    assert.equal(json.body.comments[0].context.line, 3);
    assert.equal(json.body.comments[0].context.before, '前面');
    assert.equal(json.body.comments[0].context.after, '后面');
  } finally { await app.close(); }
});

test('system: include=all 返回图片清单与字节数', async () => {
  const app = await launch(tempDir());
  try {
    const account = await request(app, '/api/accounts', 'POST', { account: 'assetdemo', name: '图片' });
    const auth = { Authorization: `Bearer ${account.body.token}` };
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const created = await request(app, '/api/service/documents', 'POST', { filename: '图.md', markdown: '# 图\n\n![x](a.png)\n', assets: [{ path: 'a.png', mime: 'image/png', data: png }] }, undefined, auth);
    assert.equal(created.status, 201);
    const bundle = await request(app, `/api/service/documents/${created.body.shortId}?include=all`);
    assert.equal(bundle.body.assets.length, 1);
    assert.equal(bundle.body.assets[0].path, 'a.png');
    assert.ok(bundle.body.assets[0].bytes > 0);
  } finally { await app.close(); }
});
