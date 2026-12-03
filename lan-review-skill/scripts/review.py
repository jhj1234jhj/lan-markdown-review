"""`client/review.py` 的入口，参数完全一致。

常用：register / submit / fetch / comments / latest / diff / list
"""
import sys

from _home import run_client


if __name__ == "__main__":
    raise SystemExit(run_client(sys.argv[1:]))
