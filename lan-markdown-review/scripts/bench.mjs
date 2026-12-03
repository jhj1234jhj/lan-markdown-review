// 性能基准：列表 / 批注 / 文档详情 / 静态资源
import { createApp } from '../server.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const docs = Number(process.argv[2] || 800);
const app = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'bench-')), seed: false });
await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${app.server.address().port}`;
const json = (path, options = {}) => fetch(base + path, { ...options, headers: { 'Content-Type': 'application/json', 'X-Review-Request': '1', ...(options.headers || {}) } });

const login = await json('/api/session', { method: 'POST', body: JSON.stringify({ name: 'bench' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
const auth = { Cookie: cookie };

const markdown = Array.from({ length: 10 }, (_, i) => `## 第 ${i + 1} 节\n\n这是基准文档的第 ${i + 1} 段内容，用来放大渲染与查询开销。`).join('\n\n');

let created = 0;
for (let i = 0; i < docs; i += 1) {
  const res = await json('/api/documents', { method: 'POST', headers: auth, body: JSON.stringify({ filename: `doc-${i}.md`, markdown: `# 文档 ${i}\n\n${markdown}` }) });
  if (!res.ok) throw new Error(`create ${i}: ${res.status}`);
  created += 1;
}

// 一篇带 200 条批注、每条 1 条回复的文档
const rich = await (await json('/api/documents', { method: 'POST', headers: auth, body: JSON.stringify({ filename: 'rich.md', markdown: '# 富文档\n\n正文。\n' }) })).json();
for (let i = 0; i < 200; i += 1) {
  const comment = await (await json(`/api/documents/${rich.id}/comments`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ version: 1, body: `意见 ${i}`, quote: '正文。', selectors: [{ type: 'TextQuoteSelector', exact: '正文。' }], sourceLine: 3 }),
  })).json();
  await json(`/api/comments/${comment.id}/replies`, { method: 'POST', headers: auth, body: JSON.stringify({ body: '回复' }) });
}

// 一篇 60 个版本的文档
const many = await (await json('/api/documents', { method: 'POST', headers: auth, body: JSON.stringify({ filename: 'many.md', markdown: '# 多版本\n\nv1\n' }) })).json();
for (let v = 2; v <= 60; v += 1) {
  const res = await json(`/api/documents/${many.id}/revisions`, { method: 'POST', headers: auth, body: JSON.stringify({ baseVersion: v - 1, markdown: `# 多版本\n\nv${v}\n` }) });
  if (!res.ok) throw new Error(`revision ${v}: ${res.status}`);
}

const time = async (label, path, options = {}, rounds = 15) => {
  const times = [];
  let encoded = 0, encoding = 'identity';
  for (let i = 0; i < rounds; i += 1) {
    const start = performance.now();
    const res = await fetch(base + path, { ...options, headers: { ...(options.headers || {}), 'Accept-Encoding': 'gzip' } });
    const buffer = await res.arrayBuffer();
    times.push(performance.now() - start);
    encoded = Number(res.headers.get('content-length') || buffer.byteLength);
    encoding = res.headers.get('content-encoding') || 'identity';
    if (res.status >= 400) throw new Error(`${label}: ${res.status}`);
  }
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  return { label, avg: +avg.toFixed(2), p95: +times[Math.floor(times.length * 0.95)].toFixed(2), bytes: encoded, encoding };
};

const results = [];
results.push(await time('列表（' + created + ' 篇）', `/api/documents?limit=500`));
results.push(await time('批注（200 条 + 200 回复）', `/api/documents/${rich.id}/comments?v=1`));
results.push(await time('详情（60 个版本）', `/api/documents/${many.id}`));
results.push(await time('导出 Markdown（200 条批注）', `/api/documents/${rich.id}/export?v=1&format=md`));
results.push(await time('导出 JSON（200 条批注）', `/api/documents/${rich.id}/export?v=1&format=json`));
results.push(await time('include=all（200 条批注）', `/api/service/documents/${rich.short_id ?? rich.shortId}?include=all`));
results.push(await time('导出 Markdown（60 个版本）', `/api/documents/${many.id}/export?v=60&format=md`));
results.push(await time('include=all（60 个版本）', `/api/service/documents/${many.short_id ?? many.shortId}?include=all`));
results.push(await time('静态 app.js', `/dist/app.js`, {}, 10));
results.push(await time('首页 HTML', `/`, {}, 10));

console.log(JSON.stringify({ docs: created, results }, null, 2));
await app.close();
