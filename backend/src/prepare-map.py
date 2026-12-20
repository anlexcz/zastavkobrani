"""Prepare a reviewable map manifest; requires shapely >= 2."""
import json, sys, hashlib
from shapely.geometry import shape, Point, mapping
from shapely.ops import unary_union
from shapely.strtree import STRtree
from pathlib import Path
pid, geo, out = map(Path, sys.argv[1:4])
data=json.loads(pid.read_bytes())
features=json.loads(geo.read_bytes())['features']
merges=[
('Staré Město','Josefov','Staré Město'),('Nové Město (Albertov)','Vyšehrad','Nové Město'),
('Kolovraty','Lipany','Kolovraty'),('Chuchle','Malá Chuchle','Velká Chuchle'),
('Slivenec','Holyně','Slivenec'),('Čakovice','Miškovice','Čakovice'),('Zličín','Sobín','Zličín'),
('Modřany','Komořany','Modřany'),('Pitkovice, Benice a Křeslice','Pitkovice','Benice','Křeslice'),
('Cholupice a Točná','Cholupice','Točná'),('Hájek a Koloděje','Hájek u Uhříněvsi','Koloděje'),
('Královice a Nedvězí','Královice','Nedvězí u Říčan'),('Ďáblice a Březiněves','Ďáblice','Březiněves'),
('Lhotka a Kamýk','Lhotka','Kamýk'),('Kopanina','Přední Kopanina','Zadní Kopanina')]
names=[f['properties']['nazev'] for f in features]
assert len(names)==len(set(names))==112
geoms=[shape(f['geometry']) for f in features]
assert all(g.is_valid and not g.is_empty for g in geoms)
tree=STRtree(geoms)
groups={n:n for n in names}
for name,*members in merges:
 for member in members:
  assert member in groups
  groups[member]=name
areas=[]
for name in sorted(set(groups.values())):
 indices=[i for i,n in enumerate(names) if groups[n]==name]
 geom=unary_union([geoms[i] for i in indices])
 assert geom.is_valid and geom.geom_type in ('Polygon','MultiPolygon')
 codes=sorted(str(features[i]['properties']['kod']) for i in indices)
 areas.append(dict(code='+'.join(codes),name=name,geometry=mapping(geom),source=[features[i] for i in indices]))
def locate(lon,lat):
 p=Point(lon,lat)
 return sorted({groups[names[int(i)]] for i in tree.query(p,predicate='covered_by')})
territories=[]; review=[]
for g in data['stopGroups']:
 name=g['name']
 if name.replace(' ', '')=='Chrášťany,Scania-Label': continue
 center=locate(g['avgLon'],g['avgLat'])
 points=[dict(id=s['id'],areas=locate(s['lon'],s['lat'])) for s in g['stops']]
 if name=='Zmrzlík': area='Kopanina'
 elif len(center)==1: area=center[0]
 elif center or any(p['areas'] for p in points):
  review.append(dict(name=name,center=center,points=points)); continue
 else: continue
 territories.append(dict(name=name,area=area,lat=g['avgLat'],lon=g['avgLon'],stops=[s['id'] for s in g['stops']],points=points,method='admin_override' if name=='Zmrzlík' else 'geo_auto'))
result=dict(pidHash=hashlib.sha256(pid.read_bytes()).hexdigest(),geoHash=hashlib.sha256(geo.read_bytes()).hexdigest(),areas=areas,territories=territories,review=review)
out.write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
print(json.dumps(dict(areas=len(areas),territories=len(territories),review=review),ensure_ascii=False))
