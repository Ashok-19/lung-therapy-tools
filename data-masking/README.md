# Data Masking Usage

These scripts mask personal details with `****` in Share of Voice CSV files (N1 and N2).

Masked items include usernames (`@handle` and social profile links), people's names, emails, phone numbers, national IDs, bank account numbers and aliases, court case numbers, citation authors, and name parts inside links or hashtags.

Columns masked (any that exist in the CSV):
- `post text`, `post content` (if `post text` is in the header), or
- `message`, `Translated message`, `justification`.

## 1. One-time setup

Requires Python 3.12. Run these commands inside the `data-masking/` folder.

**Linux / Mac:**
```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m spacy download es_core_news_lg
python -m spacy download en_core_web_lg
```

**Windows:**
```cmd
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python -m spacy download es_core_news_lg
python -m spacy download en_core_web_lg
```

The two spaCy language models are about 1 GB in total.

## 2. Prepare the input CSVs

Export your two Share of Voice tabs (N1 and N2) as `.csv` files.

If you downloaded the full Google Sheet as an `.xlsx` file, you can extract both tabs with `xlsx_to_csv.py`:
```bash
python xlsx_to_csv.py "backend-data.xlsx"
```
This creates `Data - Share of voice.csv` and `Duplicate Data (N2) - Share of voice.csv`.

## 3. Run the masking script

Activate the virtual environment if needed, then run `mask_sov.py` with `--n1`, `--n2`, and `--output-dir`:

```bash
python mask_sov.py --n1 "n1.csv" --n2 "n2.csv" --output-dir results
```

Input filenames must have different stems so their output files do not collide.

### Outputs written to `--output-dir`

- `<name> - masked.csv`: the masked CSV ready to import into the sheet.
- `<name> - changes.csv`: log of every masked item (row, post_id, column, type, original text, masked value) for review.
- `possible names to check.csv`: single capitalized words that might be names and were left unmasked.

## 4. Review and refine (optional)

You can place two optional plain-text files (one entry per line, `#` for comments) next to `mask_sov.py`:

- **`keep.txt`**: words that must never be masked (for example drugs, medical terms, or places masked by mistake).
- **`names.txt`**: names that must always be masked wherever they appear (for example names missed on the first run and spotted in `possible names to check.csv`).

After editing `keep.txt` or `names.txt`, re-run Step 3.

## 5. Keep sensitive files local

The original input CSVs, `*- changes.csv`, `possible names to check.csv`, and any `names.txt` file contain unmasked personal details. Keep them on your local machine only and never commit or upload them to Git.
