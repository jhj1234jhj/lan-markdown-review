# chrome 工作区

这里放了一套「局域网 Markdown 评审」工具，包含服务、命令行和 DSH skill。

```
chrome/                     ← git 仓库根
  README.md                 ← 本文件
  lan-markdown-review/      ← 评审服务（Node + SQLite + 前端）
  lan-review-skill/         ← 把服务包装成 skill：安装/启动、上传、取回
```

## 它解决什么

把一份 Markdown 发到局域网，同事在浏览器里划词批注；评审结束后把**正文、修改记录、全部意见（含引用上下文）**取回，交给 AI 做下一轮修改。

## 方式一：用 skill（推荐）

```powershell
cd lan-review-skill

# 1. 上传：自动装依赖、启动服务；只需账号（默认 j00980492）
python scripts/publish.py 方案.md

# 输出：
# 账号：j00980492
# 短 id：5yftdufw
# 本机链接：http://127.0.0.1:6767/d/5yftdufw
# 局域网链接：http://192.168.1.23:6767/d/5yftdufw   ← 发给同事用这个

# 2. 取回：一个 Markdown，含正文 + 修改记录 + 全部意见
python scripts/fetch.py 5yftdufw --out D:\output\review
```

- 同事用**局域网链接**打开，填个姓名即可批注；
- 上传账号用 `--account alice --name 爱丽丝` 换，不需要手动处理 token；
- 取回不需要账号；
- 需要 AI 融合意见时，按 `SKILL.md` 的「融合意见」流程：AI 读汇总、待确认意见先问、结果**只落本地** `*-merged.md`，不自动上传。

详细说明见 `lan-review-skill/SKILL.md`。

## 方式二：直接用工程

```powershell
cd lan-markdown-review
pnpm install
pnpm build
pnpm start
# 浏览器打开 http://localhost:6767（同事用 http://<本机IP>:6767）
```

命令行客户端（纯标准库 Python）：

```powershell
python client/review.py register --account alice --name 爱丽丝
python client/review.py submit 方案.md
python client/review.py fetch <短id> --out D:\output\review
python client/review.py comments <短id>
python client/review.py diff <短id> --from 1 --to 3
python client/review.py list --account alice
```

## 常用入口

| 目的 | 地址 / 命令 |
| --- | --- |
| 评审页面 | `http://127.0.0.1:6767`（同事用局域网 IP） |
| 健康检查 | `GET /api/health` |
| 一键全量接口 | `GET /api/service/documents/<短id>?include=all` |
| 数据目录 | `lan-markdown-review/data/review.sqlite` |
| 测试 | `cd lan-markdown-review && pnpm test` |
| 基准 | `cd lan-markdown-review && node scripts/bench.mjs 800` |

## 环境变量

| 变量 | 作用 |
| --- | --- |
| `REVIEW_HOME` | 工程路径（skill 用，默认同级 `lan-markdown-review`） |
| `REVIEW_BASE` | 服务地址，默认 `http://127.0.0.1:6767` |
| `REVIEW_NODE` | node.exe 路径（不在 PATH 时） |
| `REVIEW_OUT_DIR` | `fetch` 默认输出目录 |
| `REVIEW_TOKEN_FILE` | skill 的凭据文件位置（默认 `~/.ai-for-design-token.json`） |

## 常见问题

- **同事打不开**：用局域网链接而不是 `127.0.0.1`；确认同一网段；Windows 防火墙放行 6767。
- **Node 版本**：服务端要 Node 24+（`node:sqlite`）。
- **python 打不开**：Windows 应用商店的 `python` 是占位符，改用 `py -3` 或设置 `REVIEW_PYTHON`。
- **账号已存在但没有凭据**：换一个 `--account`，或把之前的凭据文件拷到本机。

## 性能（本机基准）

| 场景 | 结果 |
| --- | --- |
| 文档列表（800 篇） | 4.7ms · 21.7KB（gzip） |
| 批注（200 条 + 200 回复） | 3.9ms · 13KB |
| 导出 Markdown（200 条批注） | 3.3ms · 7.7KB（gzip；原 68.7KB） |
| 导出 JSON（200 条批注） | 5.0ms · 15.7KB（gzip；原 248KB） |
| `app.js` 传输 | 110KB（gzip，原 305KB） |
| 重复访问静态资源 | 304（ETag） |

## 测试

```powershell
cd lan-markdown-review
pnpm test     # 24 个用例：接口、系统全链路、CLI、锚定、压缩、性能冒烟
```

最近一次：`24/24` 通过。
