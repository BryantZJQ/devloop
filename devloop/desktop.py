"""Loopback page shell and on-demand OS folder picker."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from threading import Lock

from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from .common import Problem

WEB = Path(__file__).resolve().parents[1] / "web" / "dist"
picker_lock = Lock()


def choose_folder():
    if not picker_lock.acquire(blocking=False):
        raise Problem("已有目录选择窗口，请先完成选择。", 409)
    try:
        child = subprocess.run(
            [sys.executable, "-m", "devloop.picker"],
            timeout=180,
            capture_output=True,
            cwd=WEB.parents[1],
            env={k: v for k, v in os.environ.items() if not k.startswith("DEEPSEEK_")},
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if child.returncode:
            raise Problem("此环境无法打开文件夹窗口，请直接粘贴目录路径。", 503)
        return child.stdout.decode("utf-8").strip()
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Problem("目录选择已超时，请粘贴目录路径。", 504) from exc
    finally:
        picker_lock.release()


def mount(app, token):
    @app.get("/")
    @app.get("/index.html")
    def index():
        file = WEB / "index.html"
        html = (
            file.read_text(encoding="utf-8")
            if file.exists()
            else (
                "<!doctype html><html><head></head><body>请在 web 目录运行 npm ci 和 npm run build。</body></html>"
            )
        )
        html = html.replace("</head>", f'<meta name="devloop-session" content="{token}"></head>')
        return HTMLResponse(html)

    @app.get("/healthz")
    def health():
        return {"code": 0, "message": "ok", "data": {"app": "devloop"}}

    if WEB.exists():
        app.mount("/", StaticFiles(directory=WEB), name="web")
