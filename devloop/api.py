from __future__ import annotations

import logging
import re
import secrets
import sys
from collections import OrderedDict
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.exceptions import HTTPException

from . import demo, desktop, imports, knowledge, projects, reviews
from .ai import DeepSeek
from .common import Problem, fingerprint
from .database import Database, page_of
from .repository import Repository

API = "/api/v1"
Page = Annotated[int, Query(ge=1, le=100000)]
Size = Annotated[int, Query(ge=1, le=100)]
Title = Annotated[str, Field(min_length=1, max_length=180)]
Version = Annotated[str, Field(pattern="^[0-9a-f]{64}$")]


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class ProjectForm(Form):
    path: str = Field(min_length=1, max_length=2048)


class RemoveProject(Form):
    name: str = Field(min_length=1, max_length=100)


class ImportForm(Form):
    name: str = Field(min_length=1, max_length=250)
    content: str = Field(min_length=1, max_length=11500000)


class NoteRef(Form):
    id: str = Field(min_length=1, max_length=40)
    updated: str = Field(min_length=1, max_length=40)


class SearchTerms(Form):
    question: str = Field(min_length=1, max_length=200)
    confirmed: bool = False


class AnswerForm(Form):
    question: str = Field(min_length=1, max_length=1000)
    notes: list[NoteRef] = Field(min_length=1, max_length=5)
    confirmed: bool = False


class RecordForm(Form):
    version: Version
    title: Title
    body: str = Field(default="", max_length=8000)
    next: str = Field(default="", max_length=2000)
    evidence: str = Field(default="", max_length=4000)


class NoteForm(Form):
    title: Title
    body: str = Field(min_length=1, max_length=60000)
    tags: list[Annotated[str, Field(min_length=1, max_length=45)]] = Field(
        default_factory=list, max_length=12
    )
    source: str = Field(default="", max_length=2000)
    projectId: str | None = Field(default=None, max_length=40)
    reviewId: str | None = Field(default=None, max_length=40)


class EditNote(NoteForm):
    updated: str = Field(min_length=1, max_length=40)


class Selection(Form):
    version: Version
    preview: Version
    confirmed: bool = False
    ref: str = Field(min_length=1, max_length=64)
    paths: list[Annotated[str, Field(min_length=1, max_length=1024)]] = Field(
        min_length=1, max_length=8
    )


class ReviewForm(Selection):
    mode: Literal["local", "deepseek"]


class AttemptForm(Form):
    answer: str = Field(min_length=1, max_length=4000)
    mode: Literal["self", "deepseek"]
    confirmed: bool = False
    rating: int | None = Field(default=None, ge=1, le=4)


def ok(data):
    return {"code": 0, "message": "ok", "data": data}


def fail(status, msg, code=None):
    return JSONResponse(
        {"code": code or status * 100 + 1, "message": msg, "data": None}, status_code=status
    )


def safeguards(app: FastAPI, token: str):
    # One local process. Hold only short replay data, never persist outbound AI payloads.
    replies = OrderedDict()
    pending = set()

    @app.exception_handler(Problem)
    async def problem(_, exc: Problem):
        return fail(exc.status, exc.message, exc.code)

    @app.exception_handler(RequestValidationError)
    async def invalid(_, exc: RequestValidationError):
        loc = exc.errors()[0]["loc"]
        field = str(loc[-1])[:40] if loc else ""
        return fail(422, f"请检查输入的类型、内容或长度（{field}）。")

    @app.exception_handler(HTTPException)
    async def http_error(_, exc: HTTPException):
        return fail(exc.status_code, "未找到接口或请求方式不支持。")

    @app.middleware("http")
    async def dispatch(request: Request, call_next):
        host = request.headers.get("host", "").lower()
        if not re.fullmatch(r"(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?", host):
            return fail(403, "仅允许本机访问。")
        api = request.url.path.startswith("/api/")
        if api and not secrets.compare_digest(
            request.headers.get("x-devloop-session", "").encode(), token.encode()
        ):
            return fail(401, "应用已重启，请刷新页面重新连接。")
        origin = request.headers.get("origin")
        if origin and origin != "http://" + host:
            return fail(403, "请求来源与当前应用不一致。")
        mutation = api and request.method not in ("GET", "HEAD")
        key = None
        if mutation:
            size = request.headers.get("content-length", "0")
            if (
                not size.isdigit()
                or int(size) > 14_000_000
                or "transfer-encoding" in request.headers
            ):
                return fail(413, "文件或请求过大。")
            key = request.headers.get("idempotency-key", "")
            if not re.fullmatch(r"[A-Za-z0-9_-]{8,100}", key):
                return fail(400, "缺少有效的 Idempotency-Key。")
            sig = fingerprint(
                [request.method, request.url.path, request.url.query, (await request.body()).hex()]
            )
            if key in pending:
                return fail(409, "请求正在处理，请勿重复提交。")
            if key in replies:
                old, body = replies[key]
                if old != sig:
                    return fail(409, "重复请求的内容发生变化。")
                return JSONResponse(body, headers={"Cache-Control": "no-store"})
            pending.add(key)
        try:
            request.state.reply = None
            res = await call_next(request)
            if key and request.state.reply is not None and res.status_code == 200:
                replies[key] = (sig, request.state.reply)
                if len(replies) > 240:
                    replies.popitem(last=False)
        except Exception as exc:
            logging.error("Request failed: %s", type(exc).__name__)
            return fail(500, "操作未完成，请检查本机目录和存储空间后重试。")
        finally:
            pending.discard(key)
        res.headers["Cache-Control"] = "no-store"
        res.headers["X-Content-Type-Options"] = "nosniff"
        res.headers["Referrer-Policy"] = "no-referrer"
        res.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
        return res


