import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# Load full review sheet
wb_src = openpyxl.load_workbook(r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_4_COLUMN_REVIEW.xlsx', data_only=True)
ws_src = wb_src.active

# Create new workbook
wb_out = openpyxl.Workbook()
ws_out = wb_out.active
ws_out.title = "MATCHED_ITEMS_TO_UPDATE"

# Copy headers
headers = [cell.value for cell in ws_src[1]]
ws_out.append(headers)

# Copy only matched / updated / verified rows (where New Recommended Alias is not empty)
matched_rows = []
for row in ws_src.iter_rows(min_row=2, values_only=True):
    new_alias = row[2]
    status = row[3]
    if new_alias is not None and str(new_alias).strip() != "":
        ws_out.append(list(row))
        matched_rows.append(row)

print(f"Total matched items exported: {len(matched_rows)}")

# Styling
header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
header_font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")
data_font = Font(name="Segoe UI", size=10)
thin_side = Side(style='thin', color='D9D9D9')
border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

fill_matched = PatternFill(start_color="E2EFDA", end_color="E2EFDA", fill_type="solid")
fill_verified = PatternFill(start_color="DDEBF7", end_color="DDEBF7", fill_type="solid")

for col_idx in range(1, len(headers) + 1):
    cell = ws_out.cell(1, col_idx)
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

for r_idx in range(2, ws_out.max_row + 1):
    status_val = str(ws_out.cell(r_idx, 4).value or '')
    for c_idx in range(1, len(headers) + 1):
        c = ws_out.cell(r_idx, c_idx)
        c.font = data_font
        c.border = border
        if "MATCHED" in status_val:
            c.fill = fill_matched
        elif "VERIFIED" in status_val:
            c.fill = fill_verified

ws_out.views.sheetView[0].showGridLines = True
ws_out.freeze_panes = "A2"

for col in ws_out.columns:
    max_len = max(len(str(cell.value or '')) for cell in col)
    col_letter = get_column_letter(col[0].column)
    ws_out.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 48)

out_path = r'C:\Users\hdpat\OneDrive\Desktop\BUSY_ALIAS_MATCHED_ONLY.xlsx'
wb_out.save(out_path)
print(f"Saved to: {out_path}")
