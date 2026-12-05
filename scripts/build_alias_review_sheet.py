import json
import openpyxl
import re
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

print("Loading BUSY items dump...")
with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

print(f"Total BUSY items: {len(busy_items)}")

# Load Master Pricelist
print("Loading Master Pricelist...")
wb_master = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', data_only=True)
ws_m = wb_master['MASTER_ALL']

master_items = []
for r in range(2, ws_m.max_row + 1):
    sku = str(ws_m.cell(r, 1).value or '').strip()
    desc = str(ws_m.cell(r, 2).value or '').strip()
    brand = str(ws_m.cell(r, 3).value or '').strip()
    cat = str(ws_m.cell(r, 4).value or '').strip()
    thk = str(ws_m.cell(r, 5).value or '').strip()
    if sku:
        master_items.append({
            'sku': sku,
            'desc': desc,
            'brand': brand,
            'cat': cat,
            'thk': thk
        })

print(f"Total Master items: {len(master_items)}")

# Let's inspect board matching patterns
# Grouping master items by brand
master_by_brand = {}
for m in master_items:
    master_by_brand.setdefault(m['brand'].upper(), []).append(m)

print("Master brands:", list(master_by_brand.keys()))
