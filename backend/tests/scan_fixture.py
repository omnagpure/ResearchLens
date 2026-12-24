"""Synthetic raster PDF for the OCR and browser tests. No external data."""

import sys

import pymupdf as pdf


def scanned_pdf(*, mixed=False, footer=False, rotation=0, copies=1):
    with pdf.open() as src, pdf.open() as doc:
        original = src.new_page(width=420, height=280)
        original.insert_text((32, 60), "The survey included 240 volunteers.", fontsize=17)
        original.insert_text((32, 90), "Researchers collected 75 samples.", fontsize=17)
        original.insert_text(
            (32, 120), "Alpha achieved 80 F1 on the Atlas test split.", fontsize=15
        )
        raster = original.get_pixmap(dpi=200).tobytes()
        if mixed:
            page = doc.new_page(width=420, height=280)
            page.insert_text((32, 60), "Introduction to the study.", fontsize=17)
        for _ in range(copies):
            width, height = (280, 420) if rotation % 180 else (420, 280)
            page = doc.new_page(width=width, height=height)
            page.insert_image(page.rect, stream=raster, rotate=rotation)
            if footer:
                page.insert_text((32, 258), "Native footer", fontsize=12)
            page.set_rotation(rotation)
        return doc.tobytes(deflate=True)


if __name__ == "__main__":
    sys.stdout.buffer.write(scanned_pdf(mixed=True))
