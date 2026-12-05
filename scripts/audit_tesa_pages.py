import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
print("=== ACTION TESA AUDIT (PAGES 8-17) ===")
for p in range(7, 17):
    text = doc[p].get_text()
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    print(f"\n--- Page {p+1} ({len(lines)} lines) ---")
    print("Top lines:", lines[:8])
    discounts = [l for l in lines if '%' in l or 'TD' in l or 'CD' in l]
    print("Discounts:", discounts)
