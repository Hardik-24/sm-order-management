import fitz

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
print(f"Total pages: {len(doc)}")

for i in range(len(doc)):
    text = doc[i].get_text()
    first_lines = [line.strip() for line in text.split('\n') if line.strip()][:5]
    print(f"--- Page {i+1} ---")
    print(" | ".join(first_lines))
