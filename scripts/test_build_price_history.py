import json
import re
import openpyxl

SCRATCH_DIR = r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch'

with open(f'{SCRATCH_DIR}/gsheet_tabs_dump.json', 'r', encoding='utf-8') as f:
    gsheet_data = json.load(f)

def clean_num(val, default=0.0):
    if val is None:
        return default
    s = str(val).replace(',', '').replace('₹', '').replace('Rs.', '').replace('Rs', '').strip()
    m = re.search(r'[-+]?\d*\.?\d+', s)
    if m:
        try:
            return float(m.group(0))
        except:
            return default
    return default

# Monthly revisions
tabs = [
    ('2025NOV', '2025-11-01'),
    ('2026FEB', '2026-02-01'),
    ('2026APRIL', '2026-04-01'),
    ('2026JULY', '2026-07-01')
]

all_historical_rows = []

for tab_name, rev_date in tabs:
    rows = gsheet_data.get(tab_name, {}).get('rows', [])
    print(f"Tab {tab_name} ({rev_date}): {len(rows)} raw rows")
    for r in rows:
        art = (r.get('Article Number') or r.get('Article No') or '').strip()
        if not art or art in ['.', '-', '—']:
            continue
        
        desc = (r.get('Description') or '').strip()
        brand_raw = (r.get('BRAND') or 'HFL').strip().upper()
        
        # Determine brand
        if 'BLUM' in brand_raw or 'BLM' in brand_raw:
            brand = 'BLUM'
            sku = f"SM-BLM-{art}" if not art.startswith('SM-') else art
            cat = 'Kitchen & Furniture Hardware'
        elif 'REHAU' in brand_raw:
            brand = 'REHAU'
            sku = f"SM-RHU-{art}" if not art.startswith('SM-') else art
            cat = 'Edge Bands & Adhesives'
        elif 'TESA' in brand_raw or 'ACTION' in brand_raw:
            brand = 'ACTION TESA'
            sku = f"SM-TESA-{art}" if not art.startswith('SM-') else art
            cat = 'Boilo BWP Board'
        else:
            brand = 'HAFELE'
            sku = f"SM-HAF-{art}" if not art.startswith('SM-') else art
            cat = 'Architectural Hardware'

        mrp = clean_num(r.get('MRP') or r.get('Price'))
        uom = (r.get('UoM') or r.get('UOM') or 'PC').strip().upper()
        moq = int(clean_num(r.get('MOQ') or '1', 1))
        gst = clean_num(r.get('GST') or '18', 18.0) / 100.0
        disc = clean_num(r.get('DISCOUNT') or '25', 25.0) / 100.0

        all_historical_rows.append({
            'sku': sku,
            'desc': desc,
            'brand': brand,
            'cat': cat,
            'thickness': '-',
            'dimensions': '-',
            'sqft': 1.0,
            'rate_sqft': None,
            'rate_unit': mrp,
            'uom': uom if uom != 'SQFT' else 'PCS',
            'moq': moq,
            'td': disc,
            'cd': 0.02,
            'gst': gst,
            'rev_date': rev_date,
            'source': f'GSheet:{tab_name}'
        })

print(f"Total Google Sheet historical rows extracted: {len(all_historical_rows)}")
