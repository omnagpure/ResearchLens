"""Conservative hints for grouped benchmark tables in text PDFs.

Only handle tables where metric headings repeat under a row of splits or
dataset names. Use x coordinates to preserve blank cells in sparse rows.
"""

import re

METRIC = re.compile(r"(?:EM|F1|BLEU|AP|AUC|accuracy|acc|precision|recall|MAE|RMSE)", re.IGNORECASE)
SPLIT = re.compile(r"\b(test|dev|validation|train)\b", re.IGNORECASE)
DATASET = re.compile(r"\b[A-Za-z][\w-]+ v?\d+\.\d+\b")
NUMBER = re.compile(r"\d+(?:\.\d+)?%?")


def table_cells(text, runs):
    if not re.search(r"\b(?:table|system|model|method)\b", text, re.IGNORECASE):
        return []
    lines = []
    for start, end, _, rect in runs:
        if not lines or abs(lines[-1][0] - rect.y0) > 2.5:
            lines.append((rect.y0, []))
        lines[-1][1].append((text[start:end], (rect.x0 + rect.x1) / 2))
    result = []
    for pos, (_, words) in enumerate(lines):
        columns = [(word, x) for word, x in words if METRIC.fullmatch(word)]
        if len(columns) < 2 or len(columns) != len(words) or not pos:
            continue
        labels = [word for word, _ in columns]
        half = len(labels) // 2
        if labels[:half] != labels[half:]:
            continue
        heading = " ".join(w for w, _ in lines[pos - 1][1])
        splits, datasets = SPLIT.findall(heading), DATASET.findall(heading)
        if len(splits) != 2 and len(datasets) != 2:
            continue
        # The caption for a split-headed table supplies its benchmark name.
        body = []
        for _, line in lines[pos + 1 :]:
            if line[0][0].lower() == "table":
                if len(splits) == 2:
                    datasets = DATASET.findall(" ".join(w for w, _ in line))
                break
            if any(METRIC.fullmatch(word) for word, _ in line):
                break
            body.append(line)
        if len(datasets) != (1 if len(splits) == 2 else 2):
            continue
        split = None
        for line in body:
            label = " ".join(word for word, _ in line)
            if found := SPLIT.search(label):
                split = found.group()
                continue
            if not split and len(splits) != 2:
                continue
            method = " ".join(word for word, x in line if x < columns[0][1] - 10)
            if not method or not method[0].isalpha() or len(method) > 70:
                continue
            for value, x in line:
                if not NUMBER.fullmatch(value):
                    continue
                aligned = [j for j, (_, center) in enumerate(columns) if abs(x - center) < 9]
                if len(aligned) != 1:
                    continue
                col = aligned[0]
                group = col // half
                result.append(
                    {
                        "method": method,
                        "metric": columns[col][0],
                        "score": value,
                        "dataset": datasets[0 if len(splits) == 2 else group],
                        "split": splits[group] if len(splits) == 2 else split,
                    }
                )
    return result[:80]
