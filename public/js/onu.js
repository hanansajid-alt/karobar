/* ONU on Desi Adda: settings, turn buttons, rules text, admin tools; the shell is party.js, the table is onu3d.js. */
import { startParty } from './party.js';
import { createOnuScene } from './onu3d.js';

const K = window.K, O = K.Onu, esc = K.Adda.esc;
const colors = [{ name: 'Red', hex: '#e23b3b' }, { name: 'Blue', hex: '#2a6fdb' }, { name: 'Green', hex: '#22a45d' }, { name: 'Yellow', hex: '#f2b705' }, { name: 'Purple', hex: '#8e44d9' }, { name: 'Orange', hex: '#ff7f11' }];
const scene = createOnuScene(colors);
document.body.classList.add('onu');
const count = (st, i) => st.n ? st.n[i] : st.hands[i].length;
const VAL = v => ({ S: 'Skip', R: 'Reverse', D: '+2' }[v] || v);
const kinds = [];
O.COLS.forEach(c => ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D'].forEach(v => kinds.push([c + v, O.CNAME[c] + ' ' + VAL(v)])));
kinds.push(['W', 'Wild'], ['W4', 'Wild +4']);

startParty({
  id: 'onu', title: 'ONU', engine: O, max: 6, engineColors: 6, colors, order: [0, 1, 2, 3, 4, 5],
  tagline: 'Match the colour or the number. Down to one card? Say ONU out loud before someone catches you.',
  botNames: ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'],
  defaults: {},
  presets: {
    classic: { label: 'Classic', s: {} },
    party: { label: 'Party (stacking, 7 and 0)', s: { stack: true, seven0: true } },
    long: { label: 'Long game to 500', s: { target: 500 } },
    quick: { label: 'Quick (5 cards)', s: { start: 5 } }
  },
  fields: [
    { k: 'start', type: 'sel', label: 'Cards each', opts: [[5, '5 cards'], [7, '7 cards'], [10, '10 cards']] },
    { k: 'draw', type: 'sel', label: 'When you can\u2019t play', opts: [['one', 'Draw one card'], ['until', 'Draw until you can play']] },
    { k: 'target', type: 'sel', label: 'Length', opts: [[0, 'One hand'], [200, 'First to 200 points'], [500, 'First to 500 points']] },
    { k: 'timer', type: 'sel', label: 'Time for each turn', opts: [[0, 'No limit'], [15, '15 seconds'], [20, '20 seconds'], [30, '30 seconds']] },
    { k: 'places', type: 'sel', label: 'Places (one-hand games)', opts: [['auto', 'Depends on players (2: winner, 3: up to 2nd, 4+: up to 3rd)'], ['one', 'Winner only'], ['all', 'Every place']] },
    { k: 'stack', type: 'chk', label: 'Stack +2 and +4', hint: 'Answer a +2 with a +2 (or a +4) and pass it on.' },
    { k: 'seven0', type: 'chk', label: 'Sevens and zeros', hint: 'A 7 swaps hands with a player you pick; a 0 passes every hand on.' },
    { k: 'strict', type: 'chk', label: 'Strict Wild +4', hint: 'Only when you have no card of the colour in play.' }
  ],
  rules: set => `<p>Play one card that matches the colour or the number (or symbol) on the pile. A <b>Wild</b> goes on anything and you pick the next colour. Can't play? ${set.draw === 'until' ? 'Draw until you get a card you can play.' : 'Draw one card; if it fits you can play it straight away.'}</p>
    <p><b>Skip</b>: the next player misses a turn. <b>Reverse</b>: play changes direction (with 2 players it works like Skip). <b>+2</b> and <b>Wild +4</b>: the next player draws and misses their turn${set.stack ? ', unless they answer with their own +2 or +4 and pass the lot on' : ''}.${set.strict ? ' Wild +4 is only allowed when you have no card of the colour in play.' : ''}</p>
    ${set.seven0 ? '<p><b>7</b>: swap hands with a player you choose. <b>0</b>: everyone passes their hand on in the direction of play.</p>' : ''}
    <p><b>ONU!</b> When you play your second-to-last card, say <b>ONU!</b> out loud on the mic (or type ONU in the chat). There is no button to remind you. If someone didn't say it, press <b>Catch</b> before the next player moves. The caught player can say <b>I said ONU!</b>, and then everyone else votes: if most say they heard it, the catch is cancelled. Otherwise they draw 2.</p>
    ${set.target ? '' : '<p><b>Places:</b> ' + (set.places === 'one' ? 'the first player out of cards wins and the game ends.' : set.places === 'all' ? 'after the winner, everyone keeps playing for 2nd, 3rd and the rest.' : 'with 2 players the winner ends the game; with 3, the others play on for 2nd; with 4 or more, they play on for 2nd and 3rd.') + '</p>'}
    <p>First to get rid of all their cards wins${set.target ? ' the hand and scores points for the cards left in everyone else\u2019s hands (numbers as shown, action cards 20, wild cards 50). First to ' + set.target + ' points wins the game' : ''}.</p>
    <p>Lost your connection? You have 2 minutes to come back: open the game again and you return to your seat. Pressing Leave takes you out straight away.</p>`,
  chip: (st, i) => { const p = st.pl[i]; if (p.out) return 'left'; const r = (st.rank || []).indexOf(i); if (r >= 0) return ['1st', '2nd', '3rd', '4th', '5th', '6th'][r] + ' place'; const n = count(st, i); return n + (n === 1 ? ' card, ONU!' : ' cards') + (st.set.target ? ', ' + p.pts + ' pts' : ''); },
  results: st => !st.set.target && st.rank && st.rank.length > 1 ? '<p style="text-align:center;font-weight:700">' + st.rank.map((i, n) => ['1st', '2nd', '3rd', '4th', '5th', '6th'][n] + ': ' + esc(st.pl[i].n)).join('<br>') + '</p>' : st.set.target ? '<p style="text-align:center;font-weight:700">' + st.pl.map(p => esc(p.n) + ': ' + p.pts + ' points').join('<br>') + '</p>' : '',
  winners: st => st.winners || (st.winner >= 0 ? [st.winner] : []),
  actions: (st, seat, api) => {
    if (st.phase === 'drawn') return { msg: 'You drew a card you can play.', buttons: [{ label: 'Play it', fn: () => scene.playCard(st.drawn) }, { label: 'Keep it', cls: 'ghost', fn: () => api.dispatch({ t: 'pass' }) }] };
    if (st.stack > 0) return { msg: 'Play a ' + (st.stackV === 'W4' ? '+4' : '+2 or +4') + ' to pass it on, or take ' + st.stack + ' cards.', buttons: [{ label: 'Take ' + st.stack, fn: () => api.dispatch({ t: 'draw' }) }] };
    const top = O.CARD[st.pile[st.pile.length - 1]];
    return { msg: 'Your turn. Play a ' + O.CNAME[st.color] + ' card' + (top && top.c !== 'k' ? ' or a ' + VAL(top.v) : '') + ', or draw.', buttons: [{ label: 'Draw a card', cls: 'ghost', fn: () => api.dispatch({ t: 'draw' }) }] };
  },
  noDice: true, points: true,
  adminMoveLabel: 'Cards',
  adminMoveHtml: () => '<select id="adCard" aria-label="Card">' + kinds.map(k => `<option value="${k[0]}">${esc(k[1])}</option>`).join('') + '</select><input id="adN" type="number" min="1" max="10" value="2" style="width:80px" aria-label="How many to draw">',
  adminMoveButtons: '<button class="ghost" data-ad="move:0">Give this card</button><button class="ghost" data-ad="move:2">Take it away</button><button class="ghost" data-ad="move:1">Make them draw</button>',
  adminMoveRead: (m, which) => ({ k: +which || 0, to: which === '1' ? +m.querySelector('#adN').value : m.querySelector('#adCard').value }),
  soundKey: e => e.k === 'onu' ? 'onu_call' : e.k === 'catch' ? 'onu_catch' : e.k === 'caught' ? 'onu_caught' : e.k === 'skip' ? 'onu_skip' : e.k === 'draw' && (e.why === 'plus' || e.why === 'stack') ? 'onu_plus' : e.k === 'play' && O.CARD[e.card] && O.CARD[e.card].c === 'k' ? 'onu_wild' : null,
  scene
});