def saved(request, data):
    request.state.reply = ok(data)
    return request.state.reply


def create_app(home: Path, *, token: str | None = None, ai: DeepSeek | None = None, stop=None):
    ai = ai or DeepSeek()
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    db = Database(home)
    token = token or secrets.token_urlsafe(32)
    safeguards(app, token)

    @app.get(API + "/status")
    def status():
        return ok(
            {
                "configured": ai.enabled,
                "model": ai.model,
                "version": "0.1.0",
                "dataDir": str(db.home),
                "python": sys.executable,
                "root": str(Path(__file__).resolve().parents[1]),
            }
        )

    @app.post(API + "/backups")
    def backup(data: Form, request: Request):
        return saved(request, db.backup())

    @app.post(API + "/sessions/stop")
    def stop_session(data: Form, request: Request):
        if stop is None:
            raise Problem("该启动方式不支持在页面关闭，请使用启动终端停止。", 409)
        stop()
        return saved(request, {"stopping": True})

    @app.delete(API + "/projects/{pid}")
    def remove_project(pid: str, data: RemoveProject, request: Request):
        if db.project(pid)["name"] != data.name:
            raise Problem("请输入要移除的项目名称。", 422)
        with db.connect() as conn:
            conn.execute("DELETE FROM projects WHERE id=?", (pid,))
        return saved(request, {"id": pid})

    @app.post(API + "/projects/{pid}/experiments")
    def experiment(pid: str):
        return ok(demo.experiment(db, pid))

    @app.get(API + "/projects")
    def list_projects(page: Page = 1, pageSize: Size = 20):
        return ok(page_of(db.projects(), page, pageSize))

    @app.post(API + "/projects")
    def create_project(data: ProjectForm, request: Request):
        return saved(request, projects.register(db, data.path))

    @app.get(API + "/projects/{pid}")
    def project(pid: str, includeChanges: bool = False):
        return ok(projects.context(db, pid, includeChanges))

    @app.get(API + "/projects/{pid}/changes")
    def changes(pid: str, ref: Annotated[str, Query(max_length=64)] = ""):
        repo = Repository(db.project(pid)["path"])
        state, raw = repo.scan()
        return ok(repo.changes(ref or state["defaultRef"], state, worktree=raw))

    @app.post(API + "/projects/{pid}/records")
    def record(pid: str, data: RecordForm, request: Request):
        return saved(request, projects.save_record(db, pid, data.model_dump()))

    @app.get(API + "/projects/{pid}/records")
    def records(pid: str, page: Page = 1, pageSize: Size = 20):
        db.project(pid)
        total = db.one("SELECT count(*) AS n FROM records WHERE projectId=?", (pid,))["n"]
        items = db.all(
            "SELECT * FROM records WHERE projectId=? ORDER BY created DESC LIMIT ? OFFSET ?",
            (pid, pageSize, (page - 1) * pageSize),
        )
        return ok({"items": items, "total": total, "page": page, "pageSize": pageSize})

    @app.get(API + "/notes")
    def notes(
        q: Annotated[str, Query(max_length=200)] = "",
        projectId: str | None = None,
        scope: Literal["all", "personal", "project", "context"] = "all",
        page: Page = 1,
        pageSize: Size = 20,
    ):
        return ok(knowledge.search(db, q, projectId, scope, page, pageSize))

    @app.get(API + "/notes/{nid}")
    def note(nid: str):
        return ok(knowledge.get(db, nid))

    @app.post(API + "/notes")
    def add_note(data: NoteForm, request: Request):
        return saved(request, knowledge.save(db, data.model_dump()))

    @app.put(API + "/notes/{nid}")
    def update_note(nid: str, data: EditNote, request: Request):
        return saved(request, knowledge.save(db, data.model_dump(), nid))

    @app.delete(API + "/notes/{nid}")
    def remove_note(nid: str, request: Request):
        with db.connect() as conn:
            conn.execute("DELETE FROM notes WHERE id=?", (nid,))
        return saved(request, {"id": nid})

    @app.post(API + "/projects/{pid}/drafts")
    def draft(pid: str, data: Selection, request: Request):
        return saved(request, projects.draft(db, pid, data, ai))

    @app.post(API + "/projects/{pid}/reviews")
    def start(pid: str, data: ReviewForm, request: Request):
        return saved(request, reviews.create(db, pid, data, ai))

    @app.get(API + "/reviews")
    def queue(projectId: str | None = None, due: bool = False, page: Page = 1, pageSize: Size = 20):
        return ok(reviews.list_reviews(db, projectId, due, page, pageSize))

    @app.get(API + "/reviews/{rid}")
    def review(rid: str):
        return ok(reviews.get(db, rid))

    @app.post(API + "/reviews/{rid}/attempts")
    def attempt(rid: str, data: AttemptForm, request: Request):
        return saved(request, reviews.attempt(db, rid, data, ai))

    @app.post(API + "/imports")
    def import_preview(data: ImportForm):
        return ok(imports.preview(data.name, data.content))

    @app.post(API + "/search-terms")
    def terms(data: SearchTerms, request: Request):
        return saved(request, ai.expand(data.question, data.confirmed))

    @app.post(API + "/answers")
    def answer(data: AnswerForm, request: Request):
        chosen = [knowledge.get(db, ref.id) for ref in data.notes]
        if any(n["updated"] != ref.updated for n, ref in zip(chosen, data.notes, strict=True)):
            raise Problem("所选笔记已改动，请刷新后重新确认。", 409)
        return saved(request, ai.answer(data.question, chosen, data.confirmed))

    @app.post(API + "/directory-selections")
    def choose():
        return ok({"path": desktop.choose_folder()})

    desktop.mount(app, token)
    return app
