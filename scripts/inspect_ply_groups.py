import json

with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

for b in busy_items:
    if b['GroupName'] in ['PLYWOOD/BLOCK BOARD', '6MM PLY', '12MM PLY', '16MM PLY', '18MM PLY', '25MM PLY']:
        print(f"{b['GroupName']} | {b['Name']}")
