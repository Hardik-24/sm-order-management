import openpyxl

wb = openpyxl.load_workbook(r"C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx", data_only=True)
print("Sheets in workbook:", wb.sheetnames)

for sname in wb.sheetnames:
    if sname == 'MASTER_ALL': continue
    ws = wb[sname]
    print(f"\n================ SHEET: {sname} (Total rows: {ws.max_row - 1}) ================")
    # Print header
    header = [ws.cell(1, c).value for c in range(1, 18)]
    print("Header:", header)
    # Print distinct Categories
    cats = set(ws.cell(r, 4).value for r in range(2, ws.max_row + 1))
    print(f"Categories ({len(cats)}):", cats)
    # If rows <= 35, print all rows
    if ws.max_row <= 40:
        for r in range(2, ws.max_row + 1):
            sku = ws.cell(r, 1).value
            desc = ws.cell(r, 2).value
            thk = ws.cell(r, 5).value
            sqft = ws.cell(r, 7).value
            rate_sqft = ws.cell(r, 8).value
            rate_unit = ws.cell(r, 9).value
            uom = ws.cell(r, 10).value
            td = ws.cell(r, 12).value
            cd = ws.cell(r, 13).value
            gst = ws.cell(r, 14).value
            src = ws.cell(r, 17).value
            print(f"  {r}: [{sku}] {desc} | Thk:{thk} | Sqft:{sqft} | Rate/Sqft:{rate_sqft} | Rate/Unit:{rate_unit} | TD:{td} | CD:{cd} | GST:{gst} | Src:{src}")
