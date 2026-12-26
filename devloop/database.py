"""SQLite storage shared by the web app and a strictly read-only MCP adapter."""

from __future__ import annotations

import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from .common import Problem, now, uid

DDL = """
CREATE TABLE IF NOT EXISTS projects(
    id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
    sample INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS records(
    id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects ON DELETE CASCADE,
    title TEXT NOT NULL, body TEXT NOT NULL, next TEXT NOT NULL, evidence TEXT NOT NULL,
    version TEXT NOT NULL, branch TEXT NOT NULL, head TEXT NOT NULL, created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS records_recent ON records(projectId,created DESC);
CREATE TABLE IF NOT EXISTS reviews(
    id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects ON DELETE CASCADE,
    ref TEXT NOT NULL, version TEXT NOT NULL, mode TEXT NOT NULL, created TEXT NOT NULL,
    content TEXT NOT NULL, card TEXT NOT NULL, due TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS review_queue ON reviews(projectId,due);
CREATE TABLE IF NOT EXISTS attempts(
    id TEXT PRIMARY KEY, reviewId TEXT NOT NULL REFERENCES reviews ON DELETE CASCADE,
    answer TEXT NOT NULL, mode TEXT NOT NULL, rating INTEGER NOT NULL, feedback TEXT NOT NULL,
    created TEXT NOT NULL, followUp TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes(
    id TEXT PRIMARY KEY, projectId TEXT REFERENCES projects ON DELETE CASCADE,
    title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL, source TEXT NOT NULL,
    reviewId TEXT REFERENCES reviews ON DELETE SET NULL, created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_owner ON notes(projectId,updated DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS note_search USING fts5(title,tags,body);
CREATE TRIGGER IF NOT EXISTS notes_delete AFTER DELETE ON notes BEGIN
    DELETE FROM note_search WHERE rowid=old.rowid;
END;
"""


class Database:
    def __init__(self, home: Path, *, read_only: bool = False):
        self.home = home.resolve()
        self.read_only = read_only
        self.path = self.home / "workspace.sqlite3"
        if not read_only:
            self.home.mkdir(parents=True, exist_ok=True)
            with self.connect() as db:
                db.execute("PRAGMA journal_mode=WAL")
                db.executescript(DDL)

    @contextmanager
    def connect(self):
        uri = self.path.as_uri() + ("?mode=ro" if self.read_only else "?mode=rwc")
        db = sqlite3.connect(uri, uri=True, timeout=8)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        if self.read_only:
            db.execute("PRAGMA query_only=1")
        try:
            with db:
                yield db
        finally:
            db.close()

    def one(self, sql: str, params=(), message="找不到这条记录。") -> dict:
        with self.connect() as db:
            row = db.execute(sql, params).fetchone()
        if row is None:
            raise Problem(message, 404)
        return dict(row)

    def all(self, sql: str, params=()) -> list[dict]:
        with self.connect() as db:
            return [dict(row) for row in db.execute(sql, params)]

    def project(self, pid: str) -> dict:
        return self.one("SELECT * FROM projects WHERE id=?", (pid,), "项目不存在或已被移除。")

    def backup(self):
        if self.read_only:
            raise Problem("只读连接不能创建备份。", 403)
        stamp = now()
        name = stamp[:19].replace(":", "").replace("T", "-") + "-" + uid()[:8]
        folder = self.home / "backups" / name
        folder.mkdir(mode=0o700, parents=True)
        destination = folder / self.path.name
        with self.connect() as source, closing(sqlite3.connect(destination)) as target:
            source.backup(target)
            target.execute("PRAGMA journal_mode=DELETE")
            if target.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise Problem("无法确认备份完整性，请检查磁盘空间后重试。", 500)
        return {"path": str(destination), "created": stamp}

    def projects(self) -> list:
        return self.all("""
            SELECT p.*, (SELECT max(created) FROM records r WHERE r.projectId=p.id) lastRecordAt
            FROM projects p ORDER BY sample, coalesce(lastRecordAt,created) DESC
        """)


def page_of(items, page, size):
    start = (page - 1) * size
    return {
        "items": items[start : start + size],
        "total": len(items),
        "page": page,
        "pageSize": size,
    }
