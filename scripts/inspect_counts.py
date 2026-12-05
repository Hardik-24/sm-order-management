import json
from collections import Counter

dump_path = r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json'
with open(dump_path, 'r', encoding='utf-8-sig') as f:
    items = json.load(f)

print(f"Total items in BUSY: {len(items)}")

# Check groups
group_counts = Counter(i.get('group_name', 'Unknown') for i in items)
print("\nItems per BUSY Group:")
for g, c in group_counts.most_common(20):
    print(f"  {g}: {c}")

# Let's check how many items matched the pricelist
# In previous turn: Matched / Verified = 1,023 items. Untouched = 1,752 items. Total = 2,775 items!
