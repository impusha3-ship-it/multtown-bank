import {url, publishableKey} from './config.mjs';
import {actions, advance, applyAllianceChanges, countries, countryLabel, cityLabel, createGame, durations, living, phaseLabels, price, publicView, sampleOrder, startPractice, validate} from './game.mjs?v=7';
import {atlasCover, realmAtlas, worldAtlas} from './atlas.mjs?v=11';
import {report} from './report.mjs';
import {esc} from './markup.mjs';

const app = document.querySelector('#app');
const dialog = document.querySelector('#rules');
let room, key, project, activeHash = null, routeVersion = 0, pendingRoute = null;
let data, version, clockOffset = 0, busy = false, draft = [], draftRound, previous;
let setupNames = null;
let orderChanges = 0;
let choice = {kind:'grow',target:0,city:0,amount:50,diplomat:0};
let selectedLocal = 0, selectedWorld = null;
const countryName = id => countryLabel(id,data.view.countries);
const countryText = id => esc(countryName(id));
const cityName = (id,index) => cityLabel(id,index,data.view.countries);
const money = value => Number(value).toLocaleString('ru-RU');
const secret = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), byte => byte.toString(16).padStart(2,'0')).join('');
const link = (code, credential, screen = false) => new URL('#' + new URLSearchParams({
  room:code, ...(credential ? {key:credential} : {}), ...(screen ? {projector:'1'} : {}),
}), location.href).href;
const meter = (value, css = '') => '<div class="meter ' + css + '"><span style="--value:' + Math.max(0,Math.min(100,Number(value)||0)) + '%"></span></div>';
const readDraft = storageKey => {
  try { const saved = sessionStorage.getItem(storageKey); return saved ? JSON.parse(saved) : null; }
  catch { return null; }
};
const draftKey = () => 'summit:' + room + ':' + data.role + ':' + data.view.session + ':' + data.view.round;
const saveDraft = () => sessionStorage.setItem(draftKey(),JSON.stringify(draft));
const combined = view => view.regulation === 2;
const preparationComplete = prepared => countries.every((_,id) => prepared?.includes(id));

