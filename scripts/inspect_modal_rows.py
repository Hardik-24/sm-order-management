with open('app/components/quotations/QuotationModal.vue', 'r', encoding='utf-8') as f:
    text = f.read()

import re
matches = list(re.finditer(r'v-for="[^"]*quoteItems[^"]*"', text))
for m in matches:
    print('Match:', m.group(0))
    start = max(0, m.start() - 100)
    end = min(len(text), m.end() + 800)
    print(text[start:end])
    print('-'*50)
