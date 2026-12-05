import openpyxl
import json
import re

print("--- Testing SM- Rule Lookup from Master Pricelist ---")

# 1. Load Master Pricelist in READ-ONLY mode
wb_master = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', read_only=True, data_only=True)
ws_master = wb_master['MASTER_ALL']

# All valid SKUs in Master Pricelist
master_skus = set()
master_items_by_brand = {}
hafele_code_to_sku = {}
blum_code_to_sku = {}
rehau_code_to_sku = {}

for r, row in enumerate(ws_master.iter_rows(values_only=True)):
    if r == 0: continue
    sku = str(row[0] or '').strip()
    desc = str(row[1] or '').strip()
    brand = str(row[2] or '').strip().upper()
    cat = str(row[3] or '').strip()
    thk = str(row[4] or '').strip()

    if not sku: continue
    master_skus.add(sku)
    master_items_by_brand.setdefault(brand, []).append({
        'sku': sku,
        'desc': desc,
        'cat': cat,
        'thk': thk
    })

    if brand == 'HAFELE' and sku.startswith('SM-HAF-'):
        raw = sku[len('SM-HAF-'):].strip().upper()
        hafele_code_to_sku[raw] = sku
        hafele_code_to_sku[raw.replace('.', '')] = sku
    elif brand == 'BLUM' and sku.startswith('SM-BLM-'):
        raw = sku[len('SM-BLM-'):].strip().upper()
        blum_code_to_sku[raw] = sku
    elif brand == 'REHAU' and sku.startswith('SM-RHU-'):
        raw = sku[len('SM-RHU-'):].strip().upper()
        rehau_code_to_sku[raw] = sku

print(f"Total Unique Master SKUs: {len(master_skus)}")
print(f"Hafele Article Nos in Master: {len(hafele_code_to_sku)}")
print(f"Blum Article Nos in Master: {len(blum_code_to_sku)}")

# Sample Hafele and Blum SKUs
sample_haf = list(hafele_code_to_sku.items())[:3]
sample_blm = list(blum_code_to_sku.items())[:3]
print("Sample Hafele lookup:", sample_haf)
print("Sample Blum lookup:", sample_blm)
