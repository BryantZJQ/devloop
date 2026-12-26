from __future__ import annotations

import json

from fsrs import Card, Rating, Scheduler

from .common import Problem, encode, now, uid
from .database import Database
from .projects import context, selection

SCHEDULER = Scheduler(enable_fuzzing=False)


def local_lesson(evidence):
    path = evidence[0]["path"]
    rows = [line for line in evidence[0]["patch"].splitlines() if line.startswith(("+", "-"))]
    focus = next((r for r in rows if r.startswith("+") and len(r.strip()) > 4), rows[0])
    question = f"在 {path} 中，这次改动会影响哪个调用方？举一个能区分新旧行为的输入。"
    expected = (
        f"对照改动 {focus[:150]}，分别写出输入、旧结果、新结果。尚未运行测试的结论应标成推测。"
    )
    if path == "cache.py" and any("prices.pop(product_id, None)" in line for line in rows):
        question = (
            "原价 100 元的商品已经命中缓存。价格更新为 80 元后再次查询，为什么需要移除这条缓存？"
        )
        expected = "缓存命中会跳过数据库查询。更新数据库后删除旧缓存，下次读取会回源拿到 80 元。还要单独验证删除失败或并发写入的情况。"
    return {
        "title": f"复盘 {path.rsplit('/', 1)[-1]}",
        "summary": f"从 {path} 开始，对照修改前后的行为。包含 {len(evidence)} 份代码差异。",
        "question": question,
        "expected": expected,
        "tags": ["代码复盘"],
        "citation": {"path": path, "quote": focus[:180]},
        "next": "为变化的行为补一个能区分新旧结果的测试。",
    }


def insert(db, pid, ref, version, mode, content):
    rid = uid()
    instant = now()
    card = Card()
    with db.connect() as conn:
        conn.execute(
            """INSERT INTO reviews(id,projectId,ref,version,mode,created,content,card,due)
                        VALUES(?,?,?,?,?,?,?,?,?)""",
            (rid, pid, ref, version, mode, instant, encode(content), card.to_json(), instant),
        )
    return rid


def create(db: Database, pid: str, data, ai):
    state, evidence = selection(db, pid, data)
    lesson = (
        ai.lesson(evidence, data.confirmed) if data.mode == "deepseek" else local_lesson(evidence)
    )
    review_id = insert(
        db,
        pid,
        data.ref,
        data.version,
        data.mode,
        {**lesson, "evidence": evidence, "branch": state["branch"], "head": state["head"]},
    )
    return get(db, review_id)


def view(row, compact=False):
    data = dict(row)
    body = json.loads(data.pop("content"))
    data.pop("card")
    if compact:
        body = {k: body[k] for k in ("title", "question", "tags", "branch", "head")}
    return {**data, **body}


def get(db: Database, rid: str):
    record = view(db.one("SELECT * FROM reviews WHERE id=?", (rid,)))
    current = context(db, record["projectId"])["snapshot"]
    # Replaying an older commit is useful for practice, never for current handoffs.
    record["fresh"] = (
        None
        if not current
        else (
            record["version"] == current["version"]
            and (
                record["ref"] == "worktree"
                or (record["ref"] == current["head"] and current["changed"] == 0)
            )
        )
    )
    record["attempts"] = db.all(
        "SELECT * FROM attempts WHERE reviewId=? ORDER BY created DESC LIMIT 30", (rid,)
    )
    return record


def list_reviews(db: Database, pid, due, page, size):
    where = []
    params = []
    if pid:
        where.append("projectId=?")
        params.append(pid)
    if due:
        where.append("due<=?")
        params.append(now())
    clause = " WHERE " + " AND ".join(where) if where else ""
    ordering = "due ASC" if due else "created DESC"
    total = db.one("SELECT count(*) AS n FROM reviews" + clause, params)["n"]
    rows = db.all(
        """SELECT *, (SELECT rating FROM attempts WHERE reviewId=reviews.id
            ORDER BY created DESC LIMIT 1) lastRating FROM reviews"""
        + clause
        + f" ORDER BY {ordering} LIMIT ? OFFSET ?",
        [*params, size, (page - 1) * size],
    )
    return {
        "items": [view(row, True) for row in rows],
        "total": total,
        "page": page,
        "pageSize": size,
    }


def attempt(db: Database, rid, data, ai):
    row = db.one("SELECT * FROM reviews WHERE id=?", (rid,))
    if data.mode == "deepseek":
        feedback = ai.grade(json.loads(row["content"]), data.answer, data.confirmed)
    else:
        if not data.rating:
            raise Problem("请先选择本次自评。", 422)
        feedback = {"rating": data.rating, "feedback": "", "followUp": ""}
    score = feedback["rating"]
    card, _ = SCHEDULER.review_card(Card.from_json(row["card"]), Rating(score))
    result = {
        "id": uid(),
        "reviewId": rid,
        "answer": data.answer,
        "mode": data.mode,
        "created": now(),
        **feedback,
    }
    due = card.due.isoformat()
    with db.connect() as conn:
        changed = conn.execute(
            "UPDATE reviews SET card=?,due=?,count=count+1 WHERE id=? AND count=?",
            (card.to_json(), due, rid, row["count"]),
        )
        if not changed.rowcount:
            raise Problem("复盘记录已更新，请刷新后再试。", 409)
        conn.execute(
            """INSERT INTO attempts(id,reviewId,answer,mode,rating,feedback,followUp,created)
                        VALUES(:id,:reviewId,:answer,:mode,:rating,:feedback,:followUp,:created)""",
            result,
        )
    return {**result, "due": due}
