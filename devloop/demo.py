"""A real, disposable local Git checkout, clearly labelled as example content."""

from __future__ import annotations

import inspect
import os
import subprocess
import tempfile
import threading
from pathlib import Path

from . import knowledge, projects, reviews, showcase
from .common import Problem
from .database import Database
from .repository import Repository

LOCK = threading.Lock()


def content():
    after = inspect.getsource(showcase).split("\n\n", 1)[1]
    before = after.replace("    prices.pop(product_id, None)\n", "")
    return before, after


def experiment(db: Database, pid: str):
    project = db.project(pid)
    if not project["sample"]:
        raise Problem("只支持运行内置演练。", 403)
    expected = content()[1]
    try:
        if (Path(project["path"]) / "cache.py").read_text(encoding="utf-8") != expected:
            raise Problem("示例代码已经变化，无法对照内置实验。", 409)
    except OSError as exc:
        raise Problem("示例文件不存在。", 404) from exc
    with LOCK:
        showcase.prices.clear()
        showcase.database["book"] = 100
        first = showcase.read_price("book")
        showcase.database["book"] = 80
        before = showcase.read_price("book")
        showcase.database["book"] = 100
        showcase.update_price("book", 80)
        after = showcase.read_price("book")
        return {"first": first, "before": before, "after": after}


def _git(folder: Path, *args):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "DEEPSEEK_"))}
    env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1", GIT_TERMINAL_PROMPT="0")
    subprocess.run(
        [
            "git",
            "-c",
            "user.name=DevLoop Demo",
            "-c",
            "user.email=demo@example.invalid",
            "-c",
            "core.autocrlf=false",
            "-c",
            "commit.gpgSign=false",
            "-C",
            str(folder),
            *args,
        ],
        capture_output=True,
        check=True,
        timeout=12,
        env=env,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def install(db: Database):
    marker = db.home / "example-installed"
    if marker.exists() or any(p["sample"] for p in db.projects()):
        return
    parent = Path(tempfile.mkdtemp(prefix="sample-", dir=db.home))
    repo = parent / "cache-lab"
    repo.mkdir()
    before, after = content()
    _git(repo, "init", "-b", "main")

    def commit(name, text, title):
        (repo / name).write_text(text, encoding="utf-8", newline="\n")
        _git(repo, "add", "--", name)
        _git(repo, "commit", "-m", title)

    commit("README.md", "# Cache Lab\n\nA tiny local cache-aside example.\n", "初始化商品价格示例")
    commit("cache.py", before.split("def read_price")[0].rstrip() + "\n", "添加商品价格与缓存容器")
    commit(
        "cache.py",
        before.split("def update_price")[0].rstrip() + "\n",
        "缓存命中时直接返回商品价格",
    )
    commit("cache.py", before, "接入商品价格更新接口")
    (repo / "cache.py").write_text(after, encoding="utf-8", newline="\n")
    project = projects.register(db, str(repo), True)
    pid = project["id"]
    state = Repository(str(repo)).snapshot()
    projects.save_record(
        db,
        pid,
        {
            "title": "更新价格后，清除旧缓存",
            "body": "商品改价后，读取接口仍返回旧价格。已在写入成功后移除对应缓存，下次查询时重新读取。",
            "next": "验证连续两次改价后，读取结果是否与数据库一致。",
            "evidence": "示例记录 · 可在本页运行价格对照实验。",
            "version": state["version"],
        },
    )
    files = Repository(str(repo)).changes("worktree", state)["files"]
    evidence = [{"path": f["path"], "patch": f["patch"]} for f in files]
    lesson = reviews.local_lesson(evidence)
    rid = reviews.insert(
        db,
        pid,
        "worktree",
        state["version"],
        "local",
        {
            **lesson,
            "title": "缓存命中与价格更新",
            "branch": "main",
            "head": state["head"],
            "tags": ["缓存", "Python"],
            "summary": "从一次商品调价，理解为什么写入成功后要让旧缓存失效。",
            "evidence": evidence,
        },
    )
    for title, text, tags, ref in [
        (
            "先写数据库，再让缓存失效",
            "读缓存时，如果命中就不会再查数据库。商品调价后需要移除旧条目。\n\n这里采用 **Cache Aside**（旁路缓存）模式。删除失败和并发读写仍需另外处理。",
            ["缓存", "一致性"],
            rid,
        ),
        (
            "字典的 pop 为什么要传默认值",
            "当商品还没被读取时，缓存里可能不存在对应的键。使用 `prices.pop(product_id, None)` 可以在键不存在时返回默认值，避免 KeyError。",
            ["Python", "字典"],
            None,
        ),
        (
            "如何验证一次缓存更新",
            "1. 读取商品，缓存价格 100。\n2. 将数据库中的价格更新为 80。\n3. 再次读取，预期为 80。\n\n还可以测试缓存为空和连续改价。",
            ["测试", "缓存"],
            None,
        ),
    ]:
        knowledge.save(
            db,
            {
                "title": title,
                "body": text,
                "tags": tags,
                "source": "cache.py · 内置示例",
                "projectId": pid,
                "reviewId": ref,
            },
        )
    marker.touch()
