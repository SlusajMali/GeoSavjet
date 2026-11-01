# Builds pocetna.src.html: the template plus the two NASA textures as data URIs (WebGL cannot read file:// images).
import base64
t = open('pocetna.tpl.html', encoding='utf-8').read()
def uri(p):
    return 'data:image/jpeg;base64,' + base64.b64encode(open(p, 'rb').read()).decode()
t = t.replace('__DAY__', uri('tex/earth_day_s.jpg')).replace('__NIGHT__', uri('tex/earth_night_s.jpg'))
open('pocetna.src.html', 'w', encoding='utf-8').write(t)
print('ok', len(t) // 1024, 'KB')
