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
sku_to_item = {}
for r in range(2, ws_m.max_row + 1):
    sku = str(ws_m.cell(r, 1).value or '').strip()
    desc = str(ws_m.cell(r, 2).value or '').strip()
    brand = str(ws_m.cell(r, 3).value or '').strip()
    cat = str(ws_m.cell(r, 4).value or '').strip()
    thk = str(ws_m.cell(r, 5).value or '').strip()
    if sku:
        it_obj = {'sku': sku, 'desc': desc, 'brand': brand, 'cat': cat, 'thk': thk}
        master_items.append(it_obj)
        sku_to_item[sku.upper()] = it_obj

print(f"Loaded {len(master_items)} Master items.")

# Helper to normalize thickness
def extract_thk(s):
    # Match patterns like 16.75MM, 16_75, 5.5MM, 18MM, 11MM, 06MM, 6MM
    m = re.search(r'(\d+(?:\.\d+)?)\s*(?:mm|m)?', s.lower())
    if m:
        val = float(m.group(1))
        # format back cleanly
        if val == int(val):
            return f"{int(val):02d}MM" if val < 10 else f"{int(val)}MM"
        else:
            return f"{val}MM"
    return None

results = []

for b_item in busy_items:
    name = b_item['Name'].strip()
    curr_alias = b_item['Alias'].strip()
    grp = b_item['GroupName'].strip()
    name_upper = name.upper()
    grp_upper = grp.upper()

    new_alias = curr_alias
    status = "UNTOUCHED (General / Local Item)"
    matched = False

    # 1. HAFELE Check
    if 'HAFELE' in grp_upper or 'HF ARCH' in grp_upper or name_upper.startswith('HF '):
        # If already has Hafele article number format (e.g. 941.10.921 or 372.38.151)
        if re.match(r'^\d{3}\.\d{2}\.\d{3}$', curr_alias):
            new_alias = curr_alias
            status = "VERIFIED (Existing Hafele Article No)"
            matched = True
        elif curr_alias.isdigit() and len(curr_alias) >= 6:
            new_alias = curr_alias
            status = "VERIFIED (Existing Hafele Article No)"
            matched = True
        else:
            # Check if article number is inside the name
            m_art = re.search(r'(\d{3}\.\d{2}\.\d{3})', name)
            if m_art:
                new_alias = m_art.group(1)
                status = "UPDATED (Extracted Hafele Article No)"
                matched = True
            else:
                new_alias = curr_alias
                status = "KEPT (Hafele Item - Needs Manual Review)"

    # 2. BLUM Check
    elif 'BLUM' in grp_upper or name_upper.startswith('BL '):
        if re.match(r'^\d{6,8}$', curr_alias):
            new_alias = curr_alias
            status = "VERIFIED (Existing Blum Article No)"
            matched = True
        else:
            m_art = re.search(r'(\d{7})', name)
            if m_art:
                new_alias = m_art.group(1)
                status = "UPDATED (Extracted Blum Article No)"
                matched = True
            else:
                new_alias = curr_alias
                status = "KEPT (Blum Item - Needs Manual Review)"

    # 3. ACTION TESA BOARDS
    elif any(k in name_upper for k in ['BOILO', 'HDHMR', 'MOISTRO']) or ('ACTION' in name_upper and any(k in grp_upper for k in ['MDF', 'PARTICLE', 'HDHMR'])):
        # Determine thickness
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper) or re.search(r'^(\d+(?:\.\d+)?)\s+', name_upper)
        thk_str = None
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{thk_val:g}MM" if thk_val != int(thk_val) else f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"
            if thk_val == 5.5: thk_str = "5.5MM"
            if thk_val == 16.75: thk_str = "16.75MM"

        if 'BOILO' in name_upper:
            if 'BSL' in name_upper:
                candidate = f"SM-TESA-BOILO-PL-BSL-{thk_str or '18MM'}"
            elif 'OSL' in name_upper:
                candidate = f"SM-TESA-BOILO-PL-OSL-{thk_str or '18MM'}"
            else:
                candidate = f"SM-TESA-BOILO-{thk_str or '18MM'}"
            
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Action Tesa Boilo {thk_str or '18mm'})"
                matched = True

        elif 'HDHMR' in name_upper:
            if 'BSL' in name_upper:
                candidate = f"SM-TESA-HDHMR-PL-BSL-{thk_str or '12MM'}"
            elif 'OSL' in name_upper:
                candidate = f"SM-TESA-HDHMR-PL-OSL-{thk_str or '12MM'}"
            else:
                candidate = f"SM-TESA-HDHMR-{thk_str or '12MM'}"
            
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Action Tesa HDHMR {thk_str})"
                matched = True

        elif 'MOISTRO' in name_upper:
            candidate = f"SM-TESA-DOOR-MOISTRO-BSL-{thk_str or '30MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Action Tesa Moistro Door {thk_str})"
                matched = True

        elif 'PARTICLE' in grp_upper or 'PARTICLE' in name_upper:
            if 'BSL' in name_upper:
                candidate = f"SM-TESA-PB-PL-BSL-{thk_str or '18MM'}"
            elif 'OSL' in name_upper:
                candidate = f"SM-TESA-PB-PL-OSL-{thk_str or '18MM'}"
            else:
                candidate = f"SM-TESA-PB-EXT-{thk_str or '18MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Action Tesa Particle Board {thk_str})"
                matched = True

        elif 'MDF' in grp_upper or 'MDF' in name_upper:
            is_ext = 'EXT' in name_upper or 'EXT' in grp_upper
            grade = 'EXT' if is_ext else 'INT'
            if 'BSL' in name_upper:
                candidate = f"SM-TESA-PLMDF-{grade}-BSL-{thk_str or '18MM'}"
            elif 'OSL' in name_upper:
                candidate = f"SM-TESA-PLMDF-{grade}-OSL-{thk_str or '18MM'}"
            else:
                candidate = f"SM-TESA-MDF-{grade}-{thk_str or '18MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Action Tesa MDF {grade} {thk_str})"
                matched = True

    # 4. GREENPANEL BOARDS
    elif '(GREEN)' in name_upper or 'GREEN B GR' in name_upper or 'GREENPANEL' in name_upper:
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper) or re.search(r'^(\d+(?:\.\d+)?)\s+', name_upper)
        thk_str = None
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{thk_val:g}MM" if thk_val != int(thk_val) else f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"
            if thk_val == 5.5: thk_str = "5.5MM"
            if thk_val == 16.75: thk_str = "16.75MM"

        if 'BOILBLACK' in name_upper:
            candidate = f"SM-GPN-BOILBLACK-{thk_str or '18MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenpanel BoilBLACK {thk_str})"
                matched = True
        elif 'HDWR' in name_upper:
            candidate = f"SM-GPN-HDWR-{thk_str or '18MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenpanel HDWR {thk_str})"
                matched = True
        elif 'MDF' in name_upper or 'MDF' in grp_upper:
            is_ext = 'EXT' in name_upper or 'EXT' in grp_upper
            grade = 'EXT' if is_ext else 'INT'
            if 'BSL' in name_upper:
                candidate = f"SM-GPN-PLMDF-{grade}-BSL-{thk_str or '18MM'}"
            elif 'OSL' in name_upper:
                candidate = f"SM-GPN-PLMDF-{grade}-OSL-{thk_str or '18MM'}"
            else:
                candidate = f"SM-GPN-MDF-{grade}-{thk_str or '18MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenpanel MDF {grade} {thk_str})"
                matched = True

    # 5. GREENPLY
    elif 'GREENPLY' in grp_upper or '(GREEN PLY)' in name_upper or 'GREENPLY' in name_upper:
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper)
        thk_str = None
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"

        if 'ECO 710' in name_upper or '710 BWP' in name_upper:
            candidate = f"SM-GPL-ECO-710-{thk_str or '19MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenply Ecotec 710 BWP {thk_str})"
                matched = True
        elif 'ECO MR' in name_upper:
            candidate = f"SM-GPL-ECO-MR-{thk_str or '19MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenply Ecotec MR {thk_str})"
                matched = True
        elif 'PLATINUM' in name_upper:
            candidate = f"SM-GPL-PLAT-BWP-{thk_str or '19MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenply Platinum {thk_str})"
                matched = True
        elif 'GOLD' in name_upper:
            candidate = f"SM-GPL-GOLD-BWP-{thk_str or '19MM'}"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Greenply Green Gold 2.0 {thk_str})"
                matched = True

    # 6. CENTURY
    elif 'CENTURY' in grp_upper or 'CENTURY' in name_upper or 'SPB HDMR' in name_upper:
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper)
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{thk_val}MM" if thk_val != int(thk_val) else f"{int(thk_val)}MM"
            candidate = f"SM-CEN-HDMR-{thk_str}-8X4"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Century SPB HDMR {thk_str})"
                matched = True

    # 7. WIGWAM
    elif 'WIGWAM' in grp_upper or 'WIG ' in name_upper or 'WIGWAM' in name_upper:
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper)
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"
            if 'CLUB' in name_upper:
                candidate = f"SM-WIG-CLUB-PLUS-BWP-{thk_str}"
            elif 'GOLD' in name_upper:
                candidate = f"SM-WIG-GOLD-PLUS-BWP-{thk_str}"
            elif 'PRIME' in name_upper or 'COMM' in name_upper or 'MR' in name_upper:
                candidate = f"SM-WIG-MR-COMMERCIAL-{thk_str}"
            elif 'VALU' in name_upper:
                candidate = f"SM-WIG-VALU-PLUS-BWR-{thk_str}"
            elif 'WI-PRO' in name_upper or 'WIPRO' in name_upper:
                candidate = f"SM-WIG-WI-PRO-BWP-{thk_str}"
            else:
                candidate = f"SM-WIG-CLUB-PLUS-BWP-{thk_str}"
            
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Wigwam {thk_str})"
                matched = True

    # 8. VERITAS / VRINDA
    elif 'VERITAS' in grp_upper or 'VRINDA' in grp_upper or 'VP UR' in name_upper or 'VRN' in name_upper:
        thk_match = re.search(r'(\d+(?:\.\d+)?)\s*MM', name_upper)
        if thk_match:
            thk_val = float(thk_match.group(1))
            thk_str = f"{int(thk_val):02d}MM" if thk_val < 10 else f"{int(thk_val)}MM"
            if 'BWR' in name_upper:
                candidate = f"SM-VRN-BWR-{thk_str}-8X4"
            elif 'BWP' in name_upper:
                candidate = f"SM-VRN-BWP-{thk_str}-8X4"
            else:
                candidate = f"SM-VRN-BWR-{thk_str}-8X4"
            if candidate.upper() in sku_to_item:
                new_alias = candidate
                status = f"MATCHED (Vrinda Plywood {thk_str})"
                matched = True

    # 9. REHAU
    elif 'REHAU' in grp_upper or 'REHAU' in name_upper or 'RAUBOND' in name_upper:
        if 'ROLLER' in name_upper or 'SHUTTER' in name_upper or 'EASYLINE' in name_upper:
            new_alias = "SM-RHU-17218741001"
            status = "MATCHED (Rehau Roller Shutter Easyline)"
            matched = True
        elif 'POLYMASTER' in name_upper:
            if '1KG' in name_upper: new_alias = "SM-RHU-POLY-1KG"
            elif '500' in name_upper: new_alias = "SM-RHU-POLY-500G"
            elif '5KG' in name_upper: new_alias = "SM-RHU-POLY-5KG"
            status = "MATCHED (Rehau Raubond Polymaster)"
            matched = True
        elif 'WUDTITE' in name_upper:
            if '50KG' in name_upper: new_alias = "SM-RHU-WUD-ACT-50KG"
            elif '20KG' in name_upper: new_alias = "SM-RHU-WUD-ACT-20KG"
            status = "MATCHED (Rehau Raubond Wudtite)"
            matched = True

    # 10. RELWOOD & PVC
    elif 'RELWOOD' in grp_upper or 'WPC' in grp_upper or 'PVC' in name_upper:
        if 'PVC' in name_upper:
            if '600' in name_upper: new_alias = "SM-PVC-3LAM-600D-8X4"
            elif '700' in name_upper: new_alias = "SM-PVC-3LAM-700D-8X4"
            elif '450' in name_upper: new_alias = "SM-PVC-450D-8X4"
            elif '550' in name_upper: new_alias = "SM-PVC-550D-8X4"
            else: new_alias = "SM-PVC-450D-8X4"
            status = "MATCHED (PVC Board)"
            matched = True

    results.append({
        'name': name,
        'current_alias': curr_alias,
        'new_alias': new_alias,
        'status': status,
        'group': grp,
        'matched': matched
    })

