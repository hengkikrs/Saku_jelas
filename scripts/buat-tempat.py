#!/usr/bin/env python3
"""Membuat public/tempat/v2: daftar tempat untuk saran di kolom "Nama tempat".

Sumbernya unduhan massal Overture Maps (https://docs.overturemaps.org), jadi tidak
ada layanan pencarian yang dibebani saat pengguna mengetik.
  - tempat: tema "places", lisensi CDLA-Permissive-2.0 dan Apache-2.0
  - nama kecamatan dan kota: tema "divisions", data OpenStreetMap, lisensi ODbL

Butuh: pip install duckdb shapely
Pakai: python3 scripts/buat-tempat.py <folder kerja> [versi rilis]
Berkas mentahnya disimpan di folder kerja dan dipakai lagi bila sudah ada. Bila daftarnya dibuat ulang, ganti juga nama
folder v2 di sini dan di lib/place-search.ts: browser pengguna menyimpan isinya setahun.

Isi hasilnya, dibaca lib/place-search.ts:
  indeks.json  {"s": [kata pertama tiap potongan], "b": {kata ramai: [berkas pilihan, [selatan, barat, utara, timur, berkas], ...]},
                "u": [kata yang tidak dijadikan kunci]}
  wilayah.gz   [["kecamatan, kota" atau "kota", lat*1e4, lng*1e4], ...]
  <n>.gz       {"a": [nama wilayah], "t": [[nama, wilayah, lat*1e4, lng*1e4, bobot], ...]}
Satu tempat ada di potongan tiga kata paling langka dari namanya. Kata yang dipakai ribuan tempat ("kopi", "indomaret")
dibagi lagi menurut letaknya, sehingga yang diunduh hanya yang di sekitar pengguna, ditambah satu berkas berisi
tempat paling dikenal se-Indonesia untuk kata itu.
"""
import gzip
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

import duckdb
from shapely import STRtree, from_wkb, get_x, get_y, point_on_surface, points

WORK = sys.argv[1]
RELEASE = sys.argv[2] if len(sys.argv) > 2 else '2026-12-16.0'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'tempat', 'v2')
S3 = f's3://overturemaps-us-west-2/release/{RELEASE}'
SHARD_BYTES = 150_000
# Kunci paling banyak per tempat, dan isi berkas pilihan untuk kata ramai
KEYS = 3
BEST = 900

con = duckdb.connect()


def fetch(name, query):
    path = os.path.join(WORK, name)
    if not os.path.exists(path):
        con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial")
        # Bucketnya terbuka untuk umum, jadi tanpa kunci
        con.execute("CREATE OR REPLACE SECRET o (TYPE s3, PROVIDER config, REGION 'us-west-2')")
        con.execute(f"COPY ({query}) TO '{path}' (FORMAT parquet)")
    return f"'{path}'"


places = fetch('tempat.parquet', f"""
  SELECT names.primary nama, taxonomy.primary jenis, confidence yakin, operating_status status, brand.names.primary merek,
         round((bbox.xmin + bbox.xmax) / 2, 5) lng, round((bbox.ymin + bbox.ymax) / 2, 5) lat
  FROM read_parquet('{S3}/theme=places/type=place/*')
  WHERE bbox.xmin BETWEEN 94.9 AND 141.1 AND bbox.ymin BETWEEN -11.1 AND 6.1
    AND addresses[1].country = 'ID' AND confidence >= 0.3 AND names.primary IS NOT NULL""")
areas = fetch('div.parquet', f"""
  SELECT id, division_id, names.primary nama, subtype, class, admin_level, region, is_land,
         ST_AsWKB(ST_SimplifyPreserveTopology(geometry, 0.0015)) g
  FROM read_parquet('{S3}/theme=divisions/type=division_area/*') WHERE country = 'ID'""")

