"""Prepare a reversible geographic parking/access review, using existing OSM snapshot."""
from pathlib import Path
from datetime import datetime,timezone
import sys,json,hashlib
import geopandas as gpd
import pandas as pd
import numpy as np
import shapely
from shapely.geometry import mapping
from shapely.ops import unary_union
from tqdm.auto import tqdm
ROOT=Path(__file__).resolve().parents[1];PROJECT=ROOT.parent
sys.path.insert(0,str(PROJECT))
import hartford_road_matching as hm
OUT=ROOT/'site/data/parking-review';OUT.mkdir(parents=True,exist_ok=True)
cache=PROJECT/'road_matching_outputs/osm_context_cache'
payload=json.loads((cache/'hartford_osm_raw.json').read_text());metadata=json.loads((cache/'osm_download.json').read_text())
assert hm.fingerprint(cache/'hartford_osm_raw.json')==metadata['sha256']
roads,parking,issues=hm.parse_osm(payload)
names={f"{e['type']}/{e['id']}":e.get('tags',{}).get('name','') for e in payload['elements']}
city=gpd.read_file(ROOT/'site/data/boundary.geojson').to_crs(hm.CRS).geometry.union_all()
frame=pd.read_csv(PROJECT/'metadata/hartford_image_metadata.csv',dtype={'image_id':'string','sequence_id':'string','creator_id':'string'})
points=gpd.GeoDataFrame(frame,geometry=gpd.points_from_xy(frame.longitude,frame.latitude),crs=4326).to_crs(hm.CRS)
pointtree=shapely.STRtree(points.geometry.to_numpy())
linepath=ROOT/'site/data/sequences.geojson';before_sha=hm.fingerprint(linepath)
base=json.loads(linepath.read_text());lines=gpd.GeoDataFrame.from_features(base['features'],crs=4326).to_crs(hm.CRS)
linetree=shapely.STRtree(lines.geometry.to_numpy())
context=[];masks={1:[],2:[],4:[]};radius=10
for _,row in parking.iterrows():
 if row.geometry.intersects(city):context.append(dict(osm_id=row.osm_id,name=names.get(row.osm_id,''),category=1,kind='parking_area',geometry=row.geometry,mask=row.geometry.intersection(city)))
for _,row in roads[roads.kind.isin(['parking_aisle','driveway','service_other','restricted_access'])].iterrows():
 mask=row.geometry.buffer(radius).intersection(city)
 if mask.is_empty:continue
 bit=1 if row.kind=='parking_aisle' else 2 if row.kind=='driveway' else 4
 context.append(dict(osm_id=row.osm_id,name=names.get(row.osm_id,''),category=bit,kind=row.kind,geometry=row.geometry,mask=mask))
flags=np.zeros(len(points),dtype=np.uint8);features=[]
for item in tqdm(context,desc='Building review areas',unit='area'):
 mask=item['mask'];idx=pointtree.query(mask,predicate='intersects');lineidx=linetree.query(mask,predicate='intersects')
 if len(idx)==0 and len(lineidx)==0:continue
 flags[idx]|=item['category'];masks[item['category']].append(mask)
 props={k:item[k] for k in ['osm_id','name','category','kind']};props.update(image_count=len(idx),line_components=len(lineidx))
 geom=gpd.GeoSeries([item['geometry']],crs=hm.CRS).to_crs(4326).iloc[0]
 features.append(dict(type='Feature',properties=props,geometry=mapping(geom)))
features.sort(key=lambda f:(-f['properties']['image_count'],f['properties']['osm_id']))
for i,f in enumerate(features):f['properties']['review_index']=i
(OUT/'context.geojson').write_text(json.dumps(dict(type='FeatureCollection',features=features),separators=(',',':')),encoding='utf-8')
rows=[]
for i in np.flatnonzero(flags):
 row=points.iloc[i];p=2 if pd.isna(row.is_pano) else int(bool(row.is_pano));d=int(pd.Timestamp(row.capture_utc).timestamp()//86400)
 rows.append([str(row.image_id),int(flags[i]),p,d])
(OUT/'point-flags.json').write_text(json.dumps(rows,separators=(',',':')),encoding='utf-8')
unions={bit:unary_union(geoms) for bit,geoms in masks.items()}
def components(g):
 if g.is_empty:return
 if g.geom_type=='LineString':
  if g.length>0:yield g
 elif hasattr(g,'geoms'):
  for part in g.geoms:yield from components(part)
parts=[];partlengths={};source_length=lines.geometry.length.sum()
for i,row in tqdm(enumerate(lines.itertuples()),total=len(lines),desc='Splitting review line portions',unit='line'):
 split=[(row.geometry,0)]
 for bit,area in unions.items():
  nextparts=[]
  for g,mask in split:
   if not g.intersects(area):nextparts.append((g,mask));continue
   nextparts.extend((part,mask|bit) for part in components(g.intersection(area)))
   nextparts.extend((part,mask) for part in components(g.difference(area)))
  split=nextparts
 for j,(g,mask) in enumerate(split):
  props=base['features'][i]['properties'].copy();props.update(flags=mask,part_m=g.length,review_part=f'{i}:{j}')
  parts.append(dict(type='Feature',properties=props,geometry=g))
  partlengths[mask]=partlengths.get(mask,0)+g.length
assert abs(sum(partlengths.values())-source_length)<.1
projected=gpd.GeoDataFrame.from_features(parts,crs=hm.CRS).to_crs(4326)
projected.to_file(OUT/'sequence-parts.geojson',driver='GeoJSON')
summary=dict(created_utc=datetime.now(timezone.utc).isoformat(),osm_snapshot=metadata,road_buffer_m=radius,study_area='Hartford city',categories={'1':'Parking areas and parking aisles','2':'Driveways','4':'Other service/restricted access roads (optional review)'},image_count=len(points),flagged_point_records=len(rows),point_flag_schema=['image_id','category_bitmask','panorama_status','capture_day_since_1970'],context_features=len(features),line_components_before=len(lines),line_parts_after=len(parts),line_length_by_flags_m=partlengths,line_length_before_m=float(source_length),source_sequence_sha256=before_sha,original_data_changed=False,source_images_sha256=hm.fingerprint(PROJECT/'metadata/hartford_image_metadata.csv'),method='Geographic overlap with mapped parking polygons or 10 m access-road buffers; proposed exclusion for visual review, not validated parking classification. Public parks are not included. Line portions are split spatially; whole sequences are not deleted. Current OSM context may differ from historical imagery.')
assert hm.fingerprint(linepath)==before_sha
(OUT/'summary.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
issues.to_csv(ROOT/'qa/parking_review_osm_geometry_issues.csv',index=False)
print(json.dumps({k:summary[k] for k in ['image_count','flagged_point_records','context_features','line_components_before','line_parts_after','original_data_changed']},indent=2))
