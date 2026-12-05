import openpyxl
import fitz
import re

pdf_doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
wb = openpyxl.load_workbook(r"C:\Users\hdpat\OneDrive\Desktop\SM_MASTER_PRICELIST_2026.xlsx", data_only=True)

print("=" * 80)
print("AUDITING WORKBOOK VS PDF CIRCULARS ACROSS ALL BRANDS")
print("=" * 80)

brand_sheet_audit = {}

for sname in wb.sheetnames:
    if sname == 'MASTER_ALL': continue
    ws = wb[sname]
    active_rows = []
    legacy_rows = []
    for r_idx in range(2, ws.max_row + 1):
        sku = ws.cell(r_idx, 1).value
        desc = ws.cell(r_idx, 2).value
        cat = ws.cell(r_idx, 4).value
        thk = ws.cell(r_idx, 5).value
        dim = ws.cell(r_idx, 6).value
        sqft = ws.cell(r_idx, 7).value
        rate_sqft = ws.cell(r_idx, 8).value
        rate_unit = ws.cell(r_idx, 9).value
        uom = ws.cell(r_idx, 10).value
        td = ws.cell(r_idx, 12).value
        cd = ws.cell(r_idx, 13).value
        gst = ws.cell(r_idx, 14).value
        rev = ws.cell(r_idx, 15).value
        status = ws.cell(r_idx, 16).value
        src = ws.cell(r_idx, 17).value
        
        row_dict = {
            'sku': sku, 'desc': desc, 'cat': cat, 'thk': thk, 'dim': dim,
            'sqft': sqft, 'rate_sqft': rate_sqft, 'rate_unit': rate_unit,
            'uom': uom, 'td': td, 'cd': cd, 'gst': gst, 'rev': rev,
            'status': status, 'src': src
        }
        if status == 'ACTIVE':
            active_rows.append(row_dict)
        else:
            legacy_rows.append(row_dict)
            
    brand_sheet_audit[sname] = {
        'total_rows': ws.max_row - 1,
        'active_count': len(active_rows),
        'legacy_count': len(legacy_rows),
        'sample_active': active_rows[:3],
        'td_values': set(r['td'] for r in active_rows),
        'cd_values': set(r['cd'] for r in active_rows),
        'gst_values': set(r['gst'] for r in active_rows)
    }

print("\nBRAND SHEET AUDIT OVERVIEW:")
for b, data in brand_sheet_audit.items():
    print(f"\n[{b}] Rows: {data['total_rows']} (Active: {data['active_count']}, Legacy: {data['legacy_count']})")
    print(f"   TD % in sheet: {data['td_values']}")
    print(f"   CD % in sheet: {data['cd_values']}")
    print(f"   GST % in sheet: {data['gst_values']}")
    print("   Sample Active items:")
    for it in data['sample_active']:
        print(f"     - {it['sku']}: {it['desc']} | Rate/Sqft: {it['rate_sqft']} | Unit: {it['rate_unit']} | UoM: {it['uom']} | Src: {it['src']}")
