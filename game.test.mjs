import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, startPractice, advance, resolve, income, publicView, validate } from './docs/game.mjs';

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

test('тренировка длится один короткий раунд, после неё зачёт стартует с нуля', () => {
  const game = startPractice(1_000);
  assert.equal(game.deadline,91_000);
  assert.equal(game.phase,'talks');
  advance(game,{},91_000);
  assert.equal(game.deadline,181_000);
  advance(game,{0:[{kind:'strike',target:1,city:0}],1:[{kind:'shield',city:0}]},181_000);
  assert.equal(game.countries[1].cities[0].life,50);
  assert.equal(game.ecology,96);
  advance(game,{},211_000);
  assert.equal(game.phase,'end');
  advance(game,{},211_000);
  assert.equal(game.phase,'end');
  const scoring = createGame();
  advance(scoring,{},211_000);
  assert.equal(scoring.deadline,691_000);
  assert.equal(scoring.ecology,100);
  assert.equal(scoring.countries[0].bombs.length,0);
});

test('разбор хранит изменения уровня жизни и экологии, без частных данных', () => {
  const game = createGame();
  game.round = 3;
  game.countries[0].bombs = [3];
  resolve(game,{0:[{kind:'strike',target:1,city:0}],1:[{kind:'grow',city:0}]});
  const [history] = publicView(game).history;
  assert.equal(history.ecology,96);
  assert.deepEqual(history.impacts.map(({delta}) => delta),[2.5,-15]);
  assert.equal(history.round,3);
  assert.equal(history.cash,undefined);
});
