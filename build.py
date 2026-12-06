# Собирает сайт: вставляет фото из примера 2027 в site.src.html.
# Выход: index.html (для браузера) и travelux-site.html (для публикации).
import json, re, io, sys
src = open('site.src.html', encoding='utf-8').read()
tour = open('../2027/tour-2027-example.html', encoding='utf-8').read().split('\n')[585]
PIC = json.loads(tour[tour.index('{'):tour.rindex('}') + 1])
KEYS = {'machu': 'Мачу-Пикчу', 'uyuni': 'Рассвет на Salar de Uyuni', 'vini': 'Радужная гора Vinicunca',
        'moray': 'Морай и соляные террасы Мараса', 'cata': 'Монастырь Санта-Каталина'}
# defs must outlive the intro overlay: move them into a persistent hidden svg
out = src
for k, name in KEYS.items():
    out = out.replace('{{IMG:%s}}' % k, PIC[name]['s']).replace('{{CR:%s}}' % k, PIC[name]['n'])
left = re.findall(r'\{\{[A-Z]+:\w+\}\}', out)
assert not left, left
open('travelux-site.html', 'w', encoding='utf-8').write(out)
open('index.html', 'w', encoding='utf-8').write('<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>\n' + out + '\n</body></html>\n')
print('ok', len(out) // 1024, 'KB')
