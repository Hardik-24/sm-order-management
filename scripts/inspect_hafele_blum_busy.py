import json

with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    items = json.load(f)

print('--- Sample HAFELE in BUSY ---')
for it in [x for x in items if 'hafele' in x['GroupName'].lower()][:10]:
    print(f"Name: {it['Name']} | Alias: {it['Alias']}")

print('\n--- Sample BLUM in BUSY ---')
for it in [x for x in items if 'blum' in x['GroupName'].lower()][:10]:
    print(f"Name: {it['Name']} | Alias: {it['Alias']}")
