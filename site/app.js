(() => {
  'use strict';
  const el=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString('en-US');
  const colors={pano:'#008c45',non:'#e31a1c',ink:'#243e51'};
  let map,summary,countySummary,longSteps,cityBuffer,mode='all',year='all',selected=null,nearby=[],ready=false;const lookups=new Map();
  let reviewSteps=[],reviewStepId=null,reviewPopup=null;
  let rulerEnabled=false,rulerPoints=[],restoreDoubleClickZoom=false;
  const notice=message=>{el('map-notice').hidden=!message;el('map-notice').textContent=message||'';};
  const dateLabel=d=>new Date(Number(d)*86400000).toISOString().slice(0,10);
  const pointFilter=()=>{
    const filter=['all',['has','image_id']];
    if(mode!=='all')filter.push(['==',['get','p'],mode==='panoramic'?1:0]);
    if(year!=='all')filter.push(['>=',['get','d'],Date.UTC(Number(year),0,1)/86400000],['<',['get','d'],Date.UTC(Number(year)+1,0,1)/86400000]);
    return filter;
  };
  const sequenceFilter=()=>{
    const filter=['all',['has','sequence_id']];
    if(year!=='all')filter.push(['==',['get','year'],Number(year)]);
    if(mode!=='all')filter.push(['==',['get','p'],mode==='panoramic'?1:0]);
    return filter;
  };
  const matches=image=>(mode==='all'||image.p===(mode==='panoramic'?1:0))&&(year==='all'||dateLabel(image.d).startsWith(year));
  const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function drawRuler(){
    const features=rulerPoints.map(coordinates=>({type:'Feature',properties:{},geometry:{type:'Point',coordinates}}));
    if(rulerPoints.length===2)features.unshift({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:rulerPoints}});
    map.getSource('ruler').setData({type:'FeatureCollection',features});
  }
  function toggleRuler(){
    if(!ready)return;
    rulerEnabled=!rulerEnabled;rulerPoints=[];drawRuler();
    const button=el('ruler-toggle');button.setAttribute('aria-pressed',String(rulerEnabled));
    button.title=rulerEnabled?'Turn off ruler and clear measurement':'Measure distance between two locations';
    el('ruler-result').hidden=!rulerEnabled;el('ruler-distance').textContent='Click the first location.';
    if(rulerEnabled){restoreDoubleClickZoom=map.doubleClickZoom.isEnabled();map.doubleClickZoom.disable();document.querySelectorAll('.maplibregl-popup-close-button').forEach(b=>b.click());}
    else if(restoreDoubleClickZoom)map.doubleClickZoom.enable();
    map.getCanvas().style.cursor=rulerEnabled?'crosshair':'';
  }
  function measureAt(lngLat){
    if(rulerPoints.length===2)rulerPoints=[];
    rulerPoints.push([lngLat.lng,lngLat.lat]);drawRuler();
    if(rulerPoints.length===1)el('ruler-distance').textContent='Click the second location.';
    else{
      const metres=new maplibregl.LngLat(...rulerPoints[0]).distanceTo(new maplibregl.LngLat(...rulerPoints[1]));
      el('ruler-distance').textContent=metres.toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1})+' m';
    }
  }

  function setMode(value){
    mode=value;
    document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    const counts=year==='all'?{all:summary.image_count,panoramic:summary.panoramic_count,nonpanoramic:summary.nonpanoramic_count}:summary.year_counts[year];
    el('selected-count').textContent=fmt(counts[mode]);
    el('selected-count-label').textContent=mode==='all'?'image locations':mode==='panoramic'?'panoramic images':'nonpanoramic images';
    el('pano-count').textContent=fmt(counts.panoramic);el('nonpano-count').textContent=fmt(counts.nonpanoramic);
    if(!ready)return;
    map.setFilter('image-points',pointFilter());
    map.setFilter('sequence-lines',sequenceFilter());
    map.setFilter('long-step-lines',sequenceFilter());
    const groups=new Map();
    for(const f of longSteps.features){const p=f.properties;
      if((year==='all'||p.year===Number(year))&&(mode==='all'||p.p===(mode==='panoramic'?1:0))){
        if(!groups.has(p.step_id))groups.set(p.step_id,[]);groups.get(p.step_id).push(f);
      }
    }
    reviewSteps=[...groups.values()];
    el('long-step-count').textContent=fmt(reviewSteps.length);
    if(reviewStepId&&!groups.has(reviewStepId))clearStepReview();
    updateStepReview();
    if(selected&&!matches(selected))clearSelection();
  }
  function setYear(value){year=value;el('year-filter').value=value;setMode(mode);}

  function clearStepReview(){
    reviewStepId=null;if(reviewPopup){reviewPopup.remove();reviewPopup=null;}
    map.getSource('review-step').setData({type:'FeatureCollection',features:[]});
  }
  function updateStepReview(){
    const index=reviewSteps.findIndex(parts=>parts[0].properties.step_id===reviewStepId);
    el('step-review-status').textContent=!reviewSteps.length?'No steps match these filters.':index<0?'Select Next to review '+fmt(reviewSteps.length)+' steps.':'Step '+(index+1)+' of '+fmt(reviewSteps.length);
    el('step-previous').disabled=!ready||index<=0;
    el('step-next').disabled=!ready||!reviewSteps.length||index===reviewSteps.length-1;
    el('step-review-details').hidden=index<0;
    if(index>=0){const p=reviewSteps[index][0].properties;
      el('step-review-length').textContent=Number(p.step_m).toLocaleString('en-US',{maximumFractionDigits:1})+' m';
      el('step-review-date').textContent=p.date;
      el('step-review-sequence').textContent=p.sequence_id;
    }
  }
  function showStep(id,{move=true,at=null}={}){
    if(!ready)return;
    const parts=reviewSteps.find(group=>group[0].properties.step_id===id);if(!parts)return;
    if(rulerEnabled)toggleRuler();
    reviewStepId=id;el('toggle-long-steps').checked=true;
    map.setLayoutProperty('long-step-lines','visibility','visible');el('long-step-legend').hidden=false;
    map.getSource('review-step').setData({type:'FeatureCollection',features:parts});
    const coordinates=parts.flatMap(f=>f.geometry.coordinates);
    const bounds=coordinates.reduce((b,c)=>b.extend(c),new maplibregl.LngLatBounds(coordinates[0],coordinates[0]));
    if(move)map.fitBounds(bounds,{padding:65,maxZoom:16,duration:500});
    if(reviewPopup)reviewPopup.remove();
    const p=parts[0].properties,shown=parts.reduce((total,f)=>total+Number(f.properties.shown_m),0);
    reviewPopup=new maplibregl.Popup({maxWidth:'310px'}).setLngLat(at||bounds.getCenter()).setHTML('<strong>Long coordinate step</strong><br>Source step: '+Number(p.step_m).toLocaleString('en-US',{maximumFractionDigits:1})+' m<br>Portion inside Hartford city: '+shown.toLocaleString('en-US',{maximumFractionDigits:1})+' m<br>Sequence ID: '+escapeHTML(p.sequence_id)+'<br>Sequence capture date UTC: '+escapeHTML(p.date)+'<br><small>Between consecutive source coordinates. Flagged for review; no geometry was removed.</small>').addTo(map);
    updateStepReview();
  }
  function advanceStep(direction){
    const index=reviewSteps.findIndex(parts=>parts[0].properties.step_id===reviewStepId);
    const target=index<0?0:index+direction;
    if(target>=0&&target<reviewSteps.length)showStep(reviewSteps[target][0].properties.step_id);
  }

  function clearSelection(){
    const url=new URL(location.href);url.searchParams.delete('image');history.replaceState(null,'',url);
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
  async function copy(text,message){
    try{await navigator.clipboard.writeText(text);el('copy-message').textContent=message;}
    catch(_){el('copy-message').textContent='Copy was unavailable. Select the image ID or copy this page’s address.';}
  }
  function pickAt(point){
    const box=[[point.x-7,point.y-7],[point.x+7,point.y+7]];
    const longHits=el('toggle-long-steps').checked?map.queryRenderedFeatures(box,{layers:['long-step-lines']}).filter(f=>(year==='all'||Number(f.properties.year)===Number(year))&&(mode==='all'||Number(f.properties.p)===(mode==='panoramic'?1:0))):[];
    if(longHits.length){showStep(longHits[0].properties.step_id,{move:false,at:map.unproject(point)});return;}
    const hits=el('toggle-points').checked?map.queryRenderedFeatures(box,{layers:['image-points']}).filter(f=>matches({p:Number(f.properties.p),d:Number(f.properties.d)})):[];
    if(hits.length){
      const unique=new Map();for(const f of hits){if(!unique.has(f.properties.image_id))unique.set(f.properties.image_id,f);}
      nearby=[...unique.values()].map(f=>({id:f.properties.image_id,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],p:Number(f.properties.p),d:Number(f.properties.d)}));
      nearby.sort((a,b)=>{const pa=map.project([a.lon,a.lat]),pb=map.project([b.lon,b.lat]);return Math.hypot(pa.x-point.x,pa.y-point.y)-Math.hypot(pb.x-point.x,pb.y-point.y)||b.d-a.d;});
      const count=nearby.length;nearby=nearby.slice(0,100);
      const dropdown=el('nearby-select');dropdown.replaceChildren();
      for(const image of nearby){const option=document.createElement('option');option.value=image.id;option.textContent=dateLabel(image.d)+' · '+image.id;dropdown.appendChild(option);}
      el('nearby-images').hidden=count<2;el('overlap-note').textContent=count>100?'Showing the nearest 100 of '+fmt(count)+' images under the click. Zoom in to separate nearby points.':fmt(count)+' images lie within a small screen area around your click.';
      selectImage(nearby[0]);return;
    }
    const sequences=el('toggle-sequences').checked?map.queryRenderedFeatures(box,{layers:['sequence-lines']}):[];
    if(sequences.length){
      const p=sequences[0].properties;
      new maplibregl.Popup().setLngLat(map.unproject(point)).setHTML('<strong>Sequence line</strong><br>Sequence ID: '+escapeHTML(p.sequence_id)+'<br>Sequence capture date UTC: '+escapeHTML(p.date)+'<br>Type: '+(p.p===1?'Panoramic':p.p===0?'Nonpanoramic':'Unknown')).addTo(map);return;
    }
    const roads=el('toggle-tiger').checked?map.queryRenderedFeatures(box,{layers:['road-lines']}):[];
    if(roads.length){const road=roads[0].properties;new maplibregl.Popup().setLngLat(map.unproject(point)).setHTML('<strong>'+escapeHTML(road.name||'Unnamed road')+'</strong><br>TIGER/Line All Roads, 2026<br>Road ID (LINEARID): '+escapeHTML(road.linearid)+'<br>Road class (MTFCC): '+escapeHTML(road.class)).addTo(map);}
  }
  async function start(){
    if(location.protocol==='file:'){notice('Open the published website, or serve this folder through a local web server. Direct file opening cannot load the map data.');return;}
    const response=await fetch('data/summary.json?v=2');if(!response.ok)throw Error('Dataset details could not load.');summary=await response.json();
    for(const y of Object.keys(summary.year_counts).sort()){const option=document.createElement('option');option.value=y;option.textContent=y==='2026'?'2026 (through Nov 20)':y;el('year-filter').appendChild(option);}
    el('header-count').textContent=fmt(summary.image_count)+' image locations';el('pano-count').textContent=fmt(summary.panoramic_count);el('nonpano-count').textContent=fmt(summary.nonpanoramic_count);setMode('all');
    const countyFiles=await Promise.all(['data/county-sampling/summary.json','data/sequence-long-steps.geojson','data/city-buffer.geojson'].map(async url=>{const r=await fetch(url);if(!r.ok)throw Error('Map reference data could not load.');return r.json();}));
    [countySummary,longSteps,cityBuffer]=countyFiles;
    const bufferBounds=cityBuffer.features[0].properties.bounds;
    const roadsWidth=['interpolate',['linear'],['zoom'],8,.35,11,.65,14,1.5,17,2.7,20,5];
    map=new maplibregl.Map({container:'map',bounds:[[bufferBounds[0],bufferBounds[1]],[bufferBounds[2],bufferBounds[3]]],fitBoundsOptions:{padding:45},minZoom:8,maxZoom:21,attributionControl:false,style:{version:8,glyphs:new URL('fonts/',location.href).href+'{fontstack}/{range}.pbf',sources:{
      'basemap-mask':{type:'geojson',data:'data/basemap-mask.geojson',tolerance:0},'city-buffer':{type:'geojson',data:cityBuffer,tolerance:0},
      'review-step':{type:'geojson',data:{type:'FeatureCollection',features:[]},tolerance:0},'long-steps':{type:'geojson',data:longSteps,tolerance:0},ruler:{type:'geojson',data:{type:'FeatureCollection',features:[]}},county:{type:'geojson',data:'data/county-sampling/county.geojson',attribution:'County boundary: US Census Bureau, 2020'},'county-streets':{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:18,attribution:'County street context: © Esri, HERE, Garmin and the GIS community'},city:{type:'geojson',data:'data/boundary.geojson'},roads:{type:'geojson',data:'data/city-buffer-roads.geojson',tolerance:0,attribution:'Road geometry: US Census Bureau TIGER/Line 2026 All Roads'},sequences:{type:'geojson',data:'data/sequences.geojson',tolerance:0},images:{type:'vector',tiles:[new URL('data/tiles/{z}/{x}/{y}.pbf',location.href).href.replaceAll('%7B','{').replaceAll('%7D','}')],minzoom:10,maxzoom:16,bounds:summary.bounds,attribution:'Image metadata: <a href="https://www.mapillary.com/" target="_blank" rel="noopener">Mapillary</a> · Reference map: <a href="https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html" target="_blank" rel="noopener">US Census Bureau</a>'},'selected-image':{type:'geojson',data:{type:'FeatureCollection',features:[]}}},layers:[
      {id:'background',type:'background',paint:{'background-color':'#edf2f2'}},
      {id:'county-street-context',type:'raster',source:'county-streets'},
      {id:'basemap-outside-buffer',type:'fill',source:'basemap-mask',paint:{'fill-color':'#e2e8e8','fill-opacity':1,'fill-antialias':false}},
      {id:'city-buffer-boundary',type:'line',source:'city-buffer',paint:{'line-color':'#6d7e80','line-width':1.4,'line-dasharray':[2,3]}},
      {id:'county-boundary',type:'line',source:'county',paint:{'line-color':'#19395c','line-width':2,'line-dasharray':[3,1.5]}},
      {id:'road-lines',type:'line',source:'roads',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':['match',['get','class'],'S1100','#a54d21','S1200','#aa7542','#656d75'],'line-width':roadsWidth}},
      {id:'road-labels',type:'symbol',source:'roads',minzoom:14,layout:{'symbol-placement':'line','text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':11,'symbol-spacing':330,'text-max-angle':30,'text-padding':4},paint:{'text-color':'#63767c','text-halo-color':'#ffffff','text-halo-width':1.4}},
      {id:'city-boundary',type:'line',source:'city',paint:{'line-color':'#315c85','line-width':2.1,'line-dasharray':[3,1.5]}},
      {id:'sequence-lines',type:'line',source:'sequences',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#742fc4','line-opacity':.85,'line-width':['interpolate',['linear'],['zoom'],10,1,13,1.4,16,2.5,19,4]}},
      {id:'image-points',type:'circle',source:'images','source-layer':'images',paint:{'circle-color':['match',['get','p'],1,colors.pano,0,colors.non,'#788993'],'circle-radius':['interpolate',['linear'],['zoom'],10,1.1,13,1.7,16,2.7,18,4,21,6],'circle-opacity':1,'circle-stroke-color':'#fff','circle-stroke-width':['interpolate',['linear'],['zoom'],13,0,16,.25,18,.5]}},
      {id:'review-step-halo',type:'line',source:'review-step',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffca28','line-width':11,'line-opacity':.95}},
      {id:'long-step-lines',type:'line',source:'long-steps',layout:{visibility:'none','line-join':'round','line-cap':'round'},paint:{'line-color':'#111111','line-opacity':1,'line-width':['interpolate',['linear'],['zoom'],8,3,13,4,17,6,21,8]}},
      {id:'selection-ring',type:'circle',source:'selected-image',paint:{'circle-radius':9,'circle-color':'rgba(255,255,255,.15)','circle-stroke-color':'#1c4d88','circle-stroke-width':3}},
      {id:'ruler-line',type:'line',source:'ruler',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#192b3c','line-width':2.5,'line-dasharray':[3,2]}},
      {id:'ruler-endpoints',type:'circle',source:'ruler',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':6,'circle-color':'#fff','circle-stroke-color':'#192b3c','circle-stroke-width':2.5}}
    ]}});
    map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-left');map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-right');map.addControl(new maplibregl.AttributionControl({compact:false}),'bottom-right');
    new ResizeObserver(()=>map.resize()).observe(el('map'));
    map.on('error',event=>{console.error(event.error);notice('A map layer could not load. Refresh this page to retry.');});
    map.on('load',()=>{ready=true;el('ruler-toggle').disabled=false;setMode(mode);map.fitBounds([[bufferBounds[0],bufferBounds[1]],[bufferBounds[2],bufferBounds[3]]],{padding:45,duration:0});notice('');const id=new URL(location.href).searchParams.get('image');if(id&&/^\d{5,24}$/.test(id))lookupImage(id).then(image=>{if(image)selectImage(image,{move:true,share:false});}).catch(()=>{});});
    map.on('click',event=>{if(!ready)return;if(rulerEnabled){measureAt(event.lngLat);return;}pickAt(event.point);});map.on('mousemove',event=>{if(!ready)return;if(rulerEnabled){map.getCanvas().style.cursor='crosshair';return;}const hits=map.queryRenderedFeatures(event.point,{layers:['image-points','sequence-lines','long-step-lines']});map.getCanvas().style.cursor=hits.length?'pointer':'';});
    el('ruler-toggle').addEventListener('click',toggleRuler);
    el('year-filter').addEventListener('change',()=>setYear(el('year-filter').value));
    document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
    el('toggle-points').addEventListener('change',()=>{map.setLayoutProperty('image-points','visibility',el('toggle-points').checked?'visible':'none');if(!el('toggle-points').checked)clearSelection();});
    el('toggle-sequences').addEventListener('change',()=>{map.setLayoutProperty('sequence-lines','visibility',el('toggle-sequences').checked?'visible':'none');});
    el('toggle-long-steps').addEventListener('change',()=>{const enabled=el('toggle-long-steps').checked;map.setLayoutProperty('long-step-lines','visibility',enabled?'visible':'none');el('long-step-legend').hidden=!enabled;if(!enabled){clearStepReview();updateStepReview();}});
    el('step-previous').addEventListener('click',()=>advanceStep(-1));
    el('step-next').addEventListener('click',()=>advanceStep(1));
    el('toggle-roads').addEventListener('change',()=>['county-street-context'].forEach(id=>map.setLayoutProperty(id,'visibility',el('toggle-roads').checked?'visible':'none')));
    el('toggle-tiger').addEventListener('change',()=>['road-lines','road-labels'].forEach(id=>map.setLayoutProperty(id,'visibility',el('toggle-tiger').checked?'visible':'none')));
    el('toggle-boundary').addEventListener('change',()=>map.setLayoutProperty('city-boundary','visibility',el('toggle-boundary').checked?'visible':'none'));
    el('toggle-county').addEventListener('change',()=>map.setLayoutProperty('county-boundary','visibility',el('toggle-county').checked?'visible':'none'));
    el('fit-county').addEventListener('click',()=>map.fitBounds([[countySummary.bounds[0],countySummary.bounds[1]],[countySummary.bounds[2],countySummary.bounds[3]]],{padding:45}));
    el('fit-city').addEventListener('click',()=>map.fitBounds([[summary.bounds[0],summary.bounds[1]],[summary.bounds[2],summary.bounds[3]]],{padding:45}));
    el('nearby-select').addEventListener('change',()=>selectImage(nearby.find(i=>i.id===el('nearby-select').value)));
    el('copy-id').addEventListener('click',()=>selected&&copy(selected.id,'Image ID copied.'));
    el('copy-link').addEventListener('click',()=>selected&&copy(location.href,'Location link copied.'));
    window.hartfordAtlas={map,summary,countySummary,lookupImage,setMode,setYear,getSelected:()=>selected};
  }
  start().catch(error=>{console.error(error);notice('The map could not start: '+error.message);});
})();
