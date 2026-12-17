import {biomes, namedCity, realms} from './atlas-data.mjs?v=7';
import {cityChange, markerArt, pointInRealm, portrait, stageFor} from './cities.mjs?v=11';
import {countryLabel} from './game.mjs?v=7';
import {esc} from './markup.mjs';

const worldBounds = [0,0,1360,755];
const rivers = [
  'M132 167Q215 143 185 214T236 273', 'M487 65q-39 49 17 75t16 109',
  'M972 100q31 45 -9 63t25 92', 'M134 385q75 -55 126 -21t154 54',
  'M439 271q58 24 55 74t103 35q52 8 54 88', 'M728 229q40 53 24 85t67 114',
  'M1068 263q-32 48 10 92t63 144', 'M116 552q64 3 81 52t143 39',
  'M431 570q70 40 158 19t156 -100', 'M850 493q47 41 92 33t92 71t66 80',
];
const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const polygon = path => path.map(([x,y])=>x+','+y).join(' ');
const xy = (x,y,[left,top,width,height]) => '--x:'+((x-left)/width*100).toFixed(3)+'%;--y:'+((y-top)/height*100).toFixed(3)+'%';
const paper = '#eadab6';

function wash(hex, weight) {
  const channels = [1,3,5].map(offset => Math.round(
    parseInt(hex.slice(offset,offset+2),16)*(1-weight) + parseInt(paper.slice(offset,offset+2),16)*weight,
  ));
  return '#' + channels.map(value=>value.toString(16).padStart(2,'0')).join('');
}

function noise(ix,id) {
  const value = Math.sin(ix*13.486+id*57.17)*43758.5453;
  return value-Math.floor(value);
}

function localBounds(path) {
  const xs=path.map(([x])=>x), ys=path.map(([,y])=>y);
  return [Math.min(...xs)-21,Math.min(...ys)-23,Math.max(...xs)-Math.min(...xs)+42,Math.max(...ys)-Math.min(...ys)+47];
}

function terrainGlyph(x,y,scale,mark,colors,variant) {
  const glyph = mark==='tree' ?
    '<path d="M-5 5l4-7h-3l6-8 5 8H5l4 7H-5Zm6 0v3" fill="'+colors.land+'" stroke="'+colors.far+'" stroke-width=".7"/>' :
    mark==='peak'||mark==='snow' ?
    '<path d="M-12 8L-1 -8 3 -4 7 -10 18 7 11 5 8 8 3 4-2 8Z" fill="'+colors.land+'" stroke="'+colors.far+'" stroke-width=".8"/><path d="M-5 -2l4 -6 4 4 4 -6 5 7-5 -1-4 4-3 -4Z" fill="'+colors.far+'" opacity=".65"/>' :
    mark==='dune' ?
    '<path d="M-12 5Q-4 -8 4 0t15 0M-8 8q6 -7 12 -3m6 -5q2 -2 6 -1" fill="none" stroke="'+colors.far+'" stroke-width="1"/>' :
    '<path d="M-6 7q3 -4 1 -11m3 9Q3 -3 1 -8m4 14q2 -4 1 -10" fill="none" stroke="'+colors.far+'" stroke-width="1.2"/>';
  return '<g transform="translate('+x+' '+y+') scale('+scale+')" opacity="'+(variant%3 ? '.68' : '.46')+'">'+glyph+'</g>';
}

function terrain(id,scope) {
  const realm=realms[id], {path,label,cities}=realm, tone=biomes[realm.biome];
  const [left,top,width,height]=localBounds(path);
  const washFill=wash(realm.light,.34);
  const dryInk=wash(realm.ground,.14);
  const steps=[];
  for(let i=0;i<190;i++) {
    const x=Math.round(left+noise(i*3+1,id)*width), y=Math.round(top+noise(i*3+2,id)*height);
    if(pointInRealm([x,y],path) && !cities.some(([, ,cx,cy])=>Math.hypot(x-cx,y-cy)<23) &&
      Math.hypot(x-label[0],y-label[1])>36 && steps.length<31) {
      steps.push(terrainGlyph(x,y,(.48+noise(i*3+3,id)*.85).toFixed(2),tone.mark,tone,i));
    }
  }
  const outline=polygon(path);
  const roads=cities.map(([, ,x,y])=>'<path d="M'+label[0]+' '+label[1]+'Q'+label[0]+' '+y+' '+x+' '+y+'"/>').join('');
  const towers=path.filter((_,index)=>index%2===0).map(([x,y])=>
    '<path d="M'+(x-4)+' '+(y+3)+'v-6h2v-3h4v3h2v6Z" fill="'+realm.wall+'" stroke="#2b4544" stroke-width="1.2"/>').join('');
  return '<g><defs><clipPath id="'+scope+'-land-'+id+'"><polygon points="'+outline+'"/></clipPath>'+
    '</defs><polygon points="'+outline+'" fill="none" stroke="#675f49" stroke-width="13" stroke-linejoin="round" opacity=".35"/>'+
    '<g clip-path="url(#'+scope+'-land-'+id+')"><rect x="'+left+'" y="'+top+'" width="'+width+'" height="'+height+'" fill="'+washFill+'"/>'+
    '<rect x="'+left+'" y="'+top+'" width="'+width+'" height="'+height+'" fill="url(#'+scope+'-hatch)" opacity=".27"/>'+
    '<polygon points="'+outline+'" fill="none" stroke="'+dryInk+'" stroke-width="16" stroke-linejoin="round" opacity=".25"/>'+
    '<path d="'+rivers[id]+'" fill="none" stroke="#596b65" stroke-width="6.2" opacity=".62"/>'+
    '<path d="'+rivers[id]+'" fill="none" stroke="#9bb7ad" stroke-width="3.3" opacity=".83"/>'+
    steps.join('')+'<g fill="none" stroke="#776342" stroke-width="1.25" stroke-dasharray="2.2 4.2" opacity=".65">'+roads+'</g></g>'+
    '<polygon points="'+outline+'" fill="none" stroke="#4b4634" stroke-width="5.6" stroke-linejoin="round"/>'+
    '<polygon points="'+outline+'" fill="none" stroke="'+wash(realm.wall,.42)+'" stroke-width="2.65" stroke-linejoin="round"/>'+
    '<polygon points="'+outline+'" fill="none" stroke="#58442b" stroke-width="1.15" stroke-dasharray="1.2 7.5" opacity=".86"/>'+
    towers+'</g>';
}

