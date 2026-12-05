with open('app/components/quotations/QuotationModal.vue', 'r', encoding='utf-8') as f:
    text = f.read()

idx = text.find('v-for="(row, idx) in quoteItems"')
if idx != -1:
    print(text[idx:idx+3000])