print(f"\nProcessing complete!")
matched_cnt = sum(1 for r in results if r['matched'])
print(f"Matched & Verified circular items: {matched_cnt}")
print(f"Untouched / Local items: {len(results) - matched_cnt}")

# -------------------------------------------------------------------------
# BUILD EXCEL WORKBOOK
# -------------------------------------------------------------------------
print("\nCreating Excel workbook...")
wb_out = openpyxl.Workbook()
ws_out = wb_out.active
ws_out.title = "BUSY_ALIAS_UPDATE_REVIEW"

ws_out.views.sheetView[0].showGridLines = True
ws_out.freeze_panes = 'C2'
ws_out.row_dimensions[1].height = 28

HEADERS = [
    "Item Name (in BUSY)",
    "Current Alias (in BUSY)",
    "New Recommended Alias",
    "Review Status & Match Notes",
    "BUSY Group"
]

font_hdr = Font(name='Segoe UI', size=11, bold=True, color='FFFFFF')
fill_hdr = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid') # Navy
thin_side = Side(border_style='thin', color='D9D9D9')
border_cell = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

for col_idx, h in enumerate(HEADERS, start=1):
    c = ws_out.cell(1, col_idx, h)
    c.font = font_hdr
    c.fill = fill_hdr
    c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    c.border = border_cell

