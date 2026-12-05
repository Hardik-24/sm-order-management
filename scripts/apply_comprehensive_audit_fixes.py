import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
import os
import shutil

WB_PATH = r"C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx"
TEMP_PATH = r"C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\temp_audit_update.xlsx"

print("Loading workbook...")
wb = openpyxl.load_workbook(WB_PATH)

HEADER = [
    'Article Number / SKU', 'Product Description', 'Brand', 'Category',
    'Thickness', 'Dimensions', 'Sqft', 'Rate / Sqft (₹)', 'Rate / Unit (₹)',
    'UoM', 'MOQ', 'TD %', 'CD %', 'GST %', 'Revision Date', 'Status', 'Source'
]

# Styles
font_header = Font(name='Segoe UI', size=11, bold=True, color='FFFFFF')
fill_brand_header = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid') # Navy
font_data = Font(name='Segoe UI', size=10)
thin_side = Side(border_style='thin', color='D9D9D9')
border_data = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
align_left = Alignment(horizontal='left', vertical='center')
align_right = Alignment(horizontal='right', vertical='center')
align_center = Alignment(horizontal='center', vertical='center')

def style_sheet(ws, title):
    ws.views.sheetView[0].showGridLines = True
    ws.freeze_panes = 'C2'
    ws.row_dimensions[1].height = 28
    
    # Header
    for col_idx, col_name in enumerate(HEADER, start=1):
        cell = ws.cell(1, col_idx, col_name)
        cell.font = font_header
        cell.fill = fill_brand_header
        cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        cell.border = border_data

    # Data
    for row_idx in range(2, ws.max_row + 1):
        ws.row_dimensions[row_idx].height = 20
        status = ws.cell(row_idx, 16).value
        is_legacy = (status == 'LEGACY')
        row_font = Font(name='Segoe UI', size=10, italic=is_legacy, color='7F7F7F' if is_legacy else '000000')

        for col_idx in range(1, 18):
            cell = ws.cell(row_idx, col_idx)
            cell.font = row_font
            cell.border = border_data
            
            # Alignments & Formats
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

    # Col widths
    for col_idx in range(1, 18):
        col_letter = get_column_letter(col_idx)
        max_len = max(len(str(ws.cell(r, col_idx).value or '')) for r in range(1, min(ws.max_row + 1, 50)))
        ws.column_dimensions[col_letter].width = max(max_len + 3, 12)

# ==============================================================================
# 1. UPDATE MERINO (Page 19 of PDF)
# ==============================================================================
print("Updating MERINO...")
ws_mrn = wb['MERINO']
ws_mrn.delete_rows(2, ws_mrn.max_row)

