with open('app/components/quotations/QuotationModal.vue', 'r', encoding='utf-8') as f:
    text = f.read()

idx = text.find('<!-- MRP -->')
if idx != -1:
    print(text[idx:idx+2500])
