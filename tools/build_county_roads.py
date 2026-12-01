"""Clip 2026 Census TIGER/Line All Roads to historical Hartford County."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib,json
import requests,truststore
import geopandas as gpd
import pandas as pd
import shapely

truststore.inject_into_ssl()
root=Path(__file__).resolve().parents[1];cache=root/'.build-cache';cache.mkdir(exist_ok=True)
boundary=gpd.read_file(root/'site/data/county-sampling/county.geojson').to_crs(4326)
polygon=boundary.geometry.union_all()
codes=['09110','09120','09130','09140','09150','09160','09170','09180','09190']
def fetch(code):
    path=cache/f'tl_2026_{code}_roads.zip'
    url=f'https://www2.census.gov/geo/tiger/TIGER2026/ROADS/{path.name}'
    if not path.exists():
        r=requests.get(url,timeout=(20,180));r.raise_for_status()
        assert r.content.startswith(b'PK'),f'Unexpected response for {code}'
        temp=path.with_suffix('.zip.part');temp.write_bytes(r.content);temp.replace(path)
    return dict(code=code,path=path,url=url,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
with ThreadPoolExecutor(max_workers=3) as pool:sources=list(pool.map(fetch,codes))
parts=[];audit=[]
for item in sources:
    frame=gpd.read_file(item['path']).to_crs(4326)
    assert {'LINEARID','FULLNAME','MTFCC'}.issubset(frame.columns)
    selected=frame.loc[frame.geometry.intersects(polygon),['LINEARID','FULLNAME','MTFCC','geometry']].copy()
    before=len(selected);selected.geometry=selected.geometry.intersection(polygon)
    selected=selected.explode(index_parts=False,ignore_index=True)
    selected=selected[selected.geom_type.isin(['LineString','MultiLineString'])&~selected.geometry.is_empty].copy()
    selected['source_region']=item['code'];parts.append(selected)
    audit.append({k:v for k,v in item.items() if k!='path'}|{'source_features':len(frame),'intersecting_features':before,'clipped_line_parts':len(selected)})
    print(f'[WORKING] {item["code"]}: {len(frame):,} source roads; {len(selected):,} county line parts',flush=True)
roads=gpd.GeoDataFrame(pd.concat(parts,ignore_index=True),crs=4326)
roads['geometry_key']=shapely.to_wkb(shapely.normalize(roads.geometry))
before=len(roads);roads=roads.drop_duplicates(['LINEARID','FULLNAME','MTFCC','geometry_key']).drop(columns='geometry_key')
assert len(roads)>0 and roads.geometry.is_valid.all()
features=[]
for r in roads.itertuples():
    features.append(dict(type='Feature',properties=dict(name='' if pd.isna(r.FULLNAME) else str(r.FULLNAME),
        **{'class':str(r.MTFCC)},linearid=str(r.LINEARID),source_region=r.source_region,vintage=2026),geometry=shapely.geometry.mapping(r.geometry)))
out=root/'site/data/county-sampling/tiger-roads.geojson'
out.write_text(json.dumps({'type':'FeatureCollection','features':features},separators=(',',':')),encoding='utf-8')
report=dict(vintage=2026,product='TIGER/Line All Roads',county_geoid='09003',county_boundary_vintage='2020 Census',
    source_regions=len(sources),source_features=sum(i['source_features'] for i in audit),output_line_parts=len(features),
    exact_duplicate_parts_removed=before-len(roads),empty_or_point_intersections_excluded=True,
    road_classes=roads.MTFCC.value_counts().to_dict(),sources=audit,output_bytes=out.stat().st_size,
    output_sha256=hashlib.sha256(out.read_bytes()).hexdigest(),geometry_simplified=False,sampling_or_image_data_modified=False)
(root/'county_roads_validation.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k not in ['sources','road_classes']},indent=2),flush=True)
