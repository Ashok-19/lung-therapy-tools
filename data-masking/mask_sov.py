"""
Masks personal details in the Share of voice tabs (N1 and N2), exported as CSV.

Masked with ****: usernames (@name and profile links), names of people (public and private),
phone numbers, emails, national ID numbers, bank account numbers and aliases, court case numbers,
and the name part of links (for example tinyurl.com/Omarwalcott becomes tinyurl.com/****).

Usage:
    python mask_sov.py --n1 "hcc - n1.csv" --n2 "hcc - n2.csv" --output-dir results

For each input file it writes, in the output folder:
    "<name> - masked.csv"   the same table with the text columns masked
    "<name> - changes.csv"  one row per masked item (row, column, type, original text), for checking.
                            It holds the original personal details: keep it on your laptop only.

Columns masked (any that exist): message, Translated message, justification.
Words listed in keep.txt (one per line, next to this script) are never masked.
Names listed in names.txt (one per line) are always masked, wherever they appear.
"""
import argparse
import collections
import csv
import os
import re
from pathlib import Path

from presidio_analyzer import AnalyzerEngine, EntityRecognizer, RecognizerResult
from presidio_analyzer.nlp_engine import NlpEngineProvider

MASK = "****"
COLUMNS = ["message", "translated message", "justification"]
HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- patterns
# (type, regex, group to mask)
PATTERNS = [
    ("USERNAME", r"@[A-Za-z0-9_]{2,}", 0),
    # Profile links: x.com/name, facebook.com/name, instagram.com/name, tiktok.com/@name
    ("USERNAME", r"(?i)\b(?:x|twitter|facebook|fb|instagram|tiktok|threads)\.(?:com|net)/@?(?!(?:i|hashtag|search|reel|reels|p|watch|share|story|stories|photo|photos|video|videos|groups|events|pages|status|home|intent)\b)([A-Za-z0-9_.]{2,})", 1),
    ("EMAIL", r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", 0),
    # 10 digit phone numbers, with or without separators and country code
    ("PHONE", r"(?<![\w/.-])(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\w-])", 0),
    # A number after a phone word (tel, teléfono, WhatsApp, contacto, celular, 📞), up to 40 characters later
    ("PHONE", r"(?i)(?:\btel[eé]fonos?|\btel\b\.?|\bphone|\bwhats?app|\bwsp\b|\bcelular|\bcel\b\.?|\bcontacto|\bcontact|\bll[aá]m(?:ar|e|enos)\s+al|\bcall|📞|☎️?)[^\d\n]{0,40}?(\+?\(?\d[\d\s().-]{6,}\d)(?![\d/])", 1),
    # National ID: Dominican cédula 000-0000000-0, Costa Rican cédula 0-0000-0000, or a number after an ID word
    ("NATIONAL_ID", r"(?<![\d-])\d{3}-\d{7}-\d(?![\d-])", 0),
    ("NATIONAL_ID", r"(?<![\d-])\d-\d{4}-\d{4}(?![\d-])", 0),
    ("NATIONAL_ID", r"(?i)\b(?:c[ée]dula(?:\s+de\s+identidad)?|DPI|DNI|pasaporte|passport|identificaci[oó]n|national\s+id)\s*(?:No\.?|n[uú]mero|number)?\s*[:#=]?\s*([\dA-Z][\dA-Z\s.-]{4,}\d)", 1),
    # Bank accounts and transfer aliases
    # (also when glued to the word before, as in "ReservasAccount Number: 0000")
    ("BANK_ACCOUNT", r"(?:(?<![A-Za-zÀ-ÿ])(?i:cuentas?|accounts?|cta|IBAN|CBU|CVU|SINPE)|(?<=[a-z])(?:Cuenta|Account|IBAN))(?![a-z])[^\d\n]{0,45}?(\d[\d\s-]{5,}\d)", 1),
    ("BANK_ACCOUNT", r"(?i)\balias\s*[:=]\s*([\w.]{3,})", 1),
    # Court case numbers
    ("COURT_CASE", r"(?i)\b(?:juicio|expediente|causa|caso|proceso|case)\s*(?:No\.?|N[º°o]\.?|n[uú]mero|number)\s*[:#]?\s*(\d[\d\s./-]{3,}\d)", 1),
]


class RegexRecognizer(EntityRecognizer):
    """Masks the chosen group of each pattern."""

    def __init__(self, language):
        super().__init__(supported_entities=sorted({p[0] for p in PATTERNS}), supported_language=language,
                         name="share_of_voice_patterns_" + language)

    def load(self):
        pass

    def analyze(self, text, entities, nlp_artifacts=None):
        out = []
        for kind, rx, group in PATTERNS:
            for m in re.finditer(rx, text):
                s, e = m.span(group)
                if e > s:
                    out.append(RecognizerResult(kind, s, e, 0.95))
        return out


# ---------------------------------------------------------------- names
TITLES = {"dr", "dra", "doctor", "doctora", "sr", "sra", "md", "phd", "mph", "mr", "mrs", "ms", "prof", "lic", "ing",
          "rt", "via", "vía", "jr", "sir", "san", "santa", "saint", "st",
          # place words: "Avenida Jacobo Majluta" masks the name, not "Avenida"
          "avenida", "avenue", "av", "calle", "street", "hospital", "clínica", "clinica", "universidad", "university",
          "fundación", "fundacion", "foundation", "instituto", "institute", "centro", "center", "iglesia", "colegio",
          "escuela", "school", "parque", "park", "plaza"}
CONNECTORS = {"de", "del", "la", "las", "los", "y", "van", "von", "da", "dos", "di", "le", "el", "mc", "mac"}
TITLE_BEFORE = re.compile(r"(?i)\b(?:dr|dra|doctor|doctora|sr|sra|mr|mrs|ms|prof|profesor|profesora)\.?\s*$")
WORD_RX = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'’.\-]*")


def word_counts(texts):
    """How often each word appears in lowercase in the whole data. A word that does is an ordinary word, not a name."""
    lower = collections.Counter()
    for t in texts:
        t = re.sub(r"(?i)\b(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}/\S*|\S+@\S+", " ", t)  # not inside links or emails
        for w in re.findall(r"(?<![\w@#])[a-záéíóúñü]{2,}", t):
            lower[w] += 1
    return lower


def load_list(name):
    path = os.path.join(HERE, name)
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return [l.strip() for l in f if l.strip() and not l.startswith("#")]


def name_spans(text, start, end, common, keep):
    """The name words inside a detected person: ordinary words, titles, acronyms and possessives are left out.
    Returns (start, end, number of words)."""
    toks = []
    for m in WORD_RX.finditer(text, start, end):
        s, e = m.span()
        # glued words: "MPH.FENBENDAZOL", "Tippens.If"
        for part in re.finditer(r"[^.]+(?:\.(?![A-Za-zÁÉÍÓÚÑ]{2}))?", text[s:e]):
            ps, pe = s + part.start(), s + part.end()
            w = text[ps:pe]
            for suf in ("’s", "'s", "’", "'"):
                if w.endswith(suf):
                    pe -= len(suf)
                    w = w[: -len(suf)]
            w2 = w.strip(".-_–—")
            if w2:
                ps += w.find(w2)
                toks.append((ps, ps + len(w2), w2))
    words = [t[2] for t in toks if re.search(r"[A-Za-zÀ-ÿ]", t[2])]
    caps_mode = bool(words) and all(w.upper() == w for w in words)

    def is_name(w):
        lw = w.lower().rstrip(".")
        if lw in TITLES or lw in keep or re.search(r"\d|@|#", w):
            return False
        if not re.match(r"^[A-ZÁÉÍÓÚÑÜ]", w):
            return False
        if w.upper() == w and len(w) > 1:  # all capitals
            if not caps_mode or len(w) <= 3:
                return False
        if common.get(lw, 0) >= 2:
            return False
        return True

    spans, run = [], []
    for t in toks:
        lw = t[2].lower().rstrip(".")
        if is_name(t[2]) and not re.fullmatch(r"[A-Z]\.?", t[2]):
            run.append(t)
        elif run and (lw in CONNECTORS or re.fullmatch(r"[A-Z]\.?", t[2])):
            run.append(t)
        else:
            if run:
                spans.append(run)
            run = []
    if run:
        spans.append(run)
    out = []
    for r in spans:
        while r and (r[-1][2].lower() in CONNECTORS or re.fullmatch(r"[A-Z]\.?", r[-1][2])):
            r = r[:-1]
        if r:
            out.append((r[0][0], r[-1][1], sum(1 for x in r if x[2].lower() not in CONNECTORS)))
    return out


SPANISH = set("de la que el en y los se del las un por con no una su para es al lo como más pero sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros".split())
ENGLISH = set("the of and to in is that for it as with was on be by this are or his from at which but have an they you were her their has had not been one all would there what so if can who will more when about we out up she do no them my him than could".split())


def language(text):
    words = re.findall(r"[a-záéíóúñü]+", text.lower())
    es = sum(w in SPANISH for w in words)
    en = sum(w in ENGLISH for w in words)
    return "es" if es >= en else "en"


# ---------------------------------------------------------------- engine
def build_engine():
    provider = NlpEngineProvider(nlp_configuration={
        "nlp_engine_name": "spacy",
        "models": [{"lang_code": "es", "model_name": "es_core_news_lg"},
                   {"lang_code": "en", "model_name": "en_core_web_lg"}],
    })
    analyzer = AnalyzerEngine(nlp_engine=provider.create_engine(), supported_languages=["es", "en"])
    # Only the name detector and this script's patterns: Presidio's other built-in detectors are not needed
    analyzer.registry.recognizers = [r for r in analyzer.registry.recognizers if r.__class__.__name__ == "SpacyRecognizer"]
    for lang in ("es", "en"):
        analyzer.registry.add_recognizer(RegexRecognizer(lang))
    return analyzer


ENTITIES = ["PERSON"] + sorted({p[0] for p in PATTERNS})
URL_RX = re.compile(r"(?i)\b(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:/[^\s]*)")
HASHTAG_RX = re.compile(r"#[\wÀ-ÿ]+")


def analyze(analyzer, text, column):
    """What the detectors find in one cell (slow part, done once)."""
    if not text.strip():
        return []
    lang = language(text) if column in {"message", "post text", "post content"} else "en"
    return [(r.entity_type, r.start, r.end, r.score) for r in analyzer.analyze(text=text, language=lang, entities=ENTITIES)]


def contextual_names(text, keep):
    word = r"[A-ZÀ-Ý][a-zà-ÿ]+"
    for cue in (rf"\b(?:baby|daughter|son|patient) ({word})\b",
                rf"\b(?:billionaire|journalist|physician) ({word} {word})\b",
                rf"\b({word}) (?:was diagnosed|is going home where (?:she|he)|was hospitalized)\b"):
        for match in re.finditer(cue, text):
            if match[1].lower() not in keep | {"he", "she", "who", "patient"}:
                yield match


def derive(text, raw, common, keep, known, parts_ok):
    """The items to mask in one cell: (start, end, type). Single words found as a person are masked only when they
    follow a title (Dr., Sra.) or are part of a full name found somewhere in the data; the others are reported as
    MAYBE_NAME and left as they are."""
    found = [(m.start(1), m.end(1), "CITATION_AUTHORS") for m in re.finditer(
        r"(?m)^[ \t]*\d+\.[ \t]+((?:(?:de|da|van|von) )?[A-ZÀ-Ý][^.!?\n:;]{1,400} (?:[A-Z]{1,5}|et al))\.(?=\s+\S)", text)]
    found.extend((*m.span(1), "NAME") for m in contextual_names(text, keep))
    for kind, s0, e0, score in raw:
        if kind == "PERSON":
            if score < 0.5:
                continue
            for s, e, n in name_spans(text, s0, e0, common, keep):
                w = text[s:e]
                if n >= 2 or w.lower() in parts_ok or TITLE_BEFORE.search(text[:s]):
                    found.append((s, e, "NAME"))
                else:
                    found.append((s, e, "MAYBE_NAME"))
        else:
            found.append((s0, e0, kind))
    # Full names found anywhere in the data, and names.txt, wherever they appear
    for rx in known:
        for m in rx.finditer(text):
            found.append((m.start(), m.end(), "NAME"))
    # Name words inside links and hashtags (tinyurl.com/Omarwalcott, #JusticiaParaMarcelo)
    parts = set()
    for s, e, k in found:
        if k == "NAME":
            for p in re.findall(r"[A-Za-zÀ-ÿ]{3,}", text[s:e]):
                if p.lower() not in TITLES and p.lower() not in CONNECTORS and common.get(p.lower(), 0) < 2:
                    parts.add(p.lower())
    if parts:
        for rx in (URL_RX, HASHTAG_RX):
            for m in rx.finditer(text):
                seg = m.group(0)
                at = seg.find("/") if rx is URL_RX else 0
                for w in re.finditer(r"[A-ZÀ-Ý]?[a-zà-ÿ]+|[A-ZÀ-Ý]+(?![a-z])", seg[at:]):
                    lw = w.group(0).lower()
                    if any(lw == p or (len(p) >= 4 and p in lw) for p in parts):
                        found.append((m.start() + at + w.start(), m.start() + at + w.end(), "NAME_IN_LINK"))
    # Overlaps: the outermost span wins; a MAYBE_NAME inside a masked item is dropped
    confirmed = sorted((s, e) for s, e, k in found if k != "MAYBE_NAME")
    found = [(s, e, k) for s, e, k in found if k != "MAYBE_NAME"
             or not any(a < e and b > s for a, b in confirmed)]
    found.sort(key=lambda x: (x[0], -(x[1] - x[0]), x[2] == "MAYBE_NAME"))
    merged = []
    for s, e, k in found:
        if merged and s < merged[-1][1]:
            if e > merged[-1][1] and k != "MAYBE_NAME":
                merged[-1] = (merged[-1][0], e, merged[-1][2] if merged[-1][2] != "MAYBE_NAME" else k)
            continue
        merged.append((s, e, k))

    # A name word right next to a masked name or email is part of it ("Mariela ****", "Jorge Antonio ****")
    def name_word(w):
        lw = w.lower().strip(".")
        return (re.fullmatch(r"[A-ZÁÉÍÓÚÑÜ][a-záéíóúñü]+|[A-ZÁÉÍÓÚÑÜ]{4,}", w) is not None and lw not in TITLES
                and lw not in keep and common.get(lw, 0) < 2) or (lw in CONNECTORS and w.islower())

    out = []
    for i, (s, e, k) in enumerate(merged):
        if k in ("NAME", "EMAIL"):
            lo = out[-1][1] if out else 0
            while True:
                m = re.search(r"([A-Za-zÀ-ÿ]+)[ \t]+$|([A-Za-zÀ-ÿ]+)$", text[lo:s])
                if not m or not name_word(m.group(1) or m.group(2)) or (m.group(1) or m.group(2)).islower():
                    break
                s = lo + m.start()
            hi = merged[i + 1][0] if i + 1 < len(merged) else len(text)
            if k == "NAME":
                while True:
                    m = re.match(r"[ \t]+([A-Za-zÀ-ÿ]+)", text[e:hi])
                    if not m or not name_word(m.group(1)) or m.group(1).islower():
                        break
                    e += m.end()
        out.append((s, e, k))
    return out


def name_rx(n):
    return re.compile(r"(?<![\wÀ-ÿ@#])" + re.escape(n).replace(r"\ ", r"\s+") + r"(?![\wÀ-ÿ])", re.IGNORECASE)


def word_rx(w):
    # a single name word: as written (Makis) or in capitals (MAKIS), never in lowercase
    return re.compile(r"(?<![\wÀ-ÿ@#])(?:" + re.escape(w[:1].upper() + w[1:]) + "|" + re.escape(w.upper()) + r")(?![\wÀ-ÿ])")


def mask(text, spans):
    for s, e, k in sorted(spans, reverse=True):
        if k != "MAYBE_NAME":
            text = text[:s] + MASK + text[e:]
    return text


class InputCSVError(ValueError):
    pass


def run(paths, folder):
    tables = []
    for p in paths:
        with open(p, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f))
        if not rows or not any(h.strip() for h in rows[0]):
            raise InputCSVError(f"{p}: missing CSV header. Restore or re-export this input before masking.")
        head = [h.strip().lower() for h in rows[0]]
        targets = {"post text", "post content"} if "post text" in head else COLUMNS
        cols = [i for i, h in enumerate(head) if h in targets]
        if not cols:
            raise InputCSVError(f"{p}: no recognized text column in the CSV header.")
        print(f"{os.path.basename(p)}: {len(rows) - 1} rows, masking columns {[rows[0][i] for i in cols]}")
        tables.append((p, rows, head, cols))
    cells = [(t, ri, ci) for t, (p, rows, head, cols) in enumerate(tables) for ri in range(1, len(rows)) for ci in cols
             if ci < len(rows[ri])]

    common = word_counts(tables[t][1][ri][ci] for t, ri, ci in cells)
    keep = {w.lower() for w in load_list("keep.txt")}
    listed = load_list("names.txt")
    analyzer = build_engine()

    # Pass 1: run the detectors once per cell
    raw = {}
    for n, (t, ri, ci) in enumerate(cells, 1):
        raw[(t, ri, ci)] = analyze(analyzer, tables[t][1][ri][ci], tables[t][2][ci])
        if n % 500 == 0:
            print(f"  {n} of {len(cells)} cells checked")

    # The full names found anywhere (two words or more)
    full = collections.Counter()
    for (t, ri, ci), r in raw.items():
        text = tables[t][1][ri][ci]
        for s, e, k in derive(text, r, common, keep, [], set()):
            if k == "NAME" and re.search(r"\s", text[s:e]):
                full[re.sub(r"\s+", " ", text[s:e])] += 1
    names = sorted({n for n in full if n.lower() not in keep} | {n for n in listed if " " in n}, key=len, reverse=True)
    ok = lambda p: p.lower() not in TITLES and p.lower() not in CONNECTORS and common.get(p.lower(), 0) < 2 and p.lower() not in keep
    # Every word of a full name counts as a name where the detector finds it alone ("Rocío", "Makis")
    parts_ok = {p.lower() for n in names for p in re.findall(r"[A-Za-zÀ-ÿ]{3,}", n) if ok(p)}
    # Surnames (the last word of a full name) and the single words in names.txt are masked wherever they appear
    surnames = {re.findall(r"[A-Za-zÀ-ÿ]+", n)[-1] for n in names if re.findall(r"[A-Za-zÀ-ÿ]+", n)}
    singles = {w for w in surnames if len(w) >= 4 and ok(w)} | {n for n in listed if " " not in n}
    # Propagate single names only when supported by explicit personal context.
    for t, ri, ci in cells:
        value = tables[t][1][ri][ci]
        singles.update(m[1] for m in contextual_names(value, keep) if " " not in m[1])
    parts_ok |= {w.lower() for w in singles}
    known = [name_rx(n) for n in names] + [word_rx(w) for w in sorted(singles, key=len, reverse=True)]
    print(f"{len(names)} different full names found; each is masked wherever it appears")

    # Pass 2: mask, and write the masked tables, the change lists and the words to check
    maybe = collections.Counter()
    maybe_where = {}
    for t, (p, rows, head, cols) in enumerate(tables):
        base = os.path.join(folder, Path(p).stem)
        pid = next((i for i, h in enumerate(head) if h in {"post_id", "post id"}), None)
        changes = [["sheet row", "post_id", "column", "type", "original", "masked as"]]
        kinds = collections.Counter()
        out = [rows[0]]
        for ri in range(1, len(rows)):
            r = list(rows[ri])
            for ci in cols:
                if ci >= len(r):
                    continue
                text = r[ci]
                sp = derive(text, raw[(t, ri, ci)], common, keep, [k for k in known if k.search(text)], parts_ok)
                for s, e, k in sp:
                    if k == "MAYBE_NAME":
                        maybe[text[s:e]] += 1
                        maybe_where.setdefault(text[s:e], f"{os.path.basename(base)} row {ri + 1}: …{text[max(0, s - 60):e + 40]}…")
                        continue
                    kinds[k] += 1
                    changes.append([ri + 1, r[pid] if pid is not None else "", rows[0][ci], k, text[s:e], MASK])
                r[ci] = mask(text, sp)
            out.append(r)
        with open(base + " - masked.csv", "w", encoding="utf-8", newline="") as f:
            csv.writer(f).writerows(out)
        with open(base + " - changes.csv", "w", encoding="utf-8", newline="") as f:
            csv.writer(f).writerows(changes)
        print(f"{os.path.basename(base)}: {sum(kinds.values())} items masked {dict(kinds)}")

    with open(os.path.join(folder, "possible names to check.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["word", "times", "example"])
        for word, n in maybe.most_common():
            w.writerow([word, n, maybe_where[word]])
    print(f"{len(maybe)} single words that may be names were left as they are: see possible names to check.csv")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Mask personal details in N1 and N2 tweet CSVs.",
                                     epilog="Change logs and the possible-names report contain original text. Keep them private.")
    parser.add_argument("--n1", type=Path, required=True, metavar="CSV", help="N1 input CSV")
    parser.add_argument("--n2", type=Path, required=True, metavar="CSV", help="N2 input CSV")
    parser.add_argument("--output-dir", type=Path, required=True, metavar="DIR",
                        help="Folder for masked CSVs and review reports (created if missing; matching outputs replaced)")
    args = parser.parse_args()
    paths = [args.n1, args.n2]
    for path in paths:
        if not path.is_file():
            parser.error(f"Input file not found: {path}")
    if args.n1.stem == args.n2.stem:
        parser.error("Input filenames must have different stems so their outputs do not collide.")
    outputs = [args.output_dir / (p.stem + suffix) for p in paths for suffix in (" - masked.csv", " - changes.csv")]
    outputs.append(args.output_dir / "possible names to check.csv")
    if {p.resolve() for p in paths} & {p.resolve() for p in outputs}:
        parser.error("An output path would overwrite an input CSV.")
    try:
        args.output_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        parser.error(str(exc))
    try:
        run(paths, args.output_dir)
    except InputCSVError as exc:
        parser.error(str(exc))
