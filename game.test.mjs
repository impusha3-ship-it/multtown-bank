import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, resolve, income, publicView, validate } from './docs/game.mjs';

test('доход зависит от жизни, экологии и санкций', () => {
  const game = createGame();
  assert.equal(income(game, 0), 400);
  game.ecology = 80;
  game.sanctions = [[1, 0]];
  assert.equal(income(game, 0), 288);
});

test('технология и бомбы действуют с задержкой, щит срабатывает сразу', () => {
  const game = createGame();
  assert.throws(() => validate(game, 0, [{ kind: 'bomb' }]));
  resolve(game, { 0: [{ kind: 'tech' }] });
  assert.equal(game.ecology, 97);
  game.round++;
  resolve(game, { 0: [{ kind: 'bomb' }] });
  assert.throws(() => validate(game, 0, [{ kind: 'strike', target: 1, city: 0 }]));
  game.round++;
  resolve(game, { 0: [{ kind: 'strike', target: 1, city: 0 }], 1: [{ kind: 'shield', city: 0 }] });
  assert.equal(game.ecology, 91);
  assert.equal(game.countries[1].cities[0].life, 50);
  assert.equal(game.countries[1].cities[0].shield, false);
});

test('публичное табло скрывает финансовую помощь и закрытые данные', () => {
  const game = createGame();
  resolve(game, { 0: [{ kind: 'aid', target: 1, amount: 25 }] });
  const view = publicView(game);
  assert.equal(game.countries[1].cash, 1025);
  assert.equal(view.countries[1].cash, undefined);
  assert.equal(view.countries[1].cities[0].shield, undefined);
  assert.deepEqual(view.log, []);
});
