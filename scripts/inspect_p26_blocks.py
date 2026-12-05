import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
page = doc[25] # Page 26
blocks = page.get_text("blocks")
for b in blocks:
    print(f"({b[0]:.1f}, {b[1]:.1f}, {b[2]:.1f}, {b[3]:.1f}): {b[4].strip()}")
