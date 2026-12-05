import openpyxl
import json
import re
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

print("Step 1: Reading Master Pricelist (Strictly Read-Only)...")
PRICELIST_PATH = r'C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx'
wb_master = openpyxl.load_workbook(PRICELIST_PATH, read_only=True, data_only=True)
ws_all = wb_master['MASTER_ALL']

# All valid master SKUs and indexes
valid_master_skus = set()
hafele_index = {}
blum_index = {}
rehau_index = {}
brand_skus_by_brand = {}

for r, row in enumerate(ws_all.iter_rows(values_only=True)):
    if r == 0: continue
    sku = str(row[0] or '').strip()
    desc = str(row[1] or '').strip()
    brand = str(row[2] or '').strip().upper()
    cat = str(row[3] or '').strip()
    thk = str(row[4] or '').strip()

    if not sku: continue
    valid_master_skus.add(sku)
    brand_skus_by_brand.setdefault(brand, []).append({'sku': sku, 'desc': desc, 'cat': cat, 'thk': thk})

    if brand == 'HAFELE' and sku.startswith('SM-HAF-'):
        raw = sku[len('SM-HAF-'):].strip().upper()
        hafele_index[raw] = sku
        hafele_index[raw.replace('.', '')] = sku
    elif brand == 'BLUM' and sku.startswith('SM-BLM-'):
        raw = sku[len('SM-BLM-'):].strip().upper()
        blum_index[raw] = sku
    elif brand == 'REHAU' and sku.startswith('SM-RHU-'):
        raw = sku[len('SM-RHU-'):].strip().upper()
        rehau_index[raw] = sku

print(f"Loaded {len(valid_master_skus)} unique valid Article Numbers from Master Pricelist.")
wb_master.close()

print("\nStep 2: Loading BUSY database dump...")
with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

print(f"Loaded {len(busy_items)} BUSY items.")

def normalize_thk(s):
    m = re.search(r'(\d+(?:\.\d+)?)\s*MM', s.upper()) or re.search(r'^(\d+(?:\.\d+)?)\s+', s.upper())
    if m:
        val = float(m.group(1))
        if val == 5.5: return "5.5MM"
        if val == 16.75: return "16.75MM"
        if val == 7.5: return "7.5MM"
        if val == int(val):
            return f"{int(val):02d}MM" if val < 10 else f"{int(val)}MM"
        return f"{val:g}MM"
    return None

results = []
matched_count = 0

