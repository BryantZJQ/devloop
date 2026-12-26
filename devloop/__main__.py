from __future__ import annotations

import argparse
import json
import os
import socket
import threading
import time
import webbrowser
from pathlib import Path
from urllib.request import ProxyHandler, build_opener

import uvicorn

from . import demo
from .ai import DeepSeek
from .api import create_app
from .database import Database
from .desktop import WEB


def ready(url):
    try:
        with build_opener(ProxyHandler({})).open(url + "/healthz", timeout=1) as response:
            return json.loads(response.read(512))["data"]["app"] == "devloop"
    except Exception:
        return False


def open_when_ready(url):
    for _ in range(40):
        if ready(url):
            webbrowser.open(url)
            return
        time.sleep(0.25)


def main():
    parser = argparse.ArgumentParser(description="DevLoop local workspace")
    parser.add_argument(
        "--home",
        type=Path,
        default=os.getenv("DEVLOOP_HOME")
        or Path(os.getenv("LOCALAPPDATA", Path.home() / ".local" / "share")) / "DevLoop",
    )
    parser.add_argument("--port", type=int, default=7168)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--no-demo", action="store_true")
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}"
    if not (WEB / "index.html").is_file():
        parser.error("请先构建前端，在 web 目录执行 npm ci 和 npm run build。")
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", args.port)) == 0:
            if ready(url):
                print(f"DevLoop 已运行于 {url}")
                if not args.no_browser:
                    webbrowser.open(url)
                return
            parser.error("端口已被占用，请用 --port 指定其他端口。")
    if not args.no_demo:
        try:
            demo.install(Database(args.home))
        except Exception as exc:
            print("未能创建示例项目，请确认已安装 Git。", type(exc).__name__)

    def stop():
        server.should_exit = True

    app = create_app(args.home, ai=DeepSeek.environment(), stop=stop)
    server = uvicorn.Server(
        uvicorn.Config(
            app,
            host="127.0.0.1",
            port=args.port,
            access_log=False,
            proxy_headers=False,
            log_level="warning",
        )
    )
    print(f"DevLoop  {url}\n数据保存在 {args.home}\n按 Ctrl+C 停止服务。", flush=True)
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    server.run()


if __name__ == "__main__":
    main()
