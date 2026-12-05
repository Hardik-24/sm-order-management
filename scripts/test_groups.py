import json
from collections import Counter

dump_path = r'C:\Users\hdpat\.gemini\antigravity\brain\3524798d-b98f-4577-b47b-92b49b7e7dda\scratch\busy_items_dump.json'
with open(dump_path, 'r', encoding='utf-8-sig') as f:
    items = json.load(f)

# Let's count groups
grps = Counter(i.get('GroupName') for i in items)
print("Total unique groups:", len(grps))

# Is there a single group or a collection of groups that adds up to 1265?
# Let's search if any subset or combination equals 1265, or if a single group equals 1265
for g, c in grps.items():
    if c == 1265:
        print(f"Exact match group {g}: {c}")

# What if we sum groups?
print("\nTop 15 groups by item count:")
running = 0
for g, c in grps.most_common(15):
    running += c
    print(f"  {g}: {c} (cumulative: {running})")
