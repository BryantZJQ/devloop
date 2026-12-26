import json

import httpx
import pytest
from test_workspace import add, client_for, get, write

from devloop.ai import DeepSeek


def preparation(client, repo):
    pid = add(client, repo)["id"]
    diff = get(client, "/projects/" + pid + "/changes")
    return "/projects/" + pid + "/reviews", {
        "mode": "deepseek",
        "version": diff["version"],
        "ref": diff["ref"],
        "paths": ["cache.py"],
        "confirmed": True,
        "preview": diff["preview"],
    }


def model_response(data):
    return httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {"role": "assistant", "content": json.dumps(data)},
                    "finish_reason": "stop",
                }
            ],
            "usage": {"prompt_tokens": 280, "completion_tokens": 105, "total_tokens": 385},
        },
    )


def lesson():
    return {
        "title": "价格取值",
        "summary": "固定返回 100",
        "question": "当前价格是多少？",
        "expected": "当前固定为100。",
        "next": "增加测试",
        "tags": ["Python"],
        "citation": {"path": "cache.py", "quote": "return 100"},
    }


def test_ai_requires_explicit_consent_and_verbatim_evidence(tmp_path, repo):
    requests = []

    def answer(req):
        payload = json.loads(req.content)
        requests.append(payload)
        assert str(repo) not in str(payload)
        assert "return 100" in str(payload)
        if len(requests) == 1:
            return model_response(
                {**lesson(), "citation": {"path": "cache.py", "quote": "made up"}}
            )
        if len(requests) == 2:
            return model_response(lesson())
        return model_response(
            {"rating": 3, "feedback": "价格确实为 100。", "followUp": "价格变化时呢？"}
        )

    with client_for(
        tmp_path / "store", ai=DeepSeek("fake", transport=httpx.MockTransport(answer))
    ) as c:
        path, body = preparation(c, repo)
        write(c, path, {**body, "confirmed": False}, status=403)
        assert not requests
        write(c, path, body, status=422)
        assert get(c, "/reviews")["total"] == 0
        review = write(c, path, body)
        assert review["citation"]["quote"] == "return 100"
        rating = write(
            c,
            "/reviews/" + review["id"] + "/attempts",
            {"mode": "deepseek", "confirmed": True, "answer": "100"},
        )
        assert rating["rating"] == 3 and rating["feedback"] == "价格确实为 100。"
        assert len(requests) == 3


@pytest.mark.parametrize("outcome", [401, 429, 502, "timeout"])
def test_offline_is_explicit_and_recoverable(tmp_path, repo, outcome):
    def unavailable(req):
        if outcome == "timeout":
            raise httpx.ReadTimeout("offline")
        return httpx.Response(outcome, text="PROVIDER_INTERNAL")

    with client_for(
        tmp_path / "isolated", ai=DeepSeek("fake", transport=httpx.MockTransport(unavailable))
    ) as c:
        path, body = preparation(c, repo)
        response = c.post("/api/v1" + path, json=body, headers={"Idempotency-Key": "failing_call"})
        assert response.status_code in (502, 503, 504)
        assert "PROVIDER_INTERNAL" not in response.text
        assert get(c, "/reviews")["total"] == 0
        assert write(c, path, {**body, "mode": "local"})["mode"] == "local"


def test_answer_supports_only_sources_in_confirmed_selection(tmp_path, repo):
    replies = []

    def handler(req):
        assert "PRIVATE_NOTE" not in req.content.decode()
        return model_response(replies.pop(0))

    with client_for(
        tmp_path / "qa", ai=DeepSeek("fake", transport=httpx.MockTransport(handler))
    ) as c:
        add(c, repo)
        note = write(c, "/notes", {"title": "缓存更新", "body": "更新数据库，再删除缓存"})
        write(c, "/notes", {"title": "缓存更新", "body": "PRIVATE_NOTE"})
        query = {
            "question": "缓存更新顺序",
            "notes": [{"id": note["id"], "updated": note["updated"]}],
            "confirmed": True,
        }
        replies.append({"answer": "先写库", "citations": [{"number": 1, "quote": "先删除再写"}]})
        write(c, "/answers", query, status=422)
        replies.append({"answer": "先写库", "citations": [{"number": 1, "quote": "更新数据库"}]})
        result = write(c, "/answers", query)
        assert result["citations"][0]["id"] == note["id"]
        write(
            c,
            "/answers",
            {**query, "notes": [{"id": note["id"], "updated": "obsolete"}]},
            status=409,
        )


