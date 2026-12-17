import {namedCity} from './atlas-data.mjs?v=7';

export const countries = ['Аврора','Бореалия','Вега','Гелиос','Дельта','Зенит','Ирида','Кварц','Лира','Орион'];
export const countryLabel = (id,lineup) => countries[id] ? (Number(id)+1) + '. ' + (lineup?.[id]?.name || countries[id]) : 'Неизвестная страна';
export const cityLabel = (id,index,lineup) => lineup?.[id]?.cities[index]?.name || namedCity(id,index);
export const townLabel = (id,index,lineup) => lineup?.[id]?.cities[index]?.name ? cityLabel(id,index,lineup) : 'город ' + (index+1);
export const actions = {
  grow: ['Развить город',150,'+10 п. п. жизни, максимум 100%'],
  shield: ['Поставить щит',300,'Защита с этого раунда от одного удара'],
  tech: ['Открыть ядерную технологию',150,'Бомбы доступны со следующего раунда. Экология −3 п. п.'],
  bomb: ['Произвести бомбу',150,'Готова со следующего раунда. Экология −2 п. п.'],
  strike: ['Запустить бомбу',0,'Расходует готовую бомбу. Экология −4 п. п. при любом исходе'],
  eco: ['Экопрограмма',50,'Экология +3 п. п.'],
  intel: ['Разведка',100,'Бюджет и арсенал цели после итогов'],
  sanction: ['Ввести санкции',0,'−10% к доходу цели до отмены, общий предел −60%'],
  lift: ['Снять санкции',0,'Снимает собственные санкции'],
  aid: ['Финансовая помощь',0,'Тайный перевод после списания расходов'],
};
export const durations = { talks:600, results:120, debate:420 };
const legacyDurations = { talks:480, orders:300, results:120, debate:300 };
const practiceDurations = { talks:90, results:30 };
export const phaseLabels = { lobby:'Сбор команд', talks:'Переговоры', orders:'Приказы', results:'Итоги раунда', debate:'Дебаты', end:'Финал' };
export const average = country => country.cities.reduce((sum, city) => sum + city.life, 0) / 4;
export const living = country => country.cities.some(city => city.life > 0);

