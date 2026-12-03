# 服务与接口说明

## 目录

```
chrome/
  lan-review-skill/          # 本 skill：SKILL.md + scripts + references
  lan-markdown-review/       # 服务工程（server.mjs、client/review.py、public/、data/）
```

`REVIEW_HOME` 默认指向 skill 同级的 `lan-markdown-review`；工程换位置时设置这个变量即可。

## 启动与数据

- 默认地址：`http://127.0.0.1:6767`，局域网内用 `http://<本机IP>:6767`；`publish.py` 会打印「局域网链接」，`/api/info` 返回可用地址。
- 同事打不开时：确认在同一网段、Windows 防火墙放行 6767 端口。
- 数据库：`<REVIEW_HOME>/data/review.sqlite`（正文、批注、图片都在库里）。
- 首次启动会自动建库并播种一篇示例文档。
- 停止服务：结束 `node server.mjs` 进程即可。

## 账号与凭据

- **account** 是唯一登录名，**name** 是显示姓名；网页端登录时填任意一个都能认到同一账号。
- 使用者只需要提供 `--account`（默认 `j00980492`）；skill 首次会自动注册，并把凭据保存在 `%USERPROFILE%\.ai-for-design-token.json`，后续自动复用，不需要手动管理 token。
- 取回（GET）在同一局域网默认只读开放，不需要账号或凭据。
- 同一账号在另一台机器上没有凭据时，换一个 `--account` 即可。
- 网页端登录同名账号即可看到该账号上传的文档。

## 常用命令

```powershell
python scripts/review.py register --account alice --name 爱丽丝
python scripts/review.py submit 方案.md
python scripts/review.py fetch s4q73274 --out D:\output\review
python scripts/review.py comments s4q73274
python scripts/review.py diff s4q73274 --from 1 --to 3
python scripts/review.py list --account alice
```

## 接口

- `POST /api/accounts`：注册/换发 token。
- `POST /api/service/documents`：上传，body `{filename, markdown, assets?}`。
- `GET /api/service/documents/:ref?include=all`：一次取回正文、版本、diff、意见、图片清单。
- `GET /api/service/documents/:ref/diff?from=&to=`：两个版本的逐行差异。
- `GET /api/documents/:id/export?v=&format=md|json`：导出全部意见 + 正文 + 修改记录 + 引用上下文。

## 排错

- **Node 版本**：必须是 24+（`node:sqlite`）；`node --version` 确认。`node` 不在 PATH 时用 `REVIEW_NODE` 指向 `node.exe`。
- **端口占用**：`EADDRINUSE` 说明已有服务在跑，直接复用或改 `PORT`。
- **python 打不开**：Windows 应用商店的 `python` 占位符会导致失败，改用 `py -3`。
- **上传 401**：`REVIEW_TOKEN` 未设置或已失效，重新 `register`。
- **找不到工程**：设置 `REVIEW_HOME` 指向 `lan-markdown-review` 根目录。
