import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
const tempDir = () => mkdtempSync(join(tmpdir(), 'lan-review-'));
const launch = async dataDir => { const app = createApp({ dataDir, seed:false }); await new Promise(r=>app.server.listen(0,'127.0.0.1',r)); app.url = `http://127.0.0.1:${app.server.address().port}`; return app; };
const request = async (app, path, method = 'GET', body, cookie, headers = {}) => {
  const r = await fetch(app.url + path, {method,headers:{'Content-Type':'application/json','X-Review-Request':'1',...(cookie?{Cookie:cookie}:{}),...headers},body:body === undefined ? undefined : JSON.stringify(body)});
  const json = r.headers.get('content-type')?.includes('application/json'); return { status:r.status, body:json ? await r.json() : await r.text(), headers:r.headers };
};
test('two reviewers, live notifications, replies, exports, revision isolation and restart persistence', async () => {
  const dir = tempDir();
  let app = await launch(dir);
  let sse, reader;
  try {
    const alice = await request(app,'/api/session','POST',{name:'审阅者甲'}), bob = await request(app,'/api/session','POST',{name:'审阅者乙'});
    const a = alice.headers.get('set-cookie').split(';')[0], b = bob.headers.get('set-cookie').split(';')[0];
    assert.notEqual(a,b);
    const created = await request(app,'/api/documents','POST',{filename:'方案.md',markdown:'# 方案\n\n这一段需要讨论。\n'},a); assert.equal(created.status,201);
    const id = created.body.id;
    sse = new AbortController();
    const stream = await fetch(app.url+`/api/documents/${id}/events`,{signal:sse.signal}); reader = stream.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /event: ready/);
    const result = await request(app,`/api/documents/${id}/comments`,'POST',{version:1,body:'建议补充验收标准。',quote:'这一段需要讨论。',selectors:[{type:'TextQuoteSelector',exact:'这一段需要讨论。',prefix:'',suffix:''}],sourceLine:3},a);
    assert.equal(result.status,201); const cid = result.body.id;
    const next = await Promise.race([reader.read(), new Promise((_,reject)=>setTimeout(()=>reject(new Error('SSE notification timed out')),2000))]);
    assert.match(new TextDecoder().decode(next.value), /event: update/);
    const received = await request(app,`/api/documents/${id}/comments?v=1`,'GET',undefined,b); assert.equal(received.body[0].body,'建议补充验收标准。');
    assert.equal((await request(app,`/api/comments/${cid}/replies`,'POST',{body:'同意，我来补充。'},b)).status,201);
    assert.equal((await request(app,`/api/comments/${cid}`,'PATCH',{body:'冒充作者'},b)).status,403);
    assert.equal((await request(app,`/api/comments/${cid}`,'PATCH',{status:'agreed'},b)).status,200);
    assert.equal((await request(app,`/api/documents/${id}/export?v=1&format=json&status=pending`)).body.comments.length,0);
    let exported = await request(app,`/api/documents/${id}/export?v=1&format=md`); assert.match(exported.body,/同意，我来补充/); assert.match(exported.body,/同意/);
    assert.match(exported.body, /## 当前正文/);
    assert.match(exported.body, /这一段需要讨论。/);
    assert.match(exported.body, /上下文（原文第 \d+ 行）/);
    assert.match(exported.body, /【这一段需要讨论。】/);
    assert.match(exported.body, /批注：建议补充验收标准。/);
    assert.match(exported.body, /首个版本，暂无修改记录/);
    const exportContext = await request(app,`/api/documents/${id}/export?v=1&format=json`);
    assert.ok(exportContext.body.comments[0].context.before.length > 0);
    assert.equal((await request(app,`/api/comments/${cid}`,'PATCH',{status:'rejected'},b)).status,200);
    assert.equal((await request(app,`/api/documents/${id}/export?v=1&format=json`)).body.comments[0].status,'rejected');
    assert.equal((await request(app,`/api/comments/${cid}`,'PATCH',{status:'pending'},b)).status,200);
    assert.equal((await request(app,`/api/documents/${id}/export?v=1&format=json&status=pending`)).body.comments.length,1);
    const v2 = await request(app,`/api/documents/${id}/revisions`,'POST',{baseVersion:1,filename:'方案.md',markdown:'# 方案\n\n已补充验收标准。'},a); assert.equal(v2.status,201);
    const exportV2 = await request(app,`/api/documents/${id}/export?v=2&format=json`);
    assert.match(exportV2.body.document.markdown, /已补充验收标准/);
    assert.equal(exportV2.body.schema, 'lan-review/2');
    assert.equal(exportV2.body.changes.length, 1);
    assert.equal(exportV2.body.changes[0].from, 1);
    assert.equal(exportV2.body.changes[0].to, 2);
    assert.ok(exportV2.body.changes[0].ops.some(op => op.type === 'insert' && op.lines.includes('已补充验收标准。')));
    const mdV2 = await request(app,`/api/documents/${id}/export?v=2&format=md`);
    assert.match(mdV2.body, /## 当前正文/);
    assert.match(mdV2.body, /## 文档修改/);
    assert.match(mdV2.body, /v1 → v2/);
    assert.match(mdV2.body, /\+1 行/);
    assert.match(mdV2.body, /\+ 已补充验收标准。/);
    assert.equal((await request(app,`/api/documents/${id}/comments?v=2`)).body.length,0);
    assert.equal((await request(app,`/api/documents/${id}/comments?v=1`)).body.length,1);
    assert.equal((await request(app,`/api/documents/${id}/revisions`,'POST',{baseVersion:1,markdown:'错误并发覆盖'},b)).status,409);
    const diff = await request(app,`/api/documents/${id}/diff?from=1&to=2`); assert.equal(diff.status,200);
    assert.equal(diff.body.from.version,1); assert.equal(diff.body.to.version,2);
    assert.ok(diff.body.stats.removed >= 1 && diff.body.stats.added >= 1);
    assert.ok(diff.body.ops.some(op => op.type === 'delete' && op.lines.includes('这一段需要讨论。')));
    assert.ok(diff.body.ops.some(op => op.type === 'insert' && op.lines.includes('已补充验收标准。')));
    assert.equal((await request(app,`/api/documents/${id}/diff?from=1&to=99`)).status,404);
    sse.abort(); await reader.cancel().catch(()=>{}); reader=null;
    await app.close(); app = await launch(dir);
    const persisted = await request(app,`/api/documents/${id}/comments?v=1`); assert.equal(persisted.body[0].replies[0].author,'审阅者乙'); assert.equal(persisted.body[0].status,'pending');
    assert.equal((await request(app,`/api/documents/${id}?v=2`)).body.revision.markdown,'# 方案\n\n已补充验收标准。');
    assert.equal((await request(app,'/api/info','GET',undefined,a)).body.user.name,'审阅者甲');
  } finally { sse?.abort(); if (reader) await reader.cancel().catch(()=>{}); await app.close(); }
});

test('invalid input is rejected atomically; cross-origin writes and anonymous writes are blocked', async () => {
  const app = await launch(tempDir());
  try {
    assert.equal((await request(app,'/api/documents','POST',{markdown:'hello'})).status,401);
    const login = await request(app,'/api/session','POST',{name:'测试'}); const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await request(app,'/api/documents','POST',{filename:'a.md',markdown:''},cookie)).status,400);
    assert.equal((await request(app,'/api/documents','POST',{filename:'a.md',markdown:'ok',assets:[{path:'../secret',mime:'image/png',data:'AA=='}]},cookie)).status,400);
    assert.equal((await request(app,'/api/documents')).body.length,0);
    const cross = await fetch(app.url+'/api/session',{method:'POST',headers:{'Content-Type':'application/json','X-Review-Request':'1',Origin:'https://outside.example'},body:'{"name":"test"}'});
    assert.equal(cross.status,403);
    const noHeader = await fetch(app.url+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"name":"test"}'}); assert.equal(noHeader.status,403);
    const created = await request(app,'/api/documents','POST',{filename:'图片.md',markdown:'![图](img/x.png)',assets:[{path:'img/x.png',mime:'image/png',data:'aGVsbG8='}]},cookie);
    assert.equal(created.status,201);
    const image = await request(app,`/api/documents/${created.body.id}/assets/1/img/x.png`); assert.equal(image.body,'hello'); assert.equal(image.headers.get('content-type'),'image/png');
    assert.equal((await request(app,`/api/documents/${created.body.id}?v=999`)).status,404);
    assert.equal((await request(app,`/api/documents/${created.body.id}/comments`,'POST',{version:1,body:'x',quote:'q',selectors:[]},cookie)).status,400);
  } finally { await app.close(); }
});

