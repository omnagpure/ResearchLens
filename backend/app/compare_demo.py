"""Reproduce Phase 5 with three public papers. No network unless --live."""

import argparse
import asyncio

from . import answers
from .comparison import Compare, CompareSearch, gather, make_prompt, report
from .config import settings
from .evaluate import corpus


async def demo(live=False):
    rows, names, questions = corpus()
    sample = next(q for q in questions if q["id"] == "Q08")
    query = CompareSearch(
        question=sample["question"], mode="keyword", selected=list(names), passages=rows
    )
    selected = await gather(query, "")
    data = Compare(question=query.question, selected=query.selected, passages=selected)
    print("Compared", len(names), "papers from", len(rows), "passages")
    print("Selected pages", [(names[p.documentId], p.page) for p in selected])
    # The Transformer has no matching SQuAD 2.0 excerpt. Its column stays empty.
    assert {names[p.documentId] for p in selected} == {"B", "R"}
    prompt, allowed = make_prompt(data)
    print(len(answers.compact(prompt).encode()), "prompt bytes", len(allowed), "excerpts")
    result = report(data)
    if live:
        raw, fallback = await answers.choose(prompt, settings().gemini_flash_model)
        if fallback:
            print("Used fallback model", fallback)
        result = report(data, raw["cells"], allowed)
        print("Live Gemini review", len(raw["cells"]), "proposed cells")
    else:
        print("Local extraction without Gemini")
    print("Rejected", result["rejected"])
    for name, row in zip(names.values(), result["rows"], strict=True):
        print(name, list(row))
        for key, cell in row.items():
            p = selected[cell["index"]]
            assert names[p.documentId] == name and cell["quote"] in " ".join(p.text.split())
            if key in ("conditions", "score"):
                print(name, key, cell["quote"], "p.", p.page)
    papers = dict(zip(names.values(), result["rows"], strict=True))
    assert not papers["T"]
    for paper, page, score in [("B", 7, "83.1"), ("R", 9, "89.8")]:
        row = papers[paper]
        assert row["score"]["quote"] == score and selected[row["score"]["index"]].page == page
        assert row["dataset"]["quote"] == "SQuAD 2.0" and row["metric"]["quote"] == "F1"
        assert row["split"]["quote"].lower() == "test"
    assert selected[papers["R"]["conditions"]["index"]].page == 8
    (pair,) = result["pairs"]
    assert pair["kind"] == "design" and "6.7" in pair["note"]
    print(pair["note"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--live", action="store_true", help="Send the selected public excerpts to Gemini"
    )
    asyncio.run(demo(parser.parse_args().live))