export function applyAllianceChanges(alliances, events = []) {
  const updated = [...alliances];
  for (const {from,to,event} of events) {
    if (event !== 'confirm' && event !== 'break') continue;
    const index = updated.findIndex(([a,b]) => (a === from && b === to) || (a === to && b === from));
    if (event === 'confirm' && index < 0) updated.push([from,to]);
    if (event === 'break' && index >= 0) updated.splice(index,1);
  }
  return updated;
}
export const price = item => item.kind === 'aid' ? item.amount : actions[item.kind]?.[1];
export const income = (game, id) => {
  const sanction = Math.min(6, game.sanctions.filter(([, target]) => target === id).length);
  return Math.floor(average(game.countries[id]) * 8 * game.ecology * (10-sanction) / 1000);
};
export function createGame(setup) {
  return {
    session:crypto.randomUUID(), round:1, phase:'lobby', deadline:null, paused:null, ecology:100, sanctions:[], alliances:[], log:[],
    history:[], practice:false, final:false, regulation:2, prepared:setup?.prepared ?? [],
    countries:countries.map((name,id) => ({
      name:setup?.countries[id]?.name || name, cash:1000, tech:0, bombs:[], intel:[], aidReceipts:[], roundIncome:null,
      cities:Array.from({length:4}, (_,index) => ({
        life:50, shield:false, name:setup?.countries[id]?.cities[index]?.name,
      })),
    })),
  };
}
export function startPractice(now = Date.now(),setup) {
  const game = createGame(setup);
  game.practice = true;
  game.countries[0].tech = 1;
  game.countries[0].bombs = [1];
  advance(game,{},now);
  return game;
}
export function sampleOrder(id) {
  if (id === 0) return [{kind:'strike',target:1,city:0}];
  if (id === 1) return [{kind:'shield',city:0}];
  return [{kind:'grow',city:0}];
}
export function validate(game, id, order) {
  const error = message => { throw new Error(message); };
  if (!Array.isArray(order) || order.length > 32) error('В приказе допускается до 32 действий.');
  const country = game.countries[id];
  if (!country || (!living(country) && order.length)) error('У страны нет действующих городов.');
  const cities = country.cities.map(city => ({...city}));
  const changes = new Set(), intelligence = new Set();
  let spent = 0, programs = 0, technology = country.tech, newBombs = 0, strikes = 0;
  for (const item of order) {
    if (!item || !Object.hasOwn(actions, item.kind)) error('Неизвестное действие.');
    const {kind, target, city} = item;
    if (['strike','intel','sanction','lift','aid'].includes(kind) &&
      (!Number.isInteger(target) || !game.countries[target] || target === id)) error('Выберите другую страну.');
    if (kind === 'aid' && (!Number.isSafeInteger(item.amount) || item.amount <= 0)) error('Введите целую положительную сумму.');
    spent += price(item);
    if (spent > country.cash) error('Не хватает денег.');
    switch (kind) {
      case 'grow':
      case 'shield':
        if (!Number.isInteger(city) || !cities[city]?.life) error('Выберите целый город.');
        if (kind === 'grow') {
          if (cities[city].life >= 100) error('Город уже развит на 100%.');
          cities[city].life += 10;
        } else {
          if (cities[city].shield) error('У города уже есть щит.');
          cities[city].shield = true;
        }
        break;
      case 'tech':
        if (technology) error('Технология уже открыта или внесена в приказ.');
        technology = game.round;
        break;
      case 'bomb':
        if (!country.tech || country.tech >= game.round) error('Производство доступно в раунде после открытия технологии.');
        if (++newBombs + country.bombs.length > 8) error('В арсенале может быть до восьми бомб.');
        break;
      case 'strike':
        if (!Number.isInteger(city) || !game.countries[target].cities[city]?.life) error('Выберите целый город другой страны.');
        if (++strikes > country.bombs.filter(round => round <= game.round).length) error('Не хватает готовых бомб.');
        break;
      case 'eco':
        if (++programs > 8) error('До восьми экопрограмм за раунд.');
        break;
      case 'intel':
        if (intelligence.has(target)) error('Эту страну уже разведывают в данном приказе.');
        intelligence.add(target);
        break;
      case 'sanction':
      case 'lift': {
        const active = game.sanctions.some(([source, destination]) => source === id && destination === target);
        if (changes.has(target) || (kind === 'sanction' ? active : !active)) error('Это изменение санкций сейчас недоступно.');
        changes.add(target);
        break;
      }
    }
  }
  return spent;
}
export function resolve(game, orders) {
  const strikes = [], surveys = [], impacts = [];
  const publicActors = new Set();
  function report(id,message) {
    publicActors.add(id);
    game.log.push(countryLabel(id,game.countries) + ' · ' + message);
  }
  const startEcology = game.ecology;
  let ecology = startEcology;
  game.log = [];
  for (const [id, country] of game.countries.entries()) {
    const order = Object.hasOwn(orders, id) ? orders[id] : [];
    country.intel = [];
    country.aidReceipts = [];
    try { country.cash -= validate(game, id, order); }
    catch (error) {
      country.intel.push('Приказ отклонён. ' + error.message);
      continue;
    }
  }
  // Incoming aid and simultaneous changes never affect the budget validation of another order.
  const transfers = [];
  for (const [id, country] of game.countries.entries()) {
    if (country.intel.length) continue;
    for (const {kind,target,city,amount} of orders[id] ?? []) {
      switch (kind) {
        case 'grow':
          country.cities[city].life += 10;
          report(id,country.cities[city].name ? 'развитие · ' + cityLabel(id,city,game.countries) : 'развитие города ' + (city+1));
          impacts.push({country:id,city,delta:2.5,type:'growth'});
          break;
        case 'shield': country.cities[city].shield = true; break;
        case 'tech': country.tech = game.round; ecology -= 3; break;
        case 'bomb': country.bombs.push(game.round+1); ecology -= 2; break;
        case 'eco': ecology += 3; break;
        case 'intel': surveys.push([id,target]); break;
        case 'aid': transfers.push([id,target,amount]); break;
        case 'strike':
          strikes.push([id,target,city]);
          country.bombs.splice(country.bombs.findIndex(round => round <= game.round),1);
          ecology -= 4;
          break;
        case 'sanction':
          game.sanctions.push([id,target]);
          report(id,'санкции против страны «' + countryLabel(target,game.countries) + '»');
          break;
        case 'lift':
          game.sanctions = game.sanctions.filter(([source,destination]) => source !== id || destination !== target);
          report(id,'санкции сняты · ' + countryLabel(target,game.countries));
          break;
      }
    }
  }
  for (const [from,target,amount] of transfers) {
    const recipient = game.countries[target];
    recipient.cash += amount;
    recipient.aidReceipts.push({from,amount});
    recipient.aidRound = game.round;
  }
  for (const [source,target,index] of strikes) {
    const country = game.countries[target], city = country.cities[index];
    const outcome = city.shield ? 'удар отражён' : city.life ? 'город разрушен' : 'город уже разрушен';
    if (city.shield) city.shield = false;
    else if (city.life) {
      impacts.push({country:target,city:index,delta:-city.life/4,type:'loss',source});
      city.life = 0;
    }
    publicActors.add(source);
    game.log.push(countryLabel(source,game.countries) + ' → ' + countryLabel(target,game.countries) + ', ' +
      townLabel(target,index,game.countries) + ' · ' + outcome);
  }
  for (const id of game.countries.keys()) {
    if (Object.hasOwn(orders,id) && !publicActors.has(id)) report(id,'приказ обработан');
  }
  for (const [source,target] of surveys) {
    const country = game.countries[target];
    game.countries[source].intel.push(countryLabel(target,game.countries) + ' · бюджет ' + country.cash + ', бомб ' + country.bombs.length +
      ', готовы ' + country.bombs.filter(round => round <= game.round).length);
  }
  game.ecology = Math.max(0, Math.min(100, ecology));
  game.history ??= [];
  game.history.push({round:game.round,ecologyBefore:startEcology,ecology:game.ecology,impacts});
  game.final = game.practice || game.ecology === 0 || game.countries.filter(living).length <= 1 || game.round === 6;
}
export function advance(game, orders = {}, now = Date.now()) {
  switch (game.phase) {
    case 'lobby': game.phase = 'talks'; break;
    case 'talks':
      if (game.regulation !== 2) { game.phase = 'orders'; break; }
      resolve(game, game.practice ? {0:sampleOrder(0),1:sampleOrder(1),...orders} : orders);
      game.phase = 'results';
      break;
    case 'orders':
      resolve(game, game.practice ? {0:sampleOrder(0),1:sampleOrder(1),...orders} : orders);
      game.phase = 'results';
      break;
    case 'results': game.phase = game.practice || game.ecology === 0 || game.countries.filter(living).length <= 1 ? 'end' : 'debate'; break;
    case 'debate':
      if (game.final) game.phase = 'end';
      else {
        game.round++;
        game.phase = 'talks';
        game.countries.forEach((country,id) => {
          country.roundIncome = income(game,id);
          country.cash += country.roundIncome;
        });
      }
      break;
  }
  game.paused = null;
  const schedule = game.regulation === 2 ? (game.practice ? practiceDurations : durations) :
    (game.practice ? {talks:90,orders:90,results:30} : legacyDurations);
  const duration = schedule[game.phase];
  game.deadline = duration ? now + 1000 * duration : null;
}
export function publicView(game) {
  const {session,round,phase,deadline,paused,ecology,sanctions,alliances,log,final,practice,history,regulation} = game;
  return {
    session,round,phase,deadline,paused,ecology,sanctions,alliances,log,final,practice,history,regulation,
    countries:game.countries.map((country,id) => ({
      name:country.name, income:income(game,id), average:average(country),
      cities:country.cities.map(({life,name}) => ({life,name})),
    })),
  };
}
