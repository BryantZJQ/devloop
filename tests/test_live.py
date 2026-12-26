"""Opt-in: sends only the tiny disposable fixture and synthetic answer to DeepSeek."""

import os

import pytest
from test_ai import preparation
from test_workspace import client_for, write

from devloop.ai import DeepSeek


@pytest.mark.skipif(os.getenv("DEVLOOP_LIVE") != "1", reason="Set DEVLOOP_LIVE=1 for paid API test")
def test_live_deepseek_with_public_fixture(tmp_path, repo):
    ai = DeepSeek.environment()
    assert ai.enabled
    with client_for(tmp_path / "live", ai=ai) as c:
        path, data = preparation(c, repo)
        review = write(c, path, data)
        assert review["citation"]["path"] == "cache.py"
        assert review["citation"]["quote"] in review["evidence"][0]["patch"]
        print(ai.model, review["title"], review["question"], review["citation"])
        result = write(
            c,
            "/reviews/" + review["id"] + "/attempts",
            {
                "mode": "deepseek",
                "answer": "price() 返回固定值 100，没有读取用户输入。",
                "confirmed": True,
            },
        )
        assert result["rating"] in {1, 2, 3, 4}
        print(result["rating"], result["feedback"])

        note = write(
            c, "/notes", {"title": "阅读缓存", "body": "更新价格后删除缓存，下一次读取会查数据库。"}
        )
        ans = write(
            c,
            "/answers",
            {
                "question": "更新价格后缓存怎么处理？",
                "confirmed": True,
                "notes": [{"id": note["id"], "updated": note["updated"]}],
            },
        )
        assert ans["citations"] and all(row["quote"] in note["body"] for row in ans["citations"])
        print(ans["answer"])
        draft = write(
            c,
            path.removesuffix("/reviews") + "/drafts",
            {k: v for k, v in data.items() if k != "mode"},
        )
        assert draft["citation"]["quote"] in review["evidence"][0]["patch"]
        print(draft["title"], draft["citation"])
        terms = write(
            c, "/search-terms", {"question": "价格变了怎么还拿到旧数据？", "confirmed": True}
        )
        assert 1 <= len(terms["terms"]) <= 5
        print(terms["terms"])
