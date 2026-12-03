# AI for Design · 局域网 Markdown 协作评审

把一份 Markdown 交给大家评审：所有人打开同一个链接，**划词批注**、回复讨论，最后把正文、修改记录和意见一起导出成 Markdown / JSON 交回给作者或 AI 工具继续修改。

## 快速开始

需要 Node.js ≥ 24（服务端使用内置 `node:sqlite`）。仓库不含构建产物，先装依赖并构建前端，再启动。从 GitHub clone 后工程在仓库的 `lan-markdown-review/` 子目录，先 `cd lan-markdown-review`：

```powershell
pnpm install
pnpm build      # 生成 public/dist；首次，以及每次改过 src/ 之后都要跑
pnpm start
# AI for Design 已启动：http://localhost:6767
# 局域网：http://192.168.x.x:6767
```

浏览器打开 http://localhost:6767 就能用；首次启动会自动创建数据库，并播种一篇《欢迎来到 AI for Design》的示例文档。不想用 pnpm 的话，`node scripts/build.mjs && node server.mjs` 等价。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `6767` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址；只想本机访问改成 `127.0.0.1` |
| `REVIEW_DATA_DIR` | `./data` | 数据库目录 |

- 不需要账号：填个姓名就能参与，局域网内直接访问。
- 不转格式：文档始终是 Markdown，批注锚定到具体那句话，不是截图和坐标。
- 不丢历史：每次上传都会生成一个新的文档编号，旧文档留在左侧列表里，并带上上传时间。

## 适合什么场景

用 AI 生成一份方案 / 需求 / 文档 → 需要几位同事逐段提意见 → 汇总后统一修改。常见做法是转成 Word 或者截图圈画，批注和原文很快失联；AI for Design 让每条意见都带着「它指的是哪句话」。

## 使用流程

1. **导入文档**：拖入 `.md`（可以连同图片文件夹一起拖），或直接粘贴内容；标题默认取第一个 `#` 标题。
2. **分享**：右上角「分享」给出局域网链接，链接固定到当前版本，评审期间正文不会变。
3. **批注**：选中正文文字 → 浮出「添加批注」；不选文字可以点「＋ 整体建议」。
4. **讨论**：在右侧卡片里回复，并给每条批注标一个状态：**未批注**（默认，黄色）/ **同意**（绿色）/ **拒绝**（红色）；再点一次当前状态就回到未批注。状态直接用颜色区分，不再按状态筛选。
5. **编辑**：点「编辑」进入**左右分栏**——左边改 Markdown，右边实时预览，两边滚动同步，`Ctrl+Enter` 保存；编辑时默认收起左侧文档列表和右侧批注栏，工具条上的「☰ 文档列表」「💬 批注」可以随时展开。保存后成为新版本；没有改动时点保存只提示「没有修改」并退出，不会生成空版本。只改文字时图片沿用上一版。
6. **回退 / 恢复**：右上角「↶ 回退」删掉最新一版（版本号减一，像 Word 撤销），并自动滚到这次改动的位置闪一下；「↷ 恢复」把刚删掉的那版加回来。回退只删除**锚在被改段落上**的批注：行号落在改动范围内、但引用文字在旧版里仍然存在的也保留（比对前会去掉 Markdown 标记并折叠空白），没受影响的批注迁移到回退后的版本，恢复时再跟着回来。回退后再编辑，会先清掉可恢复的内容，版本号从当前最新继续。到第一个版本不能再回退。
7. **上传为新文档**：整份文件上传会生成**新的文档编号**，旧文档原样留在左侧列表（带时间），随时可以打开。
8. **导出意见**：一次导出**当前版本的全部意见**（不再分未批注/全部），Markdown 或 JSON 都带**当前正文**、**各版本修改记录**（逐行 `+`/`-`），以及每条意见的**引用上下文**（原文前后各约 100 字与行号，针对只圈了一个词的意见也能看清语境）；意见正文统一用 `批注：`、回复用 `回复：` 标注，可以直接交给 Codex / AI 做下一轮修改。
9. **删除文档**：左侧文档列表每行右侧有个小垃圾桶图标（悬停变清晰），原作者可以删除自己的文档；管理员可以删除任意文档。删除会连同所有版本、批注和图片一起移除，不可恢复。

