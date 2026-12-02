import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PYTHON = (() => {
  for (const [cmd, args] of [[process.env.REVIEW_PYTHON, []], ['python', []], ['python3', []], ['py', ['-3']]].filter(([cmd]) => cmd)) {
    const result = spawnSync(cmd, [...args, '-c', 'import sys'], { encoding: 'utf8' });
    if (!result.error && result.status === 0) return { cmd, args };
  }
  return null;
})();

// 必须异步执行：同步 spawn 会卡住同进程里的测试服务器，CLI 的 HTTP 请求永远等不到响应。
const run = async (args) => {
  try {
    const { stdout, stderr } = await execFileAsync(PYTHON.cmd, [...PYTHON.args, join(ROOT, 'client/review.py'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      timeout: 30000,
    });
    return { status: 0, stdout, stderr };
  } catch (error) {
    return { status: error.code ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
  }
};

test('system: CLI register / submit / fetch 只生成一个汇总文件', { skip: PYTHON ? false : '未找到 Python' }, async () => {
  const app = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'lan-cli-')), seed: false });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const registered = await run(['register', '--account', 'cliuser', '--name', '命令行', '--base', base]);
    assert.equal(registered.status, 0, registered.stderr);
    const token = /([a-f0-9]{64})/.exec(registered.stdout + registered.stderr)?.[1];
    assert.ok(token, registered.stdout);

    const dir = mkdtempSync(join(tmpdir(), 'cli-files-'));
    const markdown = join(dir, '方案.md');
    writeFileSync(markdown, '# CLI 方案\n\n第一句。\n\n第二句。\n', 'utf8');
    const submitted = await run(['submit', markdown, '--token', token, '--base', base]);
    assert.equal(submitted.status, 0, submitted.stderr);
    const short = /短 id：([a-z0-9]{8})/.exec(submitted.stdout)?.[1];
    assert.ok(short, submitted.stdout);

    const out = join(dir, 'out');
    const fetched = await run(['fetch', short, '--out', out, '--base', base]);
    assert.equal(fetched.status, 0, fetched.stderr);
    const files = readdirSync(out);
    assert.equal(files.length, 1);
    assert.match(files[0], /-review\.md$/);
    const content = readFileSync(join(out, files[0]), 'utf8');
    assert.match(content, /## 当前正文/);
    assert.match(content, /## 文档修改/);
    assert.match(content, /## 评审意见/);

    const json = await run(['fetch', short, '--json', '--base', base]);
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.schema, 'lan-review/2');
    assert.match(parsed.document.markdown, /第一句/);
  } finally { await app.close(); }
});

test('system: CLI fetch 支持直接指定 .md 文件，latest 写入指定文件', { skip: PYTHON ? false : '未找到 Python' }, async () => {
  const app = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'lan-cli2-')), seed: false });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const registered = await run(['register', '--account', 'cliuser2', '--name', '命令行二', '--base', base]);
    const token = /([a-f0-9]{64})/.exec(registered.stdout + registered.stderr)?.[1];
    const dir = mkdtempSync(join(tmpdir(), 'cli-files2-'));
    const markdown = join(dir, '文档.md');
    writeFileSync(markdown, '# 文件输出\n\n内容。\n', 'utf8');
    const submitted = await run(['submit', markdown, '--token', token, '--base', base]);
    const short = /短 id：([a-z0-9]{8})/.exec(submitted.stdout)?.[1];

    const target = join(dir, '汇总.md');
    const fetched = await run(['fetch', short, '--out', target, '--base', base]);
    assert.equal(fetched.status, 0, fetched.stderr);
    assert.ok(readFileSync(target, 'utf8').includes('# 文件输出'));

    const latest = join(dir, '最新.md');
    const got = await run(['latest', short, '--out', latest, '--base', base]);
    assert.equal(got.status, 0, got.stderr);
    assert.match(readFileSync(latest, 'utf8'), /# 文件输出/);
  } finally { await app.close(); }
});