def test_changed_preview_cannot_be_sent_even_with_current_version(tmp_path, repo):
    requests = []

    def respond(req):
        requests.append(req)
        return model_response(lesson())

    with client_for(
        tmp_path / "preview", ai=DeepSeek("fake", transport=httpx.MockTransport(respond))
    ) as c:
        path, body = preparation(c, repo)
        request = {**body, "preview": "f" * 64}
        write(c, path, request, status=409)
        assert not requests
        assert get(c, "/reviews")["total"] == 0


def test_progress_draft_has_verifiable_source_but_never_creates_a_record(tmp_path, repo):
    remote = []

    def answer(req):
        remote.append(json.loads(json.loads(req.content)["messages"][-1]["content"]))
        return model_response(
            {
                "title": "确定价格接口",
                "summary": "固定价格为 100。",
                "next": "核对优惠价。",
                "citation": {"path": "cache.py", "quote": "return 100"},
            }
        )

    with client_for(
        tmp_path / "draft", ai=DeepSeek("fake", transport=httpx.MockTransport(answer))
    ) as c:
        path, body = preparation(c, repo)
        path = path.removesuffix("/reviews")
        body.pop("mode")
        write(c, path + "/drafts", {**body, "confirmed": False}, status=403)
        assert remote == []
        draft = write(c, path + "/drafts", body)
        assert draft["version"] == body["version"] and "100" in draft["body"]
        assert draft["citation"]["quote"] == "return 100"
        assert get(c, path + "/records")["total"] == 0
        assert remote == [
            {
                "files": [
                    {"path": "cache.py", "patch": get(c, path + "/changes")["files"][0]["patch"]}
                ]
            }
        ]
        (repo / "cache.py").write_text("def price():\n    return 110\n")
        new = get(c, path + "/changes?ref=" + body["ref"])
        write(
            c,
            path + "/drafts",
            {**body, "version": new["version"], "preview": new["preview"]},
            status=409,
        )
        assert len(remote) == 1


def test_expand_sends_only_the_question_without_any_note(tmp_path):
    calls = []

    def respond(req):
        calls.append(json.loads(json.loads(req.content)["messages"][-1]["content"]))
        return model_response({"terms": ["缓存失效", "数据一致性", "Cache Aside", "缓存失效"]})

    with client_for(
        tmp_path / "queries", ai=DeepSeek("fake", transport=httpx.MockTransport(respond))
    ) as c:
        write(c, "/notes", {"title": "秘密笔记", "body": "不可随问题发出"})
        q = "改完商品后为什么还拿到老价格"
        write(c, "/search-terms", {"question": q}, status=403)
        result = write(c, "/search-terms", {"question": q, "confirmed": True})
        assert calls == [{"question": q}]
        assert result == {"terms": ["缓存失效", "数据一致性", "Cache Aside"]}
        assert get(c, "/notes")["total"] == 1


def test_invalid_model_output_or_insufficient_evidence_never_becomes_an_answer(tmp_path):
    responses = [
        httpx.Response(200, text="not json"),
        model_response({"answer": "不能支持的模型推断", "citations": []}),
        model_response({"answer": "无法确认", "citations": [{"number": 5, "quote": "不存在"}]}),
    ]
    ai = DeepSeek("fake", transport=httpx.MockTransport(lambda _: responses.pop(0)))
    with client_for(tmp_path / "invalid", ai=ai) as c:
        n = write(c, "/notes", {"title": "测试", "body": "价格已变更为 80 元。"})
        payload = {
            "question": "价格如何？",
            "notes": [{"id": n["id"], "updated": n["updated"]}],
            "confirmed": True,
        }
        write(c, "/answers", {**payload, "confirmed": "true"}, status=422)
        write(c, "/answers", payload, status=502)
        empty = write(c, "/answers", payload)
        assert empty["citations"] == [] and "没有足够" in empty["answer"]
        assert "模型推断" not in empty["answer"]
        write(c, "/answers", payload, status=422)
        assert not responses
