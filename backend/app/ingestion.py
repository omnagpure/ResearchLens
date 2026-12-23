"""Extract page-local passages. Only the browser retains the file."""

import asyncio
import re
from concurrent.futures import ThreadPoolExecutor

import pymupdf as pdf
from fastapi import APIRouter, HTTPException, Request

from .tables import table_cells

router = APIRouter()
# Serialize access to the native library in each API process.
_pdf_worker = ThreadPoolExecutor(max_workers=1)
MAX_BYTES = 10 * 1024 * 1024
MAX_CHARS = 1_000_000
WINDOW = 900


def region(rect, page):
    box = (rect * page.rotation_matrix) & page.rect
    if box.is_empty:
        return None
    return {
        "x": box.x0 / page.rect.width,
        "y": box.y0 / page.rect.height,
        "width": box.width / page.rect.width,
        "height": box.height / page.rect.height,
    }


def read_page(page):
    # Word positions and page text are built in the same pass. Offsets count
    # Unicode code points in this normalized string, never PDF file bytes.
    parts, runs = [], []
    size = 0
    # Preserve PDF reading order. Sorting by y coordinate can interleave columns.
    for x0, y0, x1, y1, word, block, line, _ in page.get_text("words", sort=False):
        box = pdf.Rect(x0, y0, x1, y1)
        for i in range(0, len(word), WINDOW):
            piece = word[i : i + WINDOW]
            if size and not i:
                parts.append(" ")
                size += 1
            runs.append((size, size + len(piece), (block, line), box))
            parts.append(piece)
            size += len(piece)
            if size > MAX_CHARS:
                raise HTTPException(413, "Extracted text exceeds the library limit.")
    text = "".join(parts)
    passages = []
    start = 0
    while start < len(runs):
        first = runs[start][0]
        stop = start
        sentence = None
        while stop < len(runs) and runs[stop][1] - first <= WINDOW:
            end = runs[stop][1]
            stop += 1
            if end - first >= WINDOW // 2 and re.search(
                r'[.!?]["”)]?$', text[max(0, end - 2) : end]
            ):
                sentence = stop
        if stop < len(runs) and sentence:
            stop = sentence
        end = runs[stop - 1][1]
        lines = {}
        for _, _, line, box in runs[start:stop]:
            lines[line] = lines[line] | box if line in lines else box
        cells = table_cells(text, runs[start:stop])
        passages.append(
            {
                "page": page.number + 1,
                "startOffset": first,
                "endOffset": end,
                "text": text[first:end],
                **({"measures": cells} if cells else {}),
                "regions": [r for box in lines.values() if (r := region(box, page))],
            }
        )
        start = stop
    return {"page": page.number + 1, "text": text, "passages": passages}


def extract(data: bytes):
    if b"%PDF-" not in data[:1024]:
        raise HTTPException(422, "Expected a PDF.")
    try:
        doc = pdf.open(stream=data, filetype="pdf")
    except (RuntimeError, ValueError, pdf.FileDataError) as exc:
        raise HTTPException(422, "Cannot open this PDF. Check for file damage.") from exc
    with doc:
        if doc.needs_pass or doc.is_encrypted or (doc.metadata or {}).get("encryption"):
            raise HTTPException(422, "Encrypted PDF. Export an unlocked copy first.")
        if not 1 <= len(doc) <= 100:
            raise HTTPException(422, "Choose a PDF with 1 to 100 pages.")
        readable, warnings = [], []
        total = 0
        for index in range(len(doc)):
            try:
                result = read_page(doc[index])
            except (RuntimeError, ValueError, pdf.FileDataError):
                warnings.append(f"Page {index + 1} could not be read.")
                continue
            if not result["passages"]:
                warnings.append(f"Page {index + 1} has no text. Scans need OCR.")
                continue
            total += len(result["text"])
            if total > MAX_CHARS:
                raise HTTPException(413, "Extracted text exceeds the library limit.")
            readable.append(result)
        if not readable:
            raise HTTPException(422, "No readable text. Apply OCR to scanned pages.")
        return {"pages": len(doc), "characters": total, "readable": readable, "warnings": warnings}


@router.post("/api/extract")
async def extract_pdf(request: Request):
    if request.headers.get("content-type") != "application/pdf":
        raise HTTPException(415, "Expected application/pdf.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "PDF exceeds 10 MiB.")
        data.extend(chunk)
    return await asyncio.get_running_loop().run_in_executor(_pdf_worker, extract, bytes(data))
