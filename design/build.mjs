// Builds the two design direction pages. All data is made up.
// Usage: DEPS=/path/with/node_modules node design/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const deps = join(process.env.DEPS ?? join(here, '..'), 'node_modules');

const font = (pkg, family, weight) => {
  const file = join(deps, '@fontsource', pkg, 'files', `${pkg}-latin-${weight}-normal.woff2`);
  const data = readFileSync(file).toString('base64');
  return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
};
const icon = (name, size = 28) =>
  readFileSync(join(deps, 'lucide-static', 'icons', `${name}.svg`), 'utf8')
    .replace(/<!--.*?-->/s, '')
    .replace(/\s(width|height)="24"/g, '')
    .replace('<svg', `<svg width="${size}" height="${size}" aria-hidden="true"`);

const people = {
  all: { name: 'Everyone', mark: icon('users', 18) },
  alex: { name: 'Alex', mark: 'A' },
  sam: { name: 'Sam', mark: 'S' },
  robin: { name: 'Robin', mark: 'R' },
  juno: { name: 'Juno', mark: 'J' },
  theo: { name: 'Theo', mark: 'T' },
};
const days = [
  { dow: 'Sun', date: 10, hi: 31, lo: 17, wx: 'sun' },
  { dow: 'Mon', date: 11, hi: 36, lo: 22, wx: 'cloud-sun' },
  { dow: 'Tue', date: 12, hi: 34, lo: 19, wx: 'cloud-snow', today: true },
  { dow: 'Wed', date: 13, hi: 28, lo: 12, wx: 'snowflake' },
  { dow: 'Thu', date: 14, hi: 33, lo: 18, wx: 'cloud' },
  { dow: 'Fri', date: 15, hi: 41, lo: 26, wx: 'sun' },
  { dow: 'Sat', date: 16, hi: 39, lo: 27, wx: 'cloud-rain' },
];
// [day, person, time, title]
const events = [
  [0, 'all', '10:30', 'Brunch with the neighbors'],
  [0, 'theo', '2:00', 'Birthday party'],
  [1, 'juno', '', 'Library books due'],
  [1, 'sam', '4:15', 'Piano lesson'],
  [1, 'alex', '6:30', 'School board meeting'],
  [2, 'all', '', 'Early dismissal 1:30'],
  [2, 'robin', '7:15', 'Zero hour band'],
  [2, 'alex', '8:00', 'Furnace inspection'],
  [2, 'juno', '9:30', 'Dentist'],
  [2, 'sam', '11:00', 'Orthodontist follow-up for the lower retainer'],
  [2, 'theo', '1:45', 'Speech'],
  [2, 'juno', '3:00', 'Art club'],
  [2, 'robin', '3:45', 'Basketball'],
  [2, 'sam', '4:15', 'Math tutoring'],
  [2, 'alex', '5:00', 'Pick up dry cleaning'],
  [2, 'theo', '5:30', 'Swim lesson'],
  [2, 'all', '7:00', 'Parent teacher conferences, gym B'],
  [3, 'robin', '3:45', 'Basketball'],
  [3, 'sam', '6:00', 'Scouts'],
  [4, 'theo', '', 'Show and tell: something blue'],
  [4, 'alex', '12:00', 'Lunch with Sam’s teacher'],
  [4, 'juno', '4:00', 'Gymnastics'],
  [5, 'all', '', 'No school: teacher work day'],
  [5, 'robin', '7:00', 'Game at Northridge'],
  [6, 'juno', '9:00', 'Gymnastics meet'],
  [6, 'all', '5:00', 'Grandma and Grandpa visit'],
];
const chores = {
  sam: [['dog', 'Feed the dog', true], ['bed', 'Make bed', true], ['trash-2', 'Take out trash', false]],
  robin: [['bed', 'Make bed', true], ['utensils', 'Set the table', false], ['shirt', 'Laundry', false]],
  juno: [['fish', 'Feed the fish', false], ['bed', 'Make bed', true], ['book-open', 'Reading', false]],
  theo: [['toy-brick', 'Pick up toys', false], ['shirt', 'Get dressed', true], ['backpack', 'Pack bag', false]],
};
const kids = ['sam', 'robin', 'juno', 'theo'];

const mark = (p) => `<span class="mark p-${p}" title="${people[p].name}">${people[p].mark}</span>`;
const check = (p, [ic, label, done]) =>
  `<button class="chore${done ? ' done' : ''}" aria-pressed="${done}" aria-label="${people[p].name}: ${label}">${icon(done ? 'check' : ic, 30)}</button>`;