for b in busy_items:
    name = b['Name'].strip()
    curr_alias = b['Alias'].strip()
    grp = b['GroupName'].strip()
    name_u = name.upper()
    grp_u = grp.upper()
    alias_u = curr_alias.upper()

    picked_article_no = None
    status = "UNTOUCHED (General / Local Item - Not in Master Pricelist)"

    # 1. HAFELE MATCH
    if 'HAFELE' in grp_u or 'HF ARCH' in grp_u or name_u.startswith('HF '):
        if alias_u in hafele_index:
            picked_article_no = hafele_index[alias_u]
            status = "MATCHED (Hafele Article No via Alias)"
        elif alias_u.replace('.', '') in hafele_index:
            picked_article_no = hafele_index[alias_u.replace('.', '')]
            status = "MATCHED (Hafele Article No via Normalized Alias)"
        else:
            m = re.search(r'(\d{3}\.\d{2}\.\d{3})', name)
            if m and m.group(1).upper() in hafele_index:
                picked_article_no = hafele_index[m.group(1).upper()]
                status = "MATCHED (Hafele Article No via Name)"
            else:
                m8 = re.search(r'(\d{8})', name)
                if m8 and m8.group(1).upper() in hafele_index:
                    picked_article_no = hafele_index[m8.group(1).upper()]
                    status = "MATCHED (Hafele Article No via Name)"

    # 2. BLUM MATCH
    elif 'BLUM' in grp_u or name_u.startswith('BL '):
        if alias_u in blum_index:
            picked_article_no = blum_index[alias_u]
            status = "MATCHED (Blum Article No via Alias)"
        else:
            m = re.search(r'(\d{7,8})', name)
            if m and m.group(1).upper() in blum_index:
                picked_article_no = blum_index[m.group(1).upper()]
                status = "MATCHED (Blum Article No via Name)"

    # 3. REHAU MATCH
    elif 'REHAU' in grp_u or 'REHAU' in name_u:
        if alias_u in rehau_index:
            picked_article_no = rehau_index[alias_u]
            status = "MATCHED (Rehau Article No via Alias)"
        elif 'ROLLER SHUTTER' in name_u:
            for it in brand_skus_by_brand.get('REHAU', []):
                if 'ROLLER' in it['desc'].upper():
                    picked_article_no = it['sku']
                    status = "MATCHED (Rehau Roller Shutter from Master)"
                    break
        elif 'POLYMASTER' in name_u:
            for it in brand_skus_by_brand.get('REHAU', []):
                if 'POLYMASTER' in it['desc'].upper():
                    picked_article_no = it['sku']
                    status = "MATCHED (Rehau Polymaster from Master)"
                    break
        elif 'WUDTITE' in name_u:
            for it in brand_skus_by_brand.get('REHAU', []):
                if 'WUDTITE' in it['desc'].upper():
                    picked_article_no = it['sku']
                    status = "MATCHED (Rehau Wudtite from Master)"
                    break

    # 4. ACTION TESA / BOARDS MATCH
    if not picked_article_no:
        thk = normalize_thk(name)

        # Action Tesa Boilo
        if 'BOILO' in name_u:
            if 'BSL' in name_u: cand = f"SM-TESA-BOILO-PL-BSL-{thk or '18MM'}"
            elif 'OSL' in name_u: cand = f"SM-TESA-BOILO-PL-OSL-{thk or '18MM'}"
            else: cand = f"SM-TESA-BOILO-{thk or '18MM'}"
            if cand in valid_master_skus:
                picked_article_no = cand
                status = f"MATCHED (Action Tesa Boilo {thk})"

        # Action Tesa HDHMR
        elif ('HDHMR' in name_u and 'ACTION' in name_u) or (grp_u == 'HDHMR GR' and 'GREEN' not in name_u):
            if 'BSL' in name_u: cand = f"SM-TESA-HDHMR-PL-BSL-{thk or '12MM'}"
            elif 'OSL' in name_u: cand = f"SM-TESA-HDHMR-PL-OSL-{thk or '12MM'}"
            else: cand = f"SM-TESA-HDHMR-{thk or '12MM'}"
            if cand in valid_master_skus:
                picked_article_no = cand
                status = f"MATCHED (Action Tesa HDHMR {thk})"

        # Greenpanel BoilBLACK
        elif 'BOILBLACK' in name_u:
            cand = f"SM-GPN-BOILBLACK-{thk or '12MM'}"
            if cand in valid_master_skus:
                picked_article_no = cand
                status = f"MATCHED (Greenpanel BoilBLACK {thk})"

        # Greenpanel FRMDF / Doors / MDF
        elif 'GREENPANEL' in name_u or ('GREEN' in name_u and any(k in grp_u for k in ['MDF', 'HDWR', 'HDHMR'])):
            if 'FRMDF' in name_u or 'FIRE' in name_u:
                cand = f"SM-GPN-FRMDF-{thk or '12MM'}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenpanel FRMDF {thk})"
            elif 'DOOR' in name_u:
                cand = f"SM-GPN-DOOR-HDWR-{thk or '30MM'}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenpanel HDWR Door {thk})"
            elif 'EXT' in name_u or 'EXTERIOR' in grp_u:
                cand = f"SM-GPN-MDF-EXT-{thk or '11MM'}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenpanel MDF Exterior {thk})"
            elif 'INT' in name_u or 'INTERIOR' in grp_u:
                cand = f"SM-GPN-MDF-INT-{thk or '11MM'}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenpanel MDF Interior {thk})"

        # Greenply Plywood
        elif grp_u == 'GREENPLY' or 'GREENPLY' in name_u or ('GP ' in name_u and 'PLY' in name_u):
            if 'ECO' in name_u:
                cand = f"SM-GPL-ECO-BWP-{thk}" if ('BWP' in name_u or '710' in name_u) else f"SM-GPL-ECO-MR-{thk}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenply Ecotec {thk})"
            elif 'ABS' in name_u or 'ABSOLUTE' in name_u:
                cand = f"SM-GPL-ABS-BWP-{thk}" if ('BWP' in name_u or '710' in name_u) else f"SM-GPL-ABS-MR-{thk}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenply Absolute {thk})"
            elif 'GOLD' in name_u:
                cand = f"SM-GPL-GOLD-MR-{thk}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenply Green Gold {thk})"
            elif 'PLATINUM' in name_u:
                cand = f"SM-GPL-PLAT-BWP-{thk}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Greenply Platinum {thk})"

        # Century SPB HDMR
        elif 'CENTURY' in grp_u or 'CENTURY' in name_u or 'CTY' in name_u:
            if thk:
                cand = f"SM-CEN-HDMR-{thk}-8X4"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Century SPB HDMR {thk})"

        # Wigwam Plywood
        elif grp_u == 'WIGWAM' or 'WIGWAM' in name_u or 'WIG ' in name_u:
            if thk:
                cand = f"SM-WIG-CLUB-PLUS-BWP-{thk}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Wigwam Club Plus BWP {thk})"
                else:
                    cand_gold = f"SM-WIG-GOLD-PLUS-BWP-{thk}"
                    if cand_gold in valid_master_skus:
                        picked_article_no = cand_gold
                        status = f"MATCHED (Wigwam Gold Plus BWP {thk})"

        # Vrinda Plywood
        elif grp_u == 'VRINDA' or 'VRINDA' in name_u or 'VP ' in name_u:
            if thk:
                cand = f"SM-VRN-BWP-{thk}-8X4" if ('BWP' in name_u or '710' in name_u) else f"SM-VRN-BWR-{thk}-8X4"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Vrinda Plywood {thk})"

        # Relwood UPB / PVC Board
        elif 'RELWOOD' in grp_u or 'RELWOOD' in name_u or 'UPB' in name_u:
            if thk:
                cand = f"SM-REL-UPB-65-{thk}"
                if cand in valid_master_skus:
                    picked_article_no = cand
                    status = f"MATCHED (Relwood UPB {thk})"

    if picked_article_no:
        assert picked_article_no in valid_master_skus, f"Integrity error: {picked_article_no} not in Master Pricelist!"
        assert picked_article_no.startswith("SM-"), f"Integrity error: {picked_article_no} does not start with SM-!"
        matched_count += 1

    results.append({
        'name': name,
        'curr_alias': curr_alias,
        'new_alias': picked_article_no if picked_article_no else '',
        'status': status,
        'group': grp
    })