**文档编号**：工具栏标题旁显示 `ID xxxxxxxx`，点一下复制。把这个编号发给别人或在消息/脚本里使用，就能按编号拉取内容：

- 原文与意见：`GET /api/service/documents/<ID>?include=content,comments`
- 修改记录：`GET /api/service/documents/<ID>/diff?from=1&to=<最新版本>`
- 版本列表：`GET /api/service/documents/<ID>?include=versions`

首页左侧的文档库可以按 **账号** 和 **时间**（今天 / 近 7 天 / 近 30 天）筛选，和搜索框叠加使用；每篇文档下面显示所有者与更新时间。

### 常用操作对照

| 目的 | 网页 | 命令行 / skill |
| --- | --- | --- |
| 启动服务 | `pnpm start` | `python lan-review-skill/scripts/setup.py` |
| 导入文档 | 左侧「导入文档」 | `python client/review.py submit 方案.md` |
| 分享 | 右上角「分享」 | 上传后打印的局域网链接 |
| 看意见 | 右侧批注区 | `python client/review.py comments <短id>` |
| 取回全部 | 「导出意见」 | `python client/review.py fetch <短id>`（单个 Markdown） |
| 看某版 | `↶ 回退` / `↷ 恢复` | `python client/review.py latest <短id> --version N` |
| 看修改 | 正文逐版 diff | `python client/review.py diff <短id>` |
| 找文档 | 搜索 / 账号 / 时间 | `python client/review.py list --account alice` |

上传/取回的身份规则：上传需要一个**账号**（skill 会自动创建并复用凭据）；取回在同一局域网只读开放，不需要账号。

## 部署与数据

- 单进程、单文件：文档、批注、图片都在 `data/review.sqlite` 里，**备份就是拷贝 `data/` 整个目录**（连 `-wal`、`-shm` 一起）。
- 删掉 `data/` 就是重置，下次启动会重建并重新播种示例文档。
- 默认监听 `0.0.0.0` 并向局域网开放：**同一网络内能访问端口的人都能读写**，请只放在可信局域网里。账号注册也是开放的，token 只存哈希。
- **管理员**：姓名或账号是 `admin` 的用户会自动获得管理员身份（名字后面显示「管理员」），可以删除任意文档。这是按名字识别的弱权限，只适合可信局域网；需要真正的鉴权请用账号 token。

## 目录结构

```
server.mjs            HTTP 路由、SQLite 表结构、SSE 广播
src/app.js            前端状态机：路由、列表、批注渲染与交互（约 290 行）
src/render.js         Markdown → DOM：markdown-it + DOMPurify + highlight.js + mermaid
src/anchoring.js      选区 → 选择器；选择器 → 选区（严格匹配）
public/index.html     单页壳：侧栏、正文、批注栏、对话框
public/style.css      样式
public/dist/          由 scripts/build.mjs 用 esbuild 打包生成（gitignore，需先 build）
client/review.py      Python 客户端：register / submit / latest / comments / list
tests/                node:test：接口、账号与 token、短 id、SSE、导出、版本隔离、锚定
qa/browser-qa.mjs     用独立数据目录在 6768 端口起服务，手动验收用
vendor/hypothesis/    Hypothesis 的锚定组件（BSD-2-Clause，见 PROVENANCE.md）
data/                 运行时数据库（gitignore）
```

## 工作原理

### 批注如何定位到原文

选中一段文字时，同时记录两个选择器：

- `TextQuoteSelector`：原文、前缀、后缀；
- `TextPositionSelector`：字符区间。

回显时先用位置选择器还原区间并**校验文本完全一致**；不一致再用「引用 + 上下文」查找。两者都对不上就明确标记为「未定位」，**不会退化为模糊匹配**——宁可让这条批注显示为失效，也不把它悄悄挂到另一句话上。选中的起始节点带 `data-line`，所以导出时还能给出源文件段落行号。

### 版本