test('undo deletes the latest revision and redo re-adds it', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '撤销者' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const created = await request(app, '/api/documents', 'POST', { filename: 'v.md', markdown: '# 一\n' }, cookie);
    const id = created.body.id;
    const v2 = await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 1, markdown: '# 二\n' }, cookie);
    assert.equal(v2.body.version, 2);

    const undone = await request(app, `/api/documents/${id}/revisions?version=2`, 'DELETE', undefined, cookie);
    assert.equal(undone.status, 200);
    assert.equal(undone.body.latest, 1);
    const afterUndo = await request(app, `/api/documents/${id}`);
    assert.equal(afterUndo.body.latest, 1);
    assert.equal(afterUndo.body.versions.length, 1);

    // 撤销之后再编辑，版本号从 2 继续，不会跳到 3
    const again = await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 1, markdown: '# 二改\n' }, cookie);
    assert.equal(again.body.version, 2);

    // 只能撤销最新版；不能撤销到没有版本
    await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 2, markdown: '# 三\n' }, cookie);
    assert.equal((await request(app, `/api/documents/${id}/revisions?version=2`, 'DELETE', undefined, cookie)).status, 409);
    assert.equal((await request(app, `/api/documents/${id}/revisions?version=1`, 'DELETE', undefined, cookie)).status, 400);
  } finally { await app.close(); }
});

