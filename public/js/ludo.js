/* Ludo on Desi Adda: game settings, turn buttons, rules text; the shell is party.js, the board is ludo3d.js. */
import { startParty } from './party.js';
import { createLudoScene } from './ludo3d.js';

const K = window.K, L = K.Ludo, esc = K.Adda.esc;
const colors = [{ name: 'Red', hex: '#d90f2a' }, { name: 'Green', hex: '#079a45' }, { name: 'Yellow', hex: '#ffc800' }, { name: 'Blue', hex: '#1157d9' }];
let autoKey = null;

startParty({
  id: 'ludo', title: 'Ludo', engine: L, max: 4, engineColors: 4, colors, order: [3, 1, 0, 2],
  tagline: 'Race your tokens home. Roll a 6 to come out, capture your rivals, and keep yours safe on the stars.',
  botNames: ['Ali', 'Sana', 'Bilal', 'Hira', 'Zain', 'Ayesha'],
  defaults: {}, presets: L.PRESETS,
  fields: [
    { k: 'tokens', type: 'sel', label: 'Tokens each', opts: [[4, '4 tokens'], [3, '3 tokens'], [2, '2 tokens']] },
    { k: 'toWin', type: 'sel', label: 'Tokens home to win', opts: [[4, 'All of them'], [3, '3'], [2, '2'], [1, '1 (fastest)']] },
    { k: 'startOn', type: 'sel', label: 'Come out of the yard on', opts: [['6', 'A 6'], ['16', 'A 1 or a 6'], ['any', 'Any roll']] },
    { k: 'timer', type: 'sel', label: 'Time for each turn', opts: [[0, 'No limit'], [10, '10 seconds'], [15, '15 seconds'], [30, '30 seconds']] },
    { k: 'startOut', type: 'chk', label: 'Start with tokens out', hint: 'Every token begins on its start square.' },
    { k: 'safe', type: 'chk', label: 'Safe squares', hint: 'Nobody can be captured on a star or a start square.' },
    { k: 'bonus', type: 'chk', label: 'Bonus turns', hint: 'Roll again after a 6, a capture, or bringing a token home.' },
    { k: 'triple', type: 'chk', label: 'Three 6s end your turn', hint: 'Roll three 6s in a row and your turn is over.' },
    { k: 'master', type: 'chk', label: 'Capture to enter home', hint: 'You must capture at least one token before your tokens can go home.' },
    { k: 'blocks', type: 'chk', label: 'Blocks', hint: 'Two of your tokens on one square block everyone else.' },
    { k: 'teams', type: 'chk', label: 'Teams (4 players)', hint: 'Opposite colours play together. When you finish, you move your partner\u2019s tokens.' },
    { k: 'places', type: 'sel', label: 'Places', opts: [['auto', 'Depends on players (2: winner, 3: up to 2nd, 4+: up to 3rd)'], ['one', 'Winner only'], ['all', 'Every place']] }
  ],
  rules: set => `<p>Everyone rolls in turn. ${set.startOn === 'any' ? 'Any roll brings a token out of the yard' : set.startOn === '16' ? 'Roll a 1 or a 6 to bring a token out' : 'Roll a 6 to bring a token out'} onto its start square, then move it clockwise round the board and up your coloured lane to the middle.</p>
    <p>Land on a rival's token to send it back to its yard${set.safe ? ', except on the star and start squares, which are safe' : ''}.${set.bonus ? ' A 6, a capture or reaching home gives you another roll.' : ''}${set.triple ? ' Three 6s in a row end your turn.' : ''}</p>
    ${set.master ? '<p><b>Capture to enter home:</b> your tokens keep circling until you have captured someone.</p>' : ''}${set.blocks ? '<p><b>Blocks:</b> two tokens of one colour on a square can\u2019t be passed.</p>' : ''}${set.teams ? '<p><b>Teams:</b> opposite colours are partners and are never captured by each other.</p>' : ''}
    <p>First to bring ${set.toWin === set.tokens ? 'all ' + set.tokens + ' tokens' : set.toWin + ' token' + (set.toWin > 1 ? 's' : '')} home wins. Tap a glowing token to move it.</p>
    <p>Lost your connection? You have 2 minutes to come back: open the game again and you return to your seat. Pressing Leave takes you out straight away.</p>`,
  chip: (st, i) => { const p = st.pl[i]; const h = p.toks.filter(t => t === L.HOME).length; const r = (st.rank || []).indexOf(i); return p.out ? 'left' : r >= 0 && !st.set.teams ? ['1st', '2nd', '3rd', '4th', '5th', '6th'][r] + ' place' : p.done ? 'finished' : h + '/' + st.set.toWin + ' home'; },
  winners: st => (st.winners && st.winners.length ? st.winners : [st.winner]),
  results: st => st.rank && st.rank.length > 1 ? '<p style="text-align:center">' + st.rank.map((i, n) => (n + 1) + '. ' + esc(st.pl[i].n)).join('<br>') + '</p>' : '',
  diceCount: () => 1,
  actions(st, seat, api) {
    if (st.phase === 'roll') return { msg: 'Your turn. Roll the die!', buttons: [{ label: 'Roll', cls: 'roll', fn: () => api.dispatch({ t: 'roll' }) }] };
    const owner = L.mover(st, seat), toks = st.pl[owner].toks, ms = st.moves;
    // move straight away when there is only one real choice
    const allYard = ms.every(k => toks[k] < 0), same = ms.every(k => toks[k] === toks[ms[0]]);
    const key = st.eid + ':' + seat;
    if ((ms.length === 1 || allYard || same) && autoKey !== key) { autoKey = key; setTimeout(() => api.dispatch({ t: 'move', k: ms[0] }), 380); }
    return { msg: 'You rolled <em>' + st.die + '</em>. Tap a glowing token.' + (owner !== seat ? ' (your partner\u2019s)' : ''), buttons: [] };
  },
  adminMoveLabel: 'Move a token',
  adminMoveHtml(st, seat) {
    const p = st.pl[seat]; if (!p) return '';
    let pos = '<option value="-1">Yard</option>';
    for (let i = 0; i < 52; i++) pos += '<option value="' + i + '">Square ' + (i + 1) + ' from start</option>';
    for (let i = 0; i < 5; i++) pos += '<option value="' + (100 + i) + '">Home lane ' + (i + 1) + '</option>';
    pos += '<option value="105">Home</option>';
    return '<select id="adTok">' + p.toks.map((t, k) => '<option value="' + k + '">Token ' + (k + 1) + '</option>').join('') + '</select><select id="adPos">' + pos + '</select>';
  },
  adminMoveRead: m => ({ k: +m.querySelector('#adTok').value, to: +m.querySelector('#adPos').value }),
  soundKey: e => e.k === 'roll' && e.v === 6 ? 'lu_six' : e.k === 'cap' ? 'lu_capture' : (e.k === 'move' && e.path && e.path[e.path.length - 1] === L.HOME) ? 'lu_home' : null,
  scene: createLudoScene(colors)
});
