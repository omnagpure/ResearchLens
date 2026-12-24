import json

import pymupdf as pdf
import pytest

from app.answer_audit import score
from app.benchmark import metrics, summary
from app.evaluate import ROOT
from app.ingestion import read_page


def test_question_split_is_disjoint_and_pages_exist():
    spec = json.loads((ROOT / "evaluation/questions.json").read_text(encoding="utf8"))
    ids = {q["id"] for q in spec["questions"]}
    held = set(spec["heldOut"])
    assert len(ids) == len(spec["questions"]) >= 30
    assert len(held) == len(spec["heldOut"]) and held < ids
    for split in (held, ids - held):
        questions = [q for q in spec["questions"] if q["id"] in split]
        assert any(not q["evidence"] for q in questions)
        assert any(len({e["doc"] for e in q["evidence"]}) > 1 for q in questions)
        for q in questions:
            assert q["question"] and q["answer"] and (q["evidence"] or q["missing"])
            for e in q["evidence"]:
                assert 1 <= e["page"] <= spec["documents"][e["doc"]]["pages"]


def test_page_recall_deduplicates_hits_and_requires_the_correct_document():
    questions = [
        {
            "id": "A",
            "evidence": [{"doc": "B", "page": 5}, {"doc": "R", "page": 5}, {"doc": "B", "page": 6}],
        },
        {"id": "B", "evidence": []},
    ]
    hits = {"A": ["T5", "B5", "B5", "B6", "R7", "R5"], "B": ["B5"]}
    assert metrics(questions, hits) == {
        "pages": [2, 3],
        "multiDocs": [1, 2],
        "misses": {"A": ["R5"]},
    }
    assert summary(list(range(20))) == {"n": 20, "medianMs": 9.5, "p95Ms": 18}
    assert summary([]) == {"n": 0}


def test_answer_audit_keeps_unsupported_results_and_failures_in_denominators():
    questions = [
        {"id": "A", "evidence": [{"doc": "B", "page": 2}]},
        {"id": "B", "evidence": [{"doc": "R", "page": 5}]},
        {"id": "C", "evidence": []},
        {"id": "D", "evidence": []},
    ]
    empty = {"pages": [], "matched": [], "supported": []}
    records = {
        "A": {
            "ms": 5100,
            "pages": ["B3", "B2"],
            "matched": [True, True],
            "supported": [True, False],
        },
        "B": {**empty, "outcome": "withheld"},
        "C": {**empty, "outcome": "refused"},
        "D": {**empty, "outcome": "error"},
    }
    result = score(questions, records)
    assert result["exactCitations"] == [2, 2]
    assert result["labelledCitations"] == result["claimSupport"] == [1, 2]
    assert result["correctRefusals"] == result["answerableWithSupport"] == [1, 2]
    assert result["under5s"] == [0, 2]
    records["A"]["supported"][0] = None
    with pytest.raises(ValueError):
        score(questions, records)


@pytest.mark.parametrize(
    "strategy,boundary", [("fixed", 899), ("sentence", 799), ("paragraph", 599)]
)
def test_passage_boundaries_preserve_text_and_regions(strategy, boundary):
    words = [
        (10, 10, 20, 20, "end." if i == 159 else "word", int(i >= 120), i, 0) for i in range(230)
    ]
    with pdf.open() as doc:
        page = read_page(doc.new_page(), words, strategy=strategy)
    assert page["passages"][0]["endOffset"] == boundary
    assert " ".join(p["text"] for p in page["passages"]) == page["text"]
    for p in page["passages"]:
        assert p["text"] == page["text"][p["startOffset"] : p["endOffset"]]
        assert len(p["text"]) <= 900 and p["regions"]
