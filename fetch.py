import json, math, os, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
def get(u):
    for _ in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'pcc-demo'}), timeout=30).read()
        except Exception as e:
            err = e
    raise err
tj = json.loads(get('https://tiles.openfreemap.org/planet'))
tpl = tj['tiles'][0]
os.makedirs('out', exist_ok=True)
json.dump(tj, open('out/tilejson.json', 'w'))
def tiles(b, z):
    w, s, e, n = b
    def xy(lon, lat):
        x = int((lon + 180) / 360 * 2**z)
        r = math.radians(lat)
        y = int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2**z)
        return x, y
    x0, y0 = xy(w, n); x1, y1 = xy(e, s)
    return [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
jobs = []
for z in range(0, 8): jobs += tiles((-81.6, 39.2, -74.0, 42.8), z)
for z in range(8, 11): jobs += tiles((-80.6, 40.1, -79.4, 40.8), z)
for z in range(11, 15): jobs += tiles((-80.12, 40.36, -79.84, 40.52), z)
print(len(jobs), 'tiles')
def one(t):
    z, x, y = t
    p = f'out/vt/{z}/{x}/{y}.pbf'
    os.makedirs(os.path.dirname(p), exist_ok=True)
    try:
        open(p, 'wb').write(get(tpl.replace('{z}', str(z)).replace('{x}', str(x)).replace('{y}', str(y))))
    except Exception as e:
        print('fail', t, e)
with ThreadPoolExecutor(16) as ex: list(ex.map(one, jobs))
for f in ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']:
    for r in ['0-255', '256-511', '8192-8447']:
        p = f'out/fonts/{f}/{r}.pbf'
        os.makedirs(os.path.dirname(p), exist_ok=True)
        try:
            open(p, 'wb').write(get(f'https://tiles.openfreemap.org/fonts/{urllib.parse.quote(f)}/{r}.pbf'))
        except Exception as e:
            print('font fail', f, r, e)
os.system('du -sh out')