function compass() {
  return '<g transform="translate(1265 638)" fill="#655033" text-anchor="middle" font-family="Georgia">'+
    '<circle r="39" fill="#e1d2aa" stroke="#7b6543" stroke-width="1"/><circle r="29" fill="none" stroke="#937a54" opacity=".5"/>'+
    '<path d="M0 -34l6 27 27 7-27 6-6 27-6 -27-27 -6 27 -7Z"/><path d="M0 -28V0h-26l22 -5Z" fill="#b39866"/>'+
    '<path d="M0 28V0h27L5 5Z" fill="#b39866"/><text y="-47" font-size="15">С</text><text x="49" y="5" font-size="12">В</text>'+
    '<text y="54" font-size="12">Ю</text><text x="-49" y="5" font-size="12">З</text></g>';
}

function chartLines() {
  const bearings=[[43,698],[43,157],[51,44],[540,44],[1018,44],[1308,170],[1320,675]];
  const paths=bearings.map(([x,y])=>'M1265 638L'+x+' '+y).join('');
  const seas=[[90,110],[147,57],[734,104],[747,160],[1244,147],[1283,220],[62,476],
    [288,723],[715,723],[1210,708],[1307,523],[74,731],[779,690],[1188,98]];
  return '<g fill="none" stroke="#776042"><path d="'+paths+'" opacity=".22" stroke-width=".8"/>'+
    '<path d="M18 53H1340M18 720H1340M42 20v715m1268 -715v715" opacity=".64" stroke-width=".8"/>'+
    '<path d="M25 31H1334V732H25Z" opacity=".28" stroke-width=".6"/>'+
    seas.map(([x,y])=>'<path d="M'+x+' '+y+'q6 -4 12 0t12 0m-20 6q6 -4 12 0" opacity=".41" stroke-width=".8"/>').join('')+
    '</g>';
}

function mapBackdrop(ids,scope,bounds) {
  const international=scope!=='local';
  return '<svg class="atlas-terrain" viewBox="'+bounds.join(' ')+'" aria-hidden="true"><defs>'+
    '<pattern id="'+scope+'-hatch" width="10" height="7" patternUnits="userSpaceOnUse"><path d="M1 4l4 -2m2 5l2 -1" stroke="#544626" stroke-opacity=".62" stroke-width=".57"/></pattern>'+
    '</defs>'+(international?chartLines():'')+ids.map(id=>terrain(id,scope)).join('')+(international?compass():'')+'</svg>';
}

export function atlasCover() {
  const labels=realms.map(({label:[x,y]},id)=>'<text x="'+x+'" y="'+(y+6)+'">'+countryLabel(id)+'</text>').join('');
  return '<div class="atlas-cover" aria-hidden="true"><div class="atlas-map" style="--map-ratio:1360/755">'+
    mapBackdrop(realms.map((_,id)=>id),'cover',worldBounds)+
    '<svg class="cover-labels" viewBox="'+worldBounds.join(' ')+'">'+labels+'</svg></div></div>';
}

