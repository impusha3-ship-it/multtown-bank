import {biomes, namedCity, realms} from './atlas-data.mjs?v=7';
import {esc} from './markup.mjs';

const sites = [
  [[47,113],[77,126],[109,127],[148,120],[169,110],[63,93],[144,91],[39,100],[185,116],[123,134],[85,106]],
  [[57,126],[90,126],[116,133],[155,120],[182,110],[71,90],[145,88],[47,102],[164,129],[105,108],[168,99]],
  [[45,111],[64,128],[95,125],[135,133],[170,119],[72,92],[158,92],[182,97],[46,124],[117,104],[191,126]],
  [[41,117],[76,133],[105,123],[147,130],[179,117],[65,96],[150,87],[185,96],[52,130],[128,108],[175,133]],
];
const edge = '#494131';
const lamp = '#f3d996';
const shape = (d, fill, extra = '') => '<path d="' + d + '" fill="' + fill + '" ' + extra + '/>';
const dot = (x,y,r,fill,extra='') => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '" ' + extra + '/>';

export function pointInRealm([x,y], path) {
  let inside = false;
  for (let i=0, j=path.length-1; i<path.length; j=i++) {
    const [xi,yi] = path[i], [xj,yj] = path[j];
    if ((yi > y) !== (yj > y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi) inside = !inside;
  }
  return inside;
}

export function stageFor(life) {
  if (!life) return {level:0,title:'Руины'};
  if (life >= 100) return {level:5,title:'Расцвет'};
  if (life >= 90) return {level:4,title:'Столица'};
  if (life >= 80) return {level:3,title:'Укреплённый город'};
  if (life >= 70) return {level:2,title:'Город'};
  if (life >= 60) return {level:1,title:'Растущее поселение'};
  return {level:0,title:'Поселение'};
}

function block(x,y,w,h,wall,roof,top = 'gable') {
  const left = x-w*.48, right = x+w*.44, front = x+w*.18, depth = w*.22, high = y-h;
  const shell = shape('M'+left+' '+y+'V'+high+'L'+front+' '+(high+depth)+'V'+(y+depth)+'Z',wall) +
    shape('M'+front+' '+(y+depth)+'V'+(high+depth)+'L'+right+' '+high+'V'+y+'Z',wall,'style="filter:brightness(.62)"');
  const gable = shape('M'+(left-2)+' '+(high+1)+'L'+(x-w*.1)+' '+(high-w*.48)+'L'+(right+2)+' '+high+'L'+front+' '+(high+depth+2)+'Z',roof) +
    shape('M'+(x-w*.1)+' '+(high-w*.48)+'L'+front+' '+(high+depth+2)+'L'+(right+2)+' '+high+'Z',roof,'style="filter:brightness(.7)"');
  const flat = shape('M'+left+' '+high+'l'+(w*.25)+' '+(-depth)+'l'+(w*.67)+' '+depth+'L'+front+' '+(high+depth)+'Z',roof);
  const dome = shape('M'+left+' '+high+'Q'+(x-w*.24)+' '+(high-w*.84)+' '+(x+w*.04)+' '+(high-w*.78)+'Q'+(x+w*.42)+' '+(high-w*.66)+' '+right+' '+high+'Q'+x+' '+(high+depth*2)+' '+left+' '+high+'Z',roof) +
    shape('M'+(x+w*.04)+' '+(high-w*.78)+'Q'+(x+w*.26)+' '+(high-w*.15)+' '+(x+w*.12)+' '+(high+depth)+'Q'+(x+w*.38)+' '+(high+depth*.65)+' '+right+' '+high+'Q'+(x+w*.42)+' '+(high-w*.66)+' '+(x+w*.04)+' '+(high-w*.78)+'Z',roof,'style="filter:brightness(.7)"');
  const lit = '<g fill="'+lamp+'"><path d="M'+(x-w*.25)+' '+(high+h*.35)+'q2 -3 4 0v5l-4 -1Z"/><path d="M'+x+' '+(high+h*.62)+'q2 -3 4 0v5l-4 -1Z"/></g>';
  const seams = shape('M'+(left+2)+' '+(y-2)+'L'+(front-2)+' '+(y+depth-2)+'m0 1v-5m-6 1v-4',
    'none','stroke="'+edge+'" opacity=".62" stroke-width=".45"');
  return '<g stroke="'+edge+'" stroke-width=".58" stroke-linejoin="round">'+shell +
    (top==='flat' ? flat : top==='dome' ? dome : gable)+'</g>'+seams+lit;
}

function landmark(type, x,y,level,{wall,roof}, scale=1) {
  const h = 22+level*3;
  const tower = (tx,ty,w,high,cap) => block(tx,ty,w,high,wall,roof,cap);
  const banner = shape('M0 '+(-h-11)+'v-15m0 1l14 3-14 5','none','stroke="'+lamp+'" stroke-width="1.25"');
  let art;
  switch(type) {
    case 'keep':
      art = tower(-12,-1,12,h+5,'flat') + tower(4,4,29,h,'flat') + tower(17,2,12,h+9,'flat') + tower(3,-2,15,h+16,'flat') + banner;
      break;
    case 'spire':
      art = tower(-12,3,17,h-2) + tower(9,4,18,h) + tower(-1,4,14,h+17) +
        shape('M-3 '+(-h-24)+'l3 -13 3 13Z',lamp);
      break;
    case 'harbor':
      art = shape('M-37 12l34 -10 39 5-15 9-44 4Z','#568e93') + tower(-15,2,24,h,'flat') + tower(6,-1,16,h-1) +
        shape('M7 16h26l-8 4H12Zm12 0V-11l10 23Z',lamp) + shape('M-32 6v9h5V1Z',roof);
      break;
    case 'lighthouse':
      art = tower(-12,4,19,h-3) + tower(5,2,14,h+19,'flat') +
        shape('M-4 '+(-h-16)+'l7 -11 10 10-10 5Z',roof) + dot(4,-h-12,3,lamp);
      break;
    case 'gate':
      art = tower(-15,4,15,h+3,'flat') + tower(17,4,15,h+3,'flat') + tower(1,0,26,h-8,'flat') +
        shape('M-8 7V-7Q0 -18 8 -6V7Z',edge) + banner;
      break;
    case 'observatory':
      art = tower(-11,3,19,h-3,'flat') + tower(8,3,26,h+4,'dome') +
        shape('M-1 '+(-h-13)+'l20 -15 3 5-20 14Z',lamp) + dot(13,-h-13,1.8,wall);
      break;
    case 'dome':
      art = tower(-16,3,15,h-5,'dome') + tower(15,4,16,h-2,'dome') + tower(-1,3,32,h+3,'dome') +
        shape('M-2 '+(-h-20)+'l2 -6 2 6-2 2Z',lamp);
      break;
    case 'mill':
      art = tower(14,3,16,h-6) + tower(-4,1,25,h+2) +
        shape('M-7 -16l-22 -13 4 -5 19 14 20 -15 4 5L-2 -15l12 19-4 3L-8 -13l-17 19-5-3Z',wall,'stroke="'+edge+'" stroke-width=".8"') +
        dot(-6,-16,3,lamp);
      break;
    case 'bridge':
      art = shape('M-36 13L12 2l26 7-52 15Z','#689ba2') + tower(-19,4,18,h-4,'flat') + tower(17,1,22,h-4,'flat') +
        shape('M-20 1L12 -8l12 4-31 13Z',roof) + shape('M-14 11Q-6 -4 5 5l-3 5Q-4 7 -8 13Z',edge);
      break;
    case 'market':
      art = tower(0,0,23,h-4,'flat') + tower(-22,8,16,h-11) + tower(20,7,14,h-9) +
        shape('M-31 3l14 -7 13 5-3 6-15 -1-11 3Zm33 4l16 -8 14 5-4 6-17 -2-11 3Z',roof) + banner;
      break;
    case 'grove':
      art = tower(-13,9,16,h-9,'flat') + tower(17,6,20,h-6,'flat') +
        shape('M-3 7l-4 -27 4 -8 5 32Z',wall) + dot(-4,-h+2,13,'#5b7955') +
        dot(7,-h+4,10,'#8ca077') + dot(-13,-h+6,10,'#9bb383') + dot(6,-h,5,lamp);
      break;
    case 'monastery':
      art = tower(-16,2,20,h-6) + tower(12,5,24,h-3) + tower(-1,4,14,h+12) +
        shape('M-5 '+(-h-12)+'l8 -3m-4 -4v11','none','stroke="'+lamp+'" stroke-width="1.1"');
      break;
    case 'foundry':
      art = tower(-14,-3,14,h+8,'flat') + tower(4,4,30,h,'flat') + tower(17,-2,10,h+11,'flat') +
        shape('M-5 9v-13q5 -9 11 0v11Z','#f1a066') + dot(16,-h-13,4,'#a8a691','opacity=".72"') + dot(12,-h-22,5,'#ada793','opacity=".46"');
      break;
    case 'library':
      art = tower(-15,2,14,h,'flat') + tower(15,3,15,h,'flat') + tower(0,5,24,h+6) +
        shape('M-10 5v-15m5 17v-15m6 17v-15m6 18v-15','none','stroke="'+lamp+'" stroke-width="1.2"');
      break;
    case 'obelisk':
      art = tower(-15,5,19,h-5,'flat') + tower(18,6,19,h-5,'flat') +
        shape('M-7 6l4 '+(-h-20)+' 6 -8 6 '+(h+24)+'-8 4Z',wall) +
        shape('M1 7l2 '+(-h-35)+' 6  '+(h+31)+'Z',roof);
      break;
    case 'temple':
      art = tower(0,6,35,h,'flat') + shape('M-22 '+(-h+5)+'L-3 '+(-h-8)+'l24 13-21 7Z',roof) +
        shape('M-12 5v'+(-h+13)+'m7 '+(h-10)+'v'+(-h+13)+'m8 '+(h-11)+'v'+(-h+13),'none','stroke="'+lamp+'" stroke-width="2"');
      break;
    default:
      art = tower(-16,4,18,h,'dome') + tower(17,4,18,h,'dome') + tower(0,5,29,h+7,'dome') + banner;
  }
  return '<g transform="translate('+x+' '+y+') scale('+scale+')">'+art+'</g>';
}

function terrain(realm, id) {
  const {sky,far,land,mark} = biomes[realm.biome];
  const horizon = 57+(id%4)*4;
  const ridge = shape('M0 '+horizon+'L18 '+(horizon-14)+'l18 11 28 -22 31 16 32 -24 26 19 26 -6 26 13 35 -17v60H0Z',far);
  const scene = mark === 'water'
    ? shape('M0 114Q37 81 76 103t76 1 88 4v44H0Z','#5d9694') +
      shape('M0 118q37 -5 67 0m102 20q30 6 60 0M16 138h27m134 -13h34','none','stroke="#b8d7bb" stroke-opacity=".6"')
    : shape('M0 104Q52 75 108 105T240 94v58H0Z',land) +
      shape('M0 117Q59 88 128 125T240 109v43H0Z',realm.ground);
  const details = [];
  for(let i=0;i<11;i++) {
    const x=(i*41+id*17)%230+5, y=49+(i*29+id*13)%86;
    if (y>91 && x>43 && x<197) continue;
    if(mark==='tree') details.push(shape('M'+x+' '+y+'l-5 10h10Z',land));
    else if(mark==='peak'||mark==='snow') details.push(shape('M'+(x-6)+' '+(y+4)+'l5 -7 5 7-4 -1Z',i%3===0?far:realm.wall,'opacity=".65"'));
    else details.push(shape('M'+x+' '+y+'q6 -3 12 0','none','stroke="'+far+'" stroke-width="1.3" opacity=".7"'));
  }
  return '<path d="M0 0h240v152H0Z" fill="'+sky+'"/>'+dot(29+id*17%179,26+id%6,11,realm.wall,'opacity=".49" stroke="'+edge+'" stroke-width=".53"')+
    '<path d="M5 38h41m16 0h71m22 0h39m17 0h22M19 44h41m19 0h62m33 0h47M11 49h32m15 0h23m54 0h96" stroke="'+far+'" opacity=".53" fill="none" stroke-width=".57"/>'+ridge+
    shape('M0 81Q35 55 74 75t78 -1 88 -4v82H0Z',land)+scene+details.join('');
}

export function portrait(country,index,state,change = '') {
  const realm = realms[country], id=country*4+index;
  const [name,type] = realm.cities[index];
  const {life,shield} = state;
  const stage = stageFor(life);
  const buildings = sites[index].slice(0,4+stage.level).map(([x,y],i) =>
    block(x,y,11+(id+i*13)%12,7+(i*11+id*7)%12+(stage.level>2?4:0),realm.wall,realm.roof,i%3===0?'flat':'gable'));
  const circuit = 'M37 118l18 -29 30 -9 44 2 30 -5 37 19 14 29-19 14-50 2-36 7-41 -11Z';
  const city = life
    ? shape(circuit,realm.ground,'stroke="'+edge+'" stroke-width="5.7" stroke-linejoin="round"') +
      shape(circuit,realm.light,'stroke="'+realm.wall+'" stroke-width="'+(1.8+stage.level*.44)+'" stroke-linejoin="round"') +
      shape(circuit,'none','stroke="'+edge+'" stroke-width=".74" stroke-dasharray="2 3.4"') +
      '<path d="M49 117l52 -8 22 17 61 5M82 88l17 19 33 -3 26 -17" fill="none" stroke="'+realm.ground+'" stroke-width="2.6" opacity=".64"/>' +
      buildings.slice(4).join('') + landmark(type,112+index*4,111,stage.level,realm,1.13) + buildings.slice(0,4).join('') +
      (stage.level>=3 ? dot(56,91,3.8,realm.wall)+dot(195,97,3.8,realm.wall)+dot(189,137,3.8,realm.wall) : '') +
      (stage.level===5 ? '<path d="M63 80v14m113 -20v16m-113 -10l11 4-11 3m113 -7l13 3-13 4" fill="'+lamp+'" stroke="'+lamp+'"/>' : '')
    : shape(circuit,'#585247','stroke="#8b8170" stroke-width="2.5" stroke-dasharray="10 5"') +
      sites[index].slice(0,7).map(([x,y],i)=>shape('M'+(x-5)+' '+y+'l3 -'+(5+i%4*3)+' 4 4 5 1 3 6Z',i%2?'#736858':'#74665c')).join('') +
      dot(114,104,17,'#3a3331','opacity=".7"') + dot(110,84,12,'#8b7b6f','opacity=".45"');
  return '<svg class="city-portrait '+(change?'portrait-'+change:'')+'" viewBox="0 0 240 152" role="img" aria-label="'+
    esc(state.name || name)+' · '+stage.title+'">'+terrain(realm,id)+city+
    (shield?'<ellipse cx="123" cy="106" rx="93" ry="42" stroke="#c1dfd0" stroke-width="1.4" fill="none" stroke-dasharray="3 2"/><path d="M43 102Q122 4 201 102" fill="none" stroke="#d3e6cf" opacity=".84"/>':'')+'</svg>';
}

export function markerArt(country,index,life) {
  const realm=realms[country];
  const stage=stageFor(life);
  const art = life ? landmark(realm.cities[index][1],0,-2,stage.level,realm,.72) :
    '<path d="M-19 5l7 -11 7 6 7 -12 7 8 9 -3 4 9-11 4-16 -2Z" fill="#948176" stroke="#312d2f" stroke-width="2"/>';
  const wing = (x,y)=>block(x,y,10,7,realm.wall,realm.roof);
  return '<svg aria-hidden="true" viewBox="-35 -46 70 60"><ellipse cy="5" rx="27" ry="7" fill="#574b32" fill-opacity=".37" stroke="'+
    (life?'#6a593b':'#897a74')+'" stroke-width=".78"/>'+(stage.level>=1?wing(-20,4):'')+art+(stage.level>=3?wing(19,5):'')+
    (stage.level>=5?dot(0,-39,2.4,lamp):'')+'</svg>';
}

export function skyline(country,index,state) {
  return '<figure class="city-tile">'+portrait(country,index,state)+'<figcaption><strong>'+namedCity(country,index)+'</strong></figcaption></figure>';
}

export function cityChange(before, after) {
  if (!before) return '';
  if (before.life && !after.life) return 'fallen';
  if (before.life < after.life) return 'grown';
  if (before.shield && !after.shield) return 'blocked';
  return '';
}
