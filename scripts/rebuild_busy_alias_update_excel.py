import json
import os
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

JSON_PATH = r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json'
OUT_PATH = r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_UPDATE.xlsx'

print(f"Loading Busy items from {JSON_PATH}...")
with open(JSON_PATH, 'r', encoding='utf-8-sig') as f:
    items = json.load(f)

print(f"Total items loaded: {len(items)}")

# Sort items by GroupName then Name
items.sort(key=lambda x: (x.get('GroupName', '').upper(), x.get('Name', '').upper()))

wb = openpyxl.Workbook()
ws = wb.active
ws.title = "BUSY_ALIAS_UPDATE"

# Enable grid lines
ws.views.sheetView[0].showGridLines = True

# Headers
headers = [
    "Product Name",
    "Old / Current Alias",
    "New Alias",
    "BUSY Group"
]
ws.append(headers)

# Styling Definitions
header_fill = PatternFill(start_color="1B3B5F", end_color="1B3B5F", fill_type="solid")
header_font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")

data_font = Font(name="Segoe UI", size=10)
alias_font = Font(name="Consolas", size=10)
input_font = Font(name="Consolas", size=10, bold=True, color="0F294A")

thin_border_side = Side(style='thin', color='D9D9D9')
cell_border = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thin_border_side)

# Soft highlight for the manual input column (New Alias)
input_fill = PatternFill(start_color="FFFDF0", end_color="FFFDF0", fill_type="solid")
group_fill = PatternFill(start_color="F8F9FA", end_color="F8F9FA", fill_type="solid")

# Apply Header Styles
for col_idx in range(1, len(headers) + 1):
    cell = ws.cell(1, col_idx)
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell.border = cell_border
ws.row_dimensions[1].height = 28

# Populate Data Rows
for r_idx, it in enumerate(items, start=2):
    name = (it.get('Name') or '').strip()
    curr_alias = (it.get('Alias') or '').strip()
    group_name = (it.get('GroupName') or '').strip()

    # Col A: Product Name
    c1 = ws.cell(r_idx, 1, name)
    c1.font = data_font
    c1.alignment = Alignment(horizontal="left", vertical="center")
    c1.border = cell_border

    # Col B: Old / Current Alias
    c2 = ws.cell(r_idx, 2, curr_alias if curr_alias else "")
    c2.font = alias_font if curr_alias else data_font
    c2.alignment = Alignment(horizontal="center", vertical="center")
    c2.border = cell_border

    # Col C: New Alias (Empty for user manual entry)
    c3 = ws.cell(r_idx, 3, "")
    c3.font = input_font
    c3.alignment = Alignment(horizontal="center", vertical="center")
    c3.fill = input_fill
    c3.border = cell_border

    # Col D: BUSY Group
    c4 = ws.cell(r_idx, 4, group_name)
    c4.font = data_font
    c4.alignment = Alignment(horizontal="center", vertical="center")
    c4.fill = group_fill
    c4.border = cell_border

    ws.row_dimensions[r_idx].height = 20

# Freeze Header Row
ws.freeze_panes = "A2"

# Enable AutoFilter across all rows
ws.auto_filter.ref = f"A1:D{len(items) + 1}"

# Set Column Widths
ws.column_dimensions['A'].width = 48  # Product Name
ws.column_dimensions['B'].width = 24  # Old / Current Alias
ws.column_dimensions['C'].width = 30  # New Alias
ws.column_dimensions['D'].width = 26  # BUSY Group

# Save to Desktop
wb.save(OUT_PATH)
print(f"Successfully created and saved {OUT_PATH} with {len(items)} products!")

# Also save a backup copy in workspace scripts
SCRIPTS_BACKUP = r"d:\App Development\SM_order_management\scripts\BUSY_ALIAS_UPDATE.xlsx"
wb.save(SCRIPTS_BACKUP)
print(f"Saved backup copy to {SCRIPTS_BACKUP}")
