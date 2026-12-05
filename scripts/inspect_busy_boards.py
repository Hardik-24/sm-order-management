import json

with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    items = json.load(f)

board_groups = ['hdhmr', 'mdf', 'greenply', 'wigwam', 'veritas', 'particle', 'boilo', 'century', 'merino']
count = 0
for it in items:
    g = it['GroupName'].lower()
    if any(bg in g for bg in board_groups):
        print(f"Group: {it['GroupName'].ljust(22)} | Name: {it['Name'].ljust(45)} | Alias: {it['Alias']}")
        count += 1
        if count >= 30:
            break