test('undo keeps comments on unchanged paragraphs and redo brings them back', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '批注者' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const created = await request(app, '/api/documents', 'POST', { filename: 'c.md', markdown: '# A\n\n第一段。\n\n第二段。\n' }, cookie);
    const id = created.body.id;
    await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 1, markdown: '# A\n\n第一段。\n\n第二段改。\n' }, cookie);

    const quoteSelector = exact => [{ type: 'TextQuoteSelector', exact }];
    assert.equal((await request(app, `/api/documents/${id}/comments`, 'POST', { version: 2, body: '关于第一段', quote: '第一段。', selectors: quoteSelector('第一段。'), sourceLine: 3 }, cookie)).status, 201);
    assert.equal((await request(app, `/api/documents/${id}/comments`, 'POST', { version: 2, body: '关于第二段', quote: '第二段改。', selectors: quoteSelector('第二段改。'), sourceLine: 5 }, cookie)).status, 201);

    const undone = await request(app, `/api/documents/${id}/revisions?version=2`, 'DELETE', undefined, cookie);
    assert.equal(undone.status, 200);
    assert.equal(undone.body.keptComments, 1);
    assert.equal(undone.body.removedComments, 1);
    const afterUndo = await request(app, `/api/documents/${id}/comments?v=1`);
    assert.equal(afterUndo.body.length, 1);
    assert.equal(afterUndo.body[0].body, '关于第一段');

    // 恢复 v2：迁移到 v1 的批注跟着回来
    await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 1, markdown: '# A\n\n第一段。\n\n第二段改。\n', restoreUndone: true }, cookie);
    const afterRedo = await request(app, `/api/documents/${id}/comments?v=2`);
    assert.equal(afterRedo.body.length, 1);
    assert.equal(afterRedo.body[0].body, '关于第一段');
  } finally { await app.close(); }
});

