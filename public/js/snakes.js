/* Saanp Seedhi on Desi Adda: settings, turn button, rules text; the shell is party.js, the board is snakes3d.js. */
import { startParty } from './party.js';
import { createSnakesScene } from './snakes3d.js';

const K = window.K, SN = K.Snakes;
const colors = [{ name: 'Red', hex: '#e23b3b' }, { name: 'Blue', hex: '#2a6fdb' }, { name: 'Green', hex: '#22a45d' }, { name: 'Yellow', hex: '#f2b705' }, { name: 'Purple', hex: '#8e44d9' }, { name: 'Orange', hex: '#ff7f11' }];

startParty({
  id: 'snakes', title: 'Saanp Seedhi', engine: SN, max: 6, engineColors: 6, colors, order: [0, 1, 2, 3, 4, 5],
  tagline: 'Climb the seedhi, dodge the saanp. First to square 100 wins.',
  botNames: ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'],
  defaults: {},
  presets: {
    classic: { label: 'Classic', s: {} },
    desi: { label: 'Desi rules', s: { startOn: '6', bump: true } },
    quick: { label: 'Quick', s: { dice: 2, finish: 'any', layout: 'ladders' } },
    pit: { label: 'Snake pit', s: { layout: 'pit', finish: 'bounce' } }
  },
  fields: [
    { k: 'layout', type: 'sel', label: 'Board', opts: Object.keys(SN.LAYOUTS).map(k => [k, SN.LAYOUTS[k]]) },
    { k: 'finish', type: 'sel', label: 'Reaching 100', opts: [['exact', 'Need the exact number'], ['bounce', 'Bounce back if you overshoot'], ['any', 'Any roll that gets there']] },
    { k: 'startOn', type: 'sel', label: 'Get on the board with', opts: [['any', 'Any roll'], ['6', 'A 6'], ['1', 'A 1']] },
    { k: 'dice', type: 'sel', label: 'Dice', opts: [[1, 'One die'], [2, 'Two dice']] },
    { k: 'timer', type: 'sel', label: 'Time for each turn', opts: [[0, 'No limit'], [10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']] },
    { k: 'six', type: 'chk', label: 'Roll again on a 6', hint: 'A 6 gives you another turn.' },
    { k: 'triple', type: 'chk', label: 'Three 6s end your turn', hint: 'Three 6s in a row and your turn is over.' },
    { k: 'bump', type: 'chk', label: 'Knock players back', hint: 'Land on someone and they go back to the start.' },
    { k: 'places', type: 'sel', label: 'Places', opts: [['auto', 'Depends on players (2: winner, 3: up to 2nd, 4+: up to 3rd)'], ['one', 'Winner only'], ['all', 'Every place']] }
  ],
  rules: set => `<p>Take turns rolling ${set.dice === 2 ? 'two dice' : 'the die'} and move that many squares. ${set.startOn === 'any' ? '' : 'You need a ' + set.startOn + ' to get on the board. '}Land at the foot of a <b>seedhi</b> (ladder) and you climb it; land on a <b>saanp</b>'s head and you slide down to its tail.</p>
    <p><b>Places:</b> ${set.places === 'one' ? 'the first winner ends the game.' : set.places === 'all' ? 'after the winner, everyone keeps playing for 2nd, 3rd and the rest.' : 'with 2 players the winner ends the game; with 3, the others play on for 2nd; with 4 or more, they play on for 2nd and 3rd.'}</p>
    <p>${set.finish === 'exact' ? 'You need the exact number to land on 100.' : set.finish === 'bounce' ? 'If you overshoot 100 you bounce back by the extra squares.' : 'Any roll that reaches 100 wins.'}${set.six ? ' A 6 gives another turn.' : ''}${set.triple ? ' Three 6s in a row end your turn.' : ''}${set.bump ? ' Land on another player and they go back to the start.' : ''}</p>
    <p>Lost your connection? You have 2 minutes to come back: open the game again and you return to your seat. Pressing Leave takes you out straight away.</p>`,
  chip: (st, i) => { const p = st.pl[i], r = (st.rank || []).indexOf(i); return p.out ? 'left' : r >= 0 ? ['1st', '2nd', '3rd', '4th', '5th', '6th'][r] + ' place' : p.pos ? 'Square ' + p.pos : (p.started ? 'At the start' : 'Waiting to start'); },
  results: st => st.rank && st.rank.length > 1 ? '<p style="text-align:center;font-weight:700">' + st.rank.map((i, n) => ['1st', '2nd', '3rd', '4th', '5th', '6th'][n] + ': ' + K.Adda.esc(st.pl[i].n)).join('<br>') + '</p>' : '',
  winners: st => [st.winner],
  diceCount: st => st.set.dice,
  actions: (st, seat, api) => ({ msg: 'Your turn. Roll the ' + (st.set.dice === 2 ? 'dice' : 'die') + '!', buttons: [{ label: 'Roll', cls: 'roll', fn: () => api.dispatch({ t: 'roll' }) }] }),
  adminMoveLabel: 'Put them on a square',
  adminMoveHtml: (st, seat) => '<input id="adSq" type="number" min="0" max="100" value="' + ((st.pl[seat] && st.pl[seat].pos) || 0) + '" style="width:110px" aria-label="Square (0 = start)"><span style="color:var(--soft)">0 = start, 100 = win</span>',
  adminMoveRead: m => ({ k: 0, to: Math.max(0, Math.min(100, +m.querySelector('#adSq').value | 0)) }),
  soundKey: e => e.k === 'roll' && e.v.indexOf(6) >= 0 ? 'sn_six' : e.k === 'snake' ? 'sn_snake' : e.k === 'ladder' ? 'sn_ladder' : e.k === 'finish' ? 'sn_finish' : null,
  prepare: (set, site) => (set.layout === 'custom' && site.snakesBoard ? Object.assign({}, set, { board: site.snakesBoard }) : set),
  scene: createSnakesScene(colors)
});
