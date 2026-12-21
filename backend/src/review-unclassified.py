"""Read-only evidence for territories without a regular GTFS category.
Usage: python src/review-unclassified.py stops.json transport-audit.json [map URL]
Prints PID flags and lines matched by exact platform identity; no database writes.
"""
import hashlib
import json
from pathlib import Path
import sys
import urllib.request


def review(pid, report, world):
    if report['map_version'] != world['version']:
        raise ValueError('Audit does not match map version')
    if report['pid_sha256'] != world['sourceHash']:
        raise ValueError('Audit does not match map source')
    source = {s['id']: (g, s) for g in pid['stopGroups'] for s in g['stops']}
    territories = {t['id']: t for t in world['territories']}
    result = []
    for record in report['no_regular_categories']:
        t = territories[record['id']]
        points = []
        for p in t['points']:
            sid = p.get('sourceStopId')
            if sid not in source:
                raise ValueError('Missing PID platform ' + str(sid))
            group, stop = source[sid]
            points.append(dict(sourceStopId=sid, groupName=group['name'],
                groupFlags={k: v for k, v in group.items() if k != 'stops'},
                stopFlags={k: v for k, v in stop.items() if k not in ('lines', 'lat', 'lon')},
                lines=stop['lines']))
        result.append(dict(id=t['id'], name=t['name'], categories=t['cats'],
            substituteCategories=record['substitute_categories'], points=points))
    return result


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    raw = Path(sys.argv[1]).read_bytes()
    report = json.loads(Path(sys.argv[2]).read_text(encoding='utf-8-sig'))
    if hashlib.sha256(raw).hexdigest() != report['pid_sha256']:
        raise ValueError('PID JSON does not match audit source hash')
    url = sys.argv[3] if len(sys.argv) == 4 else 'http://zastavkobrani.local/api/map'
    with urllib.request.urlopen(url, timeout=60) as response:
        world = json.load(response)
    print(json.dumps(review(json.loads(raw), report, world), ensure_ascii=True, indent=2))
