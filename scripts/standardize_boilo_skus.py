import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

WB_PATH = r"C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx"
TEMP_PATH = r"C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\temp_standardize_skus.xlsx"

print("Loading workbook...")
wb = openpyxl.load_workbook(WB_PATH)

# Standardize ACTION_TESA
ws_tesa = wb['ACTION_TESA']
replaced_count = 0
for r in range(2, ws_tesa.max_row + 1):
    sku = str(ws_tesa.cell(r, 1).value or '')
    if '_' in sku:
        new_sku = sku.replace('16_75', '16.75').replace('5_5', '5.5')
        print(f"Updating ACTION_TESA row {r}: {sku} -> {new_sku}")
        ws_tesa.cell(r, 1, new_sku)
        replaced_count += 1

print(f"Standardized {replaced_count} SKUs in ACTION_TESA.")

# Rebuild MASTER_ALL from brand sheets
print("Rebuilding MASTER_ALL...")
ws_master = wb['MASTER_ALL']
ws_master.delete_rows(2, ws_master.max_row)

HEADER = [
    'Article Number / SKU', 'Product Description', 'Brand', 'Category',
    'Thickness', 'Dimensions', 'Sqft', 'Rate / Sqft (₹)', 'Rate / Unit (₹)',
    'UoM', 'MOQ', 'TD %', 'CD %', 'GST %', 'Revision Date', 'Status', 'Source'
]

font_header = Font(name='Segoe UI', size=11, bold=True, color='FFFFFF')
fill_master_header = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid')
thin_side = Side(border_style='thin', color='D9D9D9')
border_data = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
align_left = Alignment(horizontal='left', vertical='center')
align_right = Alignment(horizontal='right', vertical='center')
align_center = Alignment(horizontal='center', vertical='center')

brand_tabs = [
    'GREENPANEL', 'ACTION_TESA', 'RELWOOD', 'MERINO', 'CENTURY',
    'REHAU', 'BLUM', 'GREENPLY', 'VRINDA', 'WIGWAM', 'HAFELE'
]

master_row_count = 0
for btab in brand_tabs:
    ws_b = wb[btab]
    for r in range(2, ws_b.max_row + 1):
        vals = [ws_b.cell(r, c).value for c in range(1, 18)]
        ws_master.append(vals)
        master_row_count += 1

print(f"MASTER_ALL total rows: {master_row_count}")

# Format MASTER_ALL
ws_master.views.sheetView[0].showGridLines = True
ws_master.freeze_panes = 'C2'
ws_master.row_dimensions[1].height = 28

for col_idx, col_name in enumerate(HEADER, start=1):
    cell = ws_master.cell(1, col_idx, col_name)
    cell.font = font_header
    cell.fill = fill_master_header
    cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    cell.border = border_data

for row_idx in range(2, ws_master.max_row + 1):
    ws_master.row_dimensions[row_idx].height = 20
    status = ws_master.cell(row_idx, 16).value
    is_legacy = (status == 'LEGACY')
    row_font = Font(name='Segoe UI', size=10, italic=is_legacy, color='7F7F7F' if is_legacy else '000000')

    for col_idx in range(1, 18):
        cell = ws_master.cell(row_idx, col_idx)
        cell.font = row_font
        cell.border = border_data
        
        if col_idx in [1, 2, 4, 17]:
            cell.alignment = align_left
        elif col_idx in [3, 5, 6, 10, 15, 16]:
            cell.alignment = align_center
        elif col_idx in [7, 11]:
            cell.alignment = align_right
            if cell.value is not None: cell.number_format = '#,##0'
        elif col_idx in [8, 9]:
            cell.alignment = align_right
            if cell.value is not None: cell.number_format = '₹#,##0.00'
        elif col_idx in [12, 13, 14]:
            cell.alignment = align_right
            if cell.value is not None: cell.number_format = '0.0%'

for col_idx in range(1, 18):
    col_letter = get_column_letter(col_idx)
    max_len = max(len(str(ws_master.cell(r, col_idx).value or '')) for r in range(1, min(ws_master.max_row + 1, 50)))
    ws_master.column_dimensions[col_letter].width = max(max_len + 3, 12)

# Ensure MASTER_ALL is protected and brands are unprotected
ws_master.protection.sheet = True
ws_master.protection.enable()

for btab in brand_tabs:
    wb[btab].protection.sheet = False
    wb[btab].protection.disable()

print("Saving temp workbook...")
wb.save(TEMP_PATH)
print("Saved temp workbook successfully!")
