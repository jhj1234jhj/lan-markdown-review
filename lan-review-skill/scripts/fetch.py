"""取回全部检视信息：等价于 `client/review.py fetch`，服务没启动会自动启动。"""
import sys

from _home import run_client
from _service import ensure_running


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit("用法：python scripts/fetch.py <短id> [--out 输出目录] [--json]")
    ensure_running()
    raise SystemExit(run_client(["fetch", *args]))


if __name__ == "__main__":
    main()
