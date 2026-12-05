with open('app/components/quotations/QuotationModal.vue', 'r', encoding='utf-8') as f:
    text = f.read()

idx = text.find('class="inline-flex items-center border rounded-lg overflow-hidden shadow-2xs transition-colors"')
if idx != -1:
    print(text[idx:idx+3500])
