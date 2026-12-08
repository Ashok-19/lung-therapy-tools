"""
Saves the two Share of voice tabs of the sheet (downloaded as .xlsx) as CSV files for mask_sov.py.
Usage: python xlsx_to_csv.py "backend-data.xlsx"
"""
import csv, sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True)
for tab in ["Data - Share of voice", "Duplicate Data (N2) - Share of voice"]:
    # Excel cuts tab names to 31 characters, so match the start of the name
    sheet = next(s for s in wb.sheetnames if s == tab or (len(s) == 31 and tab.startswith(s)))
    rows = 0
    with open(tab + ".csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        for row in wb[sheet].iter_rows(values_only=True):
            if any(v not in (None, "") for v in row):
                w.writerow(["" if v is None else v for v in row])
                rows += 1
    print(f"saved {tab}.csv ({rows - 1} rows)")
