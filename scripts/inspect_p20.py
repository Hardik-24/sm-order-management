import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
print("=== PAGE 20 (WIGWAM) ===")
print(doc[19].get_text())
