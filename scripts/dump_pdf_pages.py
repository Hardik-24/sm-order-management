import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")

pages_to_inspect = [1, 18, 19, 20, 21, 22, 24, 25, 26, 27, 28, 29]

for p_num in pages_to_inspect:
    print("=" * 60)
    print(f"PAGE {p_num}")
    print("=" * 60)
    text = doc[p_num - 1].get_text()
    print(text.strip())