async function rpc(op, payload = {}, code = room, token = key) {
  if (!publishableKey) throw new Error('Для общей комнаты требуется настройка Supabase.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),9_000);
  try {
    let response;
    try {
      response = await fetch(url + '/rest/v1/rpc/school_summit_room', {
        method:'POST', headers:{apikey:publishableKey,'Content-Type':'application/json'},
        body:JSON.stringify({op,room_code:code,access_key:token,payload}), signal:controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) throw error;
      throw new Error('Связь с игровой комнатой недоступна. Попробуйте подключиться ещё раз.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Игровая комната вернула ошибку.');
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Игровая комната не ответила за 9 секунд.');
    if (error instanceof SyntaxError) throw new Error('Сервер комнаты временно недоступен. Попробуйте подключиться ещё раз.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
let noticeTimer;
function notice(message) {
  const box = document.querySelector('#notice');
  box.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { box.textContent = ''; },5500);
}
function remaining() {
  const {paused,deadline} = data?.view ?? {};
  return paused ?? (deadline ? Math.max(0,deadline-Date.now()-clockOffset) : null);
}
function clock() {
  const display = document.querySelector('.timer');
  const left = remaining();
  if (!display || left === null) return;
  const seconds = Math.ceil(left/1000);
  display.textContent = String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0');
  const turn = document.querySelector('#live-slot');
  if (turn && data.view.phase === 'debate') {
    const speakers = data.view.countries.flatMap((country,id) => living(country) ? [id] : []);
    const length = combined(data.view) ? durations.debate*1000 : 300000;
    const slot = Math.max(0,Math.floor((length-left)/25000));
    turn.textContent = speakers[slot] !== undefined ? 'Слово стране «' + countryName(speakers[slot]) + '»' : 'Общее обсуждение';
  } else if (turn && data.view.phase === 'talks') {
    const half = combined(data.view) ? durations.talks*500 : 240000;
    turn.textContent = data.view.practice ? 'Обсудите учебный ход' : 'Окно переговоров ' + (left > half ? '1' : '2') + ' из 2';
  }
}
function landing() {
  app.innerHTML = '<div class="layout landing chronicle-gate"><section class="stack"><h1>Мировое<br>господство</h1><p class="intro-line">Дипломатическая игра для десяти стран.</p>' +
    atlasCover() + '</section>' +
    '<div class="stack"><section class="panel stack"><h2>Ведущему</h2><p class="muted">Создайте комнату и раздайте десять ссылок командам.</p><button data-do="create">Создать комнату</button></section>' +
    '<form class="panel stack" id="join"><h2>Войти в комнату</h2><label>Код комнаты<input name="room" required maxlength="8" pattern="[0-9A-Fa-f]{8}" autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="Например, A32F6B90"></label><label>Код команды или ведущего<input name="key" type="password" maxlength="48" autocomplete="off" spellcheck="false" aria-describedby="join-note"></label><p class="muted" id="join-note">Для проектора достаточно кода комнаты. Команда может войти по личной ссылке от ведущего.</p><button>Открыть комнату</button></form></div></div>';
}
function syncLocation() {
  if (activeHash === location.hash) return;
  activeHash = location.hash;
  routeVersion++;
  const params = new URLSearchParams(activeHash.slice(1));
  room = params.get('room');
  key = params.get('key') ?? '';
  project = params.has('projector');
  app.classList.toggle('projector',project);
  data = version = draftRound = previous = undefined;
  draft = [];
  setupNames = null;
  selectedLocal = 0;
  selectedWorld = null;
  if (room) {
    app.innerHTML = '<p class="muted" role="status">Подключаемся к игровой комнате…</p>';
    load();
  } else landing();
  window.scrollTo(0,0);
}
function openRoom(destination) {
  window.history.pushState(null,'',destination);
  syncLocation();
}
function status() {
  const game = data.view;
  const first = game.practice ? 'Тренировочный раунд' : game.phase === 'lobby' ? 'Подготовка' : 'Раунд ' + game.round + ' из 6';
  const phases = ['talks',...(combined(game) ? [] : ['orders']),'results',...(game.practice ? [] : ['debate'])];
  const progress = phases.includes(game.phase) ? '<ol class="phase-track" aria-label="Этапы раунда">' +
    phases.map(phase => '<li' + (phase === game.phase ? ' aria-current="step"' : '') + '>' + phaseLabels[phase] + '</li>').join('') + '</ol>' : '';
  const liveTeams = game.countries.filter(living).length;
  const orders = game.phase === 'orders' ? '<span class="ready-total">Приказы · ' + (data.ready?.length ?? 0) + ' из ' + liveTeams + '</span>' : '';
  const lobbyCount = game.phase === 'lobby' && Array.isArray(data.connected) ? '<span class="ready-total">Подключились · ' +
    data.connected.length + ' из ' + game.countries.length + '</span>' +
    (Array.isArray(data.prepared) ? '<span class="ready-total">Готовы · ' + data.prepared.length + ' из ' + game.countries.length + '</span>' : '') : '';
  return '<div class="status stack"><div class="row spread"><div class="stack"><p class="round-label">' + first + '<span class="room-mark" title="Код комнаты">' + esc(room) + '</span></p><h1>' +
    (game.practice && game.phase === 'end' ? 'Тренировка завершена' : phaseLabels[game.phase]) + '</h1><p class="muted" id="live-slot"></p></div>' +
    (game.deadline ? '<div><div class="timer"></div>' + (game.paused !== null ? '<p class="muted">Пауза</p>' : '') + '</div>' : '') +
    '</div>' + (project ? '<button class="quiet fullscreen" data-do="fullscreen">' + (document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'На весь экран') + '</button>' : '') +
    (progress || lobbyCount ? '<div class="row spread phase-row">' + progress + orders + lobbyCount + '</div>' : '') +
    '<div class="row spread"><strong>Экология мира</strong><span class="mono">' + game.ecology + '%</span></div>' +
    meter(game.ecology,'eco' + (game.ecology < 35 ? ' eco-low' : '')) + '</div>';
}
const accents = ['#9ae3c7','#c7b9ff','#a2d4ff','#ffcc87','#ffc0bb','#98e4ee','#d7ec9b','#e2b3ec','#b1c2ff','#e1b794'];
function publicDiplomacy() {
  const {alliances, sanctions} = data.view;
  return (alliances.length ? '<section class="panel stack public-allies" aria-labelledby="public-allies-title"><h2 id="public-allies-title">Союзы</h2>' +
    '<ul>' + alliances.map(([a,b]) => '<li>' + countryText(a) + ' и ' + countryText(b) + '</li>').join('') + '</ul></section>' : '') +
    (sanctions.length ? '<details class="panel" id="sanctions"><summary>Действующие санкции</summary>' +
      sanctions.map(([a,b]) => '<p>' + countryText(a) + ' → ' + countryText(b) + '</p>').join('') + '</details>' : '');
}
function events() {
  const lines = data.view.log;
  if (!lines.length && data.view.phase !== 'results') return '';
  return '<details class="panel round-events" id="round-events"><summary>События раунда <span class="mono">· ' + lines.length + '</span></summary>' +
    (lines.length ? '<ul class="log" tabindex="0" aria-label="События раунда">' +
      lines.map(line => '<li>' + esc(line) + '</li>').join('') + '</ul>' :
      '<p class="muted">Публичная лента пуста.</p>') + '</details>';
}
function debateCall(phase) {
  return phase === 'debate' ? '<p class="debate-call" role="status">Просьба президентов пройти к общему столу для обсуждения деталей</p>' : '';
}
function host() {
  const {phase, paused, practice} = data.view;
  const gated = preparationComplete(data.prepared) ? '' : ' disabled';
  const controls = phase === 'lobby' ? '<button data-do="practice"' + gated + '>Начать тренировку</button><button class="quiet" data-do="advance"' + gated + '>Начать игру</button>' :
    phase === 'end' ? (practice ? '<button data-do="scoring">Начать зачётную игру</button>' : '') :
    '<button data-do="advance">Следующая фаза</button>';
  return '<section class="panel stack"><div class="row">' + controls +
    (data.view.deadline ? '<button class="quiet" data-do="pause">' + (paused === null ? 'Пауза' : 'Продолжить') + '</button>' : '') +
    '<a href="' + esc(link(room,'',true)) + '" target="_blank" rel="noopener">Открыть проектор</a>' +
    '<button class="quiet" data-do="reset">Сбросить партию</button></div>' +
    '<p class="muted">' + (phase === 'lobby' ? 'Начать можно, когда все десять команд нажмут «Готовы». Тренировка займёт 2 минуты.' :
      practice && phase === 'end' ? 'Начните зачёт, чтобы восстановить все города, бюджеты и экологию.' :
      'Оставьте пульт ведущего открытым, чтобы фазы сменялись по таймеру.') + '</p></section>' +
    '<details class="panel" id="host-links"' + (phase === 'lobby' ? ' open' : '') + '><summary>Подключение команд' +
    (Array.isArray(data.connected) ? ' · ' + data.connected.length + ' из ' + countries.length : '') + '</summary><div class="invite-grid">' +
    data.teamKeys.map((_,id) => '<div class="invite-row"><div><strong>' + countryText(id) + '</strong><p class="' +
      (data.prepared?.includes(id) || data.connected?.includes(id) ? 'ready-text' : 'muted') + '">' +
      (data.prepared?.includes(id) ? 'Готовы' : data.connected?.includes(id) ? (phase === 'lobby' ? 'Выбирают названия' : 'Подключилась') : 'Ждём подключения') +
      '</p></div><div class="row"><button class="quiet" data-do="copy" data-team="' + id + '" aria-label="Скопировать ссылку для страны «' + countryText(id) +
      '»">Ссылка</button><button class="quiet" data-do="qr" data-team="' + id + '" aria-label="Показать QR-код для страны «' + countryText(id) + '»">QR</button></div></div>').join('') +
    '</div></details><details class="panel" id="host-orders"><summary>Приказы ведущего · ' + Object.keys(data.orders).length + '</summary>' +
    Object.entries(data.orders).map(([id,order]) => '<p>' + countryText(id) + ' · ' + order.map(item => esc(actionText(item,Number(id)))).join(', ') + (order.length ? '' : 'пустой приказ') + '</p>').join('') +
    '</details><details class="panel" id="host-private"><summary>Закрытые данные стран</summary><div class="columns">' +
    data.state.countries.map((country,id) => '<div class="log-item"><strong>' + countryText(id) + '</strong><p>Бюджет ' + money(country.cash) +
      ' $ · Бомб ' + country.bombs.length + ' · Щиты ' + (country.cities.flatMap((city,index) => city.shield ? index+1 : []).join(', ') || 'нет') +
      '</p></div>').join('') + '</div></details>';
}
const options = (values, selected) => values.map(([value,label]) =>
  '<option value="' + esc(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
const targetOptions = selected => options(countries.map((_,id) => [id,countryName(id)]).filter(([id]) => id !== data.role-1),selected);
const townOptions = (country,list,selected) => options(list.map((city,id) =>
  [id,(id+1) + '. ' + cityName(country,id) + ' · ' + city.life + '%']).filter(([id]) => list[id].life),selected);
function actionText(item, owner = data.role-1) {
  if (!item || !Object.hasOwn(actions,item.kind)) return 'Неизвестное действие';
  return actions[item.kind][0] + (Number.isInteger(item.target) ? ' · ' + countryName(item.target) : '') +
    (Number.isInteger(item.city) ? ' · ' + cityName(Number.isInteger(item.target) ? item.target : owner,item.city) : '') +
    ' · ' + (price(item) ? money(price(item)) : '0');
}
const actionGroups = [
  ['Города и экология',['grow','shield','eco']],
  ['Ядерная программа',['tech','bomb','strike']],
  ['Внешняя политика',['intel','sanction','lift','aid']],
];
const actionMarks = {
  grow:'M3 19V9l9-5 9 5v10H3Zm5 0v-6h8v6M3 9h18',
  shield:'M12 3 4 7v5c0 4 3 7 8 9 5-2 8-5 8-9V7l-8-4Zm0 4v10',
  eco:'M5 17C3 9 10 5 20 4c0 7-5 14-13 13m0 0-3 3m4-4 8-7',
  tech:'M6 17 17 6m-3 0h3v3M5 7h3m-1-2v4m9 8h4m-2-2v4M3 13h3',
  bomb:'M7 17a6 6 0 1 1 8-8l3-3m-1-3 4 4m-1 0 2-1M8 13h4',
  strike:'M4 20 18 6m-9 0h9v9m-3 5h5m-2-2v4',
  intel:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  sanction:'M3 7h18v10H3zM7 6v12m5-12v12m5-12v12',
  lift:'M3 7h8v10H3zM15 7h6v10h-6m-2-12 2 14',
  aid:'M2 10h13m-4-4 4 4-4 4m11 1H9m4-4-4 4 4 4',
};
const actionMark = kind => '<svg class="action-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="' + actionMarks[kind] + '"/></svg>';
function actionChoices() {
  return '<div class="action-groups" aria-label="Каталог действий">' + actionGroups.map(([group,kinds]) =>
    '<div class="action-group"><h3>' + group + '</h3><div>' + kinds.map(kind => '<button class="action-choice' +
      (kind === choice.kind ? ' selected' : '') + '" data-do="choose" data-kind="' + kind +
      '" aria-pressed="' + (kind === choice.kind) + '">' + actionMark(kind) + '<span class="action-label"><span>' + actions[kind][0] + '</span><small>' +
      (kind === 'aid' ? 'Перевод' : kind === 'strike' ? '1 бомба' : actions[kind][1] === 0 ? 'Бесплатно' : money(actions[kind][1]) + ' $') +
      '</small></span></button>').join('') + '</div></div>').join('') + '</div>';
}
function diplomacy() {
  const id = data.role-1;
  const offers = (data.diplomacy ?? []).filter(item => item.event === 'ally');
  const list = offers.map(({from,to}) => to === id
    ? '<div class="row"><span>' + countryText(from) + ' предлагает союз</span><button data-do="confirm" data-team="' + from + '">Принять союз</button></div>'
    : '<p>Предложение союза отправлено стране «' + countryText(to) + '».</p>').join('');
  return '<section class="panel stack"><h2>Дипломатия</h2><p class="muted">О встречах послы договариваются устно в зале. ' +
    'Подтверждённый союз виден обеим командам сразу и появляется на общей карте после переговоров.</p>' +
    '<label>Страна<select id="diplomat">' + targetOptions(choice.diplomat) + '</select></label><div class="row">' +
    '<button data-do="ally">Предложить союз</button>' +
    '<button class="quiet" data-do="break">Разорвать союз</button></div>' + list + '</section>';
}
function teamAllies(id,game) {
  const partners = pairs => new Set(pairs.flatMap(([a,b]) => a === id ? [b] : b === id ? [a] : []));
  const published = partners(game.alliances);
  const current = game.phase === 'talks' ? partners(applyAllianceChanges(game.alliances,data.diplomacy ?? [])) : published;
  const pending = current.size !== published.size || [...current].some(ally => !published.has(ally));
  return '<div class="team-allies"><strong>Союзники</strong>' +
    (current.size ? '<ul>' + [...current].sort((a,b) => a-b).map(ally =>
      '<li>' + countryText(ally) + '</li>').join('') + '</ul>' : '<span class="muted">Союзов пока нет</span>') +
    (pending ? '<small class="muted">Общий экран обновится после переговоров.</small>' : '') + '</div>';
}
function teamIncome(country) {
  const transfers = country.aidReceipts ?? [];
  if (country.roundIncome == null && !transfers.length) return '';
  return '<div class="team-income"><strong>Поступления в казну</strong><ul>' +
    (country.roundIncome == null ? '' : '<li>Доход от городов · +' + money(country.roundIncome) + ' $</li>') +
    transfers.map(({from,amount}) => '<li>Перевод от страны «' + countryText(from) + '» · +' + money(amount) + ' $</li>').join('') +
    '</ul>' + (transfers.length ? '<small class="muted">Переводы за раунд ' + country.aidRound + '.</small>' : '') + '</div>';
}
function preparation(id) {
  const ready = data.prepared?.includes(id);
  const savedNames = [data.team.name || countries[id],...data.team.cities.map((_,index) => cityName(id,index))];
  const names = ready ? savedNames : setupNames ?? savedNames;
  const field = (label,index) => '<label for="setup-' + index + '">' + label + '<input id="setup-' + index +
    '" name="name" value="' + esc(names[index]) + '" maxlength="28" required' + (ready ? ' readonly' : '') + '></label>';
  return '<form class="panel stack team-setup" id="team-setup"><h2>Подготовка страны №' + (id+1) + '</h2>' +
    '<p class="muted">' + (ready ? 'Названия сохранены. Ждём остальные команды.' :
      'Можете оставить предложенные названия или вписать свои. Затем нажмите «Готовы».') + '</p>' +
    field('Название страны',0) + '<div class="setup-cities">' +
    data.team.cities.map((_,index) => field('Город ' + (index+1),index+1)).join('') +
    '</div><div class="row">' + (ready ? '<button type="button" class="quiet" data-do="edit-setup">Изменить названия</button>' :
      '<button type="submit">Готовы</button>') + '</div></form>';
}
function team() {
  const {team:own,view:game} = data;
  choice.target = choice.target === data.role-1 ? (choice.target+1)%10 : choice.target;
  const id = data.role-1;
  if (game.phase === 'lobby') return preparation(id);
  const editable = living(own) && ['talks','orders'].includes(game.phase);
  const autosave = combined(game);
  const hasTarget = ['strike','aid','intel','sanction','lift'].includes(choice.kind);
  const hasTown = ['shield','strike','grow'].includes(choice.kind);
  const towns = choice.kind === 'strike' ? game.countries[choice.target].cities : own.cities;
  if (hasTown && !towns[choice.city]?.life) choice.city = towns.findIndex(city => city.life);
  const sent = (data.ready ?? []).includes(id);
  const spent = draft.reduce((sum,item) => sum + price(item),0);
  const previewItem = {
    kind:choice.kind, ...(hasTarget ? {target:choice.target} : {}),
    ...(hasTown ? {city:choice.city} : {}), ...(choice.kind === 'aid' ? {amount:choice.amount} : {}),
  };
  let blocked = '';
  try { validate(gameForTeam(),id,[...draft,previewItem]); } catch (error) { blocked = error.message; }
  const instruction = !living(own) ? 'Все города потеряны. Можно участвовать в обсуждении и встречах послов.' :
    game.phase === 'talks' ? (autosave ? 'Договоритесь с другими странами и соберите приказ до конца таймера.' :
      'Договоритесь с другими странами и составьте черновик.') :
    game.phase === 'orders' ? 'Проверьте черновик и подтвердите приказ до конца таймера.' :
    game.phase === 'results' ? 'Посмотрите результаты на общем экране.' :
    game.practice && game.phase === 'end' ? 'Дождитесь начала зачётной игры. Используйте ту же ссылку.' : 'Сверьтесь с общим экраном.';
  const practiceHint = game.practice && editable ? '<div class="action-detail stack"><p><strong>Попробуйте учебный приказ.</strong> ' +
    (id === 0 ? 'У вас уже есть готовая бомба для удара по городу 1 страны «' + countryText(1) + '».' :
      id === 1 ? 'Поставьте щит на город 1, чтобы перехватить учебную бомбу.' : 'Попробуйте развить город 1.') +
    '</p><button class="quiet" data-do="sample">' + (draft.length ? 'Заменить приказ учебным примером' : 'Загрузить учебный приказ') + '</button></div>' : '';
  return '<div class="layout team-layout'+(editable?'':' team-idle')+'"><section class="panel stack team-summary realm-panel" style="--accent:' + accents[id] + '"><div class="row spread"><h2>Страна «' +
    countryText(id) + '»</h2><div class="treasury"><span>Казна</span><strong class="mono">' +
    money(own.cash) + ' $</strong></div></div>' + teamAllies(id,game) + teamIncome(own) + '<p class="muted">' + instruction + '</p>' +
    realmAtlas(id,own,{chosen:selectedLocal,previous:previous?.team,editable}) +
    '<p>Технология · ' + (own.tech ? 'открыта в раунде ' + own.tech : 'закрыта') +
    '</p><p>Готовых бомб · ' + own.bombs.filter(round => round <= game.round).length + ' из ' + own.bombs.length + '</p>' +
    own.intel.map(line => '<p class="muted">' + esc(line) + '</p>').join('') + '</section>' +
    (game.phase === 'talks' ? diplomacy() : '') +
    (editable ? '<section class="panel stack team-order" id="team-order" tabindex="-1"><div class="row spread"><h2>Тайный приказ</h2><span class="budget">Расходы ' +
      money(spent) + ' $ · Остаток ' + money(own.cash-spent) + ' $</span></div>' + practiceHint + actionChoices() +
      '<div class="action-detail stack"><p><strong>' + actions[choice.kind][0] + '.</strong> ' + actions[choice.kind][2] + '</p>' +
      (hasTarget ? '<label>Страна<select id="target">' + targetOptions(choice.target) + '</select></label>' : '') +
      (hasTown ? '<label>Город<select id="city">' + townOptions(choice.kind === 'strike' ? choice.target : id,towns,choice.city) + '</select></label>' : '') +
      (choice.kind === 'aid' ? '<label>Сумма<input id="amount" name="amount" type="number" inputmode="numeric" min="1" value="' + esc(choice.amount ?? '') + '"></label>' : '') +
      (blocked ? '<p class="muted">' + esc(blocked) + '</p>' : '') +
      '<button class="quiet" data-do="add"' + (blocked && choice.kind !== 'aid' ? ' disabled' : '') + '>Добавить действие</button></div><div>' +
      (draft.length ? '<h3>В приказе · ' + draft.length + '</h3>' : '<p class="muted">Приказ пока пуст.</p>') +
      draft.map((item,index) => '<div class="row spread order-item"><span>' + esc(actionText(item)) +
      '</span><button aria-label="Убрать действие ' + (index+1) + '" class="quiet" data-do="remove" data-team="' + index + '">Убрать</button></div>').join('') +
      '</div>' + (autosave ? '<p class="muted">Действия сохраняются сразу и выполняются после переговоров.</p>' :
      game.phase === 'orders' ? '<button data-do="submit">' + (sent ? 'Обновить сданный приказ' : 'Подтвердить приказ') +
      '</button>' + (sent ? '<p class="muted">Приказ принят. Изменения вступят в силу после повторного подтверждения.</p>' : '') :
      '<p class="muted">Черновик можно подтвердить в фазе приказов.</p>') + '</section>' : '') + '</div>';
}
function capture() {
  for (const field of Object.keys(choice)) {
    const element = document.getElementById(field);
    if (element && field === 'amount') choice.amount = element.value === '' ? null : Number(element.value);
    else if (element && element.value !== '') choice[field] = field === 'kind' ? element.value : Number(element.value);
  }
}
function draw() {
  const mapScroll = app.querySelector('.atlas-scroll')?.scrollLeft ?? 0;
  const eventScroll = app.querySelector('.round-events .log')?.scrollTop ?? 0;
  const existingDetails = new Set([...app.querySelectorAll('details')].map(element => element.id));
  const opened = new Set([...app.querySelectorAll('details[open]')].map(element => element.id));
  const focused = document.activeElement;
  const savedAction = focused?.closest('button[data-do]');
  const focusedId = focused?.id;
  const selection = focusedId?.startsWith('setup-') && focused instanceof HTMLInputElement ?
    [focused.selectionStart,focused.selectionEnd] : null;
  const atlas = (data.view.phase === 'end' && !data.view.practice) ? '' : worldAtlas(data.view,{
    chosen:selectedWorld,previous:previous?.view,ready:data.ready ?? [],prepared:data.prepared,projector:project,
  });
  const scene = events();
  const results = data.view.phase === 'results';
  const announcement = debateCall(data.view.phase);
  const after = results ? '' : scene;
  if (project && atlas && data.role === null) {
    app.innerHTML = announcement + '<div class="projector-deck"><aside class="projector-hud stack">' + status() +
      (results ? scene : '') + publicDiplomacy() + after + '</aside>' + atlas + '</div>';
  } else {
    app.innerHTML = '<div class="stack">' + status() + announcement + (results ? scene : '') + (data.role === 0 ? host() : data.role > 0 ? team() : '') +
      report(data.view) + (atlas && data.role > 0 ? '<details class="panel atlas-fold" id="world-fold"><summary>Общая карта мира</summary>'+atlas+'</details>' : atlas) +
      publicDiplomacy() + after + '</div>';
  }
  for (const id of existingDetails) document.getElementById(id)?.toggleAttribute('open',opened.has(id));
  if (app.querySelector('.atlas-scroll')) app.querySelector('.atlas-scroll').scrollLeft = mapScroll;
  if (app.querySelector('.round-events .log')) app.querySelector('.round-events .log').scrollTop = eventScroll;
  if (focusedId && focusedId !== 'app') document.getElementById(focusedId)?.focus({preventScroll:true});
  else if (savedAction) [...app.querySelectorAll('button[data-do]')].find(button =>
    ['do','kind','team'].every(attr => button.dataset[attr] === savedAction.dataset[attr]))?.focus({preventScroll:true});
  if (selection) document.getElementById(focusedId)?.setSelectionRange(...selection);
  clock();
}
async function load() {
  const requestRoute = routeVersion;
  const changes = orderChanges;
  if (!room || pendingRoute === requestRoute) return;
  pendingRoute = requestRoute;
  try {
    const fresh = await rpc('view');
    if (requestRoute !== routeVersion || changes !== orderChanges) return;
    clockOffset = fresh.now-Date.now();
    const signature = JSON.stringify([fresh.view,fresh.ready,fresh.prepared,fresh.connected,fresh.diplomacy,fresh.team,fresh.order,
      fresh.role === 0 ? fresh.revision : null]);
    if (data) capture();
    previous = data?.view?.session === fresh.view.session && data.view.phase !== 'results' && fresh.view.phase === 'results' ? data : null;
    data = fresh;
    if (data.role > 0) {
      if (combined(data.view)) draft = data.order ?? [];
      else if (draftRound !== draftKey()) {
        draftRound = draftKey();
        draft = readDraft(draftKey()) ?? data.order ?? [];
      }
    }
    if (version !== signature) { version = signature; draw(); previous = null; }
    else clock();
  } catch (error) {
    if (requestRoute !== routeVersion) return;
    if (!data) app.innerHTML = '<section class="panel stack"><h2>Комната недоступна</h2><p>' + esc(error.message) +
      '</p><div class="row"><button data-do="retry-room">Повторить подключение</button><a href="./">К входу</a></div></section>';
    else notice('Связь с комнатой потеряна. Повторяем подключение.');
  } finally {
    if (pendingRoute === requestRoute) pendingRoute = null;
  }
}
function gameForTeam() {
  const game = structuredClone(data.view);
  game.countries[data.role-1] = data.team;
  return game;
}
async function showQr(teamId) {
  const {default:qrFactory} = await import('./vendor/qrcode.mjs');
  const invite = link(room,data.teamKeys[teamId]);
  const qr = qrFactory(0,'M');
  qr.addData(invite);
  qr.make();
  const country = countryName(teamId);
  const canvas = document.querySelector('#invite-canvas');
  const size = qr.getModuleCount();
  const pixel = 6, margin = 4;
  canvas.width = canvas.height = (size + margin*2)*pixel;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#000';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row,col)) ctx.fillRect((col+margin)*pixel,(row+margin)*pixel,pixel,pixel);
    }
  }
  canvas.setAttribute('aria-label','QR-код для страны «' + country + '»');
  document.querySelector('#invite-link').href = invite;
  document.querySelector('#invite-title').textContent = country;
  document.querySelector('#invite-qr').showModal();
}
async function command(action, teamId, automatic = false) {
  if (busy) return;
  busy = true;
  try {
    if (action === 'fullscreen') {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      return;
    }
    if (action === 'create') {
      const requestRoute = routeVersion;
      const state = createGame(), credential = secret(24), code = secret(4).toUpperCase();
      await rpc('create',{state,visible:publicView(state),teamKeys:countries.map(() => secret(24))},code,credential);
      if (requestRoute === routeVersion) openRoom(link(code,credential));
      return;
    }
    if (action === 'copy') {
      const invite = link(room,data.teamKeys[teamId]);
      try { await navigator.clipboard.writeText(invite); notice('Ссылка команды скопирована.'); }
      catch { window.prompt('Ссылка команды',invite); }
      return;
    }
    if (action === 'qr') { await showQr(teamId); return; }
    if (['sample','add','remove'].includes(action)) {
      capture();
      let candidate;
      if (action === 'sample') candidate = sampleOrder(data.role-1);
      else if (action === 'remove') candidate = draft.filter((_,index) => index !== teamId);
      else {
        const fields = {
          grow:['city'],shield:['city'],tech:[],bomb:[],eco:[],strike:['target','city'],
          intel:['target'],sanction:['target'],lift:['target'],aid:['target','amount'],
        };
        const item = {kind:choice.kind};
        for (const field of fields[choice.kind]) item[field] = choice[field];
        candidate = [...draft,item];
      }
      if (combined(data.view)) {
        const requestRoute = routeVersion;
        const round = data.view.round;
        validate(gameForTeam(),data.role-1,candidate);
        await rpc('submit',{round,order:candidate});
        if (requestRoute !== routeVersion || data.view.phase !== 'talks' || data.view.round !== round) return;
        orderChanges++;
        data.order = candidate;
      }
      draft = candidate;
      if (!combined(data.view)) saveDraft();
      draw();
      return;
    }
    if (action === 'submit') {
      validate(gameForTeam(),data.role-1,draft);
      await rpc('submit',{round:data.view.round,order:draft});
      notice('Приказ принят.');
    } else if (action === 'setup' || action === 'edit-setup') {
      await rpc('setup',action === 'setup' ? teamId : {ready:false});
      setupNames = null;
    } else if (['ally','confirm','break'].includes(action)) {
      const target = teamId ?? Number(document.querySelector('#diplomat').value);
      await rpc('diplomacy',{target,event:action});
      notice('Действие принято.');
    } else {
      const latest = await rpc('view');
      if (automatic && (latest.view.paused !== null || !latest.view.deadline || latest.view.deadline > latest.now)) return;
      const reset = ['reset','practice','scoring'].includes(action);
      if (action === 'reset' && !window.confirm('Сбросить города, бюджет, экологию и приказы этой комнаты?')) return;
      if (action === 'practice' && latest.view.phase !== 'lobby') return;
      if (action === 'scoring' && (!latest.view.practice || latest.view.phase !== 'end')) return;
      if (latest.view.phase === 'lobby' && ['practice','advance'].includes(action) && !preparationComplete(latest.prepared)) {
        throw new Error('Дождитесь готовности всех десяти команд.');
      }
      const state = action === 'practice' ? startPractice(latest.now,latest.state) : reset ? createGame(latest.state) : latest.state;
      if (!state) return;
      if (action === 'reset') state.prepared = [];
      if (action === 'advance') {
        if (state.phase === 'lobby') state.regulation = 2;
        state.alliances = applyAllianceChanges(state.alliances,latest.diplomacy ?? []);
        advance(state,latest.orders,latest.now);
      } else if (action === 'scoring') advance(state,{},latest.now);
      else if (action === 'pause') {
        if (state.paused === null) state.paused = Math.max(0,state.deadline-latest.now);
        else { state.deadline = latest.now+state.paused; state.paused = null; }
      }
      await rpc('save',{
        state,visible:publicView(state),revision:latest.revision,reset:reset || (state.phase === 'talks' && action === 'advance'),
      });
    }
    await load();
  } catch (error) { notice(error.message); }
  finally { busy = false; }
}
app.addEventListener('click', event => {
  const button = event.target.closest('button[data-do]');
  const action = button?.dataset.do;
  const index = Number(button?.dataset.team);
  if (action === 'retry-room') {
    if (pendingRoute !== routeVersion) {
      button.disabled = true;
      button.textContent = 'Подключаемся…';
    }
    load();
    return;
  }
  if (action === 'world-city' || action === 'local-city' || action === 'close-world-city') {
    capture();
    if (action === 'local-city') selectedLocal = index%4;
    else selectedWorld = action === 'close-world-city' || selectedWorld === index ? null : index;
    draw();
    if (selectedWorld !== null && action === 'world-city' && !project) app.querySelector('.atlas-inspector:not(.own-inspector)')?.scrollIntoView({block:'nearest'});
    return;
  }
  if (action === 'city-grow' || action === 'city-shield') {
    capture();
    choice.kind = action === 'city-grow' ? 'grow' : 'shield';
    choice.city = index;
    draw();
    const citySelect = document.querySelector('#city');
    citySelect?.focus();
    citySelect?.scrollIntoView({block:'nearest'});
    return;
  }
  if (action === 'choose') {
    capture();
    choice.kind = button.dataset.kind;
    draw();
    app.querySelector('.action-choice[aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  if (button) {
    command(button.dataset.do, button.dataset.team === undefined ? undefined : Number(button.dataset.team));
    return;
  }
  if (selectedWorld !== null && !event.target.closest('.atlas-inspector, a, summary, input, select, label')) {
    selectedWorld = null;
    draw();
  }
});
app.addEventListener('change', event => {
  if (Object.hasOwn(choice,event.target.id)) {
    capture();
    if (['target','city'].includes(event.target.id)) draw();
  }
});
app.addEventListener('input',event => {
  const form = event.target.closest('#team-setup');
  if (form) setupNames = new FormData(form).getAll('name');
});
app.addEventListener('submit',event => {
  if (event.target.id === 'team-setup') {
    event.preventDefault();
    if (data.prepared?.includes(data.role-1)) return;
    const [name,...cities] = new FormData(event.target).getAll('name').map(value => value.trim());
    if (!name || cities.some(city => !city)) { notice('Введите названия страны и всех четырёх городов.'); return; }
    command('setup',{ready:true,name,cities});
    return;
  }
  if (event.target.id !== 'join') return;
  event.preventDefault();
  const form = new FormData(event.target);
  const credential = form.get('key').trim();
  openRoom(link(form.get('room').trim().toUpperCase(),credential,!credential));
});
document.querySelector('#show-rules').onclick = () => dialog.showModal();
document.querySelector('#hide-rules').onclick = () => dialog.close();
document.addEventListener('fullscreenchange', () => {
  const button = document.querySelector('.fullscreen');
  if (button) button.textContent = document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'На весь экран';
});
document.querySelector('.skip').onclick = event => {
  event.preventDefault();
  app.focus();
  app.scrollIntoView({block:'start'});
};
document.querySelector('#rule-content').innerHTML = '<nav class="help-nav" aria-label="Разделы справки">' +
  '<a href="#help-start">Быстрый старт</a><a href="#help-actions">Действия и цены</a><a href="#help-economy">Доход и санкции</a></nav>' +
  '<h3 id="help-start">Быстрый старт</h3><div class="help-roles"><section><h4>Команда</h4><p>Откройте личную ссылку. ' +
  'На подготовке можно назвать страну и четыре города. Нажмите «Готовы». Во время переговоров соберите приказ из карточек действий. Сайт автоматически сохраняет каждое изменение.</p></section>' +
  '<section><h4>Ведущий</h4><p>Создайте комнату, покажите каждой команде её QR-код или отправьте личную ссылку. Дождитесь готовности всех десяти команд и откройте проектор. ' +
  'Пауза останавливает таймер, а «Следующая фаза» переводит игру вручную.</p></section>' +
  '<section><h4>Проектор</h4><p>Откройте публичную ссылку на отдельном экране и нажмите «На весь экран». ' +
  'Там видны города, экология, готовность команд и события раунда.</p></section></div>' +
  '<h3>Как читать карту</h3><p>Стены очерчивают границы стран. Крупная подпись показывает средний уровень жизни страны. ' +
  'Выберите городской значок, чтобы увидеть его имя и рисунок. При развитии вырастают кварталы и укрепления. ' +
  'Разрушенный город превращается в руины. Щиты отмечены только в кабинете своей страны.</p>' +
  '<h3>Цель и старт</h3><p>У страны четыре города с уровнем жизни 50% и 1 000 игровых долларов. ' +
  'Побеждает страна с самым высоким средним уровнем жизни по четырём городам. Уничтоженный город считается за 0%. При равенстве победа общая.</p>' +
  '<h3>Как проходит раунд</h3><p>10 минут на переговоры и подготовку приказов, 2 на итоги и 7 на дебаты. На переговоры выходит один посол от страны. ' +
  'О встречах послы договариваются устно. Союз обе стороны подтверждают на сайте. Список союзников находится под названием страны, а на общем экране союзы появляются после переговоров. ' +
  'Секретарь составляет один приказ от всей команды, до 32 действий. Сохранённые действия выполняются по окончании переговоров. Пустой приказ сохраняет средства. События открываются нажатием на заголовок ленты. ' +
  'В дебатах у каждой страны с целыми городами 25 секунд, затем идёт общее обсуждение.</p><h3 id="help-actions">Действия и цены</h3><table><thead><tr><th>Действие</th><th>Цена</th><th>Результат</th></tr></thead><tbody>' +
  Object.entries(actions).map(([kind,[label,cost,description]]) => '<tr><td>' + label + '</td><td>' + (kind === 'aid' ? 'Сумма перевода' : cost) + '</td><td>' + description + '</td></tr>').join('') +
  '</tbody></table><h3 id="help-economy">Доход и санкции</h3><p>Со второго раунда доход равен сумме уровня жизни четырёх городов, умноженной на 2, долю экологии и остаток после санкций. ' +
  'При экологии 80% и штрафе 10% четыре стартовых города приносят 400 × 0,8 × 0,9 = 288. Остаток бюджета переносится.</p>' +
  '<h3>Удары и экология</h3><p>Сначала выполняются покупки и защита, затем удары. Щит расходуется на первый удар. Город без щита уничтожается навсегда. ' +
  'Команда без городов продолжает обсуждение, её приказы закрываются. Изменения экологии складываются, затем значение ограничивается диапазоном 0–100%. ' +
  'При 0% экологии победителя нет. При одной стране с целыми городами или отсутствии целых городов партия может завершиться досрочно.</p>' +
  '<h3>Что видят другие страны</h3><p>Публичны уровень жизни, экология, союзы, санкции и события ударов. Бюджет, приказы, щиты, бомбы и разведка доступны только стране и ведущему.</p>' +
  '<p><a href="rules.md" download="Мировое господство — правила.md">Скачать полные правила и сценарий ведущего</a></p>';
dialog.addEventListener('click', event => {
  const anchor = event.target.closest('.help-nav a');
  if (!anchor) return;
  event.preventDefault();
  dialog.querySelector(anchor.getAttribute('href'))?.scrollIntoView({block:'start'});
});
window.addEventListener('popstate',syncLocation);
window.addEventListener('hashchange',syncLocation);
syncLocation();
setInterval(load,2200);
setInterval(() => {
  clock();
  if (data?.role === 0 && data.view.paused === null && remaining() === 0) command('advance',undefined,true);
},300);
