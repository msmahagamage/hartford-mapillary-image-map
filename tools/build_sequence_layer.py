"""Export existing retained sequence fragments, clipped to Hartford city."""
from pathlib import Path
import argparse,hashlib,json
import geopandas as gpd
import pandas as pd
import mercantile
import shapely
from shapely.geometry import box,mapping

def build(source,site,boundary):
    source=Path(source);site=Path(site)
    city=gpd.read_file(boundary).to_crs(4326).geometry.iloc[0]
    run='e070162d3bf886bf'
    needed={f'{t.z}/{t.x}/{t.y}' for t in mercantile.tiles(*city.bounds,14) if city.intersection(box(*mercantile.bounds(t))).area>0}
    plan=pd.read_parquet(source/f'data/interim/usa_tile_plan_z14_{run}.parquet')
    tile_ids=plan.apply(lambda r:f'{int(r.z)}/{int(r.x)}/{int(r.y)}',axis=1)
    indices=[i for i,t in enumerate(tile_ids) if t in needed]
    assert {tile_ids.iloc[i] for i in indices}==needed
    manifest=json.loads((source/f'data/interim/usa_sequence_parts_z14/{run}/collection_complete.json').read_text())
    checksums={r['path']:r['sha256'] for r in manifest['files']}
    batches=sorted({i//10 for i in indices});frames=[];verified=[]
    for batch in batches:
        name=f'part_{batch:06d}.parquet'
        audit=pd.read_csv(source/f'data/interim/usa_sequence_decode_status_z14/{run}/part_{batch:06d}_tiles.csv')
        assert set(audit.tile_id)==set(tile_ids.iloc[batch*10:(batch+1)*10])
        if name not in checksums:continue
        path=source/f'data/interim/usa_sequence_parts_z14/{run}/{name}'
        assert hashlib.sha256(path.read_bytes()).hexdigest()==checksums[name]
        frame=gpd.read_parquet(path).to_crs(4326)
        frame=frame[frame.tile_id.isin(needed)].copy()
        frame=frame[frame.geometry.intersects(city)].copy()
        frame.geometry=frame.geometry.intersection(city)
        frames.append(frame);verified.append({'path':name,'sha256':checksums[name]})
    combined=gpd.GeoDataFrame(pd.concat(frames,ignore_index=True),crs=4326).drop_duplicates('fragment_id')
    def lines(geom):
        if geom.geom_type=='LineString':
            if geom.length>0:yield geom
        elif hasattr(geom,'geoms'):
            for child in geom.geoms:yield from lines(child)
    features=[];years={};ids=set();dates=[]
    for row in combined.itertuples():
        date=pd.Timestamp(row.captured_at,unit='ms',tz='UTC');year=str(date.year)
        assert pd.Timestamp('2014-01-01',tz='UTC')<=date<pd.Timestamp('2026-11-21',tz='UTC')
        p=2 if pd.isna(row.is_pano) else int(bool(row.is_pano))
        for i,geom in enumerate(lines(row.geometry)):
            assert city.buffer(1e-10).covers(geom)
            features.append({'type':'Feature','properties':{'sequence_id':str(row.sequence_id),'fragment_id':str(row.fragment_id),'year':date.year,'date':date.strftime('%Y-%m-%d'),'p':p,'long_step':bool(row.long_segment_flag)},'geometry':mapping(geom)})
            years[year]=years.get(year,0)+1;ids.add(str(row.sequence_id));dates.append(date.strftime('%Y-%m-%d'))
    out=site/'data/sequences.geojson';out.write_text(json.dumps({'type':'FeatureCollection','features':features},separators=(',',':')))
    validation={'source':'Retained Northeast sequence fragments; no image-point connections generated','city_geoid':'0937000','source_run':run,'source_parts_verified':verified,'source_tiles':len(needed),'retained_fragments_intersecting_city':len(combined),'line_components':len(features),'distinct_sequence_ids':len(ids),'components_by_year':years,'start_capture_date':min(dates),'end_capture_date':max(dates),'clipped_to_city':True,'sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'bytes':out.stat().st_size}
    (site.parent/'sequence_validation.json').write_text(json.dumps(validation,indent=2))
    print(json.dumps({k:v for k,v in validation.items() if k!='source_parts_verified'},indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--site',default='site');p.add_argument('--boundary',default='../boundaries/hartford_city.geojson');a=p.parse_args();build(a.source,a.site,a.boundary)
