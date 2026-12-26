"""Local lexical retrieval. Keep CJK bigrams and code identifiers searchable offline."""

from __future__ import annotations

import json
import re
import unicodedata

from .common import Problem, encode, now, uid
from .database import Database

TOKENS = re.compile(r"[\u3400-\u9fff]+|[a-z0-9]+|[ぁ-んァ-ン]+")
NOISE = {
    "什么",
    "怎么",
    "如何",
    "之前",
    "这个",
    "那个",
    "我们",
    "是否",
    "可以",
    "帮我",
    "查询",
    "哪些",
}


def terms(text: str, query=False) -> list[str]:
    text = unicodedata.normalize("NFKC", text).casefold()
    words = []
    for token in TOKENS.findall(text):
        if token[0].isascii():
            words.append(token[:80])
        elif len(token) == 1:
            if not query or len(text) == 1:
                words.append(token)
        else:
            words.extend(token[i : i + 2] for i in range(len(token) - 1))
    return [w for w in words if w not in NOISE]


def decode(row):
    return {**row, "tags": json.loads(row["tags"])}


def get(db: Database, nid: str):
    return decode(db.one("SELECT * FROM notes WHERE id=?", (nid,)))


def save(db: Database, data: dict, nid: str | None = None):
    pid = data.get("projectId")
    if pid is not None:
        db.project(pid)
    data = {"projectId": None, "reviewId": None, "source": "", "tags": [], **data}
    if data["reviewId"]:
        parent = db.one("SELECT projectId FROM reviews WHERE id=?", (data["reviewId"],))
        if parent["projectId"] != pid:
            raise Problem("复盘笔记只能关联原项目。请取消关联后再转为个人笔记。", 422)
    stamp = now()
    item = {
        **data,
        "tags": encode(list(dict.fromkeys(data["tags"]))),
        "id": nid or uid(),
        "created": stamp,
        "updated": stamp,
        "expected": data.get("updated"),
    }
    with db.connect() as conn:
        if nid is None:
            conn.execute(
                """INSERT INTO notes(id,projectId,title,body,tags,source,reviewId,created,updated)
                         VALUES(:id,:projectId,:title,:body,:tags,:source,:reviewId,:created,:updated)""",
                item,
            )
        else:
            cursor = conn.execute(
                """UPDATE notes SET title=:title,body=:body,tags=:tags,source=:source,
                            projectId=:projectId,reviewId=:reviewId,updated=:updated
                            WHERE id=:id AND updated=:expected""",
                item,
            )
            if not cursor.rowcount:
                raise Problem("笔记已被修改或删除，请先刷新。", 409)
        rowid = conn.execute("SELECT rowid FROM notes WHERE id=?", (item["id"],)).fetchone()[0]
        conn.execute("DELETE FROM note_search WHERE rowid=?", (rowid,))
        conn.execute(
            "INSERT INTO note_search(rowid,title,tags,body) VALUES(?,?,?,?)",
            (
                rowid,
                " ".join(terms(item["title"])),
                " ".join(terms(item["tags"])),
                " ".join(terms(item["body"] + " " + item["source"])),
            ),
        )
    return get(db, item["id"])


def search(db: Database, q="", pid=None, scope="all", page=1, size=20):
    where, params, join, order = [], [], "", "n.updated DESC"
    if scope in ("project", "context"):
        if not pid:
            raise Problem("请先选择项目。", 422)
        where.append(
            "n.projectId=?" if scope == "project" else "(n.projectId=? OR n.projectId IS NULL)"
        )
        params.append(pid)
    elif scope == "personal":
        where.append("n.projectId IS NULL")
    q = q.strip()
    words = list(dict.fromkeys(terms(q, query=True)))[:60]
    if words and len(q) > 1:
        join = " JOIN note_search ON note_search.rowid=n.rowid "
        where.append("note_search MATCH ?")
        params.append(" OR ".join('"' + w + '"' for w in words))
        order = "bm25(note_search,4.0,3.0,1.0),n.updated DESC"
    elif q:
        where.append("instr(lower(n.title||n.body||n.tags||n.source),lower(?))>0")
        params.append(q)
    clause = " FROM notes n" + join + (" WHERE " + " AND ".join(where) if where else "")
    with db.connect() as conn:
        total = conn.execute("SELECT count(*)" + clause, params).fetchone()[0]
        rows = conn.execute(
            "SELECT n.*" + clause + " ORDER BY " + order + " LIMIT ? OFFSET ?",
            [*params, size, (page - 1) * size],
        ).fetchall()
    return {
        "items": [decode(dict(row)) for row in rows],
        "total": total,
        "page": page,
        "pageSize": size,
    }
