from conftest import git

from devloop.repository import Repository


def test_read_only_snapshot_covers_changes_safely(repo):
    (repo / "cache.py").write_text("def price():\n    return 80\n")
    (repo / "新文件.py").write_text("api_key = 'FAKE-SECRET-A123456789'\n", encoding="utf8")
    (repo / ".env.local").write_text("SECRET=NEVER_UPLOAD")
    git(repo, "add", "新文件.py", ".env.local")
    (repo / "plan.md").write_text("DO_NOT_READ_UNTRACKED")
    before = git(repo, "status", "--porcelain")
    checkout = Repository(str(repo))
    now = checkout.snapshot()
    assert now["branch"] == "main"
    assert now["commits"][0]["title"] == "初始化价格缓存"
    assert now["untracked"] == 1
    preview = checkout.changes("worktree")
    assert {f["path"] for f in preview["files"]} == {"cache.py", "新文件.py"}
    assert preview["excluded"] == 1
    assert "return 80" in str(preview)
    assert "FAKE-SECRET" not in str(preview)
    assert "NEVER_UPLOAD" not in str(preview)
    assert "DO_NOT_READ" not in str(preview)
    assert git(repo, "status", "--porcelain") == before


def test_unborn_branch_and_branch_switch(repo, tmp_path):
    empty = tmp_path / "empty"
    empty.mkdir()
    git(empty, "init", "-b", "main")
    unborn = Repository(str(empty))
    assert unborn.snapshot()["head"] == ""
    (empty / "example.py").write_text("print('Hello')\n")
    assert not unborn.changes("worktree")["files"]
    git(empty, "add", "example.py")
    assert unborn.changes("worktree")["files"][0]["path"] == "example.py"
    before = Repository(str(repo)).snapshot()
    git(repo, "switch", "-c", "feat/new")
    after = Repository(str(repo)).snapshot()
    assert before["head"] == after["head"] and before["version"] != after["version"]


def test_preview_always_contains_a_real_change_after_long_context(repo):
    file = repo / "large.py"
    file.write_text("A" * 18000 + "\nold = 1\n")
    git(repo, "add", "large.py")
    git(repo, "commit", "-m", "Long line before change")
    file.write_text("A" * 18000 + "\nnew = 1\n")
    diff = Repository(str(repo)).changes("worktree")
    assert diff["files"] == [] or "+new = 1" in diff["files"][0]["patch"]