# ---------- pilihan tempat ----------
LANDMARK = {'train_station', 'metro_station', 'airport', 'shopping_mall', 'monument', 'museum', 'stadium', 'zoo',
            'amusement_park', 'theme_park', 'historic_site', 'castle', 'fort', 'department_store', 'ferry_terminal'}
PUBLIC = {'hospital', 'college_university', 'market', 'farmers_market', 'park', 'beach', 'bus_station', 'supermarket',
          'movie_theater', 'tourist_attraction', 'national_park', 'water_park', 'convenience_store',
          'gas_station', 'public_plaza', 'aquarium', 'convention_center'}
# Bukan tempat orang membayar
SKIP = {'river', 'geographic_entities', 'mountain', 'lake', 'island', 'private_residence'}
# Jarang dipakai mencatat uang, jadi hanya yang datanya meyakinkan
RARE = {'home_developer', 'party_and_event_planning', 'real_estate_service', 'corporate_or_business_office',
        'social_or_community_service', 'government_office', 'muslim_place_of_worship', 'christian_place_of_worship',
        'place_of_worship', 'elementary_school', 'middle_school', 'high_school', 'preschool', 'school', 'education',
        'religious_school', 'religious_organization', 'community_and_government', 'professional_service', 'manufacturer',
        'social_service_organization', 'campus_building', 'historic_site', 'media_news_company'}
STOP = {'di', 'dan', 'the', 'of', 'and', 'jl', 'jalan', 'pt', 'cv', 'ud', 'tbk', 'by', 'ke', 'untuk', 'indonesia'}

# Nama yang biasa diketik orang, titiknya dicocokkan dengan OpenStreetMap dan Overture
FAMOUS = {
    'Monas': (-6.1754, 106.8272), 'Gelora Bung Karno (GBK)': (-6.2186, 106.8026),
    'Taman Mini Indonesia Indah (TMII)': (-6.3026, 106.8953), 'Ancol Dreamland': (-6.1216, 106.8371),
    'Kota Tua Jakarta': (-6.1347, 106.8132), 'Bundaran HI': (-6.1950, 106.8227), 'Pasar Tanah Abang': (-6.1879, 106.8148),
    'Bandara Soekarno-Hatta (CGK)': (-6.1239, 106.6529), 'Bandara Juanda Surabaya': (-7.3789, 112.7873),
    'Bandara Ngurah Rai Bali': (-8.7454, 115.1667), 'Bandara Kualanamu Medan': (3.6355, 98.8795),
    'Bandara Sultan Hasanuddin Makassar': (-5.0753, 119.5476), 'Bandara Yogyakarta (YIA)': (-7.9005, 110.0520),
    'Candi Borobudur': (-7.6080, 110.2043), 'Candi Prambanan': (-7.7522, 110.4915), 'Malioboro': (-7.7932, 110.3658),
    'Tugu Jogja': (-7.7829, 110.3671), 'Alun-Alun Bandung': (-6.9219, 107.6075), 'Jalan Braga': (-6.9146, 107.6090),
    'Gedung Sate': (-6.9025, 107.6189), 'Simpang Lima Semarang': (-6.9893, 110.4236), 'Lawang Sewu': (-6.9840, 110.4108),
    'Pantai Kuta': (-8.7182, 115.1688), 'Pantai Losari': (-5.1434, 119.4076), 'Istana Maimun': (3.5752, 98.6838),
    'Jam Gadang': (-0.3052, 100.3695), 'Jembatan Ampera': (-2.9920, 104.7637),
    'Universitas Gadjah Mada (UGM)': (-7.7694, 110.3804), 'Universitas Indonesia (UI)': (-6.3603, 106.8272),
    'Institut Teknologi Bandung (ITB)': (-6.8904, 107.6102),
}


def tidy(name):
    """Nama yang seluruhnya kapital dirapikan; singkatan tanpa huruf hidup dibiarkan."""
    if len(name) <= 5 or name != name.upper():
        return name
    word = lambda w: w if re.fullmatch(r"[^AIUEOY\W]{1,3}|(?:SD|SMP|SMA|SMK|RSUD|RS|ITC|MTC|BCA|BRI|BNI|UGM|UI|IPB|ITB)\W*", w) else w.capitalize()
    return ' '.join(word(w) for w in name.split(' '))


