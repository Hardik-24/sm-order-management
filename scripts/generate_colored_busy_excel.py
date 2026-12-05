import json
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# 1. Load Busy Items Dump
JSON_PATH = r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json'
OUT_PATH = r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_UPDATE.xlsx'
SCRIPTS_BACKUP = r'd:\App Development\SM_order_management\scripts\BUSY_ALIAS_UPDATE.xlsx'

with open(JSON_PATH, 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

# 2. Load the OMS DB Products
import subprocess
node_script = """
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function getProducts() {
  const prods = await prisma.product.findMany({ select: { sku: true, name: true } });
  console.log(JSON.stringify(prods));
  await prisma.$disconnect();
}
getProducts();
"""
res = subprocess.run(['node', '-e', node_script], capture_output=True, text=True, cwd=r'd:\App Development\SM_order_management')
db_products = json.loads(res.stdout)

db_skus = set(p['sku'].strip().upper() for p in db_products if p.get('sku'))
db_names = set(p['name'].strip().upper() for p in db_products if p.get('name'))

print(f"Loaded {len(busy_items)} Busy items.")
print(f"Loaded {len(db_products)} OMS products ({len(db_skus)} SKUs, {len(db_names)} Names).")

# Match items
synced_count = 0
for it in busy_items:
    name_up = (it.get('Name') or '').strip().upper()
    alias_up = (it.get('Alias') or '').strip().upper()
    
    if name_up in db_names or (alias_up and alias_up in db_skus) or name_up in db_skus:
        it['is_in_oms'] = True
        synced_count += 1
    else:
        it['is_in_oms'] = False

print(f"Matched {synced_count} items as currently synced in OMS.")
print(f"Remaining {len(busy_items) - synced_count} items are Against Order / Not yet in OMS.")

# Sort items by GroupName then Name
busy_items.sort(key=lambda x: (x.get('GroupName', '').upper(), x.get('Name', '').upper()))

# Build Workbook
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "BUSY_ALIAS_UPDATE"
ws.views.sheetView[0].showGridLines = True

headers = [
    "Product Name",
    "Old / Current Alias",
    "New Alias",
    "BUSY Group",
    "OMS Sync Status"
]
ws.append(headers)

# Styles
header_fill = PatternFill(start_color="1B3B5F", end_color="1B3B5F", fill_type="solid")
header_font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")

data_font = Font(name="Segoe UI", size=10)
alias_font = Font(name="Consolas", size=10)
input_font = Font(name="Consolas", size=10, bold=True, color="0F294A")
status_synced_font = Font(name="Segoe UI", size=10, bold=True, color="0E6251")
status_other_font = Font(name="Segoe UI", size=10, color="7F8C8D")

thin_border_side = Side(style='thin', color='D9D9D9')
cell_border = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thin_border_side)

# Colors:
# 1. Soft Emerald/Mint for Synced OMS Items
fill_synced_row = PatternFill(start_color="E8F8F5", end_color="E8F8F5", fill_type="solid")
fill_synced_input = PatternFill(start_color="FEFDE8", end_color="FEFDE8", fill_type="solid") # soft light yellow input box

# 2. Clean White/Neutral for Against Order / Not in OMS
fill_other_row = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
fill_other_input = PatternFill(start_color="FAFAFA", end_color="FAFAFA", fill_type="solid")

fill_group_cell = PatternFill(start_color="F2F4F4", end_color="F2F4F4", fill_type="solid")

# Apply Header
for col_idx in range(1, len(headers) + 1):
    cell = ws.cell(1, col_idx)
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    cell.border = cell_border
ws.row_dimensions[1].height = 28

# Populate Rows
for r_idx, it in enumerate(busy_items, start=2):
    name = (it.get('Name') or '').strip()
    curr_alias = (it.get('Alias') or '').strip()
    group_name = (it.get('GroupName') or '').strip()
    is_in_oms = it['is_in_oms']

    row_fill = fill_synced_row if is_in_oms else fill_other_row
    input_fill = fill_synced_input if is_in_oms else fill_other_input

    # Col A: Product Name
    c1 = ws.cell(r_idx, 1, name)
    c1.font = data_font
    c1.alignment = Alignment(horizontal="left", vertical="center")
    c1.fill = row_fill
    c1.border = cell_border

    # Col B: Old / Current Alias
    c2 = ws.cell(r_idx, 2, curr_alias if curr_alias else "")
    c2.font = alias_font if curr_alias else data_font
    c2.alignment = Alignment(horizontal="center", vertical="center")
    c2.fill = row_fill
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
    c4.fill = fill_group_cell if not is_in_oms else row_fill
    c4.border = cell_border

    # Col E: OMS Sync Status
    status_text = "Synced in OMS (Active)" if is_in_oms else "Not in OMS (Against Order)"
    c5 = ws.cell(r_idx, 5, status_text)
    c5.font = status_synced_font if is_in_oms else status_other_font
    c5.alignment = Alignment(horizontal="center", vertical="center")
    c5.fill = row_fill
    c5.border = cell_border

    ws.row_dimensions[r_idx].height = 20

# Freeze Header Row
ws.freeze_panes = "A2"

# AutoFilter
ws.auto_filter.ref = f"A1:E{len(busy_items) + 1}"

# Column Widths
ws.column_dimensions['A'].width = 48  # Product Name
ws.column_dimensions['B'].width = 24  # Old / Current Alias
ws.column_dimensions['C'].width = 30  # New Alias
ws.column_dimensions['D'].width = 26  # BUSY Group
ws.column_dimensions['E'].width = 28  # OMS Sync Status

saved_path = OUT_PATH
try:
    wb.save(OUT_PATH)
except PermissionError:
    saved_path = r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_UPDATE_COLOR_CODED.xlsx'
    wb.save(saved_path)
    print(f"Original file was open in Excel, so saved to: {saved_path}")

wb.save(SCRIPTS_BACKUP)
print(f"Successfully generated colored workbook with {len(busy_items)} rows ({synced_count} highlighted in green)!")
print(f"Saved to: {saved_path}")
