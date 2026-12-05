import openpyxl
import json
import re

# 1. Load Master Pricelist (Read-Only)
print("Loading Master Pricelist...")
wb = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', read_only=True, data_only=True)
ws_all = wb['MASTER_ALL']

valid_skus = {}
hafele_index = {}
blum_index = {}
rehau_index = {}

for r, row in enumerate(ws_all.iter_rows(values_only=True)):
    if r == 0: continue
    sku = str(row[0] or '').strip()
    desc = str(row[1] or '').strip()
    brand = str(row[2] or '').strip().upper()
    cat = str(row[3] or '').strip()
    thk = str(row[4] or '').strip()

    if not sku: continue
    it = {'sku': sku, 'desc': desc, 'brand': brand, 'cat': cat, 'thk': thk}
    valid_skus[sku.upper()] = it

    if brand == 'HAFELE' and sku.startswith('SM-HAF-'):
        raw = sku[len('SM-HAF-'):].strip().upper()
        hafele_index[raw] = it
        hafele_index[raw.replace('.', '')] = it
    elif brand == 'BLUM' and sku.startswith('SM-BLM-'):
        raw = sku[len('SM-BLM-'):].strip().upper()
        blum_index[raw] = it
    elif brand == 'REHAU' and sku.startswith('SM-RHU-'):
        raw = sku[len('SM-RHU-'):].strip().upper()
        rehau_index[raw] = it

print(f"Total valid Master SKUs: {len(valid_skus)}")

# Let's inspect Action Tesa SKUs in Master
tesa_skus = [s for s in valid_skus if s.startswith('SM-TESA-')]
print(f"Action Tesa SKUs in Master: {len(tesa_skus)}")
print("Sample Tesa SKUs:", tesa_skus[:10])

# Greenpanel SKUs
gpn_skus = [s for s in valid_skus if s.startswith('SM-GPN-')]
print(f"Greenpanel SKUs in Master: {len(gpn_skus)}")
print("Sample Greenpanel SKUs:", gpn_skus[:10])

# Greenply SKUs
gpl_skus = [s for s in valid_skus if s.startswith('SM-GPL-')]
print(f"Greenply SKUs in Master: {len(gpl_skus)}")
print("Sample Greenply SKUs:", gpl_skus[:10])

# Century SKUs
cen_skus = [s for s in valid_skus if s.startswith('SM-CEN-')]
print(f"Century SKUs in Master: {len(cen_skus)}")
print("Century SKUs:", cen_skus)

# Wigwam SKUs
wig_skus = [s for s in valid_skus if s.startswith('SM-WIG-')]
print(f"Wigwam SKUs in Master: {len(wig_skus)}")
print("Sample Wigwam SKUs:", wig_skus[:10])

# Vrinda SKUs
vrn_skus = [s for s in valid_skus if s.startswith('SM-VRN-')]
print(f"Vrinda SKUs in Master: {len(vrn_skus)}")
print("Vrinda SKUs:", vrn_skus)

# Relwood SKUs
rel_skus = [s for s in valid_skus if s.startswith('SM-REL-')]
print(f"Relwood SKUs in Master: {len(rel_skus)}")
print("Relwood SKUs:", rel_skus)
