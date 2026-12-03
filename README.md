# chrome 工作区

这个目录里有两部分：

```
chrome/
  lan-markdown-review/     AI for Design 局域网 Markdown 评审服务（独立 git 仓库）
  lan-review-skill/        把评审服务包装成 DSH skill：安装/启动、上传、取回意见
```

## lan-markdown-review

- 服务端：`server.mjs`（Node 24+，`node:sqlite`）
- 前端：`src/` → 构建到 `public/dist/`
- 命令行客户端：`client/review.py`（上传 `submit`、取回 `fetch`/`comments`/`diff`/`latest`）
- 数据：`data/review.sqlite`
- 远程：https://github.com/jhj1234jhj/lan-markdown-review.git

```powershell
cd lan-markdown-review
pnpm install
pnpm build
pnpm start
```

## lan-review-skill

DSH skill，读取同级工程（或 `REVIEW_HOME` 指定的位置），提供三个命令：

```powershell
python lan-review-skill/scripts/setup.py      # 安装依赖、构建、启动服务
python lan-review-skill/scripts/publish.py 方案.md
python lan-review-skill/scripts/fetch.py <短id> --out D:\output\review
```

上传/取回复用的是 `lan-markdown-review/client/review.py`；`scripts/review.py` 是它的薄入口，参数一致（`register / submit / fetch / comments / latest / diff / list`）。

环境变量：`REVIEW_HOME`、`REVIEW_NODE`、`REVIEW_BASE`、`REVIEW_TOKEN`、`REVIEW_OUT_DIR`。详见 `lan-review-skill/SKILL.md`。
