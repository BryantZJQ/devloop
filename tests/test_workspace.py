import uuid

import pytest
from conftest import git
from fastapi.testclient import TestClient

from devloop.api import create_app


def client_for(home, **opts):
    app = create_app(home, token="test", **opts)
    return TestClient(app, base_url="http://127.0.0.1", headers={"X-DevLoop-Session": "test"})


@pytest.fixture
def client(tmp_path):
    with client_for(tmp_path / "data") as c:
        yield c


def write(client, path, data=None, method="POST", key=None, status=200):
    response = client.request(
        method, "/api/v1" + path, json=data, headers={"Idempotency-Key": key or str(uuid.uuid4())}
    )
    assert response.status_code == status, response.text
    assert (response.json()["code"] == 0) == (status == 200)
    return response.json()["data"]


def add(client, repo):
    return write(client, "/projects", {"path": str(repo)})


def get(client, path):
    resp = client.get("/api/v1" + path)
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]


def test_handoff_survives_restart_and_detects_edited_worktree(client, repo, tmp_path):
    project = add(client, repo)
    path = "/projects/" + project["id"]
    assert add(client, repo)["id"] == project["id"]
    snapshot = get(client, path)["snapshot"]
    assert get(client, path + "/changes")["files"][0]["path"] == "cache.py"
    draft = {
        "version": snapshot["version"],
        "title": "更改价格策略",
        "body": "目前固定返回 100",
        "next": "加入价格校验",
    }
    record = write(client, path + "/records", draft, key="rec-test-001")
    assert write(client, path + "/records", draft, key="rec-test-001") == record
    with client_for(tmp_path / "data") as reopened:
        state = get(reopened, path)
        assert state["lastRecord"]["next"] == "加入价格校验"
        assert state["fresh"] is True
        (repo / "cache.py").write_text("def price():\n    return 99\n")
        changed = get(reopened, path)
        assert changed["fresh"] is False
        assert changed["snapshot"]["version"] != snapshot["version"]
        write(reopened, path + "/records", draft, status=409)
        assert get(reopened, path + "/records")["total"] == 1


def test_knowledge_can_be_corrected_and_recalled_without_crossing_projects(client, repo):
    project = add(client, repo)
    memo = {
        "title": "价格更新",
        "tags": ["Redis", "后端", "Redis"],
        "body": "先更新数据库，再删除缓存。",
        "projectId": project["id"],
        "source": "https://example.org/cache",
    }
    note = write(client, "/notes", memo)
    shared = write(client, "/notes", {"title": "缓存策略", "body": "通用知识"})
    assert note["tags"] == ["Redis", "后端"]
    assert get(client, "/notes?q=更新价格后怎么处理缓存")["items"][0]["id"] == note["id"]
    assert get(client, "/notes?q=redis")["total"] == 1
    assert get(client, "/notes?scope=personal&q=缓存")["items"][0]["id"] == shared["id"]
    assert get(client, "/notes?scope=project&projectId=" + project["id"])["total"] == 1
    url = "/notes/" + note["id"]
    revised = write(client, url, {**memo, "body": "写穿策略", "updated": note["updated"]}, "PUT")
    write(client, url, {**memo, "updated": note["updated"]}, "PUT", status=409)
    assert get(client, "/notes?q=写穿")["items"][0]["updated"] == revised["updated"]
    assert get(client, "/notes?q=删除缓存&scope=project&projectId=" + project["id"])["total"] == 0
    write(client, url, method="DELETE")
    assert get(client, "/notes?q=Redis")["total"] == 0


def test_real_change_to_offline_lesson_and_personal_note(client, repo):
    pid = add(client, repo)["id"]
    diff = get(client, "/projects/" + pid + "/changes")
    review = write(
        client,
        "/projects/" + pid + "/reviews",
        {
            "mode": "local",
            "version": diff["version"],
            "ref": diff["ref"],
            "paths": ["cache.py"],
            "preview": diff["preview"],
        },
    )
    assert review["mode"] == "local" and "cache.py" in review["question"]
    assert review["evidence"][0]["path"] == "cache.py"
    url = "/reviews/" + review["id"]
    assert get(client, url)["attempts"] == []
    write(
        client,
        url + "/attempts",
        {"answer": "原价 100，需要验证实际调用。", "mode": "self", "rating": 3},
        key="attempt-key",
    )
    write(
        client,
        url + "/attempts",
        {"answer": "原价 100，需要验证实际调用。", "mode": "self", "rating": 3},
        key="attempt-key",
    )
    updated = get(client, url)
    assert len(updated["attempts"]) == 1 and updated["attempts"][0]["rating"] == 3
    assert updated["due"] > updated["attempts"][0]["created"]
    write(
        client,
        "/notes",
        {"title": "价格服务", "body": "返回固定值", "projectId": pid, "reviewId": review["id"]},
    )
    assert get(client, "/notes?q=服务")["items"][0]["reviewId"] == review["id"]
    (repo / "cache.py").write_text("def price():\n    return 110\n")
    assert get(client, url)["fresh"] is False
    assert get(client, "/reviews?projectId=" + pid)["total"] == 1


