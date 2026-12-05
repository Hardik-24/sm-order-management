import openpyxl

wb = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', read_only=True, data_only=True)

brands = ['ACTION_TESA', 'GREENPANEL', 'GREENPLY', 'CENTURY', 'WIGWAM', 'VRINDA', 'RELWOOD', 'MERINO', 'REHAU']

for b in brands:
    if b in wb.sheetnames:
        ws = wb[b]
        print(f"=== BRAND: {b} ===")
        rows = list(ws.iter_rows(values_only=True))
        print(f"Total rows: {len(rows)-1}")
        for r in rows[1:10]:
            print(f"  SKU: {r[0]} | Desc: {r[1]} | Cat: {r[3]} | Thk: {r[4]}")
