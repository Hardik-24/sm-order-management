import openpyxl
import json
import re

# 1. Load Master Pricelist (READ ONLY!)
print("Loading Master Pricelist (Read-Only)...")
wb_master = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', read_only=True, data_only=True)
ws_master = wb_master['MASTER_ALL']

# Index Master items by exact SKU, and by vendor part number
master_by_sku = {}
hafele_code_to_sku = {}
blum_code_to_sku = {}
rehau_code_to_sku = {}
boards_by_sku = {}

for r, row in enumerate(ws_master.iter_rows(values_only=True)):
    if r == 0: continue
    sku = str(row[0] or '').strip()
    desc = str(row[1] or '').strip()
    brand = str(row[2] or '').strip().upper()
    cat = str(row[3] or '').strip()
    thk = str(row[4] or '').strip()

    if not sku: continue
    
    master_by_sku[sku.upper()] = {
        'sku': sku,
        'desc': desc,
        'brand': brand,
        'cat': cat,
        'thk': thk
    }

    # Extract vendor code from SM SKU
    if brand == 'HAFELE' and sku.startswith('SM-HAF-'):
        vcode = sku[len('SM-HAF-'):].strip()
        hafele_code_to_sku[vcode.upper()] = sku
        # also normalized without dots
        hafele_code_to_sku[vcode.replace('.', '').upper()] = sku
    elif brand == 'BLUM' and sku.startswith('SM-BLM-'):
        vcode = sku[len('SM-BLM-'):].strip()
        blum_code_to_sku[vcode.upper()] = sku
    elif brand == 'REHAU' and sku.startswith('SM-RHU-'):
        vcode = sku[len('SM-RHU-'):].strip()
        rehau_code_to_sku[vcode.upper()] = sku
    else:
        boards_by_sku[sku.upper()] = sku

print(f"Loaded {len(master_by_sku)} total Master Pricelist items.")
print(f"Hafele codes indexed: {len(hafele_code_to_sku)}")
print(f"Blum codes indexed: {len(blum_code_to_sku)}")
print(f"Rehau codes indexed: {len(rehau_code_to_sku)}")

# 2. Load BUSY items dump
with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

print(f"Loaded {len(busy_items)} BUSY items.")

# 3. Test matching to Master Pricelist Article Numbers
matched_items = []
unmatched_items = []