const filters = Object.keys(people)
  .filter((p) => p !== 'all')
  .map((p) => `<button class="who" aria-label="Show only ${people[p].name}">${mark(p)}<span>${people[p].name}</span></button>`)
  .join('');

// Moves events that do not fit into one "N more" button per cell.
const overflow = `
for (const cell of document.querySelectorAll('[data-cell]')) {
  const items = [...cell.querySelectorAll('.ev')];
  let hidden = 0;
  const more = document.createElement('button');
  more.className = 'more';
  while (cell.scrollHeight > cell.clientHeight && items.length) {
    items.pop().remove();
    more.textContent = ++hidden + ' more';
    cell.append(more);
  }
}`;

const colors = `.p-alex{--c:#8a3b12}.p-sam{--c:#1f5f4a}.p-robin{--c:#1d4e89}.p-juno{--c:#8c2f4b}.p-theo{--c:#6b5200}.p-all{--c:#3d3a34}`;
const base = `*{box-sizing:border-box;margin:0;padding:0}html,body{width:100vw;height:100vh;overflow:hidden}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;min-height:56px;min-width:56px;display:inline-flex;align-items:center;justify-content:center;gap:8px}
.mark{display:inline-grid;place-items:center;flex:none;width:26px;height:26px;border-radius:50%;background:var(--c);color:#fff;font-size:18px;font-weight:700;line-height:1}
svg{flex:none}`;