每个版本是独立的一行 `revisions`（正文 + 哈希 + 作者 + 时间），批注挂在 `(doc_id, version)` 上。**回退会删除最新一版**（含它的批注与图片），版本号连续递减；「恢复」把删掉的那版重新写回，编号自然接上。网页里的「编辑」会追加版本，而「上传」会**新建一篇文档（新编号）**，旧文档保持不动。上传时校验内容哈希与大小限制；**新版本不继承旧批注**：正文已变，沿用旧锚点会错位——这是刻意取舍。

### 实时协作

每个文档一条 SSE（`/api/documents/:id/events`），有人新增批注、回复或上传版本时向所有订阅者广播 `update` 事件，前端静默重取。服务是单进程内存广播，配 SQLite WAL，够一个团队局域网使用。

### 编辑与图片

网页里的「编辑」是一个左右分栏：左侧 Markdown 源码、右侧实时预览（支持表格、代码、Mermaid），两栏滚动按比例同步，`Ctrl+Enter` 或「保存」把全文作为新版本写进 `revisions`，作者记为当前用户。旧版本可以用「回退 / 恢复」切换，版本不可覆盖，改错了随时能切回旧版。

只改正文、没有重新上传图片时，服务端会把上一版的 `assets` 复制到新版本（`INSERT INTO assets ... SELECT`），图片不会因为编辑而丢失；如果新版本显式带了 `assets`，则以新上传的为准。

### 差异接口

`/api/documents/:id/diff` 先裁掉两版的公共前后缀，中间用 LCS 逐行比较，输出 `equal` / `insert` / `delete` 片段；命令行客户端 `review.py diff` 会把它们打印成 `-` / `+` 行。网页不再展示对比视图，这个接口只供程序调用。

## HTTP 接口

浏览器写操作走登录 cookie（`review_session`，HttpOnly），要求 `Origin` 与 Host 一致、带 `X-Review-Request: 1` 头、`Content-Type: application/json`；程序调用改用 `Authorization: Bearer <token>`，不需要 cookie 和这两个校验头。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/info` | 端口、局域网地址、当前用户 |
| POST | `/api/session` | `{name}`，创建/改名并下发 cookie |
| GET | `/api/documents` | 文档列表（含待处理批注数） |
| POST | `/api/documents` | 新建文档，body 同导入 |
| GET | `/api/documents/:id?v=` | 文档 + 指定版本正文 + 版本列表 |
| POST | `/api/documents/:id/revisions` | `{baseVersion, markdown, assets?}` 上传新版本；省略 `assets` 时沿用上一版图片 |
| DELETE | `/api/documents/:id/revisions?version=N` | 撤销最新一版（连同该版批注与图片），版本号回退 |
| DELETE | `/api/documents/:id` | 删除文档（作者或管理员），连带所有版本、批注与图片 |
| GET | `/api/documents/:id/events` | SSE 更新流 |
| GET | `/api/documents/:id/comments?v=` | 指定版本的批注与回复 |
| POST | `/api/documents/:id/comments` | `{version, body, quote, selectors, sourceLine?}` |
| GET | `/api/documents/:id/source?v=` | 下载该版本 Markdown |
| GET | `/api/documents/:id/export?v=&format=md\|json` | 导出全部意见 + 正文 + 修改记录 + 引用上下文；仍兼容 `status=pending` 过滤 |
| GET | `/api/documents/:id/diff?from=&to=` | 两个版本之间的逐行差异（`equal` / `insert` / `delete`） |
| GET | `/api/documents/:id/assets/:version/:path` | 随文档导入的图片 |
| PATCH | `/api/comments/:id` | `{status}`：`pending` / `agreed` / `rejected`，或 `{body}` 改自己的批注 |
| POST | `/api/comments/:id/replies` | `{body}` 回复 |

JSON 导出格式见代码：`schema: "lan-review/2"`，含 `document.markdown`（当前正文）、`changes`（每个相邻版本的 `from`/`to`/`author`/`created`/`added`/`removed`/`ops`）与每条批注的 `context`（`before`/`after`/`line` 引用上下文）、`target.selector`、`sourcePath`。

## 服务接口（给程序用）

给自动化用的入口：带 token 提交文档 → 拿到短 id → 之后按需取最新稿、取意见，或两者都取。

### 账号与 token

局域网内开放注册，不需要旧凭据：

```bash
curl -s -X POST http://127.0.0.1:6767/api/accounts \
  -H 'Content-Type: application/json' -H 'X-Review-Request: 1' \
  -d '{"account":"alice","name":"爱丽丝"}'