print(f"\nProcessing Summary:")
print(f"Total BUSY Items: {len(results)}")
print(f"Total Matched to Master Pricelist Article Numbers: {matched_count}")
print(f"Total Untouched (Local / General): {len(results) - matched_count}")

# -------------------------------------------------------------
# STEP 3: Write BUSY_ALIAS_4_COLUMN_REVIEW.xlsx (All 2,775 items)
# -------------------------------------------------------------
print("\nStep 3: Creating BUSY_ALIAS_4_COLUMN_REVIEW.xlsx...")
wb_all = openpyxl.Workbook()
ws_all_out = wb_all.active
ws_all_out.title = "BUSY_ALIAS_UPDATE_REVIEW"

headers = [
    "Item Name (in BUSY)",
    "Current Alias (in BUSY)",
    "New Recommended Alias (from Master Pricelist)",
    "Review Status & Match Notes",
    "BUSY Group"
]
ws_all_out.append(headers)

header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
header_font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")
data_font = Font(name="Segoe UI", size=10)
thin_side = Side(style='thin', color='D9D9D9')
border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

fill_matched = PatternFill(start_color="E2EFDA", end_color="E2EFDA", fill_type="solid")
fill_untouched = PatternFill(start_color="F2F2F2", end_color="F2F2F2", fill_type="solid")

