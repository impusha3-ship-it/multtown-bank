import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {url, publishableKey} from './docs/config.mjs';
import {advance, createGame, publicView} from './docs/game.mjs';

const code = randomBytes(4).toString('hex').toUpperCase();
const teamKeys = Array.from({length:10}, () => randomBytes(24).toString('hex'));
const host = randomBytes(24).toString('hex');
async function call(op, key = '', payload = {}) {
  const response = await fetch(url + '/rest/v1/rpc/school_summit_room', {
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
async function next() {
  const {state, orders, revision, now} = await call('view',host);
  advance(state,orders,now);
  await call('save',host,{state,visible:publicView(state),revision});
}
await next();
await call('diplomacy',teamKeys[0],{target:1,event:'meet'});
assert.equal((await call('view',teamKeys[1])).diplomacy[0].from,0);
await call('diplomacy',teamKeys[1],{target:0,event:'accept'});
await next();
await call('submit',teamKeys[0],{round:1,order:[{kind:'grow',city:0},{kind:'shield',city:0}]});
const projector = await call('view');
assert.deepEqual(projector.ready,[0]);
assert.equal(projector.state,null);
assert.equal(projector.orders,null);
assert.equal(projector.teamKeys,null);
assert.equal((await call('view',teamKeys[1])).order,null);
await assert.rejects(call('save',teamKeys[0],{}),/ведущий/);
await next();
assert.equal((await call('view')).view.countries[0].cities[0].life,60);
const country = await call('view',teamKeys[0]);
assert.equal(country.team.cash,550);
assert.equal(country.team.cities[0].shield,true);
console.log('Общая комната проверена. Переговоры, приказ, итоги и разделение доступа работают.');
