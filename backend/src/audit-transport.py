"""Read-only comparison of PID/GTFS and map categories. Python standard library.
Usage: python src/audit-transport.py stops.json PID_GTFS.zip [map URL]
       python src/audit-transport.py --routes-only PID_GTFS.zip
Output JSON to stdout; no writes to the database.
"""
import csv
import hashlib
import io
import json
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

TYPES = {'0':'tram','1':'metro','2':'train','4':'ferry','7':'funicular','11':'trolleybus'}
def sha(path):
    with open(path,'rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()
def rows(z,name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig',newline=''))
def category(route):
    if route['route_type']=='3':
        return {'0':'urban_bus','1':'regional_bus'}.get(route['is_regional'])
    return TYPES.get(route['route_type'])
def heuristic(name):
    if not name.isdecimal(): return None
    n=int(name)
    if 100<=n<=299 or 901<=n<=915:return 'urban_bus'
    if 300<=n<=899 or 951<=n<=960:return 'regional_bus'
    return None

def audit(pid_path,gtfs_path,map_data):
    with zipfile.ZipFile(gtfs_path) as z:
        bad=z.testzip()
        if bad:raise ValueError('Corrupt GTFS member '+bad)
        routes={r['route_id']:r for r in rows(z,'routes.txt')}
        report={'gtfs_sha256':sha(gtfs_path),'feed':list(rows(z,'feed_info.txt')),
            'routes':len(routes),'route_types':dict(Counter(r['route_type'] for r in routes.values())),
            'bus_heuristic_differences':[dict(id=r['route_id'],name=r['route_short_name'],expected=category(r),provisional=heuristic(r['route_short_name']))
                for r in routes.values() if r['route_type']=='3' and category(r)!=heuristic(r['route_short_name'])]}
        if pid_path is None:return report
        pid_hash=sha(pid_path)
        if map_data.get('sourceHash')!=pid_hash:
            raise ValueError('PID JSON does not match the map source hash')
        pid=json.loads(Path(pid_path).read_text(encoding='utf-8-sig'))
        source={s['id']:s for g in pid['stopGroups'] for s in g['stops']}
        gtfs_stops={s['stop_id'] for s in rows(z,'stops.txt')}
        physical=defaultdict(set)
        for s in rows(z,'stops.txt'):
            if s['asw_node_id'] and s['asw_stop_id']:
                physical[s['asw_node_id']+'/'+s['asw_stop_id']].add(s['stop_id'])
        served=defaultdict(set)
        for r in rows(z,'route_stops.txt'):
            if r['route_id'] not in routes:raise ValueError('Unknown GTFS route')
            served[r['stop_id']].add(r['route_id'])
        report.update(pid_sha256=pid_hash,pid_generated=pid.get('generatedAt'),map_version=map_data['version'])
        differences=[]; missing=[]; unknown=[]; matched=0; observed_none=[]
        for t in map_data['territories']:
            observed=set(); substitute=set(); unmatched=[]; absent=[]; unclassified=[]
            for p in t['points']:
                sid=p.get('sourceStopId')
                if sid is None:continue
                if sid not in source:absent.append(sid);continue
                ids=source[sid].get('gtfsIds') or []
                if isinstance(ids,str):ids=ids.split(',')
                ids={str(i).strip() for i in ids}&gtfs_stops
                if not ids:ids=physical.get(sid,set())
                if not ids:unmatched.append(sid);continue
                matched+=1
                for gid in ids:
                    for rid in served[gid]:
                        r=routes[rid];cat=category(r)
                        if cat is None:unclassified.append(rid);continue
                        if r.get('is_substitute_transport')=='1':substitute.add(cat)
                        else:observed.add(cat)
            record={'id':t['id'],'name':t['name'],'map_categories':sorted(t['cats']),'gtfs_categories':sorted(observed),'substitute_categories':sorted(substitute)}
            if absent:missing.append({**record,'missing_pid_ids':absent})
            if unmatched or unclassified:unknown.append({**record,'unmatched_pid_ids':unmatched,'unknown_routes':sorted(set(unclassified))})
            if not observed:observed_none.append(record)
            if set(t['cats'])!=observed:differences.append(record)
        report.update(territories=len(map_data['territories']),matched_points=matched,missing_in_pid=missing,unmatched=unknown,category_differences=differences,no_regular_categories=observed_none)
        return report

if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--routes-only':
        result=audit(None,sys.argv[2],None)
    elif len(sys.argv) in (3,4):
        url=sys.argv[3] if len(sys.argv)==4 else 'http://zastavkobrani.local/api/map'
        with urllib.request.urlopen(url,timeout=60) as response:
            map_data=json.load(response)
        result=audit(sys.argv[1],sys.argv[2],map_data)
    else:raise SystemExit(__doc__)
    print(json.dumps(result,ensure_ascii=True,indent=2))
