# 系统测试用例

自动化用例：`pnpm test`（`node --test tests/*.test.mjs`）。

| 编号 | 场景 | 层 | 验证点 |
| --- | --- | --- | --- |
| S1 | 评审全链路 | 接口 | 提交 → 批注（同意/拒绝/未批注）→ 回复 → 新版本 → `include=all` → 导出 Markdown/JSON |
| S2 | 导出只含当前版本意见 | 接口 | v1 的意见不出现在 v2 导出里 |
| S3 | 全部意见都导出 | 接口 | 未批注、同意、拒绝都在，且带状态 |
| S4 | 引用上下文 | 接口 | 每条意见有 `context.before/after/line`，Markdown 有「上下文（原文第 N 行）」 |
| S5 | 重复引用定位 | 接口 | 同一句出现两次时按 `sourceLine` 选最近的上下文 |
| S6 | 引用失效回退 | 接口 | 正文找不到引用时用选择器 prefix/suffix |
| S7 | 图片清单 | 接口 | `include=all` 返回 `assets[].path/mime/bytes` |
| S8 | gzip / ETag | 接口 | 静态与 JSON 压缩，`If-None-Match` 返回 304 |
| S9 | 计数聚合 | 接口 | 列表的 pending/agreed/rejected/comment_count 正确 |
| C1 | CLI register/submit/fetch | CLI | 上传后用短 id 取回，只生成一个 `*-review.md` |
| C2 | CLI 文件输出 | CLI | `fetch --out x.md`、`latest --out x.md` 写到指定文件 |

## 手工用例（skill 层）

| 编号 | 场景 | 步骤 | 期望 |
| --- | --- | --- | --- |
| M1 | 服务未启动时上传 | 停掉 6767，运行 `python scripts/publish.py 方案.md` | 自动启动服务并上传成功 |
| M2 | 局域网链接 | 查看 publish 输出 | 有「本机链接」和「局域网链接」，后者是 192.168.x.x |
| M3 | 账号复用 | 第二次 publish | 不重复注册，直接上传 |
| M4 | 取回单文件 | `python scripts/fetch.py <id> --out 目录` | 目录里只有 `<id>-review.md`，含正文/修改记录/意见 |
| M5 | 融合待确认 | 意见中有未批注时让 AI 融合 | 先询问是否一起融合 |
| M6 | 融合只落本地 | AI 融合完成后 | 只给本地绝对路径，不上传新文档 |
| M7 | 引用失效 | 文档改动后打开旧批注 | 显示「原文暂无法定位」而不是错挂到别处 |

## 最近一次结果

- 自动化：`node --test`，**23 个用例全部通过**（服务端 + 系统流程 + CLI）。
- `REVIEW_PYTHON` 未设置时，CLI 用例自动跳过。

运行方式：

```powershell
pnpm test
# 指定 Python
$env:REVIEW_PYTHON = "C:\path\to\python.exe"; pnpm test
```