# {"id":"…","account":"alice","name":"爱丽丝","token":"<64 位十六进制，只返回这一次>"}
```

服务端只存 token 的 SHA-256；带旧 token 再调一次 `/api/accounts` 可以换发，旧 token 立即失效。

### 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/accounts` | `{account, name}` 注册；带旧 token 则换发 |
| GET | `/api/accounts/me` | 当前 token 对应的账号 |
| POST | `/api/service/documents` | 提交文档，body 同导入；返回 `{id, shortId, version, url}` |
| GET | `/api/service/documents?account=&since=&until=&limit=` | 列表，按账号 / 时间过滤 |
| GET | `/api/service/documents/:ref?include=content,comments&v=` | `ref` 可为短 id 或 UUID；`include` 选正文、选意见，或都选 |
| GET | `/api/service/documents/:ref?include=all` | **一次取回全部**：正文、版本列表、逐版修改记录、意见与图片清单 |
| GET | `/api/service/documents/:ref/diff?from=&to=` | 修改记录：两个版本的逐行差异 |
| POST | `/api/service/documents/:ref/revisions` | 上传新版本，仅文档所有者 |

```bash
# 只要意见，不要正文
curl -s "http://127.0.0.1:6767/api/service/documents/r7k2m9qd?include=comments"
# 最新稿 + 意见一起取
curl -s "http://127.0.0.1:6767/api/service/documents/r7k2m9qd?include=content,comments"
# 一条请求拿全部（正文 + 版本 + 修改记录 + 意见 + 图片清单）
curl -s "http://127.0.0.1:6767/api/service/documents/r7k2m9qd?include=all"
```

短 id 是 8 位、去掉了容易看错的 `0/1/i/l/o`；`/d/r7k2m9qd` 和 `/d/<uuid>` 打开的是同一篇文档。

每条意见都带 `status`：`pending`（未批注）/ `agreed`（同意）/ `rejected`（拒绝），导出的 JSON 原样保留，导出的 Markdown 标题里写成对应中文。文档列表里的 `openCount` 统计的是未批注条数，另有 `agreedCount` / `rejectedCount`。

## 命令行客户端

`client/review.py` 只用 Python 标准库，把「注册 → 提交 → 取稿 → 取意见」串起来：

```bash
python client/review.py register --account alice --name 爱丽丝   # 打印 token，只显示这一次
export REVIEW_TOKEN=…                                            # Windows: set REVIEW_TOKEN=…
python client/review.py submit 方案.md                           # 正文引用的本地图片会自动带上
python client/review.py latest r7k2m9qd --out 最新稿.md
python client/review.py comments r7k2m9qd
python client/review.py fetch   r7k2m9qd                        # 一次取回，默认 ./<短id>-review.md
python client/review.py fetch   r7k2m9qd --out ./评审汇总.md
python client/review.py fetch   r7k2m9qd --out D:\output\review  # 目录则写 <短id>-review.md
python client/review.py diff r7k2m9qd --from 1 --to 3
python client/review.py list --account alice --since 2026-11-01
```

`fetch` 只生成**一个 Markdown 文件**，包含三块内容：

```
<短id>-review.md
  ## 当前正文        # 完整 Markdown
  ## 文档修改        # 逐版 +/- 行
  ## 评审意见        # 全部意见 + 引用上下文 + 「批注：」「回复：」
```

`--json` 可改成打印完整 JSON（正文、版本、diff、意见、图片清单）。

输出路径：`--out` 是文件（以 `.md` 结尾）就写到该文件；是目录就写 `<目录>/<短id>-review.md`；不传则写当前目录的 `<短id>-review.md`，也可以用 `REVIEW_OUT_DIR` 指定默认目录。

服务地址默认 `http://127.0.0.1:6767`，用 `--base` 或环境变量 `REVIEW_BASE` 改；`--json` 输出原始结构，方便再接管道。

## 限制

