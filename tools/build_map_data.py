"""Build public, token-free map data from an existing Hartford metadata CSV."""
from pathlib import Path
from collections import defaultdict
import argparse,json,sys,math,gzip,hashlib
import pandas as pd
import numpy as np
import geopandas as gpd
import shapely
import mapbox_vector_tile
from mapbox_vector_tile.Mapbox import vector_tile_pb2
try:
    from pmtiles.writer import write
except ImportError:
    sys.path.insert(0,str(Path(__file__).resolve().parent/'.hartford_web_deps'))
    from pmtiles.writer import write
from pmtiles.tile import zxy_to_tileid,Compression,TileType
from pmtiles.reader import Reader,MemorySource

def digest(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
    return h.hexdigest()

def save_json(path,value):
    Path(path).write_text(json.dumps(value,separators=(',',':'),ensure_ascii=False),encoding='utf-8')

def encode_points(features,extent):
    """Encode known point coordinates directly; avoid constructing Shapely objects per image."""
    tile=vector_tile_pb2.tile();layer=tile.layers.add()
    layer.name='images';layer.version=2;layer.extent=extent
    layer.keys.extend(['image_id','p','d']);values={}
    for feature in features:
        f=layer.features.add();f.id=feature['id'];f.type=1
        x,y=feature['geometry']['coordinates']
        f.geometry.extend([9,(x<<1)^(x>>31),(y<<1)^(y>>31)])
        for key,name in enumerate(['image_id','p','d']):
            value=feature['properties'][name];index=values.get(value)
            if index is None:
                index=len(values);values[value]=index;v=layer.values.add()
                if isinstance(value,str):v.string_value=value
                else:v.int_value=value
            f.tags.extend([key,index])
    return tile.SerializeToString()

def build(metadata,boundary,out,cache):
    out=Path(out);data=out/'data';(data/'lookup').mkdir(parents=True,exist_ok=True)
    frame=pd.read_csv(metadata,usecols=['image_id','longitude','latitude','captured_at_ms','is_pano'],dtype={'image_id':'string','is_pano':'string'})
    assert frame.image_id.nunique()==len(frame)
    city=gpd.read_file(boundary).to_crs(4326)
    polygon=city.geometry.iloc[0];shapely.prepare(polygon)
    assert shapely.covers(polygon,shapely.points(frame.longitude,frame.latitude)).all()
    frame['p']=frame.is_pano.map({'True':1,'False':0}).fillna(2).astype(int)
    frame['d']=(frame.captured_at_ms//86400000).astype(int)
    frame['wx']=(frame.longitude+180)/360
    frame['wy']=(1-np.arcsinh(np.tan(np.radians(frame.latitude)))/np.pi)/2
    frame['i']=np.arange(len(frame),dtype=np.int64)
    save_json(data/'boundary.geojson',{'type':'FeatureCollection','features':[{'type':'Feature','properties':{'name':'Hartford city','GEOID':'0937000'},'geometry':mapping_round(polygon)}]})
    print('Verified',len(frame),'unique points inside Hartford city',flush=True)

    # Keep exact coordinates in the ID lookup; divide into 100 small static files.
    shards=defaultdict(list)
    for r in frame[['image_id','longitude','latitude','p','d']].itertuples(index=False,name=None):
        image_id,lon,lat,p,d=r
        shards[image_id[-2:].zfill(2)].append([image_id,round(lon,8),round(lat,8),p,d])
    for suffix,rows in shards.items():save_json(data/'lookup'/f'{suffix}.json',rows)

    extent=65536;tiles=[];point_tile_counts=[];cluster_counts={}
    for z in range(10,17):
        scale=1<<z;features_by_tile=defaultdict(list)
        for r in frame[['image_id','wx','wy','p','d','i']].itertuples(index=False,name=None):
            image_id,gx,gy,p,d,i=r;x=int(gx*scale);y=int(gy*scale)
            features_by_tile[(x,y)].append({'id':int(i),'geometry':{'type':'Point','coordinates':[round((gx*scale-x)*extent),round((gy*scale-y)*extent)]},'properties':{'image_id':image_id,'p':int(p),'d':int(d)}})
        assert sum(map(len,features_by_tile.values()))==len(frame)
        west,south,east,north=polygon.bounds
        xmin=math.floor((west+180)/360*scale);xmax=math.floor((east+180)/360*scale)
        ymin=math.floor((1-math.asinh(math.tan(math.radians(north)))/math.pi)/2*scale)
        ymax=math.floor((1-math.asinh(math.tan(math.radians(south)))/math.pi)/2*scale)
        for x in range(xmin,xmax+1):
            for y in range(ymin,ymax+1):features_by_tile[(x,y)]
        point_tile_counts=[{'x':x,'y':y,'count':len(features)} for (x,y),features in features_by_tile.items()]
        layer='images'
        for (x,y),features in features_by_tile.items():
            encoded=encode_points(features,extent)
            tile_path=data/'tiles'/str(z)/str(x)/f'{y}.pbf'
            tile_path.parent.mkdir(parents=True,exist_ok=True)
            tile_path.write_bytes(encoded)
            tiles.append((zxy_to_tileid(z,x,y),gzip.compress(encoded,compresslevel=6,mtime=0)))
        print('Built zoom',z,'with',len(features_by_tile),'tiles',flush=True)

    bounds=polygon.bounds
    header={'tile_type':TileType.MVT,'tile_compression':Compression.GZIP,'min_lon_e7':round(bounds[0]*1e7),'min_lat_e7':round(bounds[1]*1e7),'max_lon_e7':round(bounds[2]*1e7),'max_lat_e7':round(bounds[3]*1e7),'center_zoom':13}
    archive=Path(cache)/'hartford-images-validation.pmtiles'
    with write(str(archive)) as writer:
        for tileid,payload in sorted(tiles):writer.write_tile(tileid,payload)
        writer.finalize(header,{'name':'Hartford Mapillary image locations','format':'pbf','description':'Individual image locations at every supported zoom; no point aggregation.','attribution':'Image metadata: Mapillary; city boundary: US Census Bureau','vector_layers':[{'id':'images','minzoom':10,'maxzoom':16,'fields':{'image_id':'String','p':'Number','d':'Number'}}]})
    assert archive.stat().st_size<100*1024**2,'Archive exceeds GitHub per-file limit'
    print('Point archive MB:',round(archive.stat().st_size/1024**2,2),flush=True)

    # Clip Census reference roads and water to the city and its nearby context.
    context=gpd.GeoSeries([polygon],crs=4326).to_crs(5070).buffer(500).to_crs(4326).iloc[0]
    roads=gpd.read_file(Path(cache)/'tl_2026_09110_roads.zip').to_crs(4326)
    roads=roads[roads.geometry.intersects(context)].copy();roads.geometry=roads.geometry.intersection(context)
    road_features=[]
    for r in roads.itertuples():
        road_features.append({'type':'Feature','properties':{'name':str(r.FULLNAME) if pd.notna(r.FULLNAME) else '', 'class':str(r.MTFCC)},'geometry':mapping_round(r.geometry)})
    save_json(data/'roads.geojson',{'type':'FeatureCollection','features':road_features})
    water=gpd.read_file(Path(cache)/'tl_2026_09110_areawater.zip').to_crs(4326)
    water=water[water.geometry.intersects(context)].copy();water.geometry=water.geometry.intersection(context)
    save_json(data/'water.geojson',{'type':'FeatureCollection','features':[{'type':'Feature','properties':{'name':str(r.FULLNAME) if pd.notna(r.FULLNAME) else ''},'geometry':mapping_round(r.geometry)} for r in water.itertuples() if not r.geometry.is_empty]})

    # Decode every point tile back out of the archive to verify every image ID.
    reader=Reader(MemorySource(archive.read_bytes()));verified=set()
    for tile in point_tile_counts:
        decoded=mapbox_vector_tile.decode(gzip.decompress(reader.get(16,tile['x'],tile['y'])))['images']['features']
        assert len(decoded)==tile['count']
        for feature in decoded:
            identifier=feature['properties']['image_id'];assert identifier not in verified;verified.add(identifier)
    assert verified==set(frame.image_id)
    metadata_summary={'title':'Hartford image atlas','city':'Hartford city Connecticut','city_geoid':'0937000','image_count':len(frame),'panoramic_count':int((frame.p==1).sum()),'nonpanoramic_count':int((frame.p==0).sum()),'unknown_count':int((frame.p==2).sum()),'start_date':'2014-01-01','end_date':'2026-11-20','bounds':list(bounds),'point_detail_zoom':10,'year_counts':{str(year):{'all':len(group),'panoramic':int((group.p==1).sum()),'nonpanoramic':int((group.p==0).sum())} for year,group in frame.groupby(pd.to_datetime(frame.captured_at_ms,unit='ms',utc=True).dt.year)},'roads_count':len(roads),'source_boundary':'US Census Bureau TIGER/Line 2026 Hartford city','source_roads':'US Census Bureau TIGER/Line 2026 All Roads Capitol Planning Region 09110','source_water':'US Census Bureau TIGER/Line 2026 Area Water Capitol Planning Region 09110','mapillary_source':'Original-geometry mly1_public version 2 image layer at zoom 14, from the saved Northeast tile collection','limitations':'Locations reflect a previously collected tile snapshot and tile coordinate quantization. Image files may no longer be available online. Roads are reference geometry; points were not snapped to roads.','source_metadata_sha256':digest(metadata),'boundary_sha256':digest(boundary),'validation_archive_sha256':digest(archive),'validation_archive_bytes':archive.stat().st_size,'tile_format':'MVT','tile_template':'data/tiles/{z}/{x}/{y}.pbf','lookup_schema':['image_id','longitude','latitude','panorama_status_1_true_0_false_2_unknown','capture_day_since_1970_01_01'],'test_image':shards[next(iter(shards))][0],'lookup_shards':len(shards)}
    save_json(data/'summary.json',metadata_summary)
    (out.parent/'data_validation.json').write_text(json.dumps({'point_ids_verified_by_decoding_archive':len(verified),'original_unique_ids':len(frame),'all_ids_preserved':True,'all_points_inside_city':True,'individual_point_counts_by_zoom':{str(z):len(frame) for z in range(10,17)},'tile_count':len(tiles),'roads':len(roads),'boundary_geoid':'0937000'},indent=2))
    print(json.dumps(metadata_summary,indent=2),flush=True)

def mapping_round(geometry):
    from shapely.geometry import mapping
    return json.loads(shapely.to_geojson(shapely.set_precision(geometry,1e-7)))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--metadata',required=True);p.add_argument('--boundary',required=True);p.add_argument('--out',required=True);p.add_argument('--cache',required=True);a=p.parse_args()
    build(a.metadata,a.boundary,a.out,a.cache)
