"""上传 Markdown：自动启动服务，按账号自动准备凭据，并打印本机/局域网评审链接。"""
import argparse
import json
import re
import urllib.request
from urllib.parse import urlparse

from _home import capture_client
from _service import BASE, ensure_running
from _token import resolve_token


def lan_base(base):
    """把 127.0.0.1 换成本机局域网地址；没有局域网地址时原样返回。"""
    host = (urlparse(base).hostname or "").lower()
    if host not in ("127.0.0.1", "localhost", "::1"):
        return base.rstrip("/")
    try:
        with urllib.request.urlopen(base.rstrip("/") + "/api/info", timeout=5) as response:
            info = json.loads(response.read().decode("utf-8"))
        addresses = info.get("addresses") or []
        if addresses:
            return addresses[0].rstrip("/")
    except Exception:
        pass
    return base.rstrip("/")


def main():
    parser = argparse.ArgumentParser(description="上传 Markdown（自动启动服务，账号即可，无需手动管 token）")
    parser.add_argument("file", help="Markdown 文件路径")
    parser.add_argument("--title", help="自定义标题")
    parser.add_argument("--attach", action="append", default=[], help="附加图片，可多次")
    parser.add_argument("--account", default="j00980492", help="上传账号（默认 j00980492）")
    parser.add_argument("--name", help="账号在网页上显示的姓名")
    parser.add_argument("--base", default=BASE, help=f"服务地址（默认 {BASE}）")
    args = parser.parse_args()

    base = ensure_running()
    token, source, account = resolve_token(args.account, None, args.name, base)

    command = ["submit", args.file, "--token", token, "--base", base]
    if args.title:
        command += ["--title", args.title]
    for item in args.attach:
        command += ["--attach", item]
    result = capture_client(command)
    if result.returncode:
        raise SystemExit(result.stderr.strip() or result.stdout.strip() or "上传失败")

    short = re.search(r"短 id：([a-z0-9]{8})", result.stdout)
    path = f"/d/{short.group(1)}" if short else (re.search(r"评审地址：\S*(/d/\S+)", result.stdout) or [None, ""])[1]
    local_link = base.rstrip("/") + path
    lan_link = lan_base(base) + path

    print(f"账号：{account}")
    if short:
        print(f"短 id：{short.group(1)}")
    print(f"本机链接：{local_link}")
    if lan_link != local_link:
        print(f"局域网链接：{lan_link}   ← 发给同事用这个")
    else:
        print("没有检测到局域网地址，同事可能无法访问；请确认本机已连局域网。")
    print("把链接发出去，同事在浏览器打开、填个姓名即可评审。")
    if source == "新注册":
        print(f"（首次使用，已自动注册账号 {account}）")


if __name__ == "__main__":
    main()
