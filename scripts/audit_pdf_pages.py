import fitz
import re

doc = fitz.open(r"C:\Users\hdpat\OneDrive\Desktop\SM_ALL_PRICELIST_01102026.pdf")
print(f"Total Pages in PDF: {len(doc)}")

for p_idx in range(len(doc)):
    page = doc[p_idx]
    text = page.get_text()
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    header = lines[:5] if lines else ["[EMPTY / IMAGE ONLY]"]
    
    # Check for discount patterns
    discounts = []
    for l in lines:
        if any(k in l.lower() for k in ["td", "cd", "discount", "%", "gst", "w.e.f."]):
            discounts.append(l)
    
    print(f"\n--- PAGE {p_idx + 1} --- (Images: {len(page.get_images())}, Text lines: {len(lines)})")
    print("Header/Top lines:", " | ".join(header))
    if discounts:
        print("Discount/Date lines:", " | ".join(discounts[:4]))