test('undo keeps comments whose quoted text still exists in the older version', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '宽松批注者' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const created = await request(app, '/api/documents', 'POST', { filename: 'd.md', markdown: '# A\n\n第一段。\n\n第二段。\n' }, cookie);
    const id = created.body.id;
    await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 1, markdown: '# A\n\n第一段。\n\n第二段改。\n' }, cookie);

    // 行号在改动行上，但「第二段」这几个字在旧版里仍然存在
    assert.equal((await request(app, `/api/documents/${id}/comments`, 'POST',
      { version: 2, body: '关于第二段', quote: '第二段', selectors: [{ type: 'TextQuoteSelector', exact: '第二段' }], sourceLine: 5 }, cookie)).status, 201);

    const undone = await request(app, `/api/documents/${id}/revisions?version=2`, 'DELETE', undefined, cookie);
    assert.equal(undone.body.keptComments, 1);
    assert.equal(undone.body.removedComments, 0);
    assert.equal((await request(app, `/api/documents/${id}/comments?v=1`)).body.length, 1);
  } finally { await app.close(); }
});

test('document deletion is limited to the author and admin', async () => {
  const app = await launch(tempDir());
  try {
    const alice = await request(app, '/api/session', 'POST', { name: 'alice' });
    const a = alice.headers.get('set-cookie').split(';')[0];
    const bob = await request(app, '/api/session', 'POST', { name: 'bob' });
    const b = bob.headers.get('set-cookie').split(';')[0];
    const admin = await request(app, '/api/session', 'POST', { name: 'admin' });
    const adm = admin.headers.get('set-cookie').split(';')[0];

    const created = await request(app, '/api/documents', 'POST', { filename: 'x.md', markdown: '# X\n' }, a);
    const id = created.body.id;
    assert.equal((await request(app, `/api/documents/${id}`, 'DELETE', undefined, b)).status, 403);
    assert.equal((await request(app, '/api/documents', 'GET', undefined, undefined, { Cookie: b })).body.length, 1);
    assert.equal((await request(app, `/api/documents/${id}`, 'DELETE', undefined, a)).status, 200);
    assert.equal((await request(app, '/api/documents')).body.length, 0);

    // 管理员可以删除别人的文档
    const created2 = await request(app, '/api/documents', 'POST', { filename: 'y.md', markdown: '# Y\n' }, a);
    assert.equal((await request(app, `/api/documents/${created2.body.id}`, 'DELETE', undefined, adm)).status, 200);
    assert.equal((await request(app, '/api/documents')).body.length, 0);
  } finally { await app.close(); }
});

test('service API exposes diff and versions by short id', async () => {
  const app = await launch(tempDir());
  try {
    const reg = await request(app, '/api/accounts', 'POST', { account: 'dana', name: 'Dana' });
    const auth = { Authorization: `Bearer ${reg.body.token}` };
    const created = await request(app, '/api/service/documents', 'POST', { filename: 'd.md', markdown: '# D\n\n第一行。\n' }, undefined, auth);
    const short = created.body.shortId;
    await request(app, `/api/service/documents/${short}/revisions`, 'POST', { baseVersion: 1, markdown: '# D\n\n第二行。\n' }, undefined, auth);

    const diff = await request(app, `/api/service/documents/${short}/diff?from=1&to=2`);
    assert.equal(diff.status, 200);
    assert.equal(diff.body.stats.removed, 1);
    assert.equal(diff.body.stats.added, 1);
    assert.ok(diff.body.ops.some(op => op.type === 'delete' && op.lines.includes('第一行。')));
    assert.ok(diff.body.ops.some(op => op.type === 'insert' && op.lines.includes('第二行。')));

    const versions = await request(app, `/api/service/documents/${short}?include=versions`);
    assert.equal(versions.status, 200);
    assert.equal(versions.body.versions.length, 2);
    assert.equal(versions.body.shortId, short);
    assert.equal((await request(app, `/api/service/documents/${short}/diff?from=1&to=99`)).status, 404);
  } finally { await app.close(); }
});

