import openpyxl
import json
import re

# 1. Load Master Pricelist (Read-Only)
wb_master = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', read_only=True, data_only=True)
ws_master = wb_master['MASTER_ALL']

master_skus = set()
hafele_code_to_sku = {}
blum_code_to_sku = {}
rehau_code_to_sku = {}
boards_by_sku = {}

for r, row in enumerate(ws_master.iter_rows(values_only=True)):
    if r == 0: continue
    sku = str(row[0] or '').strip()
    brand = str(row[2] or '').strip().upper()
    if not sku: continue
    master_skus.add(sku)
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
    else:
        boards_by_sku[sku.upper()] = sku

# 2. Load BUSY items
with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

# Inspect Hafele matching
hafele_busy = [b for b in busy_items if 'HAFELE' in b['GroupName'].upper() or 'HF ARCH' in b['GroupName'].upper() or b['Name'].upper().startswith('HF ')]
print(f"Total Hafele items in BUSY: {len(hafele_busy)}")

matched_haf = 0
unmatched_haf = []
for b in hafele_busy:
    alias = b['Alias'].strip().upper()
    name = b['Name'].strip().upper()
    sku = None
    if alias in hafele_code_to_sku:
        sku = hafele_code_to_sku[alias]
    elif alias.replace('.', '') in hafele_code_to_sku:
        sku = hafele_code_to_sku[alias.replace('.', '')]
    else:
        m = re.search(r'(\d{3}\.\d{2}\.\d{3})', name)
        if m and m.group(1) in hafele_code_to_sku:
            sku = hafele_code_to_sku[m.group(1)]
        else:
            m_num = re.search(r'(\d{8})', name)
            if m_num and m_num.group(1) in hafele_code_to_sku:
                sku = hafele_code_to_sku[m_num.group(1)]
    
    if sku:
        matched_haf += 1
    else:
        unmatched_haf.append(b)

print(f"Matched Hafele to SM-HAF-...: {matched_haf}")
print(f"Unmatched Hafele: {len(unmatched_haf)}")
if unmatched_haf:
    print("Sample unmatched Hafele:", [(b['Name'], b['Alias']) for b in unmatched_haf[:5]])

# Inspect Blum matching
blum_busy = [b for b in busy_items if 'BLUM' in b['GroupName'].upper() or b['Name'].upper().startswith('BL ')]
print(f"\nTotal Blum items in BUSY: {len(blum_busy)}")
matched_blm = 0
unmatched_blm = []
for b in blum_busy:
    alias = b['Alias'].strip().upper()
    name = b['Name'].strip().upper()
    sku = None
    if alias in blum_code_to_sku:
        sku = blum_code_to_sku[alias]
    else:
        m = re.search(r'(\d{7,8})', name)
        if m and m.group(1) in blum_code_to_sku:
            sku = blum_code_to_sku[m.group(1)]
    if sku:
        matched_blm += 1
    else:
        unmatched_blm.append(b)

print(f"Matched Blum to SM-BLM-...: {matched_blm}")
print(f"Unmatched Blum: {len(unmatched_blm)}")
if unmatched_blm:
    print("Sample unmatched Blum:", [(b['Name'], b['Alias']) for b in unmatched_blm[:5]])
