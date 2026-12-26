"""Small regression gate for retrieval, including the four saved model retries."""

from scripts.eval_retrieval import evaluate


def test_ranked_retrieval_outperforms_substring_on_private_free_fixture():
    data = evaluate()
    assert data["fts5"]["hit@3"] >= 30
    assert data["fts5"]["MRR@3"] > data["literal"]["MRR@3"]
    assert data["empty_on_negatives"] >= 3
    replay = data["recorded_retries"]
    assert len(replay) == 4
    assert sum(r["target"] in r["expanded"] for r in replay) >= 2
