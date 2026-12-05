import json

with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

vrn_busy = [b for b in busy_items if 'VRINDA' in b['Name'].upper() or 'VRINDA' in b['GroupName'].upper()]
print(f"Vrinda items in BUSY: {len(vrn_busy)}")
for b in vrn_busy:
    print(f"  Name: {b['Name']} | Group: {b['GroupName']} | Alias: {b['Alias']}")

gpl_busy = [b for b in busy_items if 'GREENPLY' in b['Name'].upper() or 'GREENPLY' in b['GroupName'].upper() or 'ECOTEC' in b['Name'].upper()]
print(f"\nGreenply items in BUSY: {len(gpl_busy)}")
for b in gpl_busy:
    print(f"  Name: {b['Name']} | Group: {b['GroupName']} | Alias: {b['Alias']}")
