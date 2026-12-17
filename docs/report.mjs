import {countryLabel, townLabel} from './game.mjs?v=7';
import {esc} from './markup.mjs';

const format = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
export function report(game) {
  if (game.phase !== 'end' || game.practice) return '';
  const history = game.history ?? [];
  const name = id => esc(countryLabel(id,game.countries));
  const ranking = game.countries.map((country,id) => ({...country,id})).sort((a,b) => b.average-a.average);
  const highlights = history.flatMap(step => step.impacts.map(impact => ({...impact,round:step.round})))
    .sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta)).slice(0,3);
  const evolution = [{round:0,ecology:history[0]?.ecologyBefore ?? 100}, ...history];
  const signal = amount => (amount > 0 ? '+' : amount < 0 ? '−' : '') + format.format(Math.abs(amount));
  const winner = game.ecology && ranking[0].average > 0
    ? 'Победа · ' + ranking.filter(country => country.average === ranking[0].average).map(country => name(country.id)).join(', ')
    : 'Партия без победителя';
  return '<section class="panel stack final-report" aria-labelledby="report-title"><h2 id="report-title">Разбор партии</h2>' +
    '<p class="report-winner">' + winner + '</p><div class="report-layout"><section class="stack"><h3>Итоговый рейтинг</h3>' +
    '<table class="ranking"><thead><tr><th scope="col">Место</th><th scope="col">Страна</th><th scope="col">Уровень жизни</th></tr></thead><tbody>' +
    ranking.map(country => '<tr><td>' + (ranking.findIndex(other => other.average === country.average)+1) + '</td><th scope="row">' +
      name(country.id) + '</th><td>' + format.format(country.average) + '%</td></tr>').join('') + '</tbody></table></section>' +
    '<div class="stack"><section class="stack"><h3>Экология по раундам</h3>' + (history.length ?
      '<ol class="eco-chart" aria-label="Экология мира в начале игры и после каждого раунда">' +
      evolution.map(step => '<li><span>' + (step.round ? 'Р' + step.round : 'Старт') + '</span><div class="chart-column" aria-hidden="true"><i style="--value:' +
        Math.max(0,Math.min(100,step.ecology)) + '%"></i></div><strong>' + step.ecology + '%</strong></li>').join('') + '</ol>' :
      '<p class="muted">История раундов недоступна для этой комнаты.</p>') + '</section>' +
    '<section class="stack"><h3>Что сильнее всего повлияло на результат</h3>' + (highlights.length ?
      '<ol class="impact-list">' + highlights.map(({country,city,round,type,delta}) => '<li><span>Раунд ' + round + ' · ' +
      name(country) + ' · ' + esc(townLabel(country,city,game.countries)) + (type === 'loss' ? ' разрушен' : ' развит') +
      '</span><strong class="' + (delta < 0 ? 'danger' : 'ready-text') + '">' + signal(delta) + ' п. п.</strong></li>').join('') +
      '</ol><p class="muted">Изменение среднего уровня жизни страны.</p>' : '<p class="muted">Уровень жизни городов не изменился.</p>') +
    '</section></div></div></section>';
}
