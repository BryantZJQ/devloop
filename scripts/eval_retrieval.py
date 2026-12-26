"""Evaluate the local search API against one labelled answer per query. No model calls."""

import json
import tempfile
from pathlib import Path

from devloop import knowledge
from devloop.database import Database


def evaluate():
    fixture = Path(__file__).resolve().parents[1] / "examples" / "retrieval.json"
    data = json.loads(fixture.read_text(encoding="utf-8"))
    recorded = json.loads(fixture.with_name("expanded.json").read_text(encoding="utf-8"))
    expansions = {item["query"]: item["terms"] for item in recorded["cases"]}
    replay = []
    results = {"literal": [], "fts5": []}
    misses = []
    negatives = []
    with tempfile.TemporaryDirectory() as folder:
        db = Database(Path(folder))
        ids = {}
        rows = []
        for label, title, tags, body in data["notes"]:
            note = knowledge.save(db, {"title": title, "body": body, "tags": tags.split()})
            ids[note["id"]] = label
            rows.append((label, " ".join([title, tags, body]).casefold()))
        for query, expected in data["queries"]:
            literal = [label for label, text in reversed(rows) if query.casefold() in text]
            hits = [ids[n["id"]] for n in knowledge.search(db, query, size=3)["items"]]
            if query in expansions:
                new = [
                    ids[n["id"]]
                    for n in knowledge.search(db, " ".join(expansions[query]), size=3)["items"]
                ]
                replay.append({"target": expected, "original": hits, "expanded": new})
            if expected is None:
                negatives.append(not hits)
                if hits:
                    misses.append((query, None, hits))
                continue
            for name, ranking in (("literal", literal[:3]), ("fts5", hits)):
                rank = ranking.index(expected) + 1 if expected in ranking else 0
                results[name].append(rank)
            if not hits or hits[0] != expected:
                misses.append((query, expected, hits))
    return {
        "queries": len(results["fts5"]),
        "notes": len(ids),
        "negatives": len(negatives),
        "empty_on_negatives": sum(negatives),
        **{
            name: {
                "hit@1": ranks.count(1),
                "hit@3": sum(bool(r) for r in ranks),
                "MRR@3": round(sum(1 / r for r in ranks if r) / len(ranks), 3),
            }
            for name, ranks in results.items()
        },
        "misses_at_1": misses,
        "recorded_retries": replay,
    }


if __name__ == "__main__":
    print(json.dumps(evaluate(), ensure_ascii=False, indent=2))