test('uploading the same content again creates an independent document', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '上传者' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const first = await request(app, '/api/documents', 'POST', { filename: 'a.md', markdown: '# 同名\n\n内容\n' }, cookie);
    const second = await request(app, '/api/documents', 'POST', { filename: 'a.md', markdown: '# 同名\n\n内容\n' }, cookie);
    assert.notEqual(first.body.id, second.body.id);
    assert.notEqual(first.body.shortId, second.body.shortId);
    assert.equal((await request(app, '/api/documents')).body.length, 2);
    // 删掉旧文档，新文档不受影响
    assert.equal((await request(app, `/api/documents/${first.body.id}`, 'DELETE', undefined, cookie)).status, 200);
    const left = await request(app, '/api/documents');
    assert.equal(left.body.length, 1);
    assert.equal(left.body[0].id, second.body.id);
  } finally { await app.close(); }
});

test('document list aggregates comment counts by status', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '计数' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const created = await request(app, '/api/documents', 'POST', { filename: 'c.md', markdown: '# 计数\n\n正文。\n' }, cookie);
    const id = created.body.id;
    const make = async (body, status) => {
      const comment = await request(app, `/api/documents/${id}/comments`, 'POST', { version: 1, body, quote: '正文。', selectors: [{ type: 'TextQuoteSelector', exact: '正文。' }], sourceLine: 3 }, cookie);
      if (status) await request(app, `/api/comments/${comment.body.id}`, 'PATCH', { status }, cookie);
    };
    await make('一'); await make('二'); await make('三', 'agreed'); await make('四', 'rejected');

    const list = await request(app, '/api/documents');
    const row = list.body.find(doc => doc.id === id);
    assert.equal(row.pending_count, 2);
    assert.equal(row.open_count, 2);
    assert.equal(row.agreed_count, 1);
    assert.equal(row.rejected_count, 1);
    assert.equal(row.comment_count, 4);
  } finally { await app.close(); }
});

