"""Read-only porcelain and patch adapter. Never check out branches or run project commands."""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path, PurePosixPath
from threading import Timer

from .common import PRIVATE_NAME, Problem, fingerprint, scrub

MAX_OUTPUT = 12_000_000
MAX_FILES = 100
MAX_PATCH = 16_000
MAX_TOTAL = 200_000
WSL = re.compile(r"^\\\\(?:wsl\.localhost|wsl\$)\\([A-Za-z0-9._-]+)\\(.+)", re.I)
PATCH_OPTS = (
    "--no-ext-diff",
    "--no-textconv",
    "--no-renames",
    "--no-color",
    "--ignore-submodules=all",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    "--unified=3",
)


class Repository:
    """Supports native absolute paths and WSL's local UNC notation on Windows."""

    def __init__(self, path: str):
        path = path.strip().strip('"')
        self.prefix = []
        if not path or "\0" in path or "\n" in path or "\r" in path:
            raise Problem("请填写本地 Git 仓库的绝对路径。")
        unc = WSL.fullmatch(path) if os.name == "nt" else None
        if unc or (os.name == "nt" and path.startswith("/") and not path.startswith("//")):
            self.prefix = ["wsl.exe"]
            if unc:
                distro, relative = unc.groups()
                if distro.startswith("-"):
                    raise Problem("无效的 WSL 发行版名称。")
                self.prefix.extend(["--distribution", distro])
                path = "/" + relative.replace("\\", "/")
            self.prefix.append("--exec")
            self.cwd = str(PurePosixPath(path))
            self.path = (
                "\\\\wsl.localhost\\" + unc.group(1) + self.cwd.replace("/", "\\")
                if unc
                else self.cwd
            )
        else:
            if path.startswith(("\\\\", "//")) or not Path(path).is_absolute():
                raise Problem("请输入本机绝对路径或 WSL 仓库目录。")
            try:
                folder = Path(path).resolve(strict=True)
            except (OSError, RuntimeError, ValueError) as exc:
                raise Problem("找不到项目目录，请检查路径或磁盘连接。", 404) from exc
            if not folder.is_dir() or str(folder).startswith("\\\\"):
                raise Problem("请选择本机仓库的根目录。")
            self.path = self.cwd = str(folder)
        self.name = self.cwd.replace("\\", "/").rstrip("/").rsplit("/", 1)[-1]

    def _git(self, *args: str, can_fail: bool = False) -> str:
        cmd = [
            *self.prefix,
            "git",
            "--no-optional-locks",
            "--no-pager",
            "-c",
            "core.quotepath=false",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "color.ui=false",
            "-c",
            "log.showSignature=false",
            "-C",
            self.cwd,
            *args,
        ]
        env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "DEEPSEEK_"))}
        env.update(GIT_TERMINAL_PROMPT="0", GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1")
        try:
            with subprocess.Popen(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                env=env,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            ) as child:
                alarm = Timer(25, child.kill)
                alarm.daemon = True
                alarm.start()
                try:
                    output = child.stdout.read(MAX_OUTPUT + 1)
                    if len(output) > MAX_OUTPUT:
                        child.kill()
                        raise Problem("本次差异超过 12 MB，请缩小改动范围或忽略构建产物。", 413)
                    code = child.wait()
                    if not alarm.is_alive():
                        raise Problem("Git 读取超时，请检查仓库或 WSL 是否可用。", 504)
                finally:
                    alarm.cancel()
        except OSError as exc:
            raise Problem("无法启动 Git，请检查 Git 和 WSL（如使用）是否可用。", 503) from exc
        if code:
            if can_fail:
                return ""
            raise Problem("Git 读取失败，请确认仓库根目录、权限及 Git 信任设置。", 422)
        return output.decode("utf-8", "replace").replace("\r\n", "\n")

    def _diff(self, head: str) -> str:
        return self._git("diff", *PATCH_OPTS, head or "--cached", "--")

    def snapshot(self) -> dict:
        return self.scan()[0]

    def scan(self) -> tuple[dict, str]:
        """Return metadata plus the original patch for this request only. Never serialize raw."""
        info = self._git("rev-parse", "--is-inside-work-tree", "--show-prefix")
        if info.rstrip("\n") != "true":
            raise Problem("需要 Git 工作区的根目录，请勿选择子目录。", 422)
        branch = self._git("branch", "--show-current").strip() or "DETACHED"
        status = self._git(
            "status",
            "--porcelain=v1",
            "--no-renames",
            "-z",
            "--untracked-files=normal",
            "--ignore-submodules=all",
        )
        entries = [x for x in status.split("\0") if x]
        tracked = [x for x in entries if not x.startswith("??")]
        logs = self._git("log", "-30", "--format=%H%x00%cI%x00%s", can_fail=True)
        commits = []
        for line in logs.strip("\n").split("\n"):
            fields = line.split("\0", 2)
            if len(fields) == 3:
                sha, date, title = fields
                commits.append(
                    {"sha": sha, "date": date, "title": scrub(title[:240]) or "未填写说明"}
                )
        head = commits[0]["sha"] if commits else ""
        diff = self._diff(head) if tracked else ""
        version = fingerprint([head, branch, status, diff])
        return {
            "head": head,
            "branch": branch,
            "version": version,
            "commits": commits,
            "untracked": len(entries) - len(tracked),
            "changed": len(tracked),
            "defaultRef": "worktree" if tracked or not head else head,
        }, diff

    def changes(self, ref: str, state: dict | None = None, *, worktree: str | None = None) -> dict:
        state = state or self.snapshot()
        if ref == "worktree":
            raw = self._diff(state["head"]) if worktree is None else worktree
        elif ref in {c["sha"] for c in state["commits"]}:
            raw = self._git(
                "show", "--format=", "--diff-merges=first-parent", *PATCH_OPTS, ref, "--"
            )
        else:
            raise Problem("这次提交不在当前分支的最近 30 条中，请重新选择。", 422)
        result = []
        excluded = 0
        used = 0
        for part in re.split(r"(?m)^diff --git ", raw)[1:]:
            header, _, body = part.partition("\n")
            match = re.fullmatch(r"a/(.+) b/\1", header)
            if not match or PRIVATE_NAME.search(match[1]) or not re.search(r"(?m)^@@ ", body):
                excluded += 1
                continue
            if len(result) >= MAX_FILES or used >= MAX_TOTAL or "PRIVATE KEY-----" in body:
                excluded += 1
                continue
            content = body[re.search(r"(?m)^@@ ", body).start() :].rstrip("\n")
            patch = scrub(content)
            rows = patch.split("\n")
            cap = min(MAX_PATCH, MAX_TOTAL - used)
            # Don't create questions about a prefix made solely of context lines.
            # Keep line numbers stable when a generated file has a long unchanged line.
            preview = "\n".join(
                " [过长上下文已省略]" if row.startswith(" ") and len(row) > 2000 else row
                for row in rows
            )
            excerpt = preview[:cap]
            if not re.search(r"(?m)^[+-]", excerpt):
                excluded += 1
                continue
            result.append(
                {
                    "path": match[1],
                    "added": sum(line.startswith("+") for line in rows),
                    "removed": sum(line.startswith("-") for line in rows),
                    "patch": excerpt,
                    "truncated": excerpt != patch,
                }
            )
            used += len(excerpt)
        return {
            "version": state["version"],
            "ref": ref,
            "files": result,
            "excluded": excluded,
            "preview": fingerprint([state["version"], ref, result]),
        }