for col_idx in range(1, len(headers) + 1):
    cell = ws_all_out.cell(1, col_idx)
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

for r_idx, r_data in enumerate(results, start=2):
    ws_all_out.cell(r_idx, 1, r_data['name'])
    ws_all_out.cell(r_idx, 2, r_data['curr_alias'])
    ws_all_out.cell(r_idx, 3, r_data['new_alias'])
    ws_all_out.cell(r_idx, 4, r_data['status'])
    ws_all_out.cell(r_idx, 5, r_data['group'])

    is_m = bool(r_data['new_alias'])
    for c_idx in range(1, len(headers) + 1):
        c = ws_all_out.cell(r_idx, c_idx)
        c.font = data_font
        c.border = border
        if is_m:
            c.fill = fill_matched
        else:
            c.fill = fill_untouched

ws_all_out.views.sheetView[0].showGridLines = True
ws_all_out.freeze_panes = "A2"

for col in ws_all_out.columns:
    max_len = max(len(str(cell.value or '')) for cell in col)
    col_letter = get_column_letter(col[0].column)
    ws_all_out.column_dimensions[col_letter].width = min(max(max_len + 3, 14), 50)

out_all_path = r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_4_COLUMN_REVIEW.xlsx'
wb_all.save(out_all_path)
print(f"Saved full review workbook: {out_all_path}")

# -------------------------------------------------------------
# STEP 4: Write BUSY_ALIAS_MATCHED_ONLY.xlsx (Only matched brand items)
# -------------------------------------------------------------
print("\nStep 4: Creating BUSY_ALIAS_MATCHED_ONLY.xlsx...")
wb_matched = openpyxl.Workbook()
ws_matched_out = wb_matched.active
ws_matched_out.title = "ITEMS_TO_UPDATE_IN_BUSY"

ws_matched_out.append(headers)

for col_idx in range(1, len(headers) + 1):
    cell = ws_matched_out.cell(1, col_idx)
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

matched_rows_count = 0
for r_data in results:
    if r_data['new_alias']:
        matched_rows_count += 1
        r_idx = matched_rows_count + 1
        ws_matched_out.cell(r_idx, 1, r_data['name'])
        ws_matched_out.cell(r_idx, 2, r_data['curr_alias'])
        ws_matched_out.cell(r_idx, 3, r_data['new_alias'])
        ws_matched_out.cell(r_idx, 4, r_data['status'])
        ws_matched_out.cell(r_idx, 5, r_data['group'])

        for c_idx in range(1, len(headers) + 1):
            c = ws_matched_out.cell(r_idx, c_idx)
            c.font = data_font
            c.border = border
            c.fill = fill_matched

ws_matched_out.views.sheetView[0].showGridLines = True
ws_matched_out.freeze_panes = "A2"

for col in ws_matched_out.columns:
    max_len = max(len(str(cell.value or '')) for cell in col)
    col_letter = get_column_letter(col[0].column)
    ws_matched_out.column_dimensions[col_letter].width = min(max(max_len + 3, 14), 50)

out_matched_path = r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_MATCHED_ONLY.xlsx'
wb_matched.save(out_matched_path)
print(f"Saved matched-only workbook ({matched_rows_count} items): {out_matched_path}")
print("\nAll tasks completed successfully!")
