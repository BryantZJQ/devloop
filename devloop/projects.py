from __future__ import annotations

from .common import Problem, now, uid
from .database import Database
from .repository import Repository


def register(db: Database, path: str, sample=False):
    repo = Repository(path)
    repo.snapshot()
    with db.connect() as conn:
        conn.execute(
            "INSERT INTO projects(id,name,path,sample,created) VALUES(?,?,?,?,?) ON CONFLICT(path) DO NOTHING",
            (uid(), repo.name[:100], repo.path, int(sample), now()),
        )
        return dict(conn.execute("SELECT * FROM projects WHERE path=?", (repo.path,)).fetchone())


def context(db: Database, pid: str, include_changes: bool = False) -> dict:
    project = db.project(pid)
    result = db.all("SELECT * FROM records WHERE projectId=? ORDER BY created DESC LIMIT 1", (pid,))
    last = result[0] if result else None
    try:
        repo = Repository(project["path"])
        snapshot, raw = repo.scan()
        error = ""
    except Problem as exc:
        snapshot = None
        error = exc.message
    response = {
        "project": project,
        "snapshot": snapshot,
        "error": error,
        "lastRecord": last,
        "fresh": last["version"] == snapshot["version"] if last and snapshot else None,
    }
    if snapshot and include_changes:
        try:
            response["preview"] = repo.changes(snapshot["defaultRef"], snapshot, worktree=raw)
        except Problem as exc:
            response["previewError"] = exc.message
    return response


def checked_snapshot(db: Database, pid: str, version: str):
    repo = Repository(db.project(pid)["path"])
    state = repo.snapshot()
    if state["version"] != version:
        raise Problem("代码已变化，请刷新工作区后重试。输入的内容可以保留。", 409)
    return repo, state


def save_record(db: Database, pid: str, data: dict):
    _, state = checked_snapshot(db, pid, data["version"])
    record = {
        **data,
        "id": uid(),
        "projectId": pid,
        "head": state["head"],
        "branch": state["branch"],
        "created": now(),
    }
    with db.connect() as conn:
        conn.execute(
            """
            INSERT INTO records(id,projectId,title,body,next,evidence,version,branch,head,created)
            VALUES(:id,:projectId,:title,:body,:next,:evidence,:version,:branch,:head,:created)
        """,
            record,
        )
    return record


def selection(db, pid, data):
    repo, state = checked_snapshot(db, pid, data.version)
    changes = repo.changes(data.ref, state)
    if changes["preview"] != data.preview:
        raise Problem("差异预览已变化，未发送。请刷新后重新核对。", 409)
    selected = {f["path"]: f for f in changes["files"]}
    if len(set(data.paths)) != len(data.paths) or not set(data.paths).issubset(selected):
        raise Problem("选中的改动不在预览中，请重新选择。", 409)
    evidence = [{"path": p, "patch": selected[p]["patch"]} for p in data.paths]
    if sum(len(f["patch"]) for f in evidence) > 32000:
        raise Problem("选中的改动过长，请分批复盘，每次最多 32,000 个字符。", 413)
    return state, evidence


def draft(db, pid, data, ai):
    state, evidence = selection(db, pid, data)
    if data.ref != state["defaultRef"]:
        raise Problem("只能根据当前工作区或干净工作区的最新提交起草进度。", 409)
    result = ai.draft(evidence, data.confirmed)
    return {
        "version": state["version"],
        "projectId": pid,
        "title": result["title"],
        "body": result["summary"],
        "next": result["next"],
        "citation": result["citation"],
    }
