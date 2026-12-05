import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
page = doc[23] # Page 24
text = page.get_text()
print("=== PAGE 24 GREENPLY RAW TEXT ===")
print(text)