test('static and JSON responses are gzipped and support ETag revalidation', async () => {
  const app = await launch(tempDir());
  try {
    const asset = await fetch(app.url + '/dist/app.js', { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('content-encoding'), 'gzip');
    assert.ok((await asset.arrayBuffer()).byteLength > 1000);

    const plain = await fetch(app.url + '/dist/app.js', { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(plain.headers.get('content-encoding'), null);

    const page = await fetch(app.url + '/');
    const etag = page.headers.get('etag');
    assert.ok(etag);
    const cached = await fetch(app.url + '/', { headers: { 'If-None-Match': etag } });
    assert.equal(cached.status, 304);

    const session = await request(app, '/api/session', 'POST', { name: '压缩' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    for (let i = 0; i < 12; i += 1) await request(app, '/api/documents', 'POST', { filename: `g${i}.md`, markdown: `# 文档 ${i}\n\n内容\n` }, cookie);
    const list = await fetch(app.url + '/api/documents', { headers: { 'Accept-Encoding': 'gzip', Cookie: cookie } });
    assert.equal(list.headers.get('content-encoding'), 'gzip');
    assert.ok(JSON.parse(await list.text()).length >= 12);
  } finally { await app.close(); }
});

test('performance smoke: 300-document list and 200-thread conversation stay responsive', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '性能' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    for (let i = 0; i < 300; i += 1) await request(app, '/api/documents', 'POST', { filename: `p${i}.md`, markdown: `# 文档 ${i}\n\n内容 ${i}\n` }, cookie);

    const listStart = performance.now();
    const list = await request(app, '/api/documents');
    const listMs = performance.now() - listStart;
    assert.equal(list.body.length, 300);
    assert.ok(listMs < 800, `list of 300 documents took ${listMs.toFixed(1)}ms`);

    const doc = list.body[0];
    for (let i = 0; i < 200; i += 1) {
      await request(app, `/api/documents/${doc.id}/comments`, 'POST', { version: doc.latest, body: `意见 ${i}`, quote: '内容', selectors: [{ type: 'TextQuoteSelector', exact: '内容' }], sourceLine: 3 }, cookie);
    }
    const threadStart = performance.now();
    const threads = await request(app, `/api/documents/${doc.id}/comments?v=${doc.latest}`);
    const threadMs = performance.now() - threadStart;
    assert.equal(threads.body.length, 200);
    assert.ok(threadMs < 600, `200-thread conversation took ${threadMs.toFixed(1)}ms`);
  } finally { await app.close(); }
});

test('service API returns everything with include=all', async () => {
  const app = await launch(tempDir());
  try {
    const reg = await request(app, '/api/accounts', 'POST', { account: 'bundle', name: 'Bundle' });
    const auth = { Authorization: `Bearer ${reg.body.token}` };
    const created = await request(app, '/api/service/documents', 'POST', { filename: 'b.md', markdown: '# B\n\n第一行。\n' }, undefined, auth);
    const short = created.body.shortId;
    await request(app, `/api/service/documents/${short}/revisions`, 'POST', { baseVersion: 1, markdown: '# B\n\n第二行。\n' }, undefined, auth);

    const session = await request(app, '/api/session', 'POST', { name: '评论者' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    await request(app, `/api/documents/${created.body.id}/comments`, 'POST', { version: 2, body: '补充意见', quote: '第二行。', selectors: [{ type: 'TextQuoteSelector', exact: '第二行。' }], sourceLine: 3 }, cookie);

    const bundle = await request(app, `/api/service/documents/${short}?include=all`);
    assert.equal(bundle.status, 200);
    assert.match(bundle.body.content, /第二行/);
    assert.equal(bundle.body.changes.length, 1);
    assert.equal(bundle.body.changes[0].from, 1);
    assert.equal(bundle.body.versions.length, 2);
    assert.equal(bundle.body.comments.length, 1);
    assert.equal(bundle.body.comments[0].body, '补充意见');
    assert.ok(Array.isArray(bundle.body.assets));
  } finally { await app.close(); }
});

test('export downloads are gzipped for large documents', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '导出压缩' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const body = Array.from({ length: 60 }, (_, i) => `第 ${i + 1} 段内容，用来让导出超过 1KB。`).join('\n\n');
    const created = await request(app, '/api/documents', 'POST', { filename: 'big.md', markdown: `# 大文档\n\n${body}\n` }, cookie);
    const md = await fetch(`${app.url}/api/documents/${created.body.id}/export?format=md`, { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(md.status, 200);
    assert.equal(md.headers.get('content-encoding'), 'gzip');
    assert.ok((await md.text()).includes('# 大文档'));
    const json = await fetch(`${app.url}/api/documents/${created.body.id}/export?format=json`, { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(json.headers.get('content-encoding'), 'gzip');
    assert.equal((await json.json()).schema, 'lan-review/2');
  } finally { await app.close(); }
});

test('editing a version carries images forward', async () => {
  const app = await launch(tempDir());
  try {
    const session = await request(app, '/api/session', 'POST', { name: '编辑者' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    const created = await request(app, '/api/documents', 'POST',
      { filename: 'pic.md', markdown: '# 图\n\n![图](pic.png)\n', assets: [{ path: 'pic.png', mime: 'image/png', data: 'aGVsbG8=' }] }, cookie);
    const id = created.body.id;
    assert.equal((await request(app, `/api/documents/${id}/assets/1/pic.png`)).status, 200);
    const v2 = await request(app, `/api/documents/${id}/revisions`, 'POST', { baseVersion: 1, markdown: '# 图\n\n改过的正文。\n' }, cookie);
    assert.equal(v2.status, 201);
    const carried = await request(app, `/api/documents/${id}/assets/2/pic.png`);
    assert.equal(carried.status, 200);
    assert.equal(carried.body, 'hello');
  } finally { await app.close(); }
});

test('service API: token auth, short ids, submit/fetch, filters and revision ownership', async () => {
  const app = await launch(tempDir());
  const bearer = token => ({ Authorization: `Bearer ${token}` });
  try {
    const alice = await request(app, '/api/accounts', 'POST', { account: 'alice', name: '爱丽丝' });
    assert.equal(alice.status, 201);
    assert.match(alice.body.token, /^[a-f0-9]{64}$/);
    assert.equal((await request(app, '/api/accounts', 'POST', { account: 'alice', name: '冒名' })).status, 409);
    assert.equal((await request(app, '/api/service/documents', 'POST', { markdown: '# 无 token' })).status, 401);

    const created = await request(app, '/api/service/documents', 'POST', { filename: 'a.md', markdown: '# 标题 A\n\n正文。' }, undefined, bearer(alice.body.token));
    assert.equal(created.status, 201);
    assert.match(created.body.shortId, /^[a-z0-9]{8}$/);
    assert.equal(created.body.url, `/d/${created.body.shortId}`);

    const fetched = await request(app, `/api/service/documents/${created.body.shortId}?include=content,comments`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.content, '# 标题 A\n\n正文。');
    assert.deepEqual(fetched.body.comments, []);
    assert.equal(fetched.body.content !== undefined && fetched.body.owner.account, 'alice');
    assert.equal(fetched.body.version, 1);

    const byShort = await request(app, `/api/documents/${created.body.shortId}`);
    assert.equal(byShort.body.id, created.body.id);

    const comment = await request(app, `/api/documents/${created.body.shortId}/comments`, 'POST',
      { version: 1, body: '建议补充验收标准。', quote: '正文。', selectors: [{ type: 'TextQuoteSelector', exact: '正文。' }] },
      undefined, bearer(alice.body.token));
    assert.equal(comment.status, 201);

    const withComments = await request(app, `/api/service/documents/${created.body.shortId}?include=comments`);
    assert.equal(withComments.body.comments.length, 1);
    assert.equal(withComments.body.comments[0].body, '建议补充验收标准。');
    assert.equal(withComments.body.comments[0].status, 'pending');
    assert.equal(withComments.body.content, undefined);

    const v2 = await request(app, `/api/service/documents/${created.body.shortId}/revisions`, 'POST',
      { markdown: '# 标题 A\n\n正文已补充验收标准。' }, undefined, bearer(alice.body.token));
    assert.equal(v2.status, 201);
    assert.equal(v2.body.version, 2);

    const bob = await request(app, '/api/accounts', 'POST', { account: 'bob', name: '鲍勃' });
    assert.equal((await request(app, `/api/service/documents/${created.body.shortId}/revisions`, 'POST',
      { markdown: '# 抢改' }, undefined, bearer(bob.body.token))).status, 403);

    const all = await request(app, '/api/service/documents');
    assert.equal(all.body.length, 1);
    assert.equal(all.body[0].owner.account, 'alice');
    assert.equal((await request(app, '/api/service/documents?account=alice')).body.length, 1);
    assert.equal((await request(app, '/api/service/documents?account=bob')).body.length, 0);
    assert.equal((await request(app, '/api/service/documents?since=2999-01-01T00:00:00Z')).body.length, 0);
    assert.equal((await request(app, '/api/documents?owner=alice')).body.length, 1);
    assert.equal((await request(app, '/api/documents?owner=%E4%B8%8D%E5%AD%98%E5%9C%A8')).body.length, 0);

    const rotated = await request(app, '/api/accounts', 'POST', { account: 'alice', name: '爱丽丝' }, undefined, bearer(alice.body.token));
    assert.equal(rotated.status, 200);
    assert.notEqual(rotated.body.token, alice.body.token);
    assert.equal((await request(app, '/api/accounts/me')).status, 401);
    assert.equal((await request(app, '/api/accounts/me', 'GET', undefined, undefined, bearer(rotated.body.token))).body.account, 'alice');
    assert.equal((await request(app, '/api/service/documents', 'POST', { markdown: '# 旧 token' }, undefined, bearer(alice.body.token))).status, 401);
  } finally { await app.close(); }
});