merino_data = [
    # RAW (Plain Marine Board)
    ("SM-MRN-RAW-08MM", "Merino Marine Board Plain Raw 8mm", "MERINO", "Marine Board (Plain)", "8MM", "8x4", 32, 38.33, 1226.56, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-RAW-12MM", "Merino Marine Board Plain Raw 12mm", "MERINO", "Marine Board (Plain)", "12MM", "8x4", 32, 57.33, 1834.56, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-RAW-16MM", "Merino Marine Board Plain Raw 16mm", "MERINO", "Marine Board (Plain)", "16MM", "8x4", 32, 73.49, 2351.68, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-RAW-18MM", "Merino Marine Board Plain Raw 18mm", "MERINO", "Marine Board (Plain)", "18MM", "8x4", 32, 84.30, 2697.60, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-RAW-25MM", "Merino Marine Board Plain Raw 25mm", "MERINO", "Marine Board (Plain)", "25MM", "8x4", 32, 123.33, 3946.56, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),

    # Pre-laminated BSL (Both Side Laminated)
    ("SM-MRN-PL-BSL-08MM", "Merino Marine Board Prelam BSL 8mm", "MERINO", "Marine Board (BSL)", "8MM", "8x4", 32, 58.82, 1882.24, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-BSL-12MM", "Merino Marine Board Prelam BSL 12mm", "MERINO", "Marine Board (BSL)", "12MM", "8x4", 32, 78.33, 2506.56, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-BSL-16MM", "Merino Marine Board Prelam BSL 16mm", "MERINO", "Marine Board (BSL)", "16MM", "8x4", 32, 93.61, 2995.52, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-BSL-18MM", "Merino Marine Board Prelam BSL 18mm", "MERINO", "Marine Board (BSL)", "18MM", "8x4", 32, 106.17, 3397.44, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-BSL-25MM", "Merino Marine Board Prelam BSL 25mm", "MERINO", "Marine Board (BSL)", "25MM", "8x4", 32, 146.39, 4684.48, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),

    # Pre-laminated OSL (One Side Laminated)
    ("SM-MRN-PL-OSL-08MM", "Merino Marine Board Prelam OSL 8mm", "MERINO", "Marine Board (OSL)", "8MM", "8x4", 32, 56.10, 1795.20, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-OSL-12MM", "Merino Marine Board Prelam OSL 12mm", "MERINO", "Marine Board (OSL)", "12MM", "8x4", 32, 75.61, 2419.52, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-OSL-16MM", "Merino Marine Board Prelam OSL 16mm", "MERINO", "Marine Board (OSL)", "16MM", "8x4", 32, 90.89, 2908.48, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-OSL-18MM", "Merino Marine Board Prelam OSL 18mm", "MERINO", "Marine Board (OSL)", "18MM", "8x4", 32, 103.45, 3310.40, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
    ("SM-MRN-PL-OSL-25MM", "Merino Marine Board Prelam OSL 25mm", "MERINO", "Marine Board (OSL)", "25MM", "8x4", 32, 143.67, 4597.44, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P19"),
]

for row in merino_data:
    ws_mrn.append(row)
style_sheet(ws_mrn, "MERINO")

# ==============================================================================
# 2. UPDATE CENTURY (Page 20 of PDF)
# ==============================================================================
print("Updating CENTURY...")
ws_cen = wb['CENTURY']
ws_cen.delete_rows(2, ws_cen.max_row)

century_data = [
    ("SM-CEN-HDMR-7.5MM-8X4", "Century 7.5mm SPB HDMR 8x4 Unpigment", "CENTURY", "SPB HDMR", "7.5MM", "8x4", 32, 34.00, 1088.00, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P20"),
    ("SM-CEN-HDMR-11MM-8X4", "Century 11mm SPB HDMR 8x4 Unpigment", "CENTURY", "SPB HDMR", "11MM", "8x4", 32, 51.00, 1632.00, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P20"),
    ("SM-CEN-HDMR-16MM-8X4", "Century 16mm SPB HDMR 8x4 Unpigment", "CENTURY", "SPB HDMR", "16MM", "8x4", 32, 69.00, 2208.00, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P20"),
    ("SM-CEN-HDMR-17.5MM-8X4", "Century 17.5mm SPB HDMR 8x4 Unpigment", "CENTURY", "SPB HDMR", "17.5MM", "8x4", 32, 78.00, 2496.00, "SHT", 1, 0.08, 0.03, 0.18, "2026-04-15", "ACTIVE", "PDF_Oct2026:P20"),
]

for row in century_data:
    ws_cen.append(row)
style_sheet(ws_cen, "CENTURY")

# ==============================================================================
# 3. UPDATE RELWOOD & PVC (Page 18 & Page 29 of PDF)
# ==============================================================================
print("Updating RELWOOD...")
ws_rel = wb['RELWOOD']
ws_rel.delete_rows(2, ws_rel.max_row)

relwood_data = [
    # Page 18: Relwood Standard/Medium Density 0.65 g/cc (-5% TD, -3% CD, +18% GST, MOQ: 50)
    ("SM-REL-UPB-65-05MM", "Relwood UPB Board Density 0.65 5mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "5MM", "8x4", 32, 57.11, 1827.52, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-65-06MM", "Relwood UPB Board Density 0.65 6mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "6MM", "8x4", 32, 69.00, 2208.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-65-08MM", "Relwood UPB Board Density 0.65 8mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "8MM", "8x4", 32, 93.00, 2976.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-65-12MM", "Relwood UPB Board Density 0.65 12mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "12MM", "8x4", 32, 131.00, 4192.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-65-16MM", "Relwood UPB Board Density 0.65 16mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "16MM", "8x4", 32, 173.00, 5536.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-65-18MM", "Relwood UPB Board Density 0.65 18mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "18MM", "8x4", 32, 196.00, 6272.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-65-25MM", "Relwood UPB Board Density 0.65 25mm (8x4)", "RELWOOD", "Relwood UPB (0.65 Density)", "25MM", "8x4", 32, 271.00, 8672.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),

    # Page 18: Relwood Low Density 0.50 g/cc (-5% TD, -3% CD, +18% GST, MOQ: 50)
    ("SM-REL-UPB-50-12MM", "Relwood UPB Board Density 0.50 12mm (8x4)", "RELWOOD", "Relwood UPB (0.50 Density)", "12MM", "8x4", 32, 107.00, 3424.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-50-18MM", "Relwood UPB Board Density 0.50 18mm (8x4)", "RELWOOD", "Relwood UPB (0.50 Density)", "18MM", "8x4", 32, 160.00, 5120.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),

    # Page 18: Relwood High Density 0.80 g/cc (-5% TD, -3% CD, +18% GST, MOQ: 50)
    ("SM-REL-UPB-80-06MM", "Relwood UPB Board Density 0.80 6mm (8x4)", "RELWOOD", "Relwood UPB (0.80 Density)", "6MM", "8x4", 32, 83.00, 2656.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-80-08MM", "Relwood UPB Board Density 0.80 8mm (8x4)", "RELWOOD", "Relwood UPB (0.80 Density)", "8MM", "8x4", 32, 111.00, 3552.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-80-12MM", "Relwood UPB Board Density 0.80 12mm (8x4)", "RELWOOD", "Relwood UPB (0.80 Density)", "12MM", "8x4", 32, 161.00, 5152.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-80-16MM", "Relwood UPB Board Density 0.80 16mm (8x4)", "RELWOOD", "Relwood UPB (0.80 Density)", "16MM", "8x4", 32, 213.00, 6816.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),
    ("SM-REL-UPB-80-18MM", "Relwood UPB Board Density 0.80 18mm (8x4)", "RELWOOD", "Relwood UPB (0.80 Density)", "18MM", "8x4", 32, 241.00, 7712.00, "SHT", 50, 0.05, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P18"),

    # Page 29: PVC Boards (-5% TD, -2% CD, Incl GST, MOQ: 10)
    ("SM-PVC-3LAM-600D-8X4", "3 Layer Laminated PVC Boards 600 KG/m³ 8x4", "RELWOOD", "PVC Boards", "18MM", "8x4", 32, 125.00, 4000.00, "SHT", 10, 0.05, 0.02, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P29"),
    ("SM-PVC-3LAM-700D-8X4", "3 Layer Laminated PVC Boards 700 KG/m³ 8x4", "RELWOOD", "PVC Boards", "18MM", "8x4", 32, 149.00, 4768.00, "SHT", 10, 0.05, 0.02, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P29"),
    ("SM-PVC-450D-8X4", "PVC Boards 450 KG/m³ 8x4", "RELWOOD", "PVC Boards", "18MM", "8x4", 32, 87.00, 2784.00, "SHT", 10, 0.05, 0.02, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P29"),
    ("SM-PVC-550D-8X4", "PVC Boards 550 KG/m³ 8x4", "RELWOOD", "PVC Boards", "18MM", "8x4", 32, 100.00, 3200.00, "SHT", 10, 0.05, 0.02, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P29"),
]

for row in relwood_data:
    ws_rel.append(row)
style_sheet(ws_rel, "RELWOOD")

# ==============================================================================
# 4. UPDATE GREENPLY (Page 24 of PDF)
# ==============================================================================
print("Updating GREENPLY...")
ws_gpl = wb['GREENPLY']
ws_gpl.delete_rows(2, ws_gpl.max_row)

greenply_data = [
    # Absolute Series
    ("SM-GPL-ABS-MR-16MM", "Green Absolute Calibrated MR 16mm", "GREENPLY", "Absolute Series", "16MM", "8x4", 32, 107.00, 3424.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ABS-BWP-16MM", "Green Absolute Calibrated BWP 16mm", "GREENPLY", "Absolute Series", "16MM", "8x4", 32, 124.00, 3968.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Ecotec Series - MR Ply
    ("SM-GPL-ECO-MR-06MM", "Greenply Ecotec Ply MR 6mm", "GREENPLY", "Ecotec Series", "6MM", "8x4", 32, 56.00, 1792.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-MR-08MM", "Greenply Ecotec Ply MR 8mm", "GREENPLY", "Ecotec Series", "8MM", "8x4", 32, 67.00, 2144.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-MR-12MM", "Greenply Ecotec Ply MR 12mm", "GREENPLY", "Ecotec Series", "12MM", "8x4", 32, 82.00, 2624.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-MR-15MM", "Greenply Ecotec Ply MR 15mm", "GREENPLY", "Ecotec Series", "15MM", "8x4", 32, 104.00, 3328.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-MR-18MM", "Greenply Ecotec Ply MR 18mm", "GREENPLY", "Ecotec Series", "18MM", "8x4", 32, 114.00, 3648.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-MR-25MM", "Greenply Ecotec Ply MR 25mm", "GREENPLY", "Ecotec Series", "25MM", "8x4", 32, 144.00, 4608.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Ecotec Series - MR Board
    ("SM-GPL-ECO-MR-BRD-19MM", "Greenply Ecotec Board MR 19mm", "GREENPLY", "Ecotec Series", "19MM", "8x4", 32, 121.00, 3872.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-MR-BRD-25MM", "Greenply Ecotec Board MR 25mm", "GREENPLY", "Ecotec Series", "25MM", "8x4", 32, 154.00, 4928.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Ecotec Series - 710 BWP Ply
    ("SM-GPL-ECO-710-06MM", "Greenply Ecotec 710 BWP Ply 6mm", "GREENPLY", "Ecotec Series", "6MM", "8x4", 32, 66.00, 2112.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-710-09MM", "Greenply Ecotec 710 BWP Ply 9mm", "GREENPLY", "Ecotec Series", "9MM", "8x4", 32, 79.00, 2528.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-710-12MM", "Greenply Ecotec 710 BWP Ply 12mm", "GREENPLY", "Ecotec Series", "12MM", "8x4", 32, 97.00, 3104.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-710-16MM", "Greenply Ecotec 710 BWP Ply 16mm", "GREENPLY", "Ecotec Series", "16MM", "8x4", 32, 124.00, 3968.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-710-19MM", "Greenply Ecotec 710 BWP Ply 19mm", "GREENPLY", "Ecotec Series", "19MM", "8x4", 32, 141.00, 4512.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-710-25MM", "Greenply Ecotec 710 BWP Ply 25mm", "GREENPLY", "Ecotec Series", "25MM", "8x4", 32, 169.00, 5408.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Ecotec Series - Block Board 710 BWP
    ("SM-GPL-ECO-BB-710-19MM", "Greenply Ecotec Block Board 710 BWP 19mm", "GREENPLY", "Ecotec Series", "19MM", "8x4", 32, 145.00, 4640.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-ECO-BB-710-25MM", "Greenply Ecotec Block Board 710 BWP 25mm", "GREENPLY", "Ecotec Series", "25MM", "8x4", 32, 187.00, 5984.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Platinum Series - BWP Ply
    ("SM-GPL-PLAT-BWP-04MM", "Greenply Platinum Ply BWP 4mm", "GREENPLY", "Green Platinum Series", "4MM", "8x4", 32, 81.00, 2592.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BWP-06MM", "Greenply Platinum Ply BWP 6mm", "GREENPLY", "Green Platinum Series", "6MM", "8x4", 32, 92.00, 2944.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BWP-09MM", "Greenply Platinum Ply BWP 9mm", "GREENPLY", "Green Platinum Series", "9MM", "8x4", 32, 111.00, 3552.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BWP-12MM", "Greenply Platinum Ply BWP 12mm", "GREENPLY", "Green Platinum Series", "12MM", "8x4", 32, 137.00, 4384.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BWP-16MM", "Greenply Platinum Ply BWP 16mm", "GREENPLY", "Green Platinum Series", "16MM", "8x4", 32, 176.00, 5632.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BWP-19MM", "Greenply Platinum Ply BWP 19mm", "GREENPLY", "Green Platinum Series", "19MM", "8x4", 32, 196.00, 6272.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BWP-25MM", "Greenply Platinum Ply BWP 25mm", "GREENPLY", "Green Platinum Series", "25MM", "8x4", 32, 301.00, 9632.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Platinum Series - BWP Board
    ("SM-GPL-PLAT-BRD-19MM", "Greenply Platinum Board BWP 19mm", "GREENPLY", "Green Platinum Series", "19MM", "8x4", 32, 198.00, 6336.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-PLAT-BRD-25MM", "Greenply Platinum Board BWP 25mm", "GREENPLY", "Green Platinum Series", "25MM", "8x4", 32, 262.00, 8384.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Club 5 Hundred Series - BWP Ply
    ("SM-GPL-CLUB5-BWP-04MM", "Green Club 5 Hundred Ply BWP 4mm", "GREENPLY", "Green Club 5 Series", "4MM", "8x4", 32, 90.00, 2880.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BWP-06MM", "Green Club 5 Hundred Ply BWP 6mm", "GREENPLY", "Green Club 5 Series", "6MM", "8x4", 32, 108.00, 3456.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BWP-09MM", "Green Club 5 Hundred Ply BWP 9mm", "GREENPLY", "Green Club 5 Series", "9MM", "8x4", 32, 126.00, 4032.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BWP-12MM", "Green Club 5 Hundred Ply BWP 12mm", "GREENPLY", "Green Club 5 Series", "12MM", "8x4", 32, 161.00, 5152.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BWP-16MM", "Green Club 5 Hundred Ply BWP 16mm", "GREENPLY", "Green Club 5 Series", "16MM", "8x4", 32, 202.00, 6464.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BWP-19MM", "Green Club 5 Hundred Ply BWP 19mm", "GREENPLY", "Green Club 5 Series", "19MM", "8x4", 32, 232.00, 7424.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BWP-25MM", "Green Club 5 Hundred Ply BWP 25mm", "GREENPLY", "Green Club 5 Series", "25MM", "8x4", 32, 352.00, 11264.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Club 5 Hundred Series - Board
    ("SM-GPL-CLUB5-BRD-19MM", "Green Club 5 Hundred Board 19mm", "GREENPLY", "Green Club 5 Series", "19MM", "8x4", 32, 228.00, 7296.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-CLUB5-BRD-25MM", "Green Club 5 Hundred Board 25mm", "GREENPLY", "Green Club 5 Series", "25MM", "8x4", 32, 288.00, 9216.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Club 5 Hundred Series - Flexi Ply
    ("SM-GPL-FLEXI-06MM", "Green Club Flexi Ply BWP 6mm", "GREENPLY", "Green Club 5 Series", "6MM", "8x4", 32, 70.00, 2240.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-FLEXI-09MM", "Green Club Flexi Ply BWP 9mm", "GREENPLY", "Green Club 5 Series", "9MM", "8x4", 32, 102.00, 3264.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-FLEXI-12MM", "Green Club Flexi Ply BWP 12mm", "GREENPLY", "Green Club 5 Series", "12MM", "8x4", 32, 142.00, 4544.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Series - MR Ply
    ("SM-GPL-MR-04MM", "Green Ply MR 4mm", "GREENPLY", "Green Series", "4MM", "8x4", 32, 60.00, 1920.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-06MM", "Green Ply MR 6mm", "GREENPLY", "Green Series", "6MM", "8x4", 32, 78.00, 2496.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-08MM", "Green Ply MR 8mm", "GREENPLY", "Green Series", "8MM", "8x4", 32, 91.00, 2912.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-12MM", "Green Ply MR 12mm", "GREENPLY", "Green Series", "12MM", "8x4", 32, 114.00, 3648.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-15MM", "Green Ply MR 15mm", "GREENPLY", "Green Series", "15MM", "8x4", 32, 142.00, 4544.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-18MM", "Green Ply MR 18mm", "GREENPLY", "Green Series", "18MM", "8x4", 32, 160.00, 5120.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-25MM", "Green Ply MR 25mm", "GREENPLY", "Green Series", "25MM", "8x4", 32, 232.00, 7424.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Series - MR Board
    ("SM-GPL-MR-BRD-19MM", "Green Board MR 19mm", "GREENPLY", "Green Series", "19MM", "8x4", 32, 166.00, 5312.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-MR-BRD-25MM", "Green Board MR 25mm", "GREENPLY", "Green Series", "25MM", "8x4", 32, 211.00, 6752.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Series - Gold 2.0 BWP Ply
    ("SM-GPL-GOLD-BWP-04MM", "Green Gold 2.0 Ply BWP 4mm", "GREENPLY", "Green Series", "4MM", "8x4", 32, 78.00, 2496.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BWP-06MM", "Green Gold 2.0 Ply BWP 6mm", "GREENPLY", "Green Series", "6MM", "8x4", 32, 90.00, 2880.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BWP-09MM", "Green Gold 2.0 Ply BWP 9mm", "GREENPLY", "Green Series", "9MM", "8x4", 32, 107.00, 3424.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BWP-12MM", "Green Gold 2.0 Ply BWP 12mm", "GREENPLY", "Green Series", "12MM", "8x4", 32, 133.00, 4256.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BWP-16MM", "Green Gold 2.0 Ply BWP 16mm", "GREENPLY", "Green Series", "16MM", "8x4", 32, 169.00, 5408.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BWP-19MM", "Green Gold 2.0 Ply BWP 19mm", "GREENPLY", "Green Series", "19MM", "8x4", 32, 190.00, 6080.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BWP-25MM", "Green Gold 2.0 Ply BWP 25mm", "GREENPLY", "Green Series", "25MM", "8x4", 32, 291.00, 9312.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),

    # Green Series - Gold 2.0 BWP Board
    ("SM-GPL-GOLD-BRD-19MM", "Green Gold 2.0 Board BWP 19mm", "GREENPLY", "Green Series", "19MM", "8x4", 32, 189.00, 6048.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
    ("SM-GPL-GOLD-BRD-25MM", "Green Gold 2.0 Board BWP 25mm", "GREENPLY", "Green Series", "25MM", "8x4", 32, 251.00, 8032.00, "SHT", 1, 0.10, 0.03, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P24"),
]

for row in greenply_data:
    ws_gpl.append(row)
style_sheet(ws_gpl, "GREENPLY")

# ==============================================================================
# 5. UPDATE VRINDA (Page 25 & Page 28 of PDF)
# ==============================================================================
print("Updating VRINDA...")
ws_vrn = wb['VRINDA']
# Fix CD from 0.02 to 0.03 on all existing rows
for r in range(2, ws_vrn.max_row + 1):
    ws_vrn.cell(r, 13, 0.03) # CD = 3%

# Check if Veritas Pine Wood Blockboards (Page 28) exist, if not add them
existing_vrn_skus = set(ws_vrn.cell(r, 1).value for r in range(2, ws_vrn.max_row + 1))
veritas_p28_data = [
    ("SM-VRN-BB-SC-16MM", "Veritas Goldclass Pine Wood Blockboard 16mm SC (Single Core)", "VRINDA", "Veritas Blockboard", "16MM", "8x4", 32, 94.00, 3008.00, "SHT", 1, 0.00, 0.00, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P28"),
    ("SM-VRN-BB-DC-19MM", "Veritas Goldclass Pine Wood Blockboard 19mm DC (Double Core)", "VRINDA", "Veritas Blockboard", "19MM", "8x4", 32, 100.00, 3200.00, "SHT", 1, 0.00, 0.00, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P28"),
    ("SM-VRN-BB-DC-25MM", "Veritas Goldclass Pine Wood Blockboard 25mm DC (Double Core)", "VRINDA", "Veritas Blockboard", "25MM", "8x4", 32, 110.00, 3520.00, "SHT", 1, 0.00, 0.00, 0.18, "2026-10-01", "ACTIVE", "PDF_Oct2026:P28"),
]

for row in veritas_p28_data:
    if row[0] not in existing_vrn_skus:
        ws_vrn.append(row)
style_sheet(ws_vrn, "VRINDA")

# ==============================================================================
# 6. REBUILD MASTER_ALL FROM ALL 11 BRAND TABS
# ==============================================================================
print("Rebuilding MASTER_ALL...")
ws_master = wb['MASTER_ALL']
ws_master.delete_rows(2, ws_master.max_row)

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

print(f"MASTER_ALL total aggregated rows: {master_row_count}")

# Style MASTER_ALL
fill_master_header = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid')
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

# Protect MASTER_ALL only
ws_master.protection.sheet = True
ws_master.protection.enable()

for btab in brand_tabs:
    wb[btab].protection.sheet = False
    wb[btab].protection.disable()

print("Saving to temp file...")
wb.save(TEMP_PATH)
print("Temp file saved successfully!")