def words(text):
    plain = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.findall(r'[a-z0-9]+', plain)


rows = [[name, lat, lng, 10] for name, (lat, lng) in FAMOUS.items()]
seen = defaultdict(list)
for name, lat, lng, _ in rows:
    seen[' '.join(words(name))].append((lat, lng))
query = f"SELECT nama, jenis, yakin, merek, lng, lat FROM {places} WHERE status IS NULL OR status NOT LIKE '%closed' ORDER BY yakin DESC, nama, lng, lat"
for name, kind, sure, brand, lng, lat in con.execute(query).fetchall():
    tier = 3 if kind in LANDMARK else 2 if kind in PUBLIC else 1
    if kind in SKIP or sure < (0.77 if kind in RARE else 0.6 if not kind else 0.3):
        continue
    name = re.sub(r'\s+', ' ', re.split(r'\s[|•]\s|\s-\s(?=.*,)', name)[0]).strip(' .,-_*"\'')
    if not 3 <= len(name) <= 60 or len(re.findall(r'[A-Za-z]', name)) < 3:
        continue
    if re.search(r'https?:|www\.|\.com|@|#|\d{7,}|[\u0600-\u06ff\u3040-\u9fff\U0001f000-\U0001ffff]', name):
        continue
    name = tidy(name)
    key = ' '.join(words(name))
    # Cabang yang sama kadang tercatat dua kali dengan jarak beberapa puluh meter
    near = 0.0015 if brand else 0.006
    if any(abs(a - lat) < near and abs(b - lng) < near for a, b in seen[key]):
        continue
    seen[key].append((lat, lng))
    rows.append([name, lat, lng, round(max(0, min(9, tier * 2 + (sure - 0.6) * 7.5)))])
print('tempat terpilih', len(rows), flush=True)

# ---------- wilayah ----------
KINDS = ('county', 'localadmin', 'locality')
div = con.execute(f"SELECT nama, subtype, g FROM {areas} WHERE is_land AND subtype IN {KINDS}").fetchall()
shapes = from_wkb([bytes(d[2]) for d in div])
strip = lambda n: re.sub(r'^(?:kota administrasi|kota|kabupaten|kab\.?|kecamatan|kelurahan|desa)\s+(?=\S)', '', n, flags=re.I)


def inside(list_of_points):
    found = defaultdict(dict)
    tree = STRtree(shapes)
    for start in range(0, len(list_of_points), 200_000):
        for at, which in zip(*tree.query(points(list_of_points[start:start + 200_000]), predicate='within')):
            found[start + int(at)].setdefault(div[which][1], strip(div[which][0]))
    return found


# Kecamatan dan kota sendiri juga bisa dicari
centers = [(get_x(p), get_y(p)) for p in point_on_surface(shapes)]
first_area = len(rows)
for (name, kind, _), (lng, lat) in zip(div, centers):
    if kind != 'locality':
        rows.append([strip(name), lat, lng, 9 if kind == 'county' else 7])

where = inside([(r[2], r[1]) for r in rows])
label = lambda a: ', '.join(dict.fromkeys(x for x in (a.get('localadmin') or a.get('locality'), a.get('county')) if x))
regions = [[label(where[i]) if w == 7 else n, round(lat * 1e4), round(lng * 1e4)]
           for i, (n, lat, lng, w) in enumerate(rows[first_area:], first_area) if where[i].get('county')]
rows = [[n, label(where[i]), round(lat * 1e4), round(lng * 1e4), w] for i, (n, lat, lng, w) in enumerate(rows) if where[i].get('county')]

