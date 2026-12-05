import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")

for p_num in range(24, 30):
    print(f"\n==================== PAGE {p_num} ====================")
    print(doc[p_num - 1].get_text())
