"""Extract page-local passages. Only the browser retains the file."""

import asyncio
import json
import re
from concurrent.futures import ThreadPoolExecutor

import pymupdf as pdf
import tessdata
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from .tables import table_cells

router = APIRouter()
# Serialize access to the native library in each API process.
_pdf_worker = ThreadPoolExecutor(max_workers=1)
MAX_BYTES = 10 * 1024 * 1024
MAX_CHARS = 1_000_000
WINDOW = 900
OCR_DPI = 200
MAX_OCR_SIDE = 2600
STREAM_TYPE = "application/x-ndjson"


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


def needs_ocr(page, words):
    # A page number or a short header can sit on top of a full-page scan.
    # Leave ordinary text pages, small decorative logos and blank pages alone.
    if len(words) >= 12:
        return False
    area = page.rect.get_area()
    for image in page.get_image_info():
        box = pdf.Rect(image["bbox"]) * page.rotation_matrix & page.rect
        if box.get_area() >= area * (0.5 if words else 0.01):
            return True
    return False


def recognize(page, words):
    # Render only one bounded page at a time. PyMuPDF maps OCR words back to
    # PDF coordinates. Partial OCR retains native text such as running headers.
    side = max(page.rect.width, page.rect.height)
    if side <= 0:
        raise ValueError("Invalid page dimensions")
    dpi = min(OCR_DPI, int(MAX_OCR_SIDE * 72 / side))
    if dpi < 1:
        raise ValueError("Page too large to rasterize")
    layer = page.get_textpage_ocr(
        language="eng", dpi=dpi, full=not words, tessdata=tessdata.data_path()
    )
    return page.get_text("words", textpage=layer, sort=False)


def read_page(page, words, *, strategy="sentence"):
    # Word positions and page text are built in the same pass. Offsets count
    # Unicode code points in this normalized string, never PDF file bytes.
    parts, runs = [], []
    size = 0
    # Preserve PDF reading order. Sorting by y coordinate can interleave columns.
    for x0, y0, x1, y1, word, block, line, _ in words:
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
        paragraph = None
        while stop < len(runs) and runs[stop][1] - first <= WINDOW:
            end = runs[stop][1]
            stop += 1
            if end - first >= WINDOW // 2 and re.search(
                r'[.!?]["”)]?$', text[max(0, end - 2) : end]
            ):
                sentence = stop
            if (
                end - first >= WINDOW // 2
                and stop < len(runs)
                and runs[stop - 1][2][0] != runs[stop][2][0]
            ):
                paragraph = stop
        if stop < len(runs):
            if strategy == "paragraph":
                stop = paragraph or sentence or stop
            elif strategy == "sentence":
                stop = sentence or stop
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


def extraction_steps(data: bytes, *, strategy="sentence"):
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
        ocr_failed = False
        for index in range(len(doc)):
            try:
                page = doc[index]
                words = page.get_text("words", sort=False)
                scan = needs_ocr(page, words)
                yield {"page": index + 1, "pages": len(doc), "ocr": scan}
                recognized = False
                if scan:
                    # Flatten the display rotation in the in-memory copy. Otherwise
                    # the OCR text layer may clip words to the unrotated crop box.
                    if page.rotation:
                        page.remove_rotation()
                        words = page.get_text("words", sort=False)
                    try:
                        combined = recognize(page, words)
                        if len(combined) > len(words):
                            words = combined
                            recognized = True
                    except (RuntimeError, ValueError, OSError, pdf.FileDataError):
                        ocr_failed = True
                        warnings.append(f"Page {index + 1} could not be processed with OCR.")
                        if not words:
                            continue
                result = read_page(page, words, strategy=strategy)
                if recognized:
                    result["ocr"] = True
            except (RuntimeError, ValueError, pdf.FileDataError):
                warnings.append(f"Page {index + 1} could not be read.")
                continue
            if not result["passages"]:
                reason = "OCR found no readable English text" if scan else "no readable text"
                warnings.append(f"Page {index + 1}: {reason}.")
                continue
            total += len(result["text"])
            if total > MAX_CHARS:
                raise HTTPException(413, "Extracted text exceeds the library limit.")
            readable.append(result)
        if not readable and ocr_failed:
            raise HTTPException(422, "OCR failed. Retry or upload a searchable copy of this PDF.")
        if not readable:
            raise HTTPException(
                422, "No readable text. Try a clearer English scan for OCR or a searchable PDF."
            )
        result = {
            "pages": len(doc),
            "characters": total,
            "readable": readable,
            "warnings": warnings,
        }
    yield {"result": result}


def extract(data: bytes, *, strategy="sentence"):
    # The original JSON API and the offline evaluation use the same iterator.
    for step in extraction_steps(data, strategy=strategy):
        if "result" in step:
            return step["result"]


async def stream_extraction(data: bytes, request: Request):
    loop = asyncio.get_running_loop()
    steps = extraction_steps(data)
    try:
        while not await request.is_disconnected():
            step = await loop.run_in_executor(_pdf_worker, next, steps, None)
            if step is None:
                return
            yield json.dumps(step, separators=(",", ":")) + "\n"
            if "result" in step:
                return
    except HTTPException as exc:
        # Response headers are already committed once streaming starts.
        yield json.dumps({"error": exc.detail}) + "\n"
    finally:
        # A running native OCR call must finish before the document closes.
        # Queue close on the same worker, even when the client cancels mid-page.
        _pdf_worker.submit(steps.close)


@router.post("/api/extract")
async def extract_pdf(request: Request):
    if request.headers.get("content-type") != "application/pdf":
        raise HTTPException(415, "Expected application/pdf.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "PDF exceeds 10 MiB.")
        data.extend(chunk)
    if request.headers.get("accept") == STREAM_TYPE:
        return StreamingResponse(
            stream_extraction(bytes(data), request),
            media_type=STREAM_TYPE,
            headers={"X-Accel-Buffering": "no"},
        )
    return await asyncio.get_running_loop().run_in_executor(_pdf_worker, extract, bytes(data))