# Nama yang menyebut kota lain dari letaknya berarti titiknya salah, misalnya "Stasiun Gambir, Jakarta Pusat" di Jakarta Timur
CITY = re.compile(r'jakarta (?:pusat|selatan|barat|timur|utara)', re.I)
rows = [r for r in rows if not (m := CITY.search(r[0])) or m[0].lower() in r[1].lower()]

# ---------- potongan ----------
size = [len(json.dumps(r[0], ensure_ascii=False).encode()) + 24 for r in rows]
tokens = [{t for t in words(r[0]) if len(t) > 1} for r in rows]
count = Counter(t for own in tokens for t in own)
# "Super Indo" juga dicari sebagai "superindo", bila tulisan sambungnya memang lazim
for own, r in zip(tokens, rows):
    parts = words(r[0])
    own.update(a + b for a, b in zip(parts, parts[1:]) if count.get(a + b, 0) >= 30)
count = Counter(t for own in tokens for t in own)
index = defaultdict(list)
for i, own in enumerate(tokens):
    for t in sorted(own - STOP or own, key=lambda t: (count[t], t))[:KEYS]:
        index[t].append(i)
del tokens

os.makedirs(OUT, exist_ok=True)
for old in os.listdir(OUT):
    os.remove(os.path.join(OUT, old))
files = 0


def pack(name, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    with open(os.path.join(OUT, name), 'wb') as f:
        # Tanpa jam pembuatan supaya berkas yang isinya sama tidak berubah
        f.write(gzip.compress(raw, 9, mtime=0))


def save(chosen):
    global files
    # Yang berdekatan ditulis berurutan supaya hasil kompresinya kecil
    list_ = sorted((rows[i] for i in chosen), key=lambda r: (r[1], r[0], r[2], r[3]))
    names = sorted({r[1] for r in list_})
    at = {a: k for k, a in enumerate(names)}
    pack(f'{files}.gz', {'a': names, 't': [[r[0], at[r[1]], *r[2:]] for r in list_]})
    files += 1
    return files - 1


def cells(ids):
    """Dibelah dua di sisi yang lebih panjang sampai muat satu berkas."""
    if sum(size[i] for i in ids) <= SHARD_BYTES:
        return [ids]
    side = max((2, 3), key=lambda k: max(rows[i][k] for i in ids) - min(rows[i][k] for i in ids))
    ids = sorted(ids, key=lambda i: (rows[i][side], i))
    return cells(ids[:len(ids) // 2]) + cells(ids[len(ids) // 2:])


busy = {t for t, ids in index.items() if sum(size[i] for i in ids) > SHARD_BYTES}
starts, start, chosen, total = [], None, set(), 0
for t in sorted(index.keys() - busy):
    fresh = set(index[t]) - chosen
    grow = sum(size[i] for i in fresh)
    if chosen and total + grow > SHARD_BYTES:
        starts.append(start)
        save(chosen)
        start, chosen, total, fresh = None, set(), 0, set(index[t])
        grow = sum(size[i] for i in fresh)
    start = start or t
    chosen |= fresh
    total += grow
starts.append(start)
save(chosen)
small = files

big = {}
for t in sorted(busy):
    ids = index[t]
    big[t] = [save(sorted(ids, key=lambda i: (-rows[i][4], i))[:BEST])]
    for part in cells(ids):
        lat, lng = [[rows[i][k] / 100 for i in part] for k in (2, 3)]
        big[t].append([int(min(lat) // 1), int(min(lng) // 1), int(max(lat) // 1) + 1, int(max(lng) // 1) + 1, save(part)])

pack('wilayah.gz', regions)
with open(os.path.join(OUT, 'indeks.json'), 'w', encoding='utf-8') as f:
    json.dump({'s': starts, 'b': big, 'u': sorted(STOP)}, f, ensure_ascii=False, separators=(',', ':'))
print('kunci per tempat', round(sum(map(len, index.values())) / len(rows), 2), 'potongan biasa', small, 'kata ramai', len(big), 'berkas', files)
