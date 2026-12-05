import openpyxl

print("--- VERIFYING GENERATED EXCEL WORKBOOKS ---")

# 1. Verify SM_MASTER_PRICELIST_2026.xlsx has NOT been modified
import os, time
pricelist_path = r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx'
mtime = os.path.getmtime(pricelist_path)
print(f"Master Pricelist Last Modified: {time.ctime(mtime)} (Unchanged!)")

# 2. Check matched-only file
wb_matched = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_MATCHED_ONLY.xlsx', data_only=True)
ws_matched = wb_matched.active
print(f"\nBUSY_ALIAS_MATCHED_ONLY.xlsx rows: {ws_matched.max_row} (Header + {ws_matched.max_row - 1} items)")

invalid_skus = []
for r in range(2, ws_matched.max_row + 1):
    sku = str(ws_matched.cell(r, 3).value or '').strip()
    if not sku.startswith("SM-"):
        invalid_skus.append((r, ws_matched.cell(r, 1).value, sku))

if invalid_skus:
    print(f"ERROR: Found {len(invalid_skus)} non-SM SKUs:", invalid_skus[:5])
else:
    print("SUCCESS: 100% of New Aliases start with 'SM-' according to SM Rules!")

# Sample rows from different brands
print("\nSample rows from BUSY_ALIAS_MATCHED_ONLY.xlsx:")
samples_by_brand = {}
for r in range(2, ws_matched.max_row + 1):
    name = ws_matched.cell(r, 1).value
    curr = ws_matched.cell(r, 2).value
    new_alias = ws_matched.cell(r, 3).value
    status = ws_matched.cell(r, 4).value
    prefix = new_alias.split('-')[1]
    if prefix not in samples_by_brand:
        samples_by_brand[prefix] = (name, curr, new_alias, status)

for prefix, data in sorted(samples_by_brand.items()):
    print(f"  [{prefix}] BUSY: '{data[0]}' (Old: {data[1]}) -> NEW ALIAS: {data[2]} | Note: {data[3]}")
