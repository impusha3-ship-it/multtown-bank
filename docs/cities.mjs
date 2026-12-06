const footprints = [
  [24,42,30,62,38,53,27],
  [38,27,54,70,42,32,49],
  [26,35,64,42,58,50,24],
  [41,58,38,74,25,48,36],
  [22,34,48,77,49,56,31],
  [49,27,42,64,57,38,29],
];

export function skyline(country, index, state, {detail=false, change=''} = {}) {
  const {life,shield} = state;
  const template = footprints[(country+index*2)%footprints.length];
  const height = life === 0 ? 0 : life;
  const tiers = template.map((value, building) => {
    const collapsed = 11 + (value % 17);
    const occupied = Math.min(93, Math.round(value * (.62 + height/170)));
    const variant = building % 3;
    return '<i class="building b' + variant + '" style="--height:' + (life ? occupied : collapsed) + '%"></i>';
  }).join('');
  const city = 'Город ' + (index+1);
  const status = life ? life + '%' : 'Разрушен';
  return '<figure class="city-tile' + (life ? '' : ' is-ruin') + (shield ? ' protected' : '') +
    (detail ? ' city-large' : '') + (change ? ' city-' + change : '') + '">' +
    '<div class="city-art" aria-hidden="true"><div class="glow"></div><div class="skyline">' + tiers +
    '</div><div class="horizon"></div>' + (shield ? '<div class="shield-ring"></div>' : '') + '</div>' +
    '<figcaption><span class="city-label">' + (detail ? city : index+1) + '</span><strong>' +
    (detail ? status : life ? life + '%' : '×') + '</strong>' +
    (detail && shield ? '<span class="shield-label">Щит</span>' : '') + '</figcaption></figure>';
}

export function cityChange(before, after) {
  if (!before) return '';
  if (before.life && !after.life) return 'fallen';
  if (before.life < after.life) return 'grown';
  if (before.shield && !after.shield) return 'blocked';
  return '';
}
