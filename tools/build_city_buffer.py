"""Build Hartford reference roads and basemap mask for a 1 km city buffer."""
from pathlib import Path
import json
import geopandas as gpd
from shapely.geometry import box, mapping
ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'site/data'
city=gpd.read_file(DATA/'boundary.geojson').to_crs(26956)
area=city.geometry.iloc[0].buffer(1000)
area_wgs=gpd.GeoSeries([area],crs=26956).to_crs(4326).iloc[0]
roads=gpd.read_file(DATA/'county-sampling/tiger-roads.geojson').to_crs(26956)
subset=roads[roads.intersects(area)].copy()
subset.geometry=subset.geometry.intersection(area)
subset=subset[~subset.geometry.is_empty & (subset.geometry.length>0)]
assert subset.geometry.covered_by(area.buffer(0.001)).all()
subset.to_crs(4326).to_file(DATA/'city-buffer-roads.geojson',driver='GeoJSON')
def save(name,geometry,properties):
    (DATA/name).write_text(json.dumps(dict(type='FeatureCollection',features=[dict(type='Feature',properties=properties,geometry=mapping(geometry))]),separators=(',',':')),encoding='utf-8')
save('city-buffer.geojson',area_wgs,dict(buffer_m=1000,bounds=list(area_wgs.bounds)))
save('basemap-mask.geojson',box(-180,-85,180,85).difference(area_wgs),{})
report=dict(buffer_m=1000,projected_crs='EPSG:26956',input_road_features=len(roads),clipped_road_features=len(subset),bounds=list(area_wgs.bounds),roads_within_buffer=True)
(ROOT/'city_buffer_validation.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
