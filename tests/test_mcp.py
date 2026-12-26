import sqlite3
import sys
from pathlib import Path

import pytest
from conftest import git
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from test_workspace import add, client_for, get, write

from devloop.database import Database


async def test_stdio_only_discloses_selected_project(tmp_path, repo):
    data = tmp_path / "only local"
    with client_for(data) as c:
        pid = add(c, repo)["id"]
        path = "/projects/" + pid
        v = get(c, path)["snapshot"]["version"]
        write(c, path + "/records", {"title": "缓存开发", "version": v, "next": "代办一"})
        write(c, "/notes", {"title": "缓存失效", "body": "这一份可见", "projectId": pid})
        write(c, "/notes", {"title": "缓存私藏", "body": "不可见"})
        other = tmp_path / "other"
        other.mkdir()
        git(other, "init", "-b", "main")
        write(
            c,
            "/notes",
            {"title": "缓存秘密", "body": "其他项目不可见", "projectId": add(c, other)["id"]},
        )
    server = StdioServerParameters(
        command=sys.executable,
        args=["-m", "devloop.mcp_server", "--home", str(data), "--project", pid],
        cwd=Path(__file__).parents[1],
    )
    async with stdio_client(server) as (r, w), ClientSession(r, w) as client:
        await client.initialize()
        tools = (await client.list_tools()).tools
        assert {t.name for t in tools} == {
            "get_project_context",
            "search_knowledge",
            "list_reviews",
        }
        assert all(t.annotations.readOnlyHint for t in tools)
        result = (await client.call_tool("get_project_context", {})).structuredContent
        assert result["fresh"] and result["record"]["next"] == "代办一"
        assert str(repo) not in str(result)
        notes = (await client.call_tool("search_knowledge", {"query": "缓存"})).structuredContent
        assert "这一份可见" in str(notes) and "不可见" not in str(notes)
        assert (await client.call_tool("list_reviews", {})).structuredContent == {"items": []}
        (repo / "cache.py").write_text("def price(): return 1\n")
        stale = (await client.call_tool("get_project_context", {})).structuredContent
        assert stale["fresh"] is False and "代办一" not in str(stale)


def test_mcp_database_rejects_mutations_even_when_opened_directly(tmp_path):
    original = Database(tmp_path)
    with Database(tmp_path, read_only=True).connect() as connection:
        assert connection.execute("PRAGMA query_only").fetchone()[0] == 1
        with pytest.raises(sqlite3.OperationalError, match="readonly"):
            connection.execute("DELETE FROM notes")
    assert original.all("SELECT id FROM notes") == []
