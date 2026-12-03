"""定位 lan-markdown-review 工程，并提供调用 client/review.py 的辅助函数。"""
import os
import subprocess
import sys
from pathlib import Path

ENV_HOME = "REVIEW_HOME"


def project_home() -> Path:
    value = os.environ.get(ENV_HOME)
    if value:
        path = Path(value).expanduser().resolve()
        if (path / "server.mjs").exists():
            return path
        raise SystemExit(f"REVIEW_HOME 指向的目录里没有 server.mjs：{path}")
    # skill 目录：<chrome>/lan-review-skill/scripts/_home.py → 同级工程
    candidate = Path(__file__).resolve().parents[2] / "lan-markdown-review"
    if (candidate / "server.mjs").exists():
        return candidate
    raise SystemExit("找不到 lan-markdown-review，请设置 REVIEW_HOME 指向工程根目录")


def run_client(args):
    """调用工程的 Python 客户端，返回退出码。"""
    home = project_home()
    client = home / "client" / "review.py"
    if not client.exists():
        raise SystemExit(f"找不到客户端：{client}")
    return subprocess.call([sys.executable, str(client), *args], cwd=str(home))


def capture_client(args):
    """调用客户端并捕获输出，用于解析短 id / 链接。"""
    home = project_home()
    client = home / "client" / "review.py"
    if not client.exists():
        raise SystemExit(f"找不到客户端：{client}")
    return subprocess.run(
        [sys.executable, str(client), *args],
        cwd=str(home),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
