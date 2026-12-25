"""Downloads the originals of the music (95 MB, all CC0) into art/audio/sources/, see music.json."""

import hashlib
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent

for name, entry in json.loads((HERE / 'music.json').read_text()).items():
    path = HERE / 'sources' / name
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == entry['sha256']:
        continue
    print(name)
    request = urllib.request.Request(entry['url'], headers={'User-Agent': 'Mozilla/5.0'})
    data = urllib.request.urlopen(request, timeout=600).read()
    if hashlib.sha256(data).hexdigest() != entry['sha256']:
        raise SystemExit(f'{name}: the file at {entry["url"]} is not the one that was used')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
