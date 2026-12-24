"""Offline development set checks. Run from backend with python -m app.evaluate."""

import json
from pathlib import Path
from uuid import uuid4

from .comparison import Evidence
from .ingestion import extract
from .retrieval import bm25

ROOT = Path(__file__).resolve().parents[2]


def corpus(strategy="sentence"):
    spec = json.loads((ROOT / "evaluation/questions.json").read_text(encoding="utf8"))
    rows, names = [], {}
    for name, source in spec["documents"].items():
        path = ROOT / "tmp/papers" / source["file"]
        doc = extract(path.read_bytes(), strategy=strategy)
        assert doc["pages"] == source["pages"]
        key = uuid4()
        names[key] = name
        for page in doc["readable"]:
            for item in page["passages"]:
                start, end = item["startOffset"], item["endOffset"]
                assert page["text"][start:end] == item["text"] and item["regions"]
                rows.append(
                    Evidence(
                        documentId=key,
                        page=page["page"],
                        startOffset=start,
                        text=item["text"],
                        measures=item.get("measures", []),
                    )
                )
    return rows, names, spec["questions"]


def evaluate():
    rows, names, questions = corpus()
    held_out = json.loads((ROOT / "evaluation/questions.json").read_text(encoding="utf8"))[
        "heldOut"
    ]
    index = {r.key(): r for r in rows}
    count = total = 0
    print(len(rows), "passages")
    for question in questions:
        if question["id"] in held_out or not question["evidence"]:
            continue
        labels = {(e["doc"], e["page"]) for e in question["evidence"]}
        matches = [index[key] for key, _ in bm25(rows, question["question"])[:5]]
        results = [(names[r.documentId], r.page) for r in matches]
        found = len(labels.intersection(results))
        print(question["id"], found, "/", len(labels), results)
        count += found
        total += len(labels)
        if question["id"] == "Q05":
            assert ("B", 5) in results
            subset = [r for r in rows if names[r.documentId] != "B"]
            assert all(
                names[index[key].documentId] != "B" for key, _ in bm25(subset, question["question"])
            )
    print("BM25 top five", count, "/", total)


if __name__ == "__main__":
    evaluate()
