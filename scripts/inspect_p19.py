import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
print("=== PAGE 19 (MERINO) ===")
print(doc[18].get_text())
