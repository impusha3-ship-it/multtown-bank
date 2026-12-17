import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, startPractice, advance, resolve, income, publicView, validate, applyAllianceChanges, countryLabel, cityLabel } from './docs/game.mjs';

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

test('получатель видит сумму и отправителя помощи, табло скрывает перевод и закрытые данные', () => {
  const game = createGame();
  resolve(game, { 0: [{ kind: 'aid', target: 1, amount: 25 }] });
  const view = publicView(game);
  assert.equal(game.countries[1].cash, 1025);
  assert.deepEqual(game.countries[1].aidReceipts, [{from:0,amount:25}]);
  assert.deepEqual(game.countries[0].aidReceipts, []);
  assert.equal(view.countries[1].cash, undefined);
  assert.equal(view.countries[1].aidReceipts, undefined);
  assert.equal(view.countries[1].cities[0].shield, undefined);
  assert.deepEqual(view.log, ['1. Аврора · приказ обработан']);
});

test('лента общая: показывает развитие Веги и факт обработки закрытого приказа Авроры', () => {
  const game = createGame();
  resolve(game, {0:[{kind:'shield',city:0}],2:[{kind:'grow',city:0}]});
  assert.deepEqual(publicView(game).log, [
    '3. Вега · развитие города 1',
    '1. Аврора · приказ обработан',
  ]);
  assert.equal(game.countries[0].cities[0].shield,true);
});

test('поступления от нескольких стран сохраняются отдельно от дохода раунда', () => {
  const game = createGame();
  resolve(game,{0:[{kind:'aid',target:2,amount:25}],1:[{kind:'aid',target:2,amount:75}]});
  assert.deepEqual(game.countries[2].aidReceipts,[{from:0,amount:25},{from:1,amount:75}]);
  game.phase = 'debate';
  advance(game);
  assert.equal(game.countries[2].roundIncome,400);
  assert.equal(game.countries[2].cash,1500);
  resolve(game,{});
  assert.deepEqual(game.countries[2].aidReceipts,[]);
});

test('предложение союза остаётся частным до подтверждения, изменения не трогают опубликованные пары', () => {
  const published = [[0,2],[3,4]];
  const pending = [
    {from:0,to:1,event:'ally'},
    {from:5,to:0,event:'meet'},
    {from:0,to:5,event:'accept'},
    {from:2,to:0,event:'break'},
    {from:1,to:0,event:'confirm'},
    {from:0,to:1,event:'confirm'},
  ];
  assert.deepEqual(applyAllianceChanges(published,pending.slice(0,3)),published);
  assert.deepEqual(applyAllianceChanges(published,pending),[[3,4],[1,0]]);
  assert.deepEqual(published,[[0,2],[3,4]]);
});

test('тренировка длится один короткий раунд, после неё зачёт стартует с нуля', () => {
  const game = startPractice(1_000);
  assert.equal(game.deadline,91_000);
  assert.equal(game.phase,'talks');
  advance(game,{0:[{kind:'strike',target:1,city:0}],1:[{kind:'shield',city:0}]},91_000);
  assert.equal(game.phase,'results');
  assert.equal(game.countries[1].cities[0].life,50);
  assert.equal(game.ecology,96);
  advance(game,{},121_000);
  assert.equal(game.phase,'end');
  advance(game,{},211_000);
  assert.equal(game.phase,'end');
  const scoring = createGame();
  advance(scoring,{},211_000);
  assert.equal(scoring.deadline,811_000);
  assert.equal(scoring.ecology,100);
  assert.equal(scoring.countries[0].bombs.length,0);
});

test('зачётный раунд длится 19 минут и выполняет приказы сразу после переговоров', () => {
  const game = createGame();
  advance(game,{},1_000);
  assert.equal(game.deadline,601_000);
  advance(game,{0:[{kind:'grow',city:0}]},601_000);
  assert.equal(game.phase,'results');
  assert.equal(game.countries[0].cities[0].life,60);
  assert.equal(game.deadline,721_000);
  advance(game,{},721_000);
  assert.equal(game.phase,'debate');
  assert.equal(game.deadline,1_141_000);
  advance(game,{},1_141_000);
  assert.equal(game.phase,'talks');
  assert.equal(game.round,2);
});

test('названия и готовность сохраняются в тренировке и на старте зачёта', () => {
  const setup = createGame();
  setup.countries[0].name = 'Новая Эра';
  setup.countries[0].cities[0].name = 'Порт Надежды';
  setup.prepared = [0];
  const game = startPractice(1_000,setup);
  const scoring = createGame(game);
  const view = publicView(scoring);
  assert.deepEqual(scoring.prepared,[0]);
  assert.equal(countryLabel(0,view.countries),'1. Новая Эра');
  assert.equal(cityLabel(0,0,view.countries),'Порт Надежды');
  assert.equal(view.countries[0].cities[0].shield,undefined);
  resolve(scoring,{0:[{kind:'grow',city:0}]});
  assert.match(scoring.log[0],/Новая Эра.*Порт Надежды/);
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
