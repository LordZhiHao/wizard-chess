/* Turns a typed or spoken order ("knight to f3", "pawn takes bishop", "castle", "Nxe5") into a legal move. */
(function (root) {
  const K = root.ChessKit, { from, to, promo, flag, name, sq } = K;
  const WORD = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
  const FILES = { a: 'a|ay|hey', b: 'b|be|bee', c: 'c|see|sea', d: 'd|dee', e: 'e|ee', f: 'f|ef|eff', g: 'g|gee|jee', h: 'h|aitch|age' }, NUMS = { 1: '1|one|won', 2: '2|two|too', 3: '3|three|tree|free', 4: '4|four|for|fore', 5: '5|five', 6: '6|six|sex', 7: '7|seven', 8: '8|eight|ate' };
  const look = (t, v) => Object.keys(t).find(k => t[k].split('|').includes(v));
  const SQ = new RegExp(`\\b(${Object.values(FILES).join('|')})[\\s-]*(${Object.values(NUMS).join('|')})\\b`, 'g');
  const clean = s => s.replace(/[+#!?]+$/g, '').replace(/0/g, 'O');
  function bySan(g, text) { const t = clean(text.trim()).replace(/e\.?p\.?$/i, ''); const all = g.legal().map(m => [clean(g.san(m)), m]); const strip = s => s.replace(/[x=:-]/g, ''); return (all.find(a => a[0] === t) || all.find(a => strip(a[0]) === strip(t)) || [])[1]; }
  function parse(g, text) {
    const legal = g.legal(), raw = text.trim().replace(/[.,;]+$/, ''); if (!raw) return { err: 'Name a piece and a square, such as “knight to f3”.' };
    const exact = bySan(g, raw) ?? bySan(g, raw[0].toUpperCase() + raw.slice(1)); if (exact != null && !/^b[a-h1-8x]/.test(raw)) return { m: exact }; if (exact != null && bySan(g, raw) != null) return { m: bySan(g, raw) };
    let s = ' ' + raw.toLowerCase().replace(/[’']/g, '').replace(/[,.;:!?]/g, ' ').replace(/([a-h][1-8])(?=[a-h][1-8])/g, '$1 ') + ' ';
    s = s.replace(/\b(night|nite|knights|nights|horse|horsey)\b/g, 'knight').replace(/\b(pond|pon|paun|porn|prawn|pawns|spawn)\b/g, 'pawn').replace(/\b(rock|brook|ruck|rooks|castle on|tower|look)\b/g, 'rook').replace(/\b(bishops|bishup)\b/g, 'bishop').replace(/\b(takes?|captures?|smash(es)?|destroys?|attacks?|crush(es)?|kills?|eats?|x)\b/g, ' takes ');
    if (/castl|^\s*[o0][-\s]?[o0]/.test(s)) { const c = legal.filter(m => flag(m) === 2); if (!c.length) return { err: 'You can’t castle now.' }; const long = /queen|long|left|o[-\s]?o[-\s]?o|0-0-0/.test(s), short = /king|short|right/.test(s); const p = long ? c.filter(m => to(m) < from(m)) : short ? c.filter(m => to(m) > from(m)) : c; return p.length === 1 ? { m: p[0] } : p.length ? { err: 'Castle on which side, king or queen?' } : { err: 'You can’t castle on that side.' }; }
    let pr = 0; s = s.replace(/\b(promot\w*|becom\w*|equals|=|turn\w* into)\b.*?\b(queen|rook|bishop|knight)\b/, (_, a, w) => { pr = WORD.indexOf(w); return ' '; });
    const squares = []; s = s.replace(SQ, (_, f, n) => { squares.push(sq(look(FILES, f) + look(NUMS, n))); return ' @ '; });
    const names = s.match(/pawn|knight|bishop|rook|queen|king/g) || [], takes = s.includes(' takes '), first = s.search(/pawn|knight|bishop|rook|queen|king/), mover = names.length && (!takes || first < s.indexOf(' takes ')) ? WORD.indexOf(names[0]) : 0, prey = takes ? WORD.indexOf(names[mover ? 1 : 0] || '') : -1;
    const dest = squares.length > 1 || !(prey > 0 && squares.length) ? squares[squares.length - 1] : squares[0], src = squares.length > 1 ? squares[0] : null, T = m => Math.abs(g.b[from(m)]), capd = m => flag(m) === 1 ? 1 : Math.abs(g.b[to(m)]);
    if (dest == null && !(prey > 0)) return { err: mover ? `${cap(WORD[mover])} to which square?` : `I didn’t catch a square in “${raw.slice(0, 40)}”.` };
    let c = legal.filter(m => (dest == null || to(m) === dest) && (src == null || from(m) === src) && (!mover || T(m) === mover) && !(prey > 0 && capd(m) !== prey) && (!takes || capd(m)));
    if (c.some(promo)) { const q = c.filter(m => promo(m) === (pr || 5)); c = q; }
    const starts = [...new Set(c.map(from))];
    if (c.length > 1 && !mover && dest != null && squares.length === 1) { const p = c.filter(m => T(m) === 1); if (p.length === 1) return { m: p[0] }; }
    if (c.length === 1) return { m: c[0] };
    if (!c.length) { const w = mover ? WORD[mover] : 'piece', own = src != null && g.b[src] * g.stm <= 0; return { err: own ? `You have no piece on ${name(src)}.` : dest != null ? `No ${w} of yours can ${takes ? 'take on' : 'reach'} ${name(dest)}.` : `No ${w} of yours can take a ${WORD[prey]}.`, sq: mover === 6 ? g.ks[g.stm > 0 ? 0 : 1] : src ?? legal.map(from).find(f => Math.abs(g.b[f]) === mover) }; }
    return dest != null ? { err: `More than one piece can go to ${name(dest)}. Say where from: ${starts.map(name).join(' or ')}.` } : { err: `More than one way to do that. Name the square: ${[...new Set(c.map(to))].map(name).join(' or ')}.` };
  }
  const cap = s => s[0].toUpperCase() + s.slice(1);
  function readPgn(text) { // {fen, moves, tags} or throws with the first move that fails
    const tags = {}; let t = text.replace(/^\s*\[(\w+)\s+"([^"]*)"\]\s*$/gm, (_, k, v) => { tags[k] = v; return ''; }).replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' '); for (let p; p !== t;) { p = t; t = t.replace(/\([^()]*\)/g, ' '); }
    const g = new K.Chess(tags.FEN || K.START), moves = [];
    for (let w of t.replace(/\$\d+/g, ' ').replace(/\d+\s*\.(\.\.)?/g, ' ').split(/\s+/)) { if (!w || /^(1-0|0-1|1\/2-1\/2|\*|\.+|…)$/.test(w)) continue; const m = bySan(g, w); if (m == null) throw Error(`Move ${Math.floor(moves.length / 2) + 1}, “${w.slice(0, 12)}”, isn’t legal there.`); g.make(m); moves.push(m); }
    if (!moves.length && !tags.FEN) throw Error('No moves found in that text.'); return { fen: tags.FEN || K.START, moves, tags };
  }
  root.Orders = { parse, bySan, readPgn, WORD, cap };
})(typeof self !== 'undefined' ? self : globalThis);
