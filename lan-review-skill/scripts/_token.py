"""按账号准备凭据（token），全部自动完成，不需要用户手动管理。

优先级：本地凭据文件 > 用账号自动注册（首次）。
仅上传需要凭据；取回不需要。
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from _service import BASE

TOKEN_FILE_ENV = "REVIEW_TOKEN_FILE"
DEFAULT_ACCOUNT = "j00980492"


def token_file() -> Path:
    value = os.environ.get(TOKEN_FILE_ENV)
    return Path(value).expanduser() if value else Path.home() / ".ai-for-design-token.json"


def load_saved():
    path = token_file()
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if data.get("token") else None


def save_token(account, token, base):
    path = token_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"account": account, "token": token, "base": base}, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        path.chmod(0o600)
    except OSError:
        pass
    return path


def register(account, name, base=BASE):
    payload = json.dumps({"account": account, "name": name or account}).encode("utf-8")
    request = urllib.request.Request(
        base.rstrip("/") + "/api/accounts",
        data=payload,
        headers={"Content-Type": "application/json", "X-Review-Request": "1"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        if error.code == 409:
            raise SystemExit(
                f"账号 {account} 已经注册过，但这台机器上没有它的凭据。\n"
                f"请换一个 --account，或把之前保存的凭据文件放到 {token_file()}。"
            )
        raise SystemExit(f"注册账号失败（HTTP {error.code}）：{body}")


def resolve_token(account=None, explicit=None, name=None, base=BASE):
    """返回 (token, 来源, 账号)，token 只在本进程内使用，不打印。"""
    if explicit:
        return explicit, "命令行", account
    saved = load_saved()
    if saved and (not account or saved.get("account") == account):
        return saved["token"], "本地凭据", saved.get("account") or account
    account = account or DEFAULT_ACCOUNT
    data = register(account, name, base)
    path = save_token(account, data["token"], base)
    print(f"首次使用，已为账号 {account} 创建凭据（保存在 {path}，后续自动复用）", file=sys.stderr)
    return data["token"], "新注册", account
