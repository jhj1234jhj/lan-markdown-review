"""定位工程、启动服务。"""
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from _home import project_home

BASE = os.environ.get("REVIEW_BASE", "http://127.0.0.1:6767").rstrip("/")


def find_node():
    candidates = [
        os.environ.get("REVIEW_NODE"),
        shutil.which("node"),
        shutil.which("node.exe"),
        r"C:\Program Files\nodejs\node.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\nodejs\node.exe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return candidate
    raise SystemExit("找不到 node，请安装 Node.js 24+，或设置 REVIEW_NODE 指向 node.exe")


def health(timeout=1.5):
    try:
        with urllib.request.urlopen(BASE + "/api/health", timeout=timeout) as response:
            return response.status == 200
    except Exception:
        return False


def run(command, cwd):
    print("$", " ".join(str(part) for part in command), file=sys.stderr)
    subprocess.run(command, cwd=cwd, check=True)


def ensure_running():
    """依赖、构建、服务都就绪后返回 base URL；不在运行就启动。"""
    home = project_home()
    node = find_node()
    version = subprocess.run([node, "--version"], capture_output=True, text=True).stdout.strip()
    print(f"Node {version} · 工程 {home}", file=sys.stderr)

    if not (home / "node_modules").exists():
        pnpm = shutil.which("pnpm")
        if not pnpm:
            raise SystemExit("缺少 node_modules，且未找到 pnpm；请先在工程目录执行 pnpm install")
        run([pnpm, "install"], home)

    if not (home / "public" / "dist" / "app.js").exists():
        run([node, "scripts/build.mjs"], home)

    if health():
        return BASE

    port = str(urlparse(BASE).port or 6767)
    env = os.environ.copy()
    env.setdefault("PORT", port)
    env.setdefault("REVIEW_DATA_DIR", str(home / "data"))
    print(f"服务未运行，启动中：{BASE}", file=sys.stderr)
    subprocess.Popen(
        [node, "server.mjs"],
        cwd=str(home),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(60):
        time.sleep(0.5)
        if health():
            return BASE
    raise SystemExit("服务启动超时；请在工程目录手动运行 node server.mjs 查看日志")