| 项 | 限制 |
| --- | --- |
| Markdown 正文 | ≤ 2 MB（导入与上传都是） |
| 图片 | 仅 PNG/JPEG/WebP/GIF，单版本合计 ≤ 8 MB、≤ 100 张 |
| 批注正文 | ≤ 20000 字符，引用文字 ≤ 8000 字符 |
| 姓名 | ≤ 40 字符，仅作显示，**不是身份认证** |
| 账号 | 2–40 位小写字母/数字/`._-`；token 只存哈希，换发后旧 token 立即失效 |
| 编辑 | 只能在最新版本上编辑，保存即生成新版本；已保存的版本不可覆盖 |

另外：单实例部署（SQLite + 进程内 SSE，不支持多机共享）；批注不跨版本；没有删除单条批注的接口。

## 测试与验收

```powershell
pnpm test     # node --test：接口、系统全链路、CLI、短 id、SSE、版本隔离、重启持久化、压缩、性能冒烟
pnpm build    # esbuild 打包 src/ → public/dist
pnpm qa       # 6768 端口，独立数据目录，手动浏览器验收
```

锚定测试会在 `qa/.cache/` 里生成一个 `anchoring-qa.mjs` 打包产物（因为 `vendor/` 是 TypeScript，Node 不能直接 import），该目录已 gitignore。

## 性能

本机基准（`node scripts/bench.mjs 800`：800 篇文档、200 条批注 + 200 回复、60 个版本）：

| 场景 | 优化前 | 优化后 |
| --- | --- | --- |
| 文档列表（800 篇） | 5.1ms · 188KB | 4.7ms · **21.7KB**（gzip） |
| 批注（200 条 + 200 回复） | 5.2ms · 127KB | **3.9ms** · 13KB（批量取回复） |
| 导出 Markdown（200 条批注） | 2.9ms · 68.7KB | **3.3ms** · **7.7KB**（gzip） |
| 导出 JSON（200 条批注） | 4.3ms · 248KB | **5.0ms** · **15.7KB**（gzip） |
| 60 个版本的 `include=all` | 1.2ms | **1.05ms**（diff 缓存） |
| `app.js` 传输 | 305KB | **110KB**（gzip） |
| 再次访问静态资源 | 200 + 全文 | **304**（ETag 命中） |
| 300 条批注下切换状态 | ~100ms | **~70ms**（增量锚点） |

四轮优化：

1. **查询层**：批注回复一次批量查询替代 N+1；文档列表用一次聚合连接替代 5 个相关子查询；补 `comments(doc_id,version,status)`、`documents(updated)` 索引；SQLite 开 `synchronous=NORMAL`、`cache_size=16MB`、`temp_store=MEMORY`。
2. **传输层**：静态文件按 mtime 缓存，输出 `ETag` 与 gzip，命中 `If-None-Match` 直接 304；超过 1KB 的 JSON 响应自动 gzip；带内容哈希的 chunk 用一年 immutable 缓存。
3. **渲染层**：批注锚点增量计算；账号下拉按签名缓存；SSE 连发事件合并成一次 120ms 刷新。
4. **导出层**：下载响应（Markdown/JSON）也走 gzip；逐版 diff 结果按 `doc:version` 做 50 条 LRU 缓存，新增/回退/删除版本时清空。

复测命令：`node scripts/bench.mjs 800`；`tests/system.test.mjs` 覆盖全链路，`tests/cli.test.mjs` 覆盖命令行，`tests/SYSTEM_TESTS.md` 是完整用例清单（含手工项）。

## 第三方

`vendor/hypothesis/` 是 [hypothesis/client](https://github.com/hypothesis/client) 在 `1c9d82c8` 上 `src/annotator/anchoring/` 的六个 TypeScript 文件原样副本，BSD-2-Clause，许可证与第三方声明见 `vendor/hypothesis/LICENSE`，来源记录见 `vendor/hypothesis/PROVENANCE.md`。本项目只使用其锚定组件，不运行 Hypothesis 的侧栏、h 服务或云 API；协作服务与界面为独立实现。

运行时依赖：markdown-it、DOMPurify、highlight.js、mermaid、approx-string-match；构建/测试用 esbuild、jsdom。
