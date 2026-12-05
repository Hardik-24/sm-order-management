import json
from collections import Counter

with open(r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json', 'r', encoding='utf-8-sig') as f:
    busy_items = json.load(f)

# Active vs Deactive
active_items = [it for it in busy_items if not it.get('Deactive')]
print(f"Total BUSY items: {len(busy_items)} (Active: {len(active_items)}, Deactive: {len(busy_items)-len(active_items)})")

group_counts = Counter(it['GroupName'] for it in active_items)
print("\nActive Items by Group in BUSY (Top 25):")
for g, cnt in group_counts.most_common(25):
    print(f"  {g.ljust(30)}: {cnt}")
