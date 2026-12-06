import assert from 'node:assert/strict';
import test from 'node:test';
import {realms} from './docs/atlas-data.mjs';
import {markerArt, pointInRealm, portrait, stageFor} from './docs/cities.mjs';
import {realmAtlas, worldAtlas} from './docs/atlas.mjs';
import {createGame, publicView} from './docs/game.mjs';

test('40 городов имеют разные имена и лежат внутри границ своих стран', () => {
  const names = new Set();
  const illustrations = new Set();
  for (const [id,realm] of realms.entries()) {
    assert.ok(pointInRealm(realm.label,realm.path));
    for (const [index,[name,,x,y]] of realm.cities.entries()) {
      names.add(name);
      assert.ok(pointInRealm([x,y],realm.path), name);
      illustrations.add(portrait(id,index,{life:50}).replace(/aria-label="[^"]+"/,''));
    }
  }
  assert.equal(names.size,40);
  assert.equal(illustrations.size,40);
});

test('улучшения меняют каждую иллюстрацию и значок, а разрушение даёт руины', () => {
  for (const [id,realm] of realms.entries()) {
    for (const index of realm.cities.keys()) {
      const levels = [50,60,70,80,90,100];
      assert.equal(new Set(levels.map(life=>portrait(id,index,{life}))).size,6);
      assert.equal(new Set(levels.map(life=>markerArt(id,index,life))).size,6);
      assert.notEqual(markerArt(id,index,0),markerArt(id,index,50));
    }
  }
  assert.equal(stageFor(0).title,'Руины');
});

test('у команды четыре города и приватный щит, у проектора 40 городов без щитов', () => {
  const game=createGame();
  game.countries[0].cities[0].shield=true;
  const local=realmAtlas(0,game.countries[0],{chosen:0,editable:true});
  const global=worldAtlas(publicView(game),{chosen:0,projector:true});
  assert.equal((local.match(/data-do="local-city"/g)??[]).length,4);
  assert.equal((global.match(/data-do="world-city"/g)??[]).length,40);
  assert.match(local,/Действует щит/);
  assert.match(local,/data-do="city-grow" data-team="0"/);
  assert.doesNotMatch(global,/shield-pin|Действует щит/);
});
