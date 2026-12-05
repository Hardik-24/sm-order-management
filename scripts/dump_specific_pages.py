import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")

for p_num in [20, 21, 22, 24, 28]:
    print("=" * 60)
    print(f"FULL TEXT OF PAGE {p_num}")
    print("=" * 60)
    print(doc[p_num - 1].get_text())