def test_first_run_is_a_real_git_repo_can_replay_and_remove(tmp_path):
    from devloop.database import Database
    from devloop.demo import install

    home = tmp_path / "first-run"
    install(Database(home))
    install(Database(home))
    with client_for(home) as c:
        projects = get(c, "/projects")
        assert projects["total"] == 1
        demo = projects["items"][0]
        assert demo["sample"] == 1
        p = "/projects/" + demo["id"]
        state = get(c, p)
        assert state["fresh"] and state["snapshot"]["changed"] >= 1
        assert get(c, "/notes?projectId=" + demo["id"] + "&scope=project")["total"] >= 2
        assert get(c, "/reviews?due=true")["total"] >= 1
        replay = write(c, p + "/experiments", {})
        assert (replay["before"], replay["after"]) == (100, 80)
        assert get(c, "/status")["model"] and not get(c, "/status")["configured"]
        write(c, p, {"name": demo["name"]}, "DELETE")
        assert get(c, "/projects")["total"] == 0
        assert get(c, "/reviews")["total"] == 0
        assert get(c, "/notes")["total"] == 0
        assert git(demo["path"], "rev-parse", "HEAD") == state["snapshot"]["head"]
        install(Database(home))
        assert get(c, "/projects")["total"] == 0


def test_local_ui_session_protects_files_and_validates_pagination(client):
    response = client.get("/")
    assert response.status_code == 200
    assert '<meta name="devloop-session" content="test"' in response.text
    assert "no-store" in response.headers["cache-control"]
    assert client.get("/api/v1/status", headers={"X-DevLoop-Session": "stale"}).status_code == 401
    assert client.get("/api/v1/status", headers={"Host": "other.example"}).status_code == 403
    assert (
        client.get("/api/v1/status", headers={"Origin": "https://other.example"}).status_code == 403
    )
    assert client.get("/api/v1/projects?pageSize=10000").status_code == 422
    assert client.post("/api/v1/projects", json={"path": ".."}).status_code == 400
    assert client.get("/api/v1/projects?pageSize=0").json()["data"] is None


def test_historical_commit_lesson_does_not_describe_current_work(client, repo):
    old = git(repo, "rev-parse", "HEAD")
    (repo / "cache.py").write_text("def price():\n    return 120\n")
    git(repo, "commit", "-am", "改价")
    path = "/projects/" + add(client, repo)["id"]
    changes = get(client, path + "/changes?ref=" + old)
    review = write(
        client,
        path + "/reviews",
        {
            "mode": "local",
            "ref": old,
            "version": changes["version"],
            "paths": ["cache.py"],
            "preview": changes["preview"],
        },
    )
    assert review["fresh"] is False
    assert "return 100" in review["evidence"][0]["patch"]


def test_snapshot_backup_is_independent_and_contains_no_provider_key(client, tmp_path, monkeypatch):
    from pathlib import Path

    from devloop import knowledge
    from devloop.database import Database

    monkeypatch.setenv("DEEPSEEK_API_KEY", "FAKE-ENVIRONMENT-ONLY-SECRET")
    note = write(client, "/notes", {"title": "备份检查", "body": "本地 SQLite 备份"})
    result = write(client, "/backups", {}, key="backup-test")
    assert result == write(client, "/backups", {}, key="backup-test")
    path = Path(result["path"])
    assert path.is_relative_to(tmp_path / "data" / "backups")
    assert b"FAKE-ENVIRONMENT-ONLY-SECRET" not in path.read_bytes()
    write(client, "/notes/" + note["id"], method="DELETE")
    assert get(client, "/notes")["total"] == 0
    backup = Database(path.parent, read_only=True)
    assert knowledge.search(backup, "备份")["items"][0]["id"] == note["id"]
    assert [
        f.name
        for f in path.parent.iterdir()
        if f.is_file() and not f.name.startswith("workspace.sqlite3")
    ] == []


def test_stopping_the_server_needs_an_authenticated_post(tmp_path):
    stopped = []
    with client_for(tmp_path / "test-stop", stop=lambda: stopped.append(True)) as c:
        assert c.get("/api/v1/sessions/stop").status_code in (404, 405)
        assert (
            c.post(
                "/api/v1/sessions/stop", json={}, headers={"X-DevLoop-Session": "old"}
            ).status_code
            == 401
        )
        assert stopped == []
        write(c, "/sessions/stop", {}, key="stop-once")
        write(c, "/sessions/stop", {}, key="stop-once")
        assert stopped == [True]


def test_workbench_and_preview_use_the_same_verified_version(client, repo):
    path = "/projects/" + add(client, repo)["id"]
    (repo / "cache.py").write_text("def price(): return 123\n")
    assert "preview" not in get(client, path)
    work = get(client, path + "?includeChanges=true")
    assert work["snapshot"]["version"] == work["preview"]["version"]
    assert "123" in work["preview"]["files"][0]["patch"]
    assert work["preview"]["preview"] == get(client, path + "/changes")["preview"]
