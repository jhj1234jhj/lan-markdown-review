"""安装依赖、构建前端并启动评审服务；已在运行则直接复用。"""
from _service import ensure_running


def main():
    base = ensure_running()
    print(f"服务就绪：{base}")
    print("下一步：python scripts/publish.py 方案.md")


if __name__ == "__main__":
    main()