# Status fills
fill_matched = PatternFill(start_color='E2EFDA', end_color='E2EFDA', fill_type='solid') # Soft Green
fill_verified = PatternFill(start_color='DDEBF7', end_color='DDEBF7', fill_type='solid') # Soft Blue
fill_untouched = PatternFill(start_color='F2F2F2', end_color='F2F2F2', fill_type='solid') # Soft Gray
fill_review = PatternFill(start_color='FFF2CC', end_color='FFF2CC', fill_type='solid') # Soft Yellow

font_regular = Font(name='Segoe UI', size=10)
font_bold_alias = Font(name='Segoe UI', size=10, bold=True, color='1F4E79')

for r_idx, r_data in enumerate(results, start=2):
    ws_out.row_dimensions[r_idx].height = 20

    c1 = ws_out.cell(r_idx, 1, r_data['name'])
    c2 = ws_out.cell(r_idx, 2, r_data['current_alias'])
    c3 = ws_out.cell(r_idx, 3, r_data['new_alias'])
    c4 = ws_out.cell(r_idx, 4, r_data['status'])
    c5 = ws_out.cell(r_idx, 5, r_data['group'])

    c1.font = font_regular
    c2.font = font_regular
    c3.font = font_bold_alias if r_data['matched'] else font_regular
    c4.font = font_regular
    c5.font = font_regular

    for cell in [c1, c2, c3, c4, c5]:
        cell.border = border_cell

    c1.alignment = Alignment(horizontal='left', vertical='center')
    c2.alignment = Alignment(horizontal='center', vertical='center')
    c3.alignment = Alignment(horizontal='center', vertical='center')
    c4.alignment = Alignment(horizontal='left', vertical='center')
    c5.alignment = Alignment(horizontal='center', vertical='center')

    # Color status
    if "MATCHED" in r_data['status']:
        c4.fill = fill_matched
        c3.fill = fill_matched
    elif "VERIFIED" in r_data['status']:
        c4.fill = fill_verified
    elif "NEEDS MANUAL" in r_data['status']:
        c4.fill = fill_review
    else:
        c4.fill = fill_untouched

# Column widths
ws_out.column_dimensions['A'].width = 45 # Item Name
ws_out.column_dimensions['B'].width = 24 # Current Alias
ws_out.column_dimensions['C'].width = 32 # New Recommended Alias
ws_out.column_dimensions['D'].width = 38 # Review Status
ws_out.column_dimensions['E'].width = 25 # Group

OUT_PATH = r"C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_4_COLUMN_REVIEW.xlsx"
wb_out.save(OUT_PATH)
print(f"Successfully saved 4-Column Review Workbook to: {OUT_PATH}")