function cityPin(id,index,state,bounds,scope,selected,change,country) {
  const [defaultName,,x,y]=realms[id].cities[index];
  const name=esc(state.name || defaultName);
  const status=state.life?state.life+'%':'Руины';
  return '<button class="city-pin'+(state.life?'':' ruin-pin')+(state.shield?' shield-pin':'')+(change?' pin-'+change:'')+
    '" type="button" style="'+xy(x,y,bounds)+'" data-do="'+scope+'-city" data-team="'+(id*4+index)+
    '" aria-label="'+country+', '+name+' · '+status+(state.shield?' · щит':'')+'" aria-pressed="'+selected+'">'+
    markerArt(id,index,state.life)+'<span class="pin-caption"><b>'+String(index+1)+'</b><span>'+status+'</span></span>'+
    '<span class="'+(scope==='world'?'pin-name':'pin-local-name')+'" aria-hidden="true">'+name+'</span></button>';
}

function cityDetail(id,index,city,change,country,own=false) {
  const stage = stageFor(city.life);
  return '<section class="atlas-inspector'+(own?' own-inspector':'')+'">'+portrait(id,index,city,change)+
    '<div class="city-detail stack"><p class="eyebrow">'+country+' · Город '+(index+1)+'</p><h3>'+esc(city.name || namedCity(id,index))+'</h3>'+
    '<p class="city-vitals"><strong>'+fmt.format(city.life)+'%</strong> <span>'+stage.title+'</span></p>'+
    (city.income===undefined?'':'<p class="muted">Следующий доход страны · '+fmt.format(city.income)+' $</p>')+
    (city.shield?'<p class="ready-text">Действует щит</p>':'')+
    (own&&city.life?'<div class="row city-shortcuts"><button type="button" class="quiet" data-do="city-grow" data-team="'+index+'">Развить город</button>'+
     '<button type="button" class="quiet" data-do="city-shield" data-team="'+index+'">Поставить щит</button></div>':'')+'</div></section>';
}

export function worldAtlas(view,{chosen=null,previous,ready=[],prepared,projector=false}={}) {
  const ids = realms.map((_,id)=>id);
  const {countries,phase}=view;
  const names=countries.map((_,id)=>esc(countryLabel(id,countries)));
  const [width,height]=worldBounds.slice(2);
  const tags=realms.map((realm,id)=>{
    const own=countries[id];
    const status=phase==='orders' ? (ready.includes(id)?'✓':'·') : (phase==='lobby'&&Array.isArray(prepared)?(prepared.includes(id)?'✓':'·'):'');
    return '<div class="territory-label" style="'+xy(...realm.label,worldBounds)+';--realm-edge:'+realm.wall+
      '"><strong title="'+names[id]+'">'+names[id]+'</strong><span>'+fmt.format(own.average)+'%'+(status?' <b>'+status+'</b>':'')+'</span></div>';
  }).join('');
  const pins=realms.map((realm,id)=>realm.cities.map((_,index)=>{
    const {life,name}=countries[id].cities[index];
    const city={life,name};
    return cityPin(id,index,city,worldBounds,'world',chosen===id*4+index,cityChange(previous?.countries[id]?.cities[index],city),names[id]);
  }).join('')).join('');
  const id = chosen === null ? null : Math.floor(chosen/4), index = chosen === null ? null : chosen%4;
  const detail = id===null ? '' : cityDetail(id,index,{
    life:countries[id].cities[index].life,name:countries[id].cities[index].name,income:countries[id].income,
  },'',names[id]);
  return '<section class="atlas-section'+(projector?' atlas-projection':'')+'" aria-labelledby="world-atlas-title">'+
    '<div class="atlas-bar"><h2 id="world-atlas-title">Карта мира</h2><p class="muted">'+(phase==='orders'?'✓ приказ сдан · ':'')+
    (phase==='lobby'&&Array.isArray(prepared)?'✓ команда готова · ':'')+'Выберите город, чтобы рассмотреть его</p>'+
    (chosen===null?'':'<button type="button" class="quiet" data-do="close-world-city">Закрыть город</button>')+'</div>'+
    '<div class="atlas-scroll" tabindex="0" aria-label="Карта всех стран. На узком экране прокручивается по горизонтали">'+
    '<div class="atlas-map world-map" style="--map-ratio:'+width+'/'+height+'">'+mapBackdrop(ids,'world',worldBounds)+tags+pins+'</div></div>'+
    detail+'</section>';
}

export function realmAtlas(id,own,{chosen=0,previous,editable=false}={}) {
  const realm=realms[id], bounds=localBounds(realm.path);
  const country=esc(countryLabel(id,{[id]:own}));
  return '<div class="realm-atlas stack" style="--realm-edge:'+realm.wall+'">'+
    '<div class="atlas-map local-map" style="--map-ratio:'+bounds[2]+'/'+bounds[3]+'">'+mapBackdrop([id],'local',bounds)+
    realm.cities.map((_,index)=>
      cityPin(id,index,own.cities[index],bounds,'local',chosen===index,cityChange(previous?.cities[index],own.cities[index]),country)).join('')+
    '</div>'+cityDetail(id,chosen,own.cities[chosen],cityChange(previous?.cities[chosen],own.cities[chosen]),country,editable)+'</div>';
}
