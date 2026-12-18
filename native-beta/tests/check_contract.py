import json
from pathlib import Path
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[1]
a=json.loads((root/'ios/Directory.json').read_text())
b=json.loads((root/'android/app/src/main/assets/Directory.json').read_text())
assert a==b and len(a['directory'])==23 and len(a['states'])==51
assert len(a['categories'])==20 and len(a['serviceTypes'])==18
assert len({d['id'] for d in a['directory']})==23
assert all(d['kind']=='directory' and d['created']==0 and d['source'].startswith('https://') for d in a['directory'])
for path in ['ios/HabeshaLoop.swift','android/app/src/main/java/com/habeshaloop/mobile/MainActivity.java']:
    source=(root/path).read_text()
    assert 'qagxvvxcbezyekmsvnep.supabase.co' in source
    assert 'hl_reviews!inner(status)' in source and 'hl_reviews.status=eq.approved' in source
    assert all(x in source for x in ['Last 24 hours','Last 7 days','Last 30 days','Last 60 days','hl-delete-account','hl_saved','hl_reports','hl_listings'])
    assert 'sk_live_' not in source and 'sk_test_' not in source and 'service_role' not in source
    assert 'hl-checkout' not in source
for path in (root/'android/app/src/main').rglob('*.xml'): ET.parse(path)
print('PASS: shared directory, taxonomy, dates, REST endpoints, disabled payments and XML syntax. Native build/functional tests separate.')
