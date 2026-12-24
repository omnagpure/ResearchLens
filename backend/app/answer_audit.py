"""Create a quote-free review sheet from local browser results or score a completed one."""

import argparse
import json
from pathlib import Path

from .benchmark import summary
from .evaluate import ROOT, corpus


def draft(spec):
    rows, names, _ = corpus()
    docs = {doc["file"]: key for key, doc in spec["documents"].items()}
    for q in spec["questions"]:
        raw = json.loads((ROOT / "tmp/phase7" / (q["id"] + ".json")).read_text(encoding="utf8"))
        assert raw["id"] == q["id"]
        pages, matches = [], []
        for claim in raw["claims"]:
            number, filename, label = claim["citation"].split(" · ")
            doc, page = docs[filename], int(label.removeprefix("page "))
            pages.append(doc + str(page))
            matches.append(
                number == "PDF " + str(list(docs).index(filename) + 1)
                and any(
                    names[p.documentId] == doc
                    and p.page == page
                    and claim["quote"] in " ".join(p.text.split())
                    for p in rows
                )
            )
        fallback = next(
            (m.split()[1] for m in raw["messages"] if m.startswith("Used gemini-")), None
        )
        outcome = (
            "claims"
            if pages
            else "refused"
            if raw["refused"]
            else "withheld"
            if any("No answer could be verified" in m for m in raw["messages"])
            else "error"
        )
        yield {
            "id": q["id"],
            "ms": raw["ms"],
            "fallback": fallback,
            "outcome": outcome,
            "pages": pages,
            "matched": matches,
            "supported": [None] * len(pages),
        }


def score(questions, records):
    cited = matched = labelled = supported = answered = positive = refusals = negative = 0
    times = []
    for q in questions:
        row = records[q["id"]]
        labels = {e["doc"] + str(e["page"]) for e in q["evidence"]}
        flags = row["supported"]
        if len(flags) != len(row["pages"]) or any(type(f) is not bool for f in flags):
            raise ValueError("Review each claim in " + q["id"] + " before scoring.")
        if labels:
            positive += 1
            answered += any(flags)
        else:
            negative += 1
            refusals += row["outcome"] == "refused"
        if flags and flags[0]:
            times.append(row["ms"])
        for page, exact, valid in zip(row["pages"], row["matched"], flags, strict=True):
            cited += 1
            matched += exact
            labelled += page in labels
            supported += valid
    return {
        "exactCitations": [matched, cited],
        "labelledCitations": [labelled, cited],
        "claimSupport": [supported, cited],
        "answerableWithSupport": [answered, positive],
        "correctRefusals": [refusals, negative],
        "firstSupported": summary(times),
        "under5s": [sum(t < 5000 for t in times), positive],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--review", type=Path)
    args = parser.parse_args()
    spec = json.loads((ROOT / "evaluation/questions.json").read_text(encoding="utf8"))
    if not args.review:
        for row in draft(spec):
            print(json.dumps(row))
    else:
        records = [
            json.loads(line) for line in args.review.read_text(encoding="utf-8-sig").splitlines()
        ]
        by_id = {row["id"]: row for row in records}
        assert len(records) == len(by_id) == len(spec["questions"])
        for split in ("dev", "heldout", "all"):
            questions = [
                q
                for q in spec["questions"]
                if split == "all" or (q["id"] in spec["heldOut"]) == (split == "heldout")
            ]
            print(split, json.dumps(score(questions, by_id)))
