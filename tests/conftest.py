import os
import subprocess
from pathlib import Path

import pytest


def git(root, *args):
    env = {**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull}
    return subprocess.run(
        [
            "git",
            "-c",
            "user.name=DevLoop Fixture",
            "-c",
            "user.email=test@example.invalid",
            "-c",
            "commit.gpgSign=false",
            "-C",
            str(root),
            *args,
        ],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env=env,
    ).stdout.strip()


@pytest.fixture
def repo(tmp_path: Path):
    path = tmp_path / "临时项目 with spaces"
    path.mkdir()
    git(path, "init", "-b", "main")
    (path / "cache.py").write_text("def price():\n    return 100\n")
    git(path, "add", ".")
    git(path, "commit", "-m", "初始化价格缓存")
    return path