const page = (title, fonts, css, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>${fonts}${base}${colors}${css}</style></head><body>${body}<script>${overflow}</script></body></html>
`;

// Direction A: printed wall planner. Days are columns.
const a = page(
  'Family Hub design A: Wall Planner',
  font('source-serif-4', 'Serif', 600) +
    font('atkinson-hyperlegible-next', 'Sans', 400) +
    font('atkinson-hyperlegible-next', 'Sans', 700),
  `body{font-family:Sans;background:#f7f4ec;color:#1c1a17;font-size:20px;display:grid;grid-template-rows:128px 72px minmax(0,1fr) 252px}
header{display:flex;align-items:baseline;gap:32px;padding:0 32px;align-self:center}
.time{font:600 92px/1 Serif}.date{font:600 44px/1 Serif}
.wx{margin-left:auto;display:flex;gap:48px;align-self:center}.wx div{display:flex;flex-direction:column;align-items:flex-end}
.wx b{font:600 48px/1 Serif}.wx small{font-size:18px;color:#57524a}
.bar{display:flex;align-items:center;gap:8px;padding:0 24px;border-top:2px solid #1c1a17;border-bottom:1px solid #b9b2a3}
.bar .view{padding:0 16px}.bar .view[aria-current]{background:#1c1a17;color:#f7f4ec;border-radius:4px}
.bar .gap{flex:1}.bar .who{padding:0 8px}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));min-height:0}
.day{display:flex;flex-direction:column;min-height:0;border-right:1px solid #b9b2a3}.day:last-child{border-right:0}
.day h2{display:flex;align-items:baseline;gap:10px;padding:8px 12px 6px;font:600 36px/1 Serif;border-bottom:1px solid #b9b2a3}
.day h2 span{font:400 20px Sans}.day h2 small{margin-left:auto;font:400 18px Sans;color:#57524a}
.today{background:#fff}.today h2{background:#1c1a17;color:#fff}.today h2 small{color:#fff}
[data-cell]{flex:1;min-height:0;overflow:hidden;padding:2px 10px}
.ev{display:flex;gap:8px;padding:2px 0;border-bottom:1px solid #e2ddd0}
.ev p{font-size:20px;line-height:22px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ev .mark{width:24px;height:24px}.ev b{font-weight:700}
.more{width:100%;min-height:56px;font-weight:700;text-decoration:underline}
footer{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) 560px;border-top:2px solid #1c1a17}
.kid{padding:14px 20px;border-right:1px solid #b9b2a3}.kid h3{display:flex;gap:10px;align-items:center;font-size:24px}
.kid .row{display:flex;gap:12px;margin-top:14px}
.chore{width:84px;height:84px;border:3px solid var(--c);border-radius:8px;color:var(--c);background:#fff}
.chore.done{background:var(--c);color:#fff}
.kid p{margin-top:10px;font-size:18px;color:#57524a}
.side{display:grid;grid-template-rows:1fr auto;padding:14px 24px}
.side small{font-size:18px;color:#57524a}.side h3{font:600 34px/1.15 Serif}
nav{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
nav button{flex-direction:column;gap:4px;font-size:18px;min-height:84px;border:1px solid #b9b2a3;border-radius:4px}
@media (max-height:800px){body{grid-template-rows:80px 64px minmax(0,1fr) 164px}.time{font-size:60px}.date{font-size:32px}.wx b{font-size:30px}
.bar{gap:0;padding:0 8px}.bar .view{padding:0 8px;font-size:18px}.bar .who span:last-child{display:none}.bar svg{width:24px;height:24px}
.day h2{font-size:26px;padding:4px 8px}.day h2 small{display:none}[data-cell]{padding:0 6px}
footer{grid-template-columns:repeat(4,minmax(0,1fr)) 380px}.kid{padding:8px 10px}.kid .row{margin-top:8px;gap:8px}.chore{width:64px;height:64px}.kid p{display:none}
.side{padding:6px 10px}.side h3{font-size:24px}.side small{display:none}nav button{min-height:64px}}`,
  `<header><div class="time">7:42</div><div class="date">Tuesday, January 12</div>
<div class="wx"><div><b>28°</b><small>Our station</small></div><div><b>34° / 19°</b><small>Maple Grove forecast, snow</small></div></div></header>
<div class="bar"><button class="view">Today</button><button class="view" aria-current="page">Week</button><button class="view">Month</button><button class="view">Agenda</button>
<button aria-label="Previous week">${icon('chevron-left', 32)}</button><button aria-label="Next week">${icon('chevron-right', 32)}</button>
<span class="gap"></span>${filters}<span class="gap"></span><button class="view">${icon('image')} Photo frame</button><button class="view">${icon('plus')} Add event</button></div>
<main class="week">${days
    .map(
      (d, i) => `<section class="day${d.today ? ' today' : ''}"><h2>${d.date}<span>${d.dow}</span><small>${d.hi}° ${d.lo}°</small></h2><div data-cell>${events
        .filter((e) => e[0] === i)
        .map(([, p, t, title]) => `<div class="ev">${mark(p)}<p>${t ? `<b>${t}</b> ` : ''}${title}</p></div>`)
        .join('')}</div></section>`,
    )
    .join('')}</main>
<footer>${kids
    .map((k) => {
      const left = chores[k].filter((c) => !c[2]).map((c) => c[1]);
      return `<section class="kid p-${k}"><h3>${mark(k)} ${people[k].name}</h3><div class="row">${chores[k].map((c) => check(k, c)).join('')}</div><p>${left.join(', ')}</p></section>`;
    })
    .join('')}<section class="side"><div><small>Dinner tonight</small><h3>Chicken tortilla soup</h3></div>
<nav><button>${icon('list-checks')}Chores</button><button>${icon('shopping-cart')}Lists</button><button>${icon('utensils')}Meals</button><button>${icon('images')}Photos</button></nav></section></footer>`,
);

// Direction B: household roster. People are rows, days are columns.
const rows = ['all', 'alex', ...kids];
const b = page(
  'Family Hub design B: Roster',
  font('barlow-condensed', 'Cond', 600) +
    font('barlow-condensed', 'Cond', 700) +
    font('barlow', 'Sans', 400) +
    font('barlow', 'Sans', 600),
  `.p-alex{--c:#f0a070}.p-sam{--c:#6fd3ae}.p-robin{--c:#8cbcf5}.p-juno{--c:#f29bb4}.p-theo{--c:#e8c65a}.p-all{--c:#e9ece6}
.mark{color:#14201b}
body{font-family:Sans;background:#14201b;color:#eef1ea;font-size:20px;display:grid;grid-template-columns:128px minmax(0,1fr);grid-template-rows:136px minmax(0,1fr)}
nav{grid-row:1/3;display:flex;flex-direction:column;border-right:1px solid #43574d;padding:8px;gap:8px}
nav button{flex-direction:column;gap:6px;min-height:100px;font-size:18px;border-radius:6px}
nav button[aria-current]{background:#eef1ea;color:#14201b}
header{display:flex;align-items:center;gap:28px;padding:0 24px;border-bottom:2px solid #eef1ea}
.time{font:700 104px/1 Cond}.date{font:600 40px/1.05 Cond}
.info{display:flex;flex-direction:column;border-left:1px solid #43574d;padding-left:28px;min-height:88px;justify-content:center}
.info small{font-size:18px;color:#b9c7bd}.info b{font:600 38px/1.1 Cond}
.tools{margin-left:auto;display:flex;gap:8px}.tools button{padding:0 14px;border:1px solid #6d8578;border-radius:6px}
.roster{display:grid;grid-template-columns:300px repeat(7,minmax(0,1fr));grid-template-rows:64px 1.35fr 1.2fr repeat(4,1.1fr);min-height:0}
.roster>*{border-right:1px solid #43574d;border-bottom:1px solid #43574d;min-height:0}
.corner{display:flex;align-items:center;gap:4px;padding:0 8px}
.head{display:flex;align-items:center;gap:8px;padding:0 10px;font:700 34px Cond}.head span{font-weight:600;font-size:24px}
.head small{margin-left:auto;font:400 18px Sans;color:#b9c7bd}
.head.today{background:#eef1ea;color:#14201b}.head.today small{color:#14201b}
.who-cell{padding:10px 14px;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.who-cell h3{display:flex;gap:10px;align-items:center;font:700 30px/1 Cond;color:var(--c)}
.who-cell .row{display:flex;gap:10px}
.chore{width:64px;height:64px;border:3px solid var(--c);border-radius:50%;color:var(--c)}
.chore.done{background:var(--c);color:#14201b}
[data-cell]{overflow:hidden;padding:4px 8px}
[data-cell].today{background:#203029}
.ev{padding:3px 0}.ev p{font:600 23px/24px Cond;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ev b{color:var(--c);font-weight:700}
.more{width:100%;min-height:56px;font:700 22px Cond;text-decoration:underline}
@media (max-height:800px){body{grid-template-columns:96px minmax(0,1fr);grid-template-rows:84px minmax(0,1fr)}nav{padding:4px;gap:2px}nav button{min-height:72px}
header{gap:14px;padding:0 12px}.time{font-size:64px}.date{font-size:26px}.info{padding-left:14px;min-height:60px}.info b{font-size:24px}.tools button{font-size:18px}
.roster{grid-template-columns:200px repeat(7,minmax(0,1fr));grid-template-rows:56px repeat(6,minmax(0,1fr))}
.corner{padding:0;gap:0}.corner button{min-width:56px;gap:0}.corner button:nth-child(2){display:none}
.head{font-size:26px;padding:0 6px}.head small{display:none}.who-cell{padding:3px 6px;gap:3px}.who-cell h3{font-size:22px}.who-cell h3 .mark{width:22px;height:22px}
.who-cell .row{gap:8px}.chore{width:56px;height:56px;min-height:56px}[data-cell]{padding:2px 4px}.ev{padding:1px 0}.ev p{font-size:20px;line-height:21px}
.more{min-height:56px;font-size:20px}}`,
  `<nav><button aria-current="page">${icon('calendar')}Calendar</button><button>${icon('list-checks')}Chores</button><button>${icon('shopping-cart')}Lists</button><button>${icon('utensils')}Meals</button><button>${icon('images')}Photos</button><button>${icon('image')}Frame</button></nav>
<header><div class="time">7:42</div><div class="date">Tuesday<br>January 12</div>
<div class="info"><small>Our station</small><b>28°</b></div>
<div class="info"><small>Maple Grove forecast</small><b>34° / 19°, snow</b></div>
<div class="info"><small>Dinner tonight</small><b>Chicken tortilla soup</b></div>
<div class="tools"><button>${icon('plus')} Add event</button></div></header>
<main class="roster"><div class="corner"><button aria-label="Previous week">${icon('chevron-left', 32)}</button><button aria-current="page">Week</button><button aria-label="Next week">${icon('chevron-right', 32)}</button><button aria-label="Change view">${icon('ellipsis')}</button></div>
${days.map((d) => `<div class="head${d.today ? ' today' : ''}">${d.date}<span>${d.dow}</span><small>${d.hi}° ${d.lo}°</small></div>`).join('')}
${rows
    .map(
      (p) => `<div class="who-cell p-${p}"><h3>${mark(p)} ${people[p].name}</h3>${chores[p] ? `<div class="row">${chores[p].map((c) => check(p, c)).join('')}</div>` : ''}</div>${days
        .map(
          (d, i) => `<div data-cell class="p-${p}${d.today ? ' today' : ''}">${events
            .filter((e) => e[0] === i && e[1] === p)
            .map(([, , t, title]) => `<div class="ev"><p>${t ? `<b>${t}</b> ` : ''}${title}</p></div>`)
            .join('')}</div>`,
        )
        .join('')}`,
    )
    .join('')}</main>`,
);

writeFileSync(join(here, 'direction-a.html'), a);
writeFileSync(join(here, 'direction-b.html'), b);
