import openpyxl
import json
import re

print("Loading Master Pricelist (Strict Read-Only)...")
wb_master = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx', read_only=True, data_only=True)
ws_master = wb_master['MASTER_ALL']

valid_skus = {}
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
    it = {'sku': sku, 'desc': desc, 'brand': brand, 'cat': cat, 'thk': thk}
    valid_skus[sku.upper()] = it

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

print(f"Loaded {len(valid_skus)} unique SKUs from Master Pricelist.")

# Load BUSY items dump
with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

print(f"Loaded {len(busy_items)} BUSY items.")

matched_records = []
untouched_records = []

for b in busy_items:
    name = b['Name'].strip()
    curr_alias = b['Alias'].strip()
    grp = b['GroupName'].strip()
    name_upper = name.upper()
    grp_upper = grp.upper()
    alias_upper = curr_alias.upper()

    new_sku = None
    status = "UNTOUCHED (General / Local Item - Not in Master Pricelist)"

    # 1. HAFELE MATCHING
    if 'HAFELE' in grp_upper or 'HF ARCH' in grp_upper or name_upper.startswith('HF '):
        # Look up by current alias
        if alias_upper in hafele_code_to_sku:
            new_sku = hafele_code_to_sku[alias_upper]
            status = "MATCHED (Hafele Article No via Alias)"
        elif alias_upper.replace('.', '') in hafele_code_to_sku:
            new_sku = hafele_code_to_sku[alias_upper.replace('.', '')]
            status = "MATCHED (Hafele Article No via Normalized Alias)"
        else:
            # Check inside Item Name
            m = re.search(r'(\d{3}\.\d{2}\.\d{3})', name)
            if m and m.group(1).upper() in hafele_code_to_sku:
                new_sku = hafele_code_to_sku[m.group(1).upper()]
                status = "MATCHED (Hafele Article No via Name)"
            else:
                m8 = re.search(r'(\d{8})', name)
                if m8 and m8.group(1).upper() in hafele_code_to_sku:
                    new_sku = hafele_code_to_sku[m8.group(1).upper()]
                    status = "MATCHED (Hafele Article No via Name)"

    # 2. BLUM MATCHING
    elif 'BLUM' in grp_upper or name_upper.startswith('BL '):
        if alias_upper in blum_code_to_sku:
            new_sku = blum_code_to_sku[alias_upper]
            status = "MATCHED (Blum Article No via Alias)"
        else:
            m = re.search(r'(\d{7,8})', name)
            if m and m.group(1).upper() in blum_code_to_sku:
                new_sku = blum_code_to_sku[m.group(1).upper()]
                status = "MATCHED (Blum Article No via Name)"

    # 3. REHAU MATCHING
    elif 'REHAU' in grp_upper or 'REHAU' in name_upper:
        if alias_upper in rehau_code_to_sku:
            new_sku = rehau_code_to_sku[alias_upper]
            status = "MATCHED (Rehau Article No via Alias)"
        elif 'ROLLER SHUTTER' in name_upper:
            # Look up Rehau Roller Shutter in Master Pricelist
            for sku, it in valid_skus.items():
                if it['brand'] == 'REHAU' and 'ROLLER' in it['desc'].upper():
                    new_sku = it['sku']
                    status = "MATCHED (Rehau Roller Shutter in Master)"
                    break
        elif 'POLYMASTER' in name_upper:
            for sku, it in valid_skus.items():
                if it['brand'] == 'REHAU' and 'POLYMASTER' in it['desc'].upper():
                    new_sku = it['sku']
                    status = "MATCHED (Rehau Polymaster in Master)"
                    break
        elif 'WUDTITE' in name_upper:
            for sku, it in valid_skus.items():
                if it['brand'] == 'REHAU' and 'WUDTITE' in it['desc'].upper():
                    new_sku = it['sku']
                    status = "MATCHED (Rehau Wudtite in Master)"
                    break

    # 4. ACTION TESA / BOARDS MATCHING
    if not new_sku:
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper) or re.search(r'^(\d+(?:\.\d+)?)\s+', name_upper)
        thk_str = None
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{thk_val:g}MM" if thk_val != int(thk_val) else f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"
            if thk_val == 5.5: thk_str = "5.5MM"
            if thk_val == 16.75: thk_str = "16.75MM"

        # Action Tesa Boilo
        if 'BOILO' in name_upper:
            if 'BSL' in name_upper: cand = f"SM-TESA-BOILO-PL-BSL-{thk_str or '18MM'}"
            elif 'OSL' in name_upper: cand = f"SM-TESA-BOILO-PL-OSL-{thk_str or '18MM'}"
            else: cand = f"SM-TESA-BOILO-{thk_str or '18MM'}"
            if cand.upper() in valid_skus:
                new_sku = valid_skus[cand.upper()]['sku']
                status = f"MATCHED (Action Tesa Boilo {thk_str})"

        # Action Tesa HDHMR
        elif ('HDHMR' in name_upper and 'ACTION' in name_upper) or ('HDHMR' in grp_upper and 'ACTION' in name_upper) or (grp_upper == 'HDHMR GR' and 'GREEN' not in name_upper):
            if 'BSL' in name_upper: cand = f"SM-TESA-HDHMR-PL-BSL-{thk_str or '12MM'}"
            elif 'OSL' in name_upper: cand = f"SM-TESA-HDHMR-PL-OSL-{thk_str or '12MM'}"
            else: cand = f"SM-TESA-HDHMR-{thk_str or '12MM'}"
            if cand.upper() in valid_skus:
                new_sku = valid_skus[cand.upper()]['sku']
                status = f"MATCHED (Action Tesa HDHMR {thk_str})"

        # Greenpanel BoilBLACK
        elif 'BOILBLACK' in name_upper:
            cand = f"SM-GPN-BOILBLACK-{thk_str or '12MM'}"
            if cand.upper() in valid_skus:
                new_sku = valid_skus[cand.upper()]['sku']
                status = f"MATCHED (Greenpanel BoilBLACK {thk_str})"

        # Greenpanel Doors / FRMDF / MDF
        elif 'GREENPANEL' in name_upper or 'GREEN' in name_upper and ('MDF' in grp_upper or 'HDWR' in grp_upper or 'HDHMR' in grp_upper):
            if 'FRMDF' in name_upper or 'FIRE' in name_upper:
                cand = f"SM-GPN-FRMDF-{thk_str or '12MM'}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenpanel FRMDF {thk_str})"
            elif 'DOOR' in name_upper:
                cand = f"SM-GPN-DOOR-HDWR-{thk_str or '30MM'}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenpanel HDWR Door {thk_str})"
            elif 'EXT' in name_upper or 'EXTERIOR' in grp_upper:
                cand = f"SM-GPN-MDF-EXT-{thk_str or '11MM'}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenpanel MDF Exterior {thk_str})"
            elif 'INT' in name_upper or 'INTERIOR' in grp_upper:
                cand = f"SM-GPN-MDF-INT-{thk_str or '11MM'}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenpanel MDF Interior {thk_str})"

        # Greenply Plywood
        elif 'GREENPLY' in grp_upper or 'GREENPLY' in name_upper or 'ECOTEC' in name_upper:
            if 'ECOTEC' in name_upper:
                cand = f"SM-GPL-ECO-BWP-{thk_str}" if 'BWP' in name_upper or '710' in name_upper else f"SM-GPL-ECO-MR-{thk_str}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenply Ecotec {thk_str})"
            elif 'ABSOLUTE' in name_upper:
                cand = f"SM-GPL-ABS-BWP-{thk_str}" if 'BWP' in name_upper else f"SM-GPL-ABS-MR-{thk_str}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenply Absolute {thk_str})"
            elif 'GOLD' in name_upper:
                cand = f"SM-GPL-GOLD-MR-{thk_str}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenply Green Gold {thk_str})"
            elif 'PLATINUM' in name_upper:
                cand = f"SM-GPL-PLAT-BWP-{thk_str}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Greenply Platinum {thk_str})"

        # Century SPB HDMR
        elif 'CENTURY' in grp_upper or 'CENTURY' in name_upper:
            if thk_str:
                cand = f"SM-CEN-HDMR-{thk_str}-8X4"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Century SPB HDMR {thk_str})"

        # Wigwam Plywood
        elif 'WIGWAM' in grp_upper or 'WIGWAM' in name_upper:
            if thk_str:
                cand = f"SM-WIG-CLUB-PLUS-BWP-{thk_str}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Wigwam Club Plus BWP {thk_str})"
                else:
                    cand_gold = f"SM-WIG-GOLD-PLUS-BWP-{thk_str}"
                    if cand_gold.upper() in valid_skus:
                        new_sku = valid_skus[cand_gold.upper()]['sku']
                        status = f"MATCHED (Wigwam Gold Plus BWP {thk_str})"

        # Vrinda Plywood
        elif 'VRINDA' in grp_upper or 'VRINDA' in name_upper:
            if thk_str:
                cand = f"SM-VRN-BWP-{thk_str}-8X4" if 'BWP' in name_upper or '710' in name_upper else f"SM-VRN-BWR-{thk_str}-8X4"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Vrinda Plywood {thk_str})"

        # Relwood UPB / PVC Board
        elif 'RELWOOD' in grp_upper or 'RELWOOD' in name_upper or 'UPB' in name_upper:
            if thk_str:
                cand = f"SM-REL-UPB-65-{thk_str}"
                if cand.upper() in valid_skus:
                    new_sku = valid_skus[cand.upper()]['sku']
                    status = f"MATCHED (Relwood UPB {thk_str})"

    rec = {
        'name': name,
        'curr_alias': curr_alias,
        'new_alias': new_sku if new_sku else '',
        'status': status,
        'group': grp
    }

    if new_sku:
        # Extra assertion: MUST exist in valid_skus and start with SM-
        assert new_sku.upper() in valid_skus, f"ERROR: Generated SKU {new_sku} not in Master Pricelist!"
        assert new_sku.startswith("SM-"), f"ERROR: SKU {new_sku} does not start with SM-!"
        matched_records.append(rec)
    else:
        untouched_records.append(rec)

print(f"\n--- MATCHING SUMMARY ---")
print(f"Total BUSY Items Evaluated: {len(busy_items)}")
print(f"Total Matched to Official SM- Article Numbers: {len(matched_records)}")
print(f"Total Untouched (Local / General / Screws / Adhesives): {len(untouched_records)}")

print(f"\nBreakdown of Matched Items by Brand Prefix:")
from collections import Counter
brand_counts = Counter(r['new_alias'].split('-')[1] for r in matched_records)
for b, c in brand_counts.items():
    print(f"  SM-{b}-* : {c} items")
