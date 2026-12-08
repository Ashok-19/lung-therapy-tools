# Task: convert the country report into the report CSV

You are working in a local folder. It contains one country's lung cancer report in two forms:
- a **Markdown file (.md)**: use it for all text;
- a **PDF (.pdf)** of the same report: use it to see the layout, the nesting and the images.

The folder may also contain:
- an earlier **report CSV** made from this report;
- a **Sources file** (CSV export of the Sources tab, with the columns Source Number, Source Title and Source Link).

Your job is to produce an up-to-date CSV for the dashboard's report tab. Everything you need is in this prompt, including two small ready-made scripts (Step 10). Don't explore beyond the files named here.

## Step 0: How to work (read this first; it is what keeps the job fast)
1. **Don't write your own parser or converter scripts.** The rules below need judgement, and a pattern-matching script will get them wrong. You convert the report yourself, by reading it. The only scripts you run are the two in Step 10, saved exactly as given.
2. **Make one `work` folder** next to the report and save the two scripts there (`work/slim.py`, `work/finish.py`). Create no other files apart from `work/report-slim.md`, `work/rows.jsonl` and the final CSV.
3. **Slim the MD first:** `python3 work/slim.py "<report>.md" work/report-slim.md`
   - It removes the table of contents and the encoded image data, which are most of the file's size.
   - It prints the line number of every `#` and `##` heading, so you can plan your reading.
4. **Convert one section at a time.** Read `work/report-slim.md` one section (or one `##` subsection) at a time, by line range. For each section, append its rows to `work/rows.jsonl`, one JSON object per line (format in Step 3). Then move on to the next section.
   - Don't re-read sections you have finished.
   - Open the PDF only when the MD's nesting is unclear, or to describe an image.
5. **In update mode** (old CSV found), compare insight by insight. For an unchanged insight, write just one line, `{"keep": "<its Insight-ID in the old CSV>"}`, and the script copies its old rows exactly. Only build rows for changed and new insights.
6. **Finish:** `python3 work/finish.py --code <CC> --out "<output>.csv" [--old "<old CSV>"] [--sources "<Sources file>"]`. The script:
   - fills Row-IDs and Insight-IDs in reading order;
   - fills source titles from the Sources file;
   - adds `IMAGE-<Row-ID>` placeholders;
   - checks the rows.
   - If it prints "NOT WRITTEN", fix the listed lines in `work/rows.jsonl` and run it again.
7. **Check the output:** compare a few sections of the CSV against the MD, then delete the `work` folder.

## Step 1: Find the files
- Find the .md and the .pdf. If either is missing, or there is more than one of either, stop and ask me.
- Look for an existing report CSV (for example "Report-<Country>.csv").
  - **No CSV found:** this is the first conversion. Convert the whole report (Steps 0 to 6 and 8).
  - **CSV found:** this is an update. The .md and .pdf are the latest version. Compare them with the old CSV and update only what changed (Step 7).
- If you aren't sure which country the report is for, or which CSV belongs to it, stop and ask me.

## Step 2: How to use the MD and the PDF together
1. **All text comes from the MD.** Copy it from there, never retype it from the PDF.
2. **Use the PDF only to:**
   - work out which point a line belongs to and how deeply it is nested, when the MD's indentation is broken or unclear;
   - see what each image shows.
3. **If the MD and the PDF differ in wording, the MD wins.** List each such difference in your response.
4. **Skip these parts of the MD:**
   - the table of contents at the top (the block of links before the first section);
   - the encoded image data at the end of the file (lines starting `[image1]: <data:image/...`);
   - anything after the country's report ends. A Doc export can carry other tabs after it (prompts, scope tables, other countries or companies). Stop at the last insight of the country.
5. **Clean the MD's markup from the text:**
   - remove escape backslashes (`\=` becomes `=`, `\<` becomes `<`, `https\://` becomes `https://`, `2024\)` becomes `2024)`);
   - remove trailing spaces and line-break markers at the end of lines;
   - remove the bullet marker (`*`) at the start of a line.
