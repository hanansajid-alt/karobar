/* Carrom on Desi Adda: settings, rules text, admin tools; the shell is party.js, the board is carrom3d.js. */
import { startParty } from './party.js';
import { createCarromScene } from './carrom3d.js';

const K = window.K, CR = K.Carrom, esc = K.Adda.esc;
const colors = [{ name: 'Red', hex: '#d0263c' }, { name: 'Blue', hex: '#2a6fdb' }, { name: 'Green', hex: '#1f9e57' }, { name: 'Yellow', hex: '#f2b705' }];
const CN = { w: 'White', b: 'Black' };

startParty({
  id: 'carrom', title: 'Carrom', engine: CR, max: 4, engineColors: 4, colors, order: [0, 1, 2, 3],
  tagline: 'Flick the striker, pocket your coins, cover the queen. 2 players, or 4 in two teams.',
  botNames: ['Ali', 'Sana', 'Bilal', 'Hira'],
  defaults: {},
  presets: {
    classic: { label: 'Classic', s: { mode: 'classic' } },
    match: { label: 'Match to 25', s: { mode: 'classic', target: 25 } },
    free: { label: 'Free Style', s: { mode: 'free' } },
    pro: { label: 'Pro (no aim line)', s: { mode: 'classic', guide: 'none' } }
  },
  fields: [
    { k: 'mode', type: 'sel', label: 'Game', opts: [['classic', 'Classic: white and black, with the queen'], ['free', 'Free Style: every coin scores']] },
    { k: 'target', type: 'sel', label: 'Length (Classic)', opts: [[0, 'One board'], [15, 'First to 15 points'], [25, 'First to 25 points']] },
    { k: 'guide', type: 'sel', label: 'Aim line', opts: [['long', 'Long (shows where coins go)'], ['short', 'Short'], ['none', 'None']] },
    { k: 'timer', type: 'sel', label: 'Time for each shot', opts: [[0, 'No limit'], [20, '20 seconds'], [30, '30 seconds'], [45, '45 seconds']] },
    { k: 'queenFirst', type: 'chk', label: 'Queen after your first coin', hint: 'You must pocket one of your own coins before the queen counts.' },
    { k: 'teams', type: 'chk', label: 'Teams in Free Style', hint: 'With 4 players, partners sitting opposite share points.' }
  ],
  rules: set => `<p><b>Your shot:</b> drag the striker along your line with your finger. Then put your finger behind it and drag back to aim: the further back, the harder. Let go, fine-tune with the turn buttons and the Power slider, then press <b>Shoot</b>. The blue line shows where the striker goes, the ringed coin is the one it hits, and the pink line shows where that coin goes. Prefer quick flicks? Turn on <b>Shoot when I let go</b> in the Menu.</p>
    ${set.mode === 'free' ? `<p><b>Free Style:</b> any coin scores. White 20, black 10, the red queen 50. Pocket a coin and you shoot again. After the queen you must pocket one more coin to cover her, or she goes back to the centre. Striker in a pocket loses 10 points. Most points when the board is empty wins.</p>`
      : `<p><b>Classic:</b> the side that breaks plays white, the other side black. Pocket your own coins: each one gives you another shot. The red queen can be pocketed${set.queenFirst ? ' after your first coin' : ''}, and then you must <b>cover</b> her by pocketing one of your coins in the next shot, or she goes back to the centre.</p>
      <p>Striker in a pocket is a foul: one of your coins comes back to the centre and your turn ends. Your last coin can't go in before the queen is covered. Pocketing the other side's last coin loses the board.</p>
      <p>Clear all your coins (with the queen covered) to win the board. You score 1 point for each of their coins still on the board, plus 3 if you covered the queen.${set.target ? ' First to ' + set.target + ' points wins the match.' : ''}</p>`}
    <p>With 2 players you sit opposite each other. With 4, partners sit opposite and play as a team.</p>
    <p>Lost your connection? You have 2 minutes to come back: open the game again and you return to your seat. Pressing Leave takes you out straight away.</p>`,
  chip: (st, i) => {
    const p = st.pl[i], T = st.teams[p.team]; if (p.out) return 'left';
    if (st.mode === 'classic') return CN[T.c] + ': ' + (9 - CR.onBoard(st, T.c)) + ' of 9 in' + (st.set.target ? ', ' + T.pts + ' pts' : '') + (st.queen.state === 'covered' && st.queen.team === p.team ? ', queen' : '');
    return T.pts + ' points' + (st.queen.state === 'pending' && st.queen.team === p.team ? ', cover the queen!' : '');
  },
  results: st => '<p style="text-align:center;font-weight:700">' + st.teams.map((T, t) => esc(CR.teamName(st, t)) + ': ' + T.pts + (T.pts === 1 ? ' point' : ' points')).join('<br>') + '</p>',
  winners: st => st.winners || [],
  actions: (st, seat) => {
    const T = st.teams[st.pl[seat].team];
    const need = st.queen.state === 'pending' && st.queen.team === st.pl[seat].team ? ' Cover the queen: pocket one of your coins!' : '';
    return { msg: 'Your shot' + (st.mode === 'classic' ? ' (' + CN[T.c].toLowerCase() + ')' : '') + '. Drag the striker along your line, then drag back from it to aim.' + need, buttons: [] };
  },
  noDice: true, points: true,
  adminMoveLabel: 'Coins',
  adminMoveHtml: () => '<select id="adCoin" aria-label="Coin"><option value="w">White coin</option><option value="b">Black coin</option><option value="q">The queen</option></select>',
  adminMoveButtons: '<button class="ghost" data-ad="move:0">Pocket one for them</button><button class="ghost" data-ad="move:1">Put one back on the board</button>',
  adminMoveRead: (m, which) => ({ k: +which || 0, to: m.querySelector('#adCoin').value }),
  soundKey: e => e.k === 'foul' ? 'cr_foul' : e.k === 'msg' && /covered the queen|Queen covered/.test(e.text || '') ? 'cr_queen' : e.k === 'msg' && /pocketed \d/.test(e.text || '') ? 'cr_pocket' : null,
  scene: createCarromScene(colors)
});