for b in busy_items:
    name = b['Name'].strip()
    alias = b['Alias'].strip()
    grp = b['GroupName'].strip().upper()
    name_upper = name.upper()

    assigned_sku = None
    match_type = None

    # Check Hafele
    if 'HAFELE' in grp or 'HF ARCH' in grp or name_upper.startswith('HF '):
        # check alias
        if alias.upper() in hafele_code_to_sku:
            assigned_sku = hafele_code_to_sku[alias.upper()]
            match_type = "HAFELE (from Alias)"
        elif alias.replace('.', '').upper() in hafele_code_to_sku:
            assigned_sku = hafele_code_to_sku[alias.replace('.', '').upper()]
            match_type = "HAFELE (from normalized Alias)"
        else:
            # check inside name
            m = re.search(r'(\d{3}\.\d{2}\.\d{3})', name)
            if m and m.group(1).upper() in hafele_code_to_sku:
                assigned_sku = hafele_code_to_sku[m.group(1).upper()]
                match_type = "HAFELE (from Name)"
            elif alias.startswith('SM-HAF-') and alias.upper() in master_by_sku:
                assigned_sku = alias
                match_type = "HAFELE (Exact SKU)"

    # Check Blum
    elif 'BLUM' in grp or name_upper.startswith('BL '):
        if alias.upper() in blum_code_to_sku:
            assigned_sku = blum_code_to_sku[alias.upper()]
            match_type = "BLUM (from Alias)"
        else:
            m = re.search(r'(\d{7,8})', name)
            if m and m.group(1).upper() in blum_code_to_sku:
                assigned_sku = blum_code_to_sku[m.group(1).upper()]
                match_type = "BLUM (from Name)"
            elif alias.startswith('SM-BLM-') and alias.upper() in master_by_sku:
                assigned_sku = alias
                match_type = "BLUM (Exact SKU)"

    # Check Rehau
    elif 'REHAU' in grp or 'REHAU' in name_upper:
        if alias.upper() in rehau_code_to_sku:
            assigned_sku = rehau_code_to_sku[alias.upper()]
            match_type = "REHAU (from Alias)"
        elif 'ROLLER SHUTTER' in name_upper or 'RAUBOND' in name_upper:
            # Check specific Rehau products in Master Pricelist
            for sku, m_obj in master_by_sku.items():
                if m_obj['brand'] == 'REHAU':
                    # match roller shutter or adhesive
                    if 'ROLLER SHUTTER' in name_upper and 'ROLLER' in m_obj['desc'].upper():
                        assigned_sku = m_obj['sku']
                        match_type = "REHAU (Roller Shutter)"
                        break
                    elif 'POLYMASTER' in name_upper and 'POLYMASTER' in m_obj['desc'].upper():
                        assigned_sku = m_obj['sku']
                        match_type = "REHAU (Polymaster)"
                        break
                    elif 'WUDTITE' in name_upper and 'WUDTITE' in m_obj['desc'].upper():
                        assigned_sku = m_obj['sku']
                        match_type = "REHAU (Wudtite)"
                        break

    # Check Boards & Plywood
    if not assigned_sku:
        # Determine thickness
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper) or re.search(r'^(\d+(?:\.\d+)?)\s+', name_upper)
        thk_str = None
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{thk_val:g}MM" if thk_val != int(thk_val) else f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"
            if thk_val == 5.5: thk_str = "5.5MM"
            if thk_val == 16.75: thk_str = "16.75MM"

        if 'BOILO' in name_upper:
            cand = f"SM-TESA-BOILO-{thk_str or '18MM'}"
            if 'BSL' in name_upper: cand = f"SM-TESA-BOILO-PL-BSL-{thk_str or '18MM'}"
            elif 'OSL' in name_upper: cand = f"SM-TESA-BOILO-PL-OSL-{thk_str or '18MM'}"
            if cand.upper() in master_by_sku:
                assigned_sku = master_by_sku[cand.upper()]['sku']
                match_type = "ACTION TESA (Boilo)"
        elif 'HDHMR' in name_upper or 'HDHMR' in grp:
            cand = f"SM-TESA-HDHMR-{thk_str or '18MM'}"
            if cand.upper() in master_by_sku:
                assigned_sku = master_by_sku[cand.upper()]['sku']
                match_type = "ACTION TESA (HDHMR)"
        elif 'BOILBLACK' in name_upper:
            cand = f"SM-GPN-BOILBLACK-{thk_str or '18MM'}"
            if cand.upper() in master_by_sku:
                assigned_sku = master_by_sku[cand.upper()]['sku']
                match_type = "GREENPANEL (BoilBLACK)"
        elif 'WIGWAM' in name_upper or 'WIGWAM' in grp:
            if thk_str:
                cand = f"SM-WIG-CLUB-PLUS-BWP-{thk_str}"
                if cand.upper() in master_by_sku:
                    assigned_sku = master_by_sku[cand.upper()]['sku']
                    match_type = "WIGWAM"
        elif 'VRINDA' in name_upper:
            if thk_str:
                cand = f"SM-VRN-BWP-{thk_str}-8X4"
                if cand.upper() in master_by_sku:
                    assigned_sku = master_by_sku[cand.upper()]['sku']
                    match_type = "VRINDA"
        elif 'ECOTEC' in name_upper and 'GREENPLY' in grp:
            if thk_str:
                cand = f"SM-GPL-ECO-BWP-{thk_str}" if 'BWP' in name_upper else f"SM-GPL-ECO-MR-{thk_str}"
                if cand.upper() in master_by_sku:
                    assigned_sku = master_by_sku[cand.upper()]['sku']
                    match_type = "GREENPLY"

    if assigned_sku:
        matched_items.append((b, assigned_sku, match_type))
    else:
        unmatched_items.append(b)

print(f"\nMatching Results with SM- Rules:")
print(f"Total matched directly to Master Pricelist Article Numbers: {len(matched_items)}")
print(f"Total unmatched / local: {len(unmatched_items)}")
print("\nSample Matched Items:")
for b, sku, mtype in matched_items[:10]:
    print(f"  BUSY: {b['Name']} | Group: {b['GroupName']} -> New Alias: {sku} ({mtype})")
