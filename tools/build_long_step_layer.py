"""Highlight original retained coordinate steps >=1 km; clip only after testing."""
from pathlib import Path
import hashlib,json
import geopandas as gpd
from pyproj import Geod
from shapely.geometry import LineString,mapping

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT.parents[1]/'Mapillary_Northeast_z14'
validation=json.loads((ROOT/'sequence_validation.json').read_text(encoding='utf-8'))
city=gpd.read_file(ROOT/'site/data/boundary.geojson').to_crs(4326).geometry.iloc[0]
existing_path=ROOT/'site/data/sequences.geojson'
assert hashlib.sha256(existing_path.read_bytes()).hexdigest()==validation['sha256']
existing=json.loads(existing_path.read_text(encoding='utf-8'))
properties={f['properties']['fragment_id']:f['properties'] for f in existing['features']}
geod=Geod(ellps='WGS84');features=[];seen=set();source_steps=set()
def lines(geometry):
    if geometry.geom_type=='LineString':
        if not geometry.is_empty and geometry.length>0:yield geometry
    elif hasattr(geometry,'geoms'):
        for child in geometry.geoms:yield from lines(child)
for item in validation['source_parts_verified']:
    path=SOURCE/f'data/interim/usa_sequence_parts_z14/{validation["source_run"]}'/item['path']
    assert hashlib.sha256(path.read_bytes()).hexdigest()==item['sha256']
    frame=gpd.read_parquet(path).to_crs(4326)
    frame=frame[frame.fragment_id.isin(properties)]
    for row in frame.itertuples():
        if row.fragment_id in seen:continue
        seen.add(row.fragment_id)
        for part_index,line in enumerate(lines(row.geometry)):
            coords=list(line.coords)
            for vertex_index,(a,b) in enumerate(zip(coords,coords[1:])):
                distance=abs(geod.inv(a[0],a[1],b[0],b[1])[2])
                if distance<1000:continue
                segment=LineString([a,b]);clipped=segment.intersection(city)
                step_id=f'{row.fragment_id}:{part_index}:{vertex_index}'
                for visible in lines(clipped):
                    source_steps.add(step_id)
                    p=properties[row.fragment_id]
                    features.append(dict(type='Feature',properties=dict(sequence_id=p['sequence_id'],fragment_id=row.fragment_id,
                        year=p['year'],date=p['date'],p=p['p'],step_id=step_id,step_m=round(distance,3),
                        shown_m=round(geod.geometry_length(visible),3)),geometry=mapping(visible)))
assert seen==set(properties)
out=ROOT/'site/data/sequence-long-steps.geojson'
out.write_text(json.dumps(dict(type='FeatureCollection',features=features),separators=(',',':')),encoding='utf-8')
report=dict(threshold_m=1000,comparison='>=',distance_method='WGS84 ellipsoidal distance between consecutive original retained-fragment vertices',
    threshold_applied_before_city_clipping=True,distinct_source_steps=len(source_steps),visible_line_parts=len(features),
    distinct_sequence_ids=len({f['properties']['sequence_id'] for f in features}),retained_fragments_checked=len(seen),
    source_geometry_modified=False,features_removed=False,existing_sequence_sha256=validation['sha256'],
    output_sha256=hashlib.sha256(out.read_bytes()).hexdigest(),output_bytes=out.stat().st_size,
    interpretation='A long-step flag identifies geometry for review; it does not prove a GPS or capture error. City clipping can leave a visible portion shorter than the source step.')
(ROOT/'long_step_validation.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report,indent=2))