6. **Keep bold (`**...**`) and italic (`*...*`) inside the text,** exactly where the MD has them. Only the bold lead-in label that you move into the Label column loses its `**` and its colon.

## Step 3: Row format (work/rows.jsonl) and the CSV it becomes
Write one JSON object per line in `work/rows.jsonl`, in report order. Keys:

| Key | Becomes | Notes |
|---|---|---|
| `sec` | Section | Give it on the first row of a new section. Later rows inherit it |
| `sub` | Subsection | Give it on the first row of a new subsection. Inherited; a new `sec` clears it |
| `sth` | Subtheme | Give it on the first row of a new subtheme. Inherited; a new `sub` clears it |
| `grp` | Group | Give it on the first row of a new group. Inherited; a new `sub` clears it. `"grp": ""` ends a group |
| `block` | Block | One of the values in Step 4 |
| `lv` | Level | 0, 1, 2, 3 (see below) |
| `label` | Label | Fixed for Verbatim, Translation, Source and Abbreviations (the script sets those) |
| `text` | Text | |
| `src` | Source number | Number only; several joined with ` ; ` |
| `st` | (report's source title) | Give it on the Source row. The script uses the Sources file title when it has one |
| `sl` | (report's source link) | Give it on the Source row. Other rows of the same source in the same insight get it automatically |
| `nosrc` | (no source number) | `true` on a Source, Verbatim or Translation row whose source has no number in the report or the Sources file. Give `st` and `sl`; the number stays blank |
| `img` | Image file | Only to keep an existing Drive link in update mode. Leave it out for new images |
| `keep` | (update mode) | `{"keep": "CR-I012"}` copies that old insight's rows unchanged |

Leave out Row-ID and Insight-ID: the script assigns them. Each `Insight` row starts a new insight. Every row after it belongs to that insight until the next `Insight` row (Abbreviations and Summary rows get no Insight-ID).

**Worked example 1.** This MD:
```
* **Annual Incidence**: An estimated 525 new lung cancer cases were reported in Costa Rica in 2024, representing 3.9% of all new cancer cases. Lung cancer ranked 6th among all cancer types by incidence nationally.

  * **Cohort Details**: Costa Rica national cancer registry data and projected estimates, Reference Year: 2024 (N \= 525 new cases) .  
  * **verbatim**: "Lung: 525 cases, Rank: 6, Percentage: 3.9%. "  
  * **Source Number, Title & Link**:  
    * Source 14 — *GLOBOCAN 2024 Costa Rica Factsheet* (IARC, 2024\) ([https\://gco.iarc.who.int/media/globocan/factsheets/populations/188-costa-rica-fact-sheet.pdf](https://gco.iarc.who.int/media/globocan/factsheets/populations/188-costa-rica-fact-sheet.pdf) )
```
becomes:
```
{"sec": "EPIDEMIOLOGY OVERVIEW", "sub": "Incidence, Mortality, 5-Year Prevalence, Demographic Shifts & Primary Risk Factors", "block": "Insight", "lv": 0, "label": "Annual Incidence", "text": "An estimated 525 new lung cancer cases were reported in Costa Rica in 2024, representing 3.9% of all new cancer cases. Lung cancer ranked 6th among all cancer types by incidence nationally."}
{"block": "Cohort", "lv": 1, "label": "Cohort Details", "text": "Costa Rica national cancer registry data and projected estimates, Reference Year: 2024 (N = 525 new cases) ."}
{"block": "Verbatim", "lv": 1, "text": "\"Lung: 525 cases, Rank: 6, Percentage: 3.9%. \"", "src": "14"}
{"block": "Source", "lv": 2, "src": "14", "st": "GLOBOCAN 2024 Costa Rica Factsheet", "sl": "https://gco.iarc.who.int/media/globocan/factsheets/populations/188-costa-rica-fact-sheet.pdf"}
```

**Worked example 2** (bold heading line, verbatim heading, Spanish/English pairs). This MD:
```
**ALAT maps lung cancer screening centres across Latin America (June 2022):**

* The thoracic oncology department of the Asociación Latinoamericana de Tórax (ALAT), ... build joint projects from them.  
  * **Cohort Details:** ALAT regional registry of lung cancer screening centres, Latin America, Study Period: June 2022\.  
  * **Verbatim:**  
    * **(Source 75 — ALAT Lung Cancer Screening Centre Registry):**  
      * Original Verbatim (Spanish): "Centros de screening para cáncer de pulmón en América Latina"  
      * English Translation: "Lung cancer screening centres in Latin America"  
  * **Source Number, Title & Link:**  
    * **Source 75** — *Centros de screening para cáncer de pulmón en América Latina* (Departamento de Oncología torácica, ...) ([https\://alatorax.org/es/departamentos/oncologia-toracica/actividades](https://alatorax.org/es/departamentos/oncologia-toracica/actividades))
```
becomes (the "Verbatim:" line itself gets no row):
```
{"block": "Insight", "lv": 0, "label": "ALAT maps lung cancer screening centres across Latin America (June 2022)", "text": "The thoracic oncology department of the Asociación Latinoamericana de Tórax (ALAT), ... build joint projects from them."}
{"block": "Cohort", "lv": 1, "label": "Cohort Details", "text": "ALAT regional registry of lung cancer screening centres, Latin America, Study Period: June 2022."}
{"block": "Verbatim heading", "lv": 2, "text": "ALAT Lung Cancer Screening Centre Registry", "src": "75"}
{"block": "Verbatim", "lv": 3, "text": "\"Centros de screening para cáncer de pulmón en América Latina\"", "src": "75"}
{"block": "Translation", "lv": 3, "text": "\"Lung cancer screening centres in Latin America\"", "src": "75"}
{"block": "Source", "lv": 2, "src": "75", "st": "Centros de screening para cáncer de pulmón en América Latina", "sl": "https://alatorax.org/es/departamentos/oncologia-toracica/actividades"}
```
(The "..." above only shortens this example. Always copy the full text.)

The final CSV has these columns, in this order:

`Row-ID, Insight-ID, Section, Subsection, Subtheme, Group, Insight heading, Block, Level, Label, Text, Source number, Source title, Source link, Image file`

These are the same 15 columns as the Report-Costa Rica tab. Use this layout for every country.

- **Row-ID:** `<CC>-0001`, `<CC>-0002` ... one per row, in reading order (assigned by finish.py). `<CC>` is the country code. If there's an existing CSV, use the code it already uses. If not, ask me.
- **Insight-ID:** `<CC>-I001`, `<CC>-I002` ... All rows that belong to one insight share the same Insight-ID (assigned by finish.py).
- **Section:** the main numbered section heading (`#`), without its number and without the country name at the end. For example, `# 1\. EPIDEMIOLOGY OVERVIEW: COSTA RICA` becomes `EPIDEMIOLOGY OVERVIEW`. Also drop a trailing colon.
- **Subsection:** the numbered subsection heading (`##`), without its number and without `**`.
- **Subtheme:** a heading under a subsection that covers several insights or groups (for example a treatment line under a regimen subsection). Leave it blank if there is none.
- **Group:** a sub-heading that groups several insights inside a subsection, such as a company name in the social media subsection or the NGO heading in the advocacy subsection. Leave it blank if there is none.
- **Insight heading:** always leave blank. The insight's heading goes in the Label of its Insight row.
- **Block:** what the row is (see Step 4).
- **Level:** how deeply the line is nested in the report:
  - `0`: the insight's own line, and lines at the same depth as it;
  - `1`: a sub-bullet;
  - `2`, `3`: deeper sub-bullets.
  - Leave it blank on Figure detail and Abbreviation rows.
- **Label:** the bold lead-in of the line (the bold text before the colon), without `**` and without the colon. Leave it blank if the line has no bold lead-in. Fixed labels for some blocks are listed in Step 4.
- **Text:** the rest of the line.
- **Source number / Source title / Source link:** see Step 5.
- **Image file:** used only on Image rows (see Step 8).

## Step 4: Block values (use only these)
- **`Insight`:** the first line of an insight. Label is its heading; Text is the text after the heading. If the insight has no heading, leave Label blank. If the heading has no text after it, leave Text blank.
- **`Point`:** a sub-bullet under the insight.
- **`Text`:**
  - a further paragraph of the insight;
  - a bold sub-heading line inside an insight (for example `**Cluster A: Full Cohort Analysis (N = 223)**`), with its `**` kept in Text;
  - a labelled line at the insight's own depth.
- **`Cohort`:** cohort, study or source details.
  - If the cohort line continues on further lines with their own bold labels (for example `**Study Population:** ...`, `**Study Period:** ...`) and they are not bullets, keep them in the same Cohort row, one per line, with their bold kept.
  - Label is the report's own label (for example "Cohort Details", "Details", "Source Details").
  - If the cohort line has nested cohort items under it, the parent line is a Cohort row with blank Text, and each nested item is its own Cohort row one level deeper.
- **`Note`:** a note line. Label is the report's own label (for example "Note", "Methodological Note").
- **`Table`:** a table in the insight.
  - Label is the table's title line, if the report has one just above it.
  - Text is the table in Markdown format, with a `|---|---|` separator row after the header.
- **`Verbatim`:** a quote from a source. Label is always `Verbatim`.
  - Copy it character for character, including its quote marks, even if they are mismatched (for example `"...”` or `”...”`).
  - If the verbatim is a table, put the Markdown table in Text.
- **`Translation`:** the English version of a non-English verbatim (the report's "verbatim(translated)", "Translated Verbatim" or "English Translation" line). Label is always `Translated`. Put it on the row directly after its verbatim.
  - If the report gives a translation with no original verbatim above it, keep it as a Translation row, and list it in your response so the original can be added.
- **`Verbatim heading`:** a heading over a group of verbatims, such as `(Source 70 — Unidos contra el Cáncer Founding, Objective & Services):`.
  - Text is the heading only (here: `Unidos contra el Cáncer Founding, Objective & Services`).
  - Leave Label blank, and fill the source columns with that source.
- **`Source`:** one row per cited source, from the lines under "Source Number, Title & Link". Label is `Source <number>`, and Text is blank.
  - The "Source Number, Title & Link:" line itself does not get a row.
- **`Image`:** a figure or picture (see Step 8). Every image and figure shows in the insight: always use `Image` or `Table`, never `Verbatim image` or `Verbatim table`, even when the report puts it under "Supporting Visual Verbatim". The "Supporting Visual Verbatim:" line itself gets no row.
- **`Figure detail`:** an axis or legend line describing the image or table just before it. Label is its lead-in (for example "X-Axis (Horizontal Axis)"), and Level is blank.
  - Headings over these lines, such as `### Legend & Values` or `### Axes`, get no row. A graph heading such as `### Left Graph: Incidence vs. Mortality` is a Figure detail row (Label `Left Graph`, Text `Incidence vs. Mortality`).
  - If a legend or axis line has nested items under it (for example `Legend:` with `Blue = Males` and `Pink = Females`), make one Figure detail row and put the items in its Text as lines starting `- `.
  - If the whole line is bold (for example `**🔵 Blue slice: Adenocarcinoma — 79.5%**`), drop the outer `**` and split it at the first colon into Label and Text.
- **`Abbreviation`:** a line inside an insight that spells out an abbreviation (for example `**NTRK:** Neurotrophic Tropomyosin Receptor Kinase`). Label is the abbreviation, Text is the full form, and Level is blank.
- **`Abbreviations`:** the report's Abbreviations section, as **one single row** at the very end:
  - leave Insight-ID blank;
  - Section is `Abbreviations`, Level is `0`, and Label is `Abbreviations`;
  - Text holds every entry as `ABBR: full form`, joined with ` ; ` in the report's order.
- **`Summary`:** executive summary points, if the report has any.

## Step 5: Sources
- Fill Source number, Source title and Source link on every Verbatim, Translation, Verbatim heading and Source row. Also fill them on an Image row when the report shows which source the image comes from.
- **Source number:** the number only (e.g. `41`, not "Source 41").
- **Source title:** taken from the Sources file by finish.py. In `st`, give the title as written in the report (the italic title after "Source N —", without the publisher and date in brackets). finish.py uses it only when the Sources file has no such number.
- **Source link:** the link the report gives for that source, in `sl` (the URL inside the brackets, without the escape backslashes). If the report gives none, leave `sl` out, and finish.py uses the Sources file's link.
- finish.py prints every title taken from the report, every missing link and every link that differs from the Sources file. Copy those lines into your response.
- **Source number written after the title:** a line such as `*Title* (Publisher, 2023). (Source 34)` is Source 34. Use the number and list the line, since its format differs.
- **Source with no number:** if the line reads `Source  — Title ...` with the number missing, and the Sources file has no source with that title or link, write the Source row with `"nosrc": true`, its `st` and `sl`. Give the same `"nosrc": true` (and `st`, `sl`) on its Verbatim and Translation rows. finish.py leaves Source number blank and the Label as `Source`. List every such source, with the insights that use it.
- **One source with different links:** if the same source title has different links in different insights, keep each insight's own link and list them.
- **Several sources in one cell:** if a row cites more than one source, join them with ` ; ` in the same order in all three source columns.

## Step 6: Rules for the content
1. **Copy all text exactly** as it appears in the MD (after the clean-up in Step 2). Don't reword, summarize, fix typos, or add anything. Verbatims and translations must match character for character.
2. **Don't make anything up.** If a value isn't in the report, leave that cell blank and list it in your response.
3. **Keep the report's order.** Rows go in the same order as they appear in the report.
4. **Save as a UTF-8 CSV** with a header row. Put quotes around any cell that has a comma, quote or line break.
5. **Broken lines:** if the MD splits one sentence across two bullets (the second bullet continues the first mid-sentence), join them back into one row with a space, and list the Row-ID. A bullet that is only a stray closing quote (`"`) belongs to the row before it: add it on a new line there.
6. **Report layout varies by country.** Some reports put Cohort Details, Verbatim and Source lines as bullets at the same depth as the insight. They still belong to the insight: Cohort, Verbatim and Translation are Level 1 and Source is Level 2. Points are Level 1 or deeper.
7. **Heading levels:** the MD's heading levels are not always consistent. Some insight headings are `###` or `####` lines and some are bold bullets, and some headings are empty. Decide by meaning, not by the number of `#`:
   - a heading over several insights is a Group;
   - a heading over one insight is that insight's Label;
   - an empty heading line gets no row.
   - In update mode, keep the old CSV's Section, Subsection and Group for content that is still there.
   - List any heading you weren't sure about.

## Step 7: Update mode (a CSV already exists)
1. **Match insights.** Read the old CSV one section at a time, alongside the same section of the report. Match each insight in the report to its insight in the CSV by Section + Subsection + Group + the Insight row's Label. Where the heading has changed or is blank, match by content. Then compare the content.
2. **Classify each insight** as one of:
   - **unchanged:** write `{"keep": "<old Insight-ID>"}`. Its rows are copied exactly, including Image file links; only its Row-IDs and Insight-ID change in the renumbering.
   - **changed:** write new rows built from the report. For an image that is still the same, put its old Drive link in `img`.
   - **new:** insert its rows in the right place in the report order.
   - **removed** (in the CSV but no longer in the report): delete its rows.
3. **Don't change any row** that belongs to an unchanged insight, apart from its Row-ID and Insight-ID in the renumbering below.
4. **Update the Abbreviations row** to match the report's Abbreviations section.
5. **Renumbering (finish.py does this):**
   - Row-IDs from `<CC>-0001` in reading order;
   - Insight-IDs from `<CC>-I001` in reading order, so they always run in sequence with no gaps.
   - Inserted and deleted insights shift the numbers of everything after them, which is expected.
6. **Save as a new file** (e.g. `--out "Report-<Country>-updated.csv"`). Don't overwrite the old CSV.

## Step 8: Images
You can't upload images, so use placeholders.
- **Where images are:** the MD marks each image as `![][image1]`, `![][image2]` ... Find the same image in the PDF to see what it shows.
- **Image rows:**
  - Add a row with Block = `Image` at the image's position, with the Level of its place in the nesting.
  - Label is the image's caption, if the report gives one just above it. Leave Text blank.
  - Leave `img` out: finish.py puts the placeholder `IMAGE-<Row-ID>` in Image file (e.g. `IMAGE-CR-0022`) and prints the list.
- **Figure details:** the axis or legend lines that follow an image become Figure detail rows (Step 4).
- **In update mode:** if an unchanged insight already has a Drive link in Image file, keep that link.
- **First conversion with an older tab:** if the backend already has a tab for this country (even in another layout), reuse its Drive link for an image that is clearly the same one in the same insight (same heading and same position), using `img`. Use a placeholder where you are not sure, and list which links you reused.

## Step 9: Your response to me
When you're done, tell me:
1. Which mode you ran in (first conversion or update), and the output file name.
2. **Update mode only:** list the insights that were changed, new and removed. Give each one's heading, its Insight-ID in the new file, and (for changed and removed ones) its Insight-ID in the old CSV.
3. **Images:** a table with one row per image placeholder, with these columns: placeholder name, Row-ID, Insight-ID, insight heading, section, and a short description of what the image shows (from the PDF). In update mode, list only the new or changed images. I'll upload each image to Drive and replace the placeholder with its link.
4. **Sources:** the source titles you took from the report instead of the Sources file, any missing links, and any link differences.
5. **Anything else** you left blank, weren't sure about, or found different between the MD and the PDF, with the Row-ID.
6. The total row count and insight count.

## Step 10: The two scripts (save them exactly as given)

`work/slim.py`:
```python
import re, sys
src, dst = sys.argv[1], sys.argv[2]
lines = open(src, encoding='utf-8').read().split('\n')
start = next((i for i, l in enumerate(lines) if re.match(r'^\s{0,3}#\s', l)), 0)
keep = [l for l in lines[start:] if not re.match(r'^\[image\d+\]:\s*<data:image', l)]
open(dst, 'w', encoding='utf-8').write('\n'.join(keep))
for i, l in enumerate(keep, 1):
    if re.match(r'^\s{0,3}#{1,2}\s', l): print(i, l.strip()[:100])
print(len(keep), 'lines')
```

`work/finish.py`:
```python
"""Turns work/rows.jsonl into the report CSV: fills IDs, sources and image placeholders, then checks it.

Usage:
  python3 finish.py --code CR --out "Report-Costa Rica.csv" [--old "old.csv"] [--sources "Sources.csv"]
"""
import argparse, csv, json, re, sys

COLS = ['Row-ID', 'Insight-ID', 'Section', 'Subsection', 'Subtheme', 'Group', 'Insight heading', 'Block', 'Level',
        'Label', 'Text', 'Source number', 'Source title', 'Source link', 'Image file']
BLOCKS = ['Insight', 'Point', 'Cohort', 'Text', 'Note', 'Table', 'Image', 'Figure detail', 'Verbatim',
          'Translation', 'Source', 'Verbatim heading', 'Verbatim table', 'Verbatim image', 'Abbreviation',
          'Summary', 'Abbreviations']
NO_ID = ('Summary', 'Abbreviations')
SRC_BLOCKS = ('Verbatim', 'Translation', 'Verbatim heading', 'Source')

ap = argparse.ArgumentParser()
ap.add_argument('--code', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--old')
ap.add_argument('--sources')
ap.add_argument('--rows', default='work/rows.jsonl')
a = ap.parse_args()

def low(h): return re.sub(r'\s+', ' ', str(h or '')).strip().lower()
def split(v): return [x.strip() for x in str(v or '').split(' ; ')] if str(v or '').strip() else []

# Sources file: number -> (title, link)
SRC = {}
if a.sources:
    with open(a.sources, encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            r = {low(k): (v or '').strip() for k, v in r.items()}
            n = r.get('source number', '')
            if n: SRC[n] = (r.get('source title', ''), r.get('source link', ''))

# Old CSV: Insight-ID -> its rows
OLD = {}
if a.old:
    with open(a.old, encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            OLD.setdefault(r.get('Insight-ID', ''), []).append({c: r.get(c, '') or '' for c in COLS})

notes, errors = [], []
out = []

with open(a.rows, encoding='utf-8') as f:
    lines = [l for l in f if l.strip()]

# Report titles and links by source number, from any row that gives them (usually the Source row),
# so other rows of that source only need "src"
# (the same insight's rows first, as one source number can carry different links in different insights)
REP, REP_INS, INS_OF = {}, {}, {}
ins_no = 0
for i, line in enumerate(lines, 1):
    try:
        r = json.loads(line)
    except Exception:
        continue
    if r.get('block') == 'Insight' or 'keep' in r: ins_no += 1
    INS_OF[i] = ins_no
    for k, n in enumerate(split(r.get('src'))):
        st, sl = split(r.get('st')), split(r.get('sl'))
        for cur in (REP.setdefault(n, ['', '']), REP_INS.setdefault((ins_no, n), ['', ''])):
            if k < len(st) and st[k] and not cur[0]: cur[0] = st[k]
            if k < len(sl) and sl[k] and not cur[1]: cur[1] = sl[k]
ctx = {'sec': '', 'sub': '', 'sth': '', 'grp': ''}
kept, built = set(), 0

for i, line in enumerate(lines, 1):
    try:
        r = json.loads(line)
    except Exception as e:
        errors.append(f'rows.jsonl line {i}: not valid JSON ({e})'); continue

    if 'keep' in r:
        old = OLD.get(r['keep'])
        if not old:
            errors.append(f'rows.jsonl line {i}: keep "{r["keep"]}" is not an Insight-ID in the old CSV'); continue
        if r['keep'] in kept:
            errors.append(f'rows.jsonl line {i}: "{r["keep"]}" kept twice'); continue
        kept.add(r['keep'])
        for o in old: out.append(dict(o, _ins=True if o['Block'] == 'Insight' else False, _old=r['keep']))
        ctx = {'sec': old[-1]['Section'], 'sub': old[-1]['Subsection'], 'sth': old[-1]['Subtheme'], 'grp': old[-1]['Group']}
        continue

    if 'sec' in r and r['sec'] != ctx['sec']: ctx = {'sec': r['sec'], 'sub': '', 'sth': '', 'grp': ''}
    if 'sub' in r and r['sub'] != ctx['sub']: ctx['sub'] = r['sub']; ctx['sth'] = ''; ctx['grp'] = ''
    if 'sth' in r: ctx['sth'] = r['sth']
    if 'grp' in r: ctx['grp'] = r['grp']

    block = r.get('block', '')
    if block not in BLOCKS: errors.append(f'rows.jsonl line {i}: unknown block "{block}"')
    lv = '' if block in ('Figure detail', 'Abbreviation') else str(r.get('lv', ''))
    if block == 'Abbreviations': lv = '0'
    if lv and not lv.isdigit(): errors.append(f'rows.jsonl line {i}: Level "{lv}" is not a number')

    nums = split(r.get('src'))
    rt, rl = split(r.get('st')), split(r.get('sl'))
    titles, links = [], []
    for k, n in enumerate(nums):
        here = REP_INS.get((INS_OF[i], n), ['', ''])
        st = (rt[k] if k < len(rt) else '') or here[0] or REP.get(n, ['', ''])[0]
        sl = (rl[k] if k < len(rl) else '') or here[1] or REP.get(n, ['', ''])[1]
        ft, fl = SRC.get(n, ('', ''))
        title = ft or st
        if not ft: notes.append(f'Source {n}: title taken from the report ("{st}"), not found in the Sources file')
        link = sl or fl
        if not sl and fl: notes.append(f'Source {n}: the report gives no link, so the Sources file link was used')
        if not link: notes.append(f'Source {n}: no link in the report or the Sources file')
        if sl and fl and sl.rstrip('/') != fl.rstrip('/'):
            notes.append(f'Source {n}: report link {sl} differs from the Sources file link {fl} (report link used)')
        titles.append(title); links.append(link)
    if r.get('nosrc'):
        nums = []
        titles, links = [r.get('st', '')], [r.get('sl', '')]
        notes.append(f'No source number: "{r.get("st", "")}" ({r.get("sl", "")})')
    elif block in SRC_BLOCKS and not nums:
        errors.append(f'rows.jsonl line {i}: {block} row has no source number (use "nosrc": true if the report gives none)')

    label = r.get('label', '')
    if block == 'Verbatim': label = 'Verbatim'
    if block == 'Translation': label = 'Translated'
    if block == 'Source': label = ('Source ' + nums[0]) if nums else 'Source'
    if block == 'Abbreviations': label = 'Abbreviations'

    out.append({
        'Row-ID': '', 'Insight-ID': '',
        'Section': 'Abbreviations' if block == 'Abbreviations' else ctx['sec'],
        'Subsection': '' if block == 'Abbreviations' else ctx['sub'],
        'Subtheme': '' if block == 'Abbreviations' else ctx['sth'],
        'Group': '' if block == 'Abbreviations' else ctx['grp'],
        'Insight heading': '', 'Block': block, 'Level': lv, 'Label': label, 'Text': r.get('text', ''),
        'Source number': ' ; '.join(nums), 'Source title': ' ; '.join(titles), 'Source link': ' ; '.join(links),
        'Image file': r.get('img', ''), '_ins': block == 'Insight', '_old': None})
    built += 1

# Insight-IDs and Row-IDs in reading order
n_ins, cur_old, cur = 0, None, ''
for k, o in enumerate(out, 1):
    o['Row-ID'] = f'{a.code}-{k:04d}'
    if o['Block'] in NO_ID:
        o['Insight-ID'] = ''; continue
    if o['_old'] is not None:
        if o['_old'] != cur_old: n_ins += 1; cur_old = o['_old']; cur = f'{a.code}-I{n_ins:03d}'
    elif o['_ins']:
        n_ins += 1; cur_old = None; cur = f'{a.code}-I{n_ins:03d}'
    if not cur: errors.append(f'{o["Row-ID"]}: {o["Block"]} row comes before any Insight row')
    o['Insight-ID'] = cur
    if o['Block'] in ('Image', 'Verbatim image') and not o['Image file'].strip():
        o['Image file'] = 'IMAGE-' + o['Row-ID']

# Checks
for k, o in enumerate(out):
    if o['Block'] == 'Translation' and (k == 0 or out[k - 1]['Block'] not in ('Verbatim', 'Translation')):
        notes.append(f'{o["Row-ID"]}: Translation does not follow a Verbatim row')
if a.old:
    gone = [i for i in OLD if i and i not in kept]
    notes.append(f'Old insights not kept as they were (changed or removed): {len(gone)}')

if errors:
    print('NOT WRITTEN. Fix these in work/rows.jsonl and run again:')
    for e in errors: print(' -', e)
    sys.exit(1)

with open(a.out, 'w', encoding='utf-8', newline='') as f:
    w = csv.writer(f, quoting=csv.QUOTE_MINIMAL)
    w.writerow(COLS)
    for o in out: w.writerow([o[c] for c in COLS])

print(f'Wrote {a.out}: {len(out)} rows, {n_ins} insights ({len(kept)} kept unchanged, {built} rows built).')
imgs = [o for o in out if o['Image file'].startswith('IMAGE-')]
if imgs:
    print('Image placeholders:')
    for o in imgs: print(f' - {o["Image file"]}  {o["Insight-ID"]}  {o["Section"]}  {o["Label"]}')
for n in dict.fromkeys(notes): print(' *', n)
```
