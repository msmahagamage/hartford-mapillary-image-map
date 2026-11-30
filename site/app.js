(() => {
  'use strict';
  const el=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString('en-US');
  const colors={pano:'#067f83',non:'#c75d31',ink:'#243e51'};
  let map,summary,mode='all',selected=null,nearby=[],ready=false;const lookups=new Map();
  const notice=message=>{el('map-notice').hidden=!message;el('map-notice').textContent=message||'';};
  const dateLabel=d=>new Date(Number(d)*86400000).toISOString().slice(0,10);
  const groupProperty=()=>mode==='panoramic'?'panos':mode==='nonpanoramic'?'nonpanos':'all';
  const pointFilter=()=>mode==='all'?['has','image_id']:['==',['get','p'],mode==='panoramic'?1:0];
  const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function updateZoomLabel(){
    const detail=map.getZoom()>=summary.point_detail_zoom;
    el('map-scale-mode').textContent=detail?'Individual image locations':'Grouped image locations';
    el('map-scale-mode').nextElementSibling.textContent=detail?'Click a point to inspect its image ID':'Click a group to zoom in';
  }
  function setMode(value){
    mode=value;
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    const total=mode==='panoramic'?summary.panoramic_count:mode==='nonpanoramic'?summary.nonpanoramic_count:summary.image_count;
    el('selected-count').textContent=fmt(total);el('selected-count-label').textContent=mode==='all'?'image locations':mode==='panoramic'?'panoramic images':'nonpanoramic images';
    if(!ready)return;
    const prop=groupProperty();map.setFilter('image-groups',['>', ['get',prop],0]);map.setFilter('group-counts',['>', ['get',prop],0]);
    map.setPaintProperty('image-groups','circle-radius',['step',['get',prop],5,10,9,100,13,1000,18,10000,23]);
    map.setPaintProperty('image-groups','circle-color',mode==='panoramic'?colors.pano:mode==='nonpanoramic'?colors.non:colors.ink);
    map.setLayoutProperty('group-counts','text-field',['case',['>=',['get',prop],1000],['concat',['to-string',['round',['/',['get',prop],1000]]],'k'],['to-string',['get',prop]]]);
    map.setFilter('image-points',pointFilter());
    if(selected&&((mode==='panoramic'&&selected.p!==1)||(mode==='nonpanoramic'&&selected.p!==0)))clearSelection();
  }
  function clearSelection(){
    selected=null;el('selected-details').hidden=true;el('empty-selection').hidden=false;el('selected-badge').hidden=true;el('nearby-images').hidden=true;
    map.getSource('selected-image').setData({type:'FeatureCollection',features:[]});
  }
  function selectImage(image,{move=false,share=true}={}){
    selected=image;el('empty-selection').hidden=true;el('selected-details').hidden=false;
    el('selected-id').value=image.id;el('selected-date').textContent=dateLabel(image.d);
    el('selected-lat').textContent=image.lat.toFixed(6);el('selected-lon').textContent=image.lon.toFixed(6);
    const badge=el('selected-badge');badge.hidden=false;badge.textContent=image.p===1?'Panoramic':image.p===0?'Nonpanoramic':'Type unknown';badge.classList.toggle('other',image.p===0);
    el('open-mapillary').href='https://www.mapillary.com/app/?pKey='+encodeURIComponent(image.id);el('copy-message').textContent='';
    map.getSource('selected-image').setData({type:'Feature',properties:{},geometry:{type:'Point',coordinates:[image.lon,image.lat]}});
    if(move)map.flyTo({center:[image.lon,image.lat],zoom:18.5,essential:false});
    if(share){const url=new URL(location.href);url.searchParams.set('image',image.id);history.replaceState(null,'',url);}
    if(innerWidth<=850)el('selected-details').scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  async function lookupImage(id){
    const suffix=id.slice(-2).padStart(2,'0');
    if(!lookups.has(suffix)){
      const response=await fetch('data/lookup/'+suffix+'.json');
      if(!response.ok)throw Error('The image lookup file could not load. Please try again.');
      lookups.set(suffix,await response.json());
    }
    const row=lookups.get(suffix).find(r=>r[0]===id);
    return row?{id:row[0],lon:row[1],lat:row[2],p:row[3],d:row[4]}:null;
  }
  async function search(id){
    if(!/^\d{5,24}$/.test(id)){el('search-message').textContent='Enter the numeric Mapillary image ID.';return;}
    el('search-button').disabled=true;el('search-message').textContent='Finding the image location…';
    try{
      const image=await lookupImage(id);
      if(!image){el('search-message').textContent='This ID is not in the Hartford city dataset for the study dates.';return;}
      if((mode==='panoramic'&&image.p!==1)||(mode==='nonpanoramic'&&image.p!==0))setMode('all');
      el('nearby-images').hidden=true;selectImage(image,{move:true});el('search-message').textContent='Image found. Its location is highlighted on the map.';
    }catch(error){el('search-message').textContent=error.message;}
    finally{el('search-button').disabled=false;}
  }
  async function copy(text,message){
    try{await navigator.clipboard.writeText(text);el('copy-message').textContent=message;}
    catch(_){el('copy-message').textContent='Copy was unavailable. Select the image ID or copy this page’s address.';}
  }
  function pickAt(point){
    const box=[[point.x-7,point.y-7],[point.x+7,point.y+7]];
    const hits=map.queryRenderedFeatures(box,{layers:['image-points']});
    if(hits.length){
      const unique=new Map();for(const f of hits){if(!unique.has(f.properties.image_id))unique.set(f.properties.image_id,f);}
      nearby=[...unique.values()].map(f=>({id:f.properties.image_id,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],p:Number(f.properties.p),d:Number(f.properties.d)}));
      nearby.sort((a,b)=>{const pa=map.project([a.lon,a.lat]),pb=map.project([b.lon,b.lat]);return Math.hypot(pa.x-point.x,pa.y-point.y)-Math.hypot(pb.x-point.x,pb.y-point.y)||b.d-a.d;});
      const count=nearby.length;nearby=nearby.slice(0,100);
      const dropdown=el('nearby-select');dropdown.replaceChildren();
      for(const image of nearby){const option=document.createElement('option');option.value=image.id;option.textContent=dateLabel(image.d)+' · '+image.id;dropdown.appendChild(option);}
      el('nearby-images').hidden=count<2;el('overlap-note').textContent=count>100?'Showing the nearest 100 of '+fmt(count)+' images under the click. Search an exact ID to find a specific image.':fmt(count)+' images lie within a small screen area around your click.';
      selectImage(nearby[0]);return;
    }
    const groups=map.queryRenderedFeatures(point,{layers:['image-groups']});
    if(groups.length){
      const group=groups[0],count=group.properties[groupProperty()];
      el('search-message').textContent=fmt(count)+' images in this overview group. Zooming closer…';
      map.flyTo({center:group.geometry.coordinates,zoom:Math.min(17,map.getZoom()+2),essential:false});return;
    }
    const roads=map.queryRenderedFeatures(point,{layers:['road-lines']});
    if(roads.length&&roads[0].properties.name)new maplibregl.Popup().setLngLat(map.unproject(point)).setHTML('<strong>'+escapeHTML(roads[0].properties.name)+'</strong><br>US Census TIGER/Line 2026 reference road').addTo(map);
  }
  async function start(){
    if(location.protocol==='file:'){notice('Open the published website, or serve this folder through a local web server. Direct file opening cannot load the map data.');return;}
    const response=await fetch('data/summary.json');if(!response.ok)throw Error('Dataset details could not load.');summary=await response.json();
    el('header-count').textContent=fmt(summary.image_count)+' image locations';el('pano-count').textContent=fmt(summary.panoramic_count);el('nonpano-count').textContent=fmt(summary.nonpanoramic_count);setMode('all');
    const protocol=new pmtiles.Protocol();maplibregl.addProtocol('pmtiles',protocol.tile);
    const tiles='pmtiles://'+new URL('data/hartford-images.pmtiles',location.href).href;
    const roadsWidth=['interpolate',['linear'],['zoom'],11,.3,14,.8,17,2,20,5];
    map=new maplibregl.Map({container:'map',center:[-72.681,41.765],zoom:12.8,minZoom:10,maxZoom:21,maxBounds:[[-72.91,41.58],[-72.45,41.96]],attributionControl:false,style:{version:8,glyphs:new URL('fonts/',location.href).href+'{fontstack}/{range}.pbf',sources:{
      city:{type:'geojson',data:'data/boundary.geojson'},roads:{type:'geojson',data:'data/roads.geojson'},water:{type:'geojson',data:'data/water.geojson'},images:{type:'vector',url:tiles,attribution:'Image metadata: <a href="https://www.mapillary.com/" target="_blank" rel="noopener">Mapillary</a> · Reference map: <a href="https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html" target="_blank" rel="noopener">US Census Bureau</a>'},'selected-image':{type:'geojson',data:{type:'FeatureCollection',features:[]}}},layers:[
      {id:'background',type:'background',paint:{'background-color':'#edf2f2'}},
      {id:'city-fill',type:'fill',source:'city',paint:{'fill-color':'#fafcfb','fill-opacity':1}},
      {id:'water-fill',type:'fill',source:'water',paint:{'fill-color':'#bddbe5','fill-opacity':.9}},
      {id:'road-lines',type:'line',source:'roads',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['match',['get','class'],'S1100','#b9a77d','S1200','#aeb9bd','#c6d0d2'],'line-width':roadsWidth}},
      {id:'road-labels',type:'symbol',source:'roads',minzoom:14,layout:{'symbol-placement':'line','text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':11,'symbol-spacing':330,'text-max-angle':30,'text-padding':4},paint:{'text-color':'#63767c','text-halo-color':'#ffffff','text-halo-width':1.4}},
      {id:'city-boundary',type:'line',source:'city',paint:{'line-color':'#315c85','line-width':2.1,'line-dasharray':[3,1.5]}},
      {id:'image-groups',type:'circle',source:'images','source-layer':'groups',maxzoom:16,paint:{'circle-color':colors.ink,'circle-radius':['step',['get','all'],5,10,9,100,13,1000,18,10000,23],'circle-opacity':.88,'circle-stroke-color':'#fff','circle-stroke-width':1.8}},
      {id:'group-counts',type:'symbol',source:'images','source-layer':'groups',maxzoom:16,layout:{'text-field':['to-string',['get','all']],'text-font':['Noto Sans Regular'],'text-size':10,'text-allow-overlap':true,'text-ignore-placement':true},paint:{'text-color':'#fff'}},
      {id:'image-points',type:'circle',source:'images','source-layer':'images',minzoom:16,paint:{'circle-color':['match',['get','p'],1,colors.pano,0,colors.non,'#788993'],'circle-radius':['interpolate',['linear'],['zoom'],16,2.1,18,3.6,21,6],'circle-opacity':.72,'circle-stroke-color':'#fff','circle-stroke-width':.5}},
      {id:'selection-ring',type:'circle',source:'selected-image',paint:{'circle-radius':9,'circle-color':'rgba(255,255,255,.15)','circle-stroke-color':'#1c4d88','circle-stroke-width':3}}
    ]}});
    map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-right');map.addControl(new maplibregl.AttributionControl({compact:false}),'bottom-right');
    map.on('error',event=>{console.error(event.error);notice('A map layer could not load. Refresh this page to retry. The reference map is hosted with the website.');});
    map.on('load',()=>{ready=true;setMode(mode);map.fitBounds([[summary.bounds[0],summary.bounds[1]],[summary.bounds[2],summary.bounds[3]]],{padding:45,duration:0});updateZoomLabel();notice('');const id=new URL(location.href).searchParams.get('image');if(id){el('image-search').value=id;search(id);}});
    map.on('zoomend',updateZoomLabel);map.on('click',event=>pickAt(event.point));map.on('mousemove',event=>{if(!ready)return;const hits=map.queryRenderedFeatures(event.point,{layers:['image-points','image-groups']});map.getCanvas().style.cursor=hits.length?'pointer':'';});
    el('search-form').addEventListener('submit',event=>{event.preventDefault();if(ready)search(el('image-search').value.trim());});
    document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
    el('toggle-roads').addEventListener('change',()=>['road-lines','road-labels'].forEach(id=>map.setLayoutProperty(id,'visibility',el('toggle-roads').checked?'visible':'none')));
    el('toggle-boundary').addEventListener('change',()=>map.setLayoutProperty('city-boundary','visibility',el('toggle-boundary').checked?'visible':'none'));
    el('fit-city').addEventListener('click',()=>map.fitBounds([[summary.bounds[0],summary.bounds[1]],[summary.bounds[2],summary.bounds[3]]],{padding:45}));
    el('nearby-select').addEventListener('change',()=>selectImage(nearby.find(i=>i.id===el('nearby-select').value)));
    el('copy-id').addEventListener('click',()=>selected&&copy(selected.id,'Image ID copied.'));
    el('copy-link').addEventListener('click',()=>selected&&copy(location.href,'Location link copied.'));
    window.hartfordAtlas={map,summary,lookupImage,search,setMode,getSelected:()=>selected};
  }
  start().catch(error=>{console.error(error);notice('The map could not start: '+error.message);});
})();
