# Inlines geo.svg into each *.src.html (placeholder: <!--GEO sec-xxx-->) and writes the finished page.
import re, sys, pathlib
geo = pathlib.Path('../geo-character/geo-sat.svg').read_text(encoding='utf-8')
n = 0
for src in sorted(pathlib.Path('.').glob('*.src.html')):
    t = src.read_text(encoding='utf-8')
    def sub(m):
        global n; n += 1
        svg = geo.replace('class="geo is-idle sec-agri"', f'class="geo is-idle {m.group(1)}"')
        svg = svg.replace('id="geo-body-clip"', f'id="geo-body-clip{n}"').replace('url(#geo-body-clip)', f'url(#geo-body-clip{n})')
        return svg
    out = re.sub(r'<!--GEO (sec-\w+)-->', sub, t)
    src.with_name(src.name.replace('.src.html', '.html')).write_text(out, encoding='utf-8')
    print('built', src.name)
