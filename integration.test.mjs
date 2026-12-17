import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {url, publishableKey} from './docs/config.mjs';
import {advance, applyAllianceChanges, createGame, publicView} from './docs/game.mjs';

const code = randomBytes(4).toString('hex').toUpperCase();
const teamKeys = Array.from({length:10}, () => randomBytes(24).toString('hex'));
const host = randomBytes(24).toString('hex');
const api = process.env.SUMMIT_TEST_API ?? url;
async function call(op, key = '', payload = {}) {
  const response = await fetch(api + '/rest/v1/rpc/school_summit_room', {
    method:'POST',
    headers:{apikey:publishableKey, 'content-type':'application/json', origin:'https://impusha3-ship-it.github.io'},
    body:JSON.stringify({op, room_code:code, access_key:key, payload}),
    signal:AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'HTTP ' + response.status);
  assert.ok(['*','https://impusha3-ship-it.github.io'].includes(response.headers.get('access-control-allow-origin')));
  return result;
}
const game = createGame();
await call('create', host, {state:game, visible:publicView(game), teamKeys});
assert.deepEqual((await call('view',host)).connected,[]);
await call('view',teamKeys[0]);
await call('view',teamKeys[1]);
assert.deepEqual((await call('view',host)).connected,[0,1]);
assert.deepEqual((await call('view')).connected,[0,1]);
async function next() {
  const {state, orders, revision, now, diplomacy} = await call('view',host);
  state.alliances = applyAllianceChanges(state.alliances,diplomacy ?? []);
  advance(state,orders,now);
  await call('save',host,{state,visible:publicView(state),revision,reset:state.phase === 'talks'});
}
await assert.rejects(next(),/готовности всех десяти команд/);
const makeSetup = id => ({ready:true,name:id === 0 ? 'Новая Эра' : game.countries[id].name,
  cities:['Порт Надежды','Верхний город','Речная долина','Крепость']});
await assert.rejects(call('setup','',makeSetup(0)),/подготовке/);
await assert.rejects(call('setup',teamKeys[0],{...makeSetup(0),cities:['Порт']}),/название каждого города/);
await Promise.all(teamKeys.map((teamKey,id) => call('setup',teamKey,makeSetup(id))));
await call('setup',teamKeys[0],{ready:false});
await assert.rejects(next(),/готовности всех десяти команд/);
await call('setup',teamKeys[0],makeSetup(0));
const lobby = await call('view');
assert.equal(lobby.prepared.length,10);
assert.equal(lobby.view.countries[0].name,'Новая Эра');
assert.equal(lobby.view.countries[0].cities[0].name,'Порт Надежды');
await next();
await assert.rejects(call('setup',teamKeys[0],makeSetup(0)),/подготовке/);
await call('diplomacy',teamKeys[0],{target:1,event:'ally'});
assert.equal((await call('view',teamKeys[1])).diplomacy[0].from,0);
await call('diplomacy',teamKeys[1],{target:0,event:'confirm'});
assert.deepEqual((await call('view')).view.alliances,[]);
assert.equal((await call('view',teamKeys[0])).diplomacy[0].event,'confirm');
await call('submit',teamKeys[0],{round:1,order:[{kind:'grow',city:1}]});
await call('submit',teamKeys[0],{round:1,order:[{kind:'grow',city:0},{kind:'shield',city:0}]});
const projector = await call('view');
assert.deepEqual(projector.ready,[0]);
assert.equal(projector.state,null);
assert.equal(projector.orders,null);
assert.equal(projector.teamKeys,null);
assert.equal((await call('view',teamKeys[1])).order,null);
await assert.rejects(call('save',teamKeys[0],{}),/ведущий/);
await next();
const firstResults = (await call('view')).view;
assert.equal(firstResults.phase,'results');
assert.deepEqual(firstResults.alliances,[[1,0]]);
assert.equal(firstResults.countries[0].cities[0].life,60);
assert.equal(firstResults.countries[0].cities[1].life,50);
await assert.rejects(call('submit',teamKeys[0],{round:1,order:[]}),/закрыты/);
const country = await call('view',teamKeys[0]);
assert.equal(country.team.cash,550);
assert.equal(country.team.cities[0].shield,true);
const scenarios = {
  2: {0:[{kind:'tech'},{kind:'sanction',target:1}],1:[{kind:'aid',target:0,amount:50}]},
  3: {0:[{kind:'bomb'}],1:[{kind:'tech'}]},
  4: {0:[{kind:'strike',target:1,city:0},{kind:'lift',target:1}],1:[{kind:'shield',city:0},{kind:'bomb'}]},
  5: {1:[{kind:'strike',target:0,city:1}],2:[{kind:'eco'},{kind:'intel',target:0}]},
  6: {0:[{kind:'grow',city:0}],1:[{kind:'eco'}]},
};
await next(); // Debates, round 1
await next(); // Talks, round 2
await call('diplomacy',teamKeys[0],{target:1,event:'break'});
for (let round = 2; round <= 6; round++) {
  assert.equal((await call('view')).ready,null);
  const entries = Object.entries(scenarios[round]);
  await Promise.all(entries.map(([id,order]) => call('submit',teamKeys[id],{round,order})));
  await next(); // Results
  const {view} = await call('view');
  assert.equal(view.round,round);
  if (round === 2) {
    assert.equal(view.ecology,97);
    assert.deepEqual(view.sanctions,[[0,1]]);
    assert.deepEqual(view.alliances,[]);
    assert.deepEqual((await call('view',teamKeys[0])).team.aidReceipts,[{from:1,amount:50}]);
    assert.equal(view.countries[0].aidReceipts,undefined);
  }
  if (round === 4) {
    assert.equal(view.countries[1].cities[0].life,50);
    assert.ok(view.log.some(line => line.includes('удар отражён')));
    assert.deepEqual(view.sanctions,[]);
  }
  if (round === 5) { assert.equal(view.countries[0].cities[1].life,0); assert.equal(view.ecology,85); }
  await next(); // Debates
  await next(); // Next round or final
}
const ending = await call('view');
assert.equal(ending.view.phase,'end');
assert.equal(ending.view.round,6);
assert.equal(ending.view.countries[0].average,42.5);
assert.equal(ending.view.history.length,6);
assert.ok(ending.view.history[4].impacts.some(impact => impact.country === 0 && impact.delta === -12.5));
console.log('Готовность команд и шесть раундов через Supabase проверены. Переговоры, приказы, защита, санкции, помощь, разрушение города, экология и разбор работают.');
