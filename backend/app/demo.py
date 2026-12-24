"""Run the Phase 4 public-paper demo, offline unless explicitly passed --live."""

import argparse
import asyncio

from .answers import AnswerRequest, choose, compact, prepare, verify
from .evaluate import corpus
from .retrieval import bm25


async def demo(live=False):
    rows, names, questions = corpus()
    index = {row.key(): row for row in rows}
    print("Gemini Flash with public excerpts" if live else "Offline with fixed sentence selections")
    for sample in questions:
        code, question = sample["id"], sample["question"]
        if code not in {"Q05", "Q09"}:
            continue
        hits = [index[key] for key, _ in bm25(rows, question)[:5]]
        data = AnswerRequest(question=question, selected=list(names), passages=hits)
        prompt, lookup, omitted = prepare(data)
        print(code, len(compact(prompt).encode()), "prompt bytes,", omitted, "omitted")
        if live:
            selection, fallback = await choose(prompt)
            if fallback:
                print("Used fallback model", fallback)
        elif code == "Q05":
            key = next(
                k
                for k, (_, quote) in lookup.items()
                if quote.startswith("For the pre-training corpus we use")
            )
            selection = {"claims": [key], "missing": []}
        else:
            selection = {"claims": [], "missing": [question]}
        claims, missing, rejected = verify(selection, data, lookup)
        if code == "Q05":
            for claim in claims:
                source = hits[claim["index"]]
                assert claim["quote"] in " ".join(source.text.split())
                print(names[source.documentId], "page", source.page, claim["quote"])
            assert any(
                names[hits[c["index"]].documentId] == "B"
                and hits[c["index"]].page == 5
                and all(
                    token in c["quote"]
                    for token in ("BooksCorpus", "800M", "English Wikipedia", "2,500M")
                )
                for c in claims
            ), "No verified BERT page 5 answer"
        else:
            assert not claims and not rejected and any("MMLU" in part for part in missing)
            print("Explicit refusal without citations")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--live",
        action="store_true",
        help="Send two public questions and selected public excerpts to Gemini",
    )
    asyncio.run(demo(parser.parse_args().live))
