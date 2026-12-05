import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
print("=== GREENPANEL AUDIT (PAGES 2-7) ===")
for p in range(1, 7): # 0-indexed: 1..6
    text = doc[p].get_text()
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    header_info = [l for l in lines if any(k in l.lower() for k in ['w.e.f', 'zone', 'discount', 'td', 'cd', '%', 'tax', 'terms'])]
    print(f"\n--- Page {p+1} ---")
    print("Header / Terms:", header_info[:10])
