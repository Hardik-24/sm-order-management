import json
import openpyxl
import re

# 1. Load BUSY items
with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

print(f"Loaded {len(busy_items)} BUSY items.")

# 2. Load Master Pricelist items
wb = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', data_only=True)
ws_master = wb['MASTER_ALL']

master_products = []
for r in range(2, ws_master.max_row + 1):
    sku = str(ws_master.cell(r, 1).value or '').strip()
    desc = str(ws_master.cell(r, 2).value or '').strip()
    brand = str(ws_master.cell(r, 3).value or '').strip()
    cat = str(ws_master.cell(r, 4).value or '').strip()
    thk = str(ws_master.cell(r, 5).value or '').strip()
    if sku:
        master_products.append({
            'sku': sku,
            'desc': desc,
            'brand': brand,
            'cat': cat,
            'thk': thk
        })

print(f"Loaded {len(master_products)} Master Pricelist items.")

# Inspect some BUSY items
for it in busy_items[:15]:
    print(f"Name: {it['Name']} | Alias: {it['Alias']} | Group: {it['GroupName']}")
