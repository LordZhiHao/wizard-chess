/* Game flow: turns, the move record, review, storage and the panel. */
{
  const $ = id => document.getElementById(id), { Chess, START, L, from, to, promo, flag, name, search, LEVELS, VAL } = ChessKit, { WORD, cap } = Orders;
  const SIDE = { 1: 'Ivory', '-1': 'Obsidian' }, GLYPH = ['', '♟', '♞', '♝', '♜', '♛', '♚'].map(c => c && c + '\uFE0E'), any = a => a[Math.random() * a.length | 0], rm = matchMedia('(prefers-reduced-motion:reduce)');
  const later = (f, ms) => setTimeout(f, ms), nap = ms => new Promise(r => setTimeout(r, ms));
  const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('wizchess.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('wizchess.' + k, JSON.stringify(v)); } catch { } } };
  const prefs = { sound: true, quick: false, flat: false, level: 'adept', ...mem.get('prefs', {}) }, savePrefs = () => mem.set('prefs', prefs);

  /* g: the game. pos: live position. view: position on show after `at` plies. */
  let g, pos, view, at = 0, sel = null, targets = [], hint = null, busy = false, epoch = 0, playing = false, eye = 1, top = false, lib = mem.get('games', {});

  /* ---- Stage, with a flat fallback ---- */
  let stage, can3d = true;
  const none = async () => { };
  try { if (!window.THREE) throw 0; stage = makeStage($('c'), { onPick: p => pick(p), onHover: p => hover(p), reduced: () => rm.matches || prefs.quick }); }
  catch (e) { console.warn('3D stage unavailable', e); can3d = false; stage = { setPosition() { }, move: none, fall: none, setMarks() { }, setView() { }, hover() { }, each() { }, where: () => [0, 0] }; $('c').hidden = true; $('bFlat').hidden = $('bTop').hidden = true; }
  $('wake').hidden = true; const flat = () => !can3d || prefs.flat;

  /* ---- Records ---- */
  const today = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())}`; };
  const fresh = o => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), fen: START, moves: [], log: [], keys: [], foe: 'adept', human: 1, swing: false, result: null, why: '', date: today(), ...o });
  const pack = () => ({ id: g.id, fen: g.fen, sans: g.log.map(r => r.san).join(' '), n: g.log.length, foe: g.foe, human: g.human, swing: g.swing, result: g.result, why: g.why, date: g.date, names: g.names || null, upd: Date.now() });
  function note(m) { // describe a move before it is made on pos
    const t = pos.b[from(m)], victim = flag(m) === 1 ? to(m) - pos.stm * 16 : pos.b[to(m)] ? to(m) : null;
    return { m, san: pos.san(m), s: pos.stm, t: Math.abs(t), cap: victim != null ? pos.b[victim] : 0, victim, no: pos.full };
  }
  function push(m) { const r = note(m); pos.make(m); g.moves.push(m); g.log.push(r); g.keys.push(pos.key()); return r; }
  function restart(o, moves = []) { $('cmd').value = ''; g = fresh(o); pos = new Chess(g.fen); g.keys = [pos.key()]; moves.forEach(push); at = g.moves.length; view = posAt(at); }
  function unpack(d) { const o = { ...d }; delete o.sans; delete o.n; delete o.upd; restart(o); for (const s of (d.sans || '').split(' ').filter(Boolean)) { const m = Orders.bySan(pos, s); if (m == null) break; push(m); } at = g.moves.length; view = posAt(at); }
  function posAt(n) { const p = new Chess(g.fen); for (let i = 0; i < n; i++) p.make(g.moves[i]); return p; }
  const lostAt = n => g.log.slice(0, n).filter(r => r.cap).map(r => r.cap);
  const ai = () => g.foe !== 'two' && g.foe !== 'record', mine = () => g.foe === 'two' ? !g.result : ai() && !g.result && pos.stm === g.human, live = () => at === g.moves.length;

  /* ---- Storage: this browser at once, and the viewer's private store where the page has one ---- */
  let store = null, dirty = new Set(), sending = false;
  function keep() { if (!g.moves.length) return; const d = pack(); lib[g.id] = d; const ids = Object.keys(lib).sort((a, b) => lib[b].upd - lib[a].upd); for (const i of ids.slice(60)) delete lib[i]; mem.set('games', lib); mem.set('current', g.id); dirty.add(g.id); later(send, 900); }
  async function send() { if (!store || sending) return; sending = true; try { for (const id of [...dirty]) { dirty.delete(id); if (lib[id]) await store.doc(id).set(lib[id]); else await store.doc(id).delete(); } } catch { store = null; } sending = false; if (dirty.size && store) later(send, 900); }
  const use = n => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  Promise.all([use('db'), use('user')]).then(async ([db, user]) => {
    if (!db || !user) return; const id = await user.id(); if (!id) return; const base = 'data/users/' + id, col = db.collection(base), snap = await col.get();
    for (const s of snap.docs) { const d = s.data(); if (d && typeof d.sans === 'string' && typeof d.id === 'string' && (!lib[d.id] || lib[d.id].upd < d.upd)) { if (d.id !== g.id) lib[d.id] = { ...d }; } }
    store = { doc: i => db.doc(base + '/' + i) }; for (const i in lib) if (!snap.docs.some(s => s.id === i && s.data().upd >= lib[i].upd)) dirty.add(i); mem.set('games', lib); if ($('dLib').open) shelf(); send();
  }).catch(() => { });

  /* ---- Showing things ---- */
  let sayT = 0, saySq = -1;
  function say(sq, text, ms = 2300) { if (flat() || sq == null || !text) return; const e = $('say'); e.textContent = text; saySq = sq; e.classList.add('on'); clearTimeout(sayT); sayT = later(() => { e.classList.remove('on'); saySq = -1; }, ms); }
  stage.each(() => { if (saySq < 0) return; const e = $('say'), [x, y] = stage.where(saySq), w = e.offsetWidth, h = e.offsetHeight, W = $('hall').clientWidth; e.style.transform = `translate(${Math.max(6, Math.min(W - w - 6, x - w / 2))}px,${Math.max(6, y - h - 8)}px)`; });
  function tell(t, bad) { $('note').textContent = t; $('note').className = bad ? 'bad' : ''; }
  const plain = r => { const a = WORD[r.t], f = name(from(r.m)), d = name(to(r.m)); let s = flag(r.m) === 2 ? `king castles ${to(r.m) > from(r.m) ? 'kingside' : 'queenside'}` : r.cap ? `${a} on ${f} smashes the ${WORD[Math.abs(r.cap)]} on ${name(r.victim)}` : `${a} from ${f} to ${d}`; if (promo(r.m)) s += `, and becomes a ${WORD[promo(r.m)]}`; return s + (r.san.endsWith('#') ? '. Checkmate' : r.san.endsWith('+') ? '. Check' : ''); };
  function marks() {
    const l = [], r = g.log[at - 1]; if (r) { l.push([from(r.m), 'last'], [to(r.m), 'last']); }
    if (view.check()) l.push([view.ks[view.stm > 0 ? 0 : 1], 'check']);
    if (hint) l.push([from(hint), 'hint'], [to(hint), 'hint']);
    if (sel != null) { l.push([sel, 'sel']); for (const s of new Set(targets.map(to))) l.push([s, view.b[s] || targets.some(m => to(m) === s && flag(m) === 1) ? 'take' : 'dot']); }
    stage.setMarks(l); if (flat()) drawFlat(l);
  }
  function drawFlat(l) {
    const G = $('grid'); if (!G.children.length) { G.innerHTML = '<button></button>'.repeat(64); G.addEventListener('click', e => { const b = e.target.closest('button'); if (b) tap(+b.dataset.s); }); }
    [...G.children].forEach((b, i) => { const r = i >> 3, c = i & 7, s = eye > 0 ? (7 - r) * 16 + c : r * 16 + 7 - c, p = view.b[s], cl = l.filter(x => x[0] === s).map(x => x[1]); b.dataset.s = s; b.className = [((s >> 4) + (s & 7)) % 2 ? '' : 'd', p ? p > 0 ? 'w' : 'b' : '', ...cl].join(' '); b.textContent = p ? GLYPH[Math.abs(p)] : ''; if (!c) b.insertAdjacentHTML('beforeend', `<i>${(s >> 4) + 1}</i>`); if (r === 7) b.insertAdjacentHTML('beforeend', `<i class="f">${name(s)[0]}</i>`); b.setAttribute('aria-label', `${name(s)}${p ? `, ${SIDE[Math.sign(p)]} ${WORD[Math.abs(p)]}` : ''}`); });
  }
  function sheet() { // the written record
    const M = $('moves'), off = g.log[0]?.s === -1 ? 1 : 0; let h = ''; const cell = i => { const r = g.log[i]; return r ? `<button data-i="${i + 1}"${i + 1 === at ? ' aria-current="true"' : ''}>${r.san}${r.cap ? `<em>${GLYPH[Math.abs(r.cap)]}</em>` : ''}</button>` : ''; };
    for (let i = -off; i < g.log.length; i += 2) h += `<li><span>${(g.log[i] || g.log[i + 1]).no}.</span>${cell(i) || '<span>…</span>'}${cell(i + 1)}</li>`;
    M.innerHTML = h || '<li class="none">Every move is written down here as you play.</li>';
    const c = M.querySelector('[aria-current]'); if (c) { const a = c.getBoundingClientRect(), b = M.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) M.scrollTop += a.top - b.top - b.height / 2; } else M.scrollTop = 0;
    const took = s => lostAt(at).filter(p => p * s < 0).map(Math.abs).sort((a, b) => b - a), a = took(1), b = took(-1), pts = x => x.reduce((t, p) => t + VAL[p], 0), d = Math.round((pts(a) - pts(b)) / 100); $('tookW').textContent = a.map(p => GLYPH[p]).join('') + (d > 0 ? ` +${d}` : ''); $('tookB').textContent = b.map(p => GLYPH[p]).join('') + (d < 0 ? ` +${-d}` : '');
    const r = g.log[at - 1]; $('told').textContent = r ? cap(SIDE[r.s]) + '’s ' + plain(r) + '.' : '';
    $('n0').disabled = $('n1').disabled = !at; $('n2').disabled = $('n3').disabled = live(); $('nP').disabled = !g.log.length; $('pp').setAttribute('d', playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 4l14 8-14 8z'); $('nP').setAttribute('aria-label', playing ? 'Pause' : 'Replay the battle');
    $('bUndo').disabled = !g.log.length || g.foe === 'record'; $('bCopy').disabled = !g.log.length; $('bResign').disabled = !!g.result || g.foe === 'record' || !g.log.length; $('bHint').disabled = !mine() || !live();
  }
  function status() {
    stage.turn = g.result ? 0 : view.stm; let h;
    if (playing) { h = 'Replaying'; } else if (!live()) h = at ? `After move ${g.log[at - 1].no}` : 'Before the first move'; else if (g.result) h = { '1-0': 'Ivory wins', '0-1': 'Obsidian wins', '1/2-1/2': 'A draw' }[g.result] || 'Record'; else if (g.foe === 'record') h = 'End of the record'; else if (g.foe === 'two') h = `${SIDE[pos.stm]} to move`; else h = mine() ? 'Your move' : `${SIDE[pos.stm]} is thinking`;
    $('who').textContent = h;
    if (playing || !live()) tell(g.result || g.foe === 'record' ? 'Step through with the arrows below.' : 'Go to the latest move to carry on playing.'); else if (g.result) tell(g.why); else if (g.foe === 'record') tell('Press play to watch it from the start.'); else if (pos.check()) tell(mine() ? 'Your king is in check!' : 'Check!', mine()); else if (g.log.length && mine() && g.foe !== 'two') tell(`${SIDE[-pos.stm]} played ${g.log[g.log.length - 1].san}.`); else tell(mine() ? g.log.length ? 'Tap a piece, or give it an order.' : 'Tap a piece, or order it: “knight to f3”.' : 'Listen for stone on stone.');
  }
  function show(fullReset) { if (fullReset) stage.setPosition(view.b, lostAt(at)); marks(); sheet(); status(); ending(); }
  function ending() { const e = $('end'), on = !!g.result && live() && !busy && !playing && !e.dataset.off && g.foe !== 'record'; e.hidden = !on; if (!on) return; $('endT').textContent = g.result === '1/2-1/2' ? 'A draw' : ai() ? (g.result === '1-0') === (g.human > 0) ? 'Victory' : 'Defeat' : g.result === '1-0' ? 'Ivory wins' : 'Obsidian wins'; $('endP').textContent = `${g.why} ${Math.ceil(g.log.length / 2)} moves, ${lostAt(1e9).length} smashed.`; }

  /* ---- Making moves ---- */
  const TALK = {
    obey: { 1: ['Forward!', 'One step at a time.', 'For the crown!'], 2: ['Over their heads!', 'Mind your hats.', 'Hold on tight.'], 3: ['At a slant, as ever.', 'I see a long road.'], 4: ['Make way.', 'Straight on.', 'The wall moves.'], 5: ['About time.', 'Leave it to me.', 'Watch closely.'], 6: ['If I must.', 'Slowly, now.', 'A king does not run.'] },
    hit: { 1: ['Got one!', 'Down you go!', 'Did you see that?'], 2: ['Mind the hooves.', 'Flattened!'], 3: ['Dust to dust.', 'Be still.'], 4: ['Rubble.', 'Crumble.'], 5: ['Too easy.', 'Next!'], 6: ['I still have it.', 'Off my board!'] },
    risk: ['Are you sure about this?', 'I can see who’s aiming at me.', 'Tell the others I was brave.', 'This square feels drafty.', 'You do have a plan, yes?'], no: ['I can’t do that.', 'Not a legal order, that.', 'Read the rules, commander.', 'My legs don’t go that way.'] };
  function risky(s) { const p = Math.abs(pos.b[s]), me = -pos.stm; if (p === 1 || p === 6 || !pos.attacked(s, pos.stm)) return false; const v = VAL[p]; for (const m of pos.legal()) if (to(m) === s && (VAL[Math.abs(pos.b[from(m)])] || 1e4) < v - 50) return true; return !pos.attacked(s, me); }
  const settle = async () => { epoch++; playing = false; stage.hurry = true; while (busy) await nap(16); stage.hurry = false; };
  async function animate(r) {
    busy = true; stage.speed = prefs.quick ? 2.6 : 1; const f = from(r.m), t = to(r.m), e = epoch, k = t > f; $('bHint').disabled = true;
    if (flat()) { if (window.Sfx) r.cap ? Sfx.crash(Math.abs(r.cap)) : Sfx.thud(); stage.setPosition(view.b, lostAt(at)); await nap(120); }
    else { await Promise.race([stage.move({ from: f, to: t, victim: r.victim, rook: flag(r.m) === 2 ? [k ? t + 1 : t - 2, k ? t - 1 : t + 1] : null, promo: promo(r.m), cap: r.cap }), hiddenTooLong()]); }
    if (r.san.endsWith('#') && e === epoch) await stage.fall(view.ks[view.stm > 0 ? 0 : 1]); else if (r.san.endsWith('+') && e === epoch) Sfx.check();
    busy = false; return e === epoch;
  }
  const hiddenTooLong = () => new Promise(r => { if (document.hidden) later(r, 400); }); // a background tab draws no frames, so don't wait for it
  function verdict() {
    const moves = pos.legal(), end = (r, w) => { g.result = r; g.why = w; }; if (!moves.length) { if (pos.check()) end(pos.stm > 0 ? '0-1' : '1-0', `Checkmate. The ${SIDE[pos.stm]} king has fallen.`); else end('1/2-1/2', `Stalemate. ${SIDE[pos.stm]} has no legal move.`); }
    else if (pos.bare()) end('1/2-1/2', 'Too few pieces are left to force checkmate.'); else if (pos.half >= 100) end('1/2-1/2', 'Fifty moves passed without a capture or a pawn move.'); else { const k = g.keys[g.keys.length - 1]; if (g.keys.filter(x => x === k).length >= 3) end('1/2-1/2', 'The same position came up three times.'); }
  }
  async function commit(m) {
    const seen = live(), byMe = mine(); sel = null; targets = []; hint = null; const r = push(m); verdict(); delete $('end').dataset.off; if (!seen) { keep(); sheet(); tell(`${SIDE[r.s]} has answered with ${r.san}.`); return; }
    at = g.moves.length; view = posAt(at); keep(); busy = true; stage.setMarks([[from(m), 'last'], [to(m), 'last']]); sheet(); status(); ending();
    if (flat()) marks(); const talk = byMe && Math.random() < .5 || r.cap; if (talk && !prefs.quick && !flat()) say(from(m), any(r.cap ? TALK.hit[r.t] : TALK.obey[r.t]), 1500);
    const ok = await animate(r); if (!ok) return; if (flat() || document.hidden) stage.setPosition(view.b, lostAt(at));
    if (g.foe === 'two' && g.swing && !g.result) { await nap(250); eye = pos.stm; stage.setView(eye, top); } show(); if (byMe && ai() && !g.result && risky(to(m))) say(to(m), any(TALK.risk), 2600); think();
  }

  /* ---- The opponent ---- */
  let worker = null, job = 0; const asks = new Map();
  function ask(level) { const id = ++job, d = { id, fen: g.fen, moves: g.moves.slice(), level }; return new Promise(res => { asks.set(id, res); const inline = () => later(() => { const p = new Chess(d.fen); d.moves.forEach(m => p.make(m)); res(search(p, { ...LEVELS[level], ms: 500 })); }, 30); if (worker === false) return inline(); try { if (!worker) { worker = new Worker('engine.js'); worker.onmessage = e => { asks.get(e.data.id)?.(e.data); asks.delete(e.data.id); }; worker.onerror = () => { worker = false; for (const [, f] of asks) f(null); asks.clear(); }; } worker.postMessage(d); } catch { worker = false; inline(); } }); }
  async function best(level) { const r = await ask(level); return r || (worker === false ? ask(level) : null); }
  async function think() { if (!ai() || g.result || pos.stm === g.human) return; const e = epoch, id = g.id, n = g.moves.length; status(); const [r] = await Promise.all([best(g.foe), nap(prefs.quick ? 150 : 550)]); if (!r || g.id !== id || g.moves.length !== n || (e !== epoch && live())) { if (r && g.id === id && g.moves.length === n && !busy) commit(r.move); return; } while (busy) await nap(30); if (g.id === id && g.moves.length === n) commit(r.move); }

  /* ---- Input ---- */
  /* Tall pieces hide short ones, so look through a piece that can't act to one behind it that can. */
  function resolve(p) { const is = s => targets.some(m => to(m) === s); const t = p.hits.find(is) ?? (is(p.floor) ? p.floor : null); if (t != null) return t; if (!busy && mine() && live()) { const l = pos.legal(), f = p.hits.find(s => l.some(m => from(m) === s)); if (f != null) return f; } return p.hits.length ? p.piece : p.floor; }
  function hover(p) { const can = !busy && mine() && live(), r = resolve(p), t = can && r >= 0 && (targets.some(m => to(m) === r) || view.b[r] * pos.stm > 0) ? r : -1; stage.hover(t); return t >= 0; }
  function pick(p) { tap(resolve(p)); }
  function tap(s) {
    if (busy || s < 0) { sel = null; targets = []; if (!busy) marks(); return; }
    if (!live()) return tell('This is an earlier position. Go to the latest move to play.', true); if (!mine()) return;
    const c = targets.filter(m => to(m) === s); if (sel != null && c.length) { if (promo(c[0])) return choose(c); return commit(c[0]); }
    if (view.b[s] * pos.stm > 0 && s !== sel) { sel = s; targets = pos.legal().filter(m => from(m) === s); if (!targets.length) say(s, any(['I’m boxed in.', 'Nowhere to go.', 'Ask me later.'])); } else { if (sel != null && s !== sel) { say(sel, any(TALK.no)); tell(`The ${WORD[Math.abs(view.b[sel])]} can’t go to ${name(s)}.`, true); } sel = null; targets = []; }
    marks();
  }
  function choose(c) { $('four').innerHTML = [5, 4, 3, 2].map(t => `<button data-t="${t}">${GLYPH[t]}<small>${cap(WORD[t])}</small></button>`).join(''); $('dPro').showModal(); $('four').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('dPro').close(); commit(c.find(m => promo(m) === +b.dataset.t)); }; }
  function order(text) {
    if (!text.trim()) return false; if (!live()) { jump(g.moves.length); } if (busy) { tell('Wait for the dust to settle.', true); return false; } if (!mine()) { tell(g.result ? 'This game is over.' : g.foe === 'record' ? 'This is a finished record. Start a new game to play.' : 'It isn’t your turn yet.', true); return false; }
    const r = Orders.parse(pos, text); if (r.m == null) { tell(r.err, true); if (r.sq != null) say(r.sq, any(TALK.no)); return false; } commit(r.m); return true;
  }
  $('order').addEventListener('submit', e => { e.preventDefault(); if (order($('cmd').value)) $('cmd').value = ''; else $('cmd').select(); });

  use('dictation').then(d => {
    if (!d) return; const b = $('mic'); b.hidden = false; let on = false;
    d.onPartial(({ text }) => { $('cmd').value = text; }); d.onFinal(({ text }) => { $('cmd').value = text; if (order(text)) $('cmd').value = ''; });
    d.onState(({ state }) => { on = state !== 'idle'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (state === 'listening') tell('Listening. Say an order, such as “knight to f3”.'); });
    b.onclick = () => { if (on) return d.stop().catch(() => { }); d.start().catch(e => { if ((e.code || e.name || e.message) === 'not_granted') b.hidden = true; tell('The microphone isn’t available. Type your orders instead.', true); }); };
  });

  /* ---- Review ---- */
  async function jump(n) { n = Math.max(0, Math.min(g.moves.length, n)); await settle(); if (n === at) { show(true); return; } const step = n === at + 1 && !flat(); at = n; view = posAt(n); sel = null; targets = []; hint = null; if (step) { stage.setMarks([]); busy = true; sheet(); status(); await animate(g.log[n - 1]); show(!stage.hurry && g.log[n - 1].san.endsWith('#') ? false : undefined); } else show(true); }
  async function replay() {
    if (playing) { playing = false; epoch++; sheet(); status(); return; } await settle(); if (live()) { at = 0; view = posAt(0); } sel = null; targets = []; hint = null; playing = true; $('end').dataset.off = 1; show(true); const e = epoch; await nap(500);
    while (playing && e === epoch && !live()) { at++; view = posAt(at); stage.setMarks([]); sheet(); status(); const ok = await animate(g.log[at - 1]); if (!ok) { if (!busy) show(true); return; } marks(); await nap(prefs.quick ? 120 : 320); } if (e === epoch) { playing = false; show(); }
  }
  $('moves').onclick = e => { const b = e.target.closest('[data-i]'); if (b) jump(+b.dataset.i); }; $('n0').onclick = () => jump(0); $('n1').onclick = () => jump(at - 1); $('n2').onclick = () => jump(at + 1); $('n3').onclick = () => jump(g.moves.length); $('nP').onclick = $('bWatch').onclick = () => replay();
  addEventListener('keydown', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'ArrowLeft') jump(at - 1); else if (e.key === 'ArrowRight') jump(at + 1); else if (e.key === 'Escape') { sel = null; targets = []; if (!busy) marks(); } else return; e.preventDefault(); });

  /* ---- Tools ---- */
  async function undo() { await settle(); let n = g.moves.length; if (!n) return; n--; if (ai()) while (n > 0 && posAt(n).stm !== g.human) n--; g.moves.length = g.log.length = n; g.keys.length = n + 1; g.result = null; g.why = ''; pos = posAt(n); at = n; view = posAt(n); sel = null; targets = []; hint = null; if (n) keep(); else { delete lib[g.id]; dirty.add(g.id); mem.set('games', lib); } show(true); think(); }
  $('bUndo').onclick = undo; const press = (b, v) => $(b).setAttribute('aria-pressed', v);
  $('bHint').onclick = async () => { if (!mine() || !live() || busy) return; const n = g.moves.length, id = g.id; $('bHint').disabled = true; tell('Consulting the elders…'); const r = await best('hint'); if (!r || g.id !== id || g.moves.length !== n || busy || !live()) return; hint = r.move; sel = null; targets = []; marks(); $('bHint').disabled = false; tell(`Try ${pos.san(hint)}, with the ${WORD[Math.abs(pos.b[from(hint)])]} on ${name(from(hint))}.`); say(from(hint), 'Send me!'); };
  $('bTurn').onclick = () => { eye = -eye; stage.setView(eye, top); marks(); }; $('bTop').onclick = () => { top = !top; press('bTop', top); stage.setView(eye, top); };
  const setFlat = () => { $('flat').hidden = !flat(); stage.paused = flat(); press('bFlat', flat()); $('bTop').hidden = flat(); if (flat()) { $('say').classList.remove('on'); } }; $('bFlat').onclick = async () => { await settle(); prefs.flat = !prefs.flat; savePrefs(); setFlat(); show(true); think(); };
  const setSound = () => { Sfx.on = prefs.sound; press('bSound', prefs.sound); }; $('bSound').onclick = () => { prefs.sound = !prefs.sound; savePrefs(); setSound(); if (prefs.sound) Sfx.thud(); };
  $('bResign').onclick = async () => { const b = $('bResign'); if (b.dataset.ask) { clearTimeout(b.t); delete b.dataset.ask; b.textContent = 'Resign'; await settle(); const s = ai() ? g.human : pos.stm; g.result = s > 0 ? '0-1' : '1-0'; g.why = `${SIDE[s]} resigned.`; at = g.moves.length; view = posAt(at); keep(); show(true); } else { b.dataset.ask = 1; b.textContent = 'Really?'; b.t = later(() => { delete b.dataset.ask; b.textContent = 'Resign'; }, 3000); } };

  /* ---- PGN ---- */
  const who = s => g.names ? g.names[s > 0 ? 0 : 1] : ai() ? s === g.human ? 'You' : `Stone ${g.foe}` : SIDE[s];
  function pgn() { const q = s => String(s).replace(/["\\]/g, ''), res = g.result || '*'; let h = `[Event "Wizard chess"]\n[Site "?"]\n[Date "${g.date}"]\n[Round "-"]\n[White "${q(who(1))}"]\n[Black "${q(who(-1))}"]\n[Result "${res}"]\n`; if (g.fen !== START) h += `[SetUp "1"]\n[FEN "${g.fen}"]\n`; let line = '', out = ''; const w = [...g.log.flatMap((r, i) => r.s > 0 ? [r.no + '.', r.san] : i ? [r.san] : [r.no + '...', r.san]), res]; for (const x of w) { if ((line + ' ' + x).length > 79) { out += line + '\n'; line = x; } else line += (line ? ' ' : '') + x; } return h + '\n' + out + line + '\n'; }
  $('bCopy').onclick = async () => { const b = $('bCopy'); try { await navigator.clipboard.writeText(pgn()); b.textContent = 'Copied'; } catch { $('pgn').value = pgn(); shelf(); $('dLib').showModal(); $('pgn').select(); $('pgnErr').textContent = 'Copying is blocked here. Select the text above and copy it.'; } later(() => b.textContent = 'Copy PGN', 1600); };
  use('downloads').then(d => { if (!d) return; $('bSave').hidden = false; $('bSave').onclick = async () => { try { await d.save({ filename: `wizard-chess-${g.date.replaceAll('.', '-')}.pgn`, data: pgn() }); } catch { tell('The file wasn’t saved. Copy PGN still works.', true); } }; });

  /* ---- Past games ---- */
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), foeName = d => d.names ? d.names.join(' against ') : d.foe === 'two' ? 'Two players' : d.foe === 'record' ? 'Loaded record' : `Against the ${d.foe}`;
  function outcome(d) { if (!d.result || d.result === '*') return d.foe === 'record' ? 'Result not recorded' : 'Unfinished'; if (d.result === '1/2-1/2') return 'Draw'; const w = d.result === '1-0' ? 1 : -1; return d.foe === 'two' || d.foe === 'record' ? `${SIDE[w]} won` : w === d.human ? 'You won' : 'You lost'; }
  function shelf() { const l = Object.values(lib).sort((a, b) => b.upd - a.upd); $('lib').innerHTML = l.map(d => `<li><button class="o" data-o="${esc(d.id)}">${esc(foeName(d))}${d.id === g.id ? ' (on the board)' : ''}<small>${esc(outcome(d))}, ${Math.ceil(d.n / 2)} moves, ${esc(d.date.replaceAll('.', '-'))}</small></button><button data-x="${esc(d.id)}" aria-label="Delete this game">Delete</button></li>`).join('') || '<li><small>Games appear here after their first move.</small></li>'; }
  $('bGames').onclick = () => { shelf(); $('pgnErr').textContent = ''; $('dLib').showModal(); }; $('bClose').onclick = () => $('dLib').close();
  $('lib').onclick = async e => { const o = e.target.closest('[data-o]'), x = e.target.closest('[data-x]'); if (x) { if (!x.dataset.ask) { x.dataset.ask = 1; x.textContent = 'Really?'; later(() => { if (x.isConnected) { delete x.dataset.ask; x.textContent = 'Delete'; } }, 3000); return; } delete lib[x.dataset.x]; dirty.add(x.dataset.x); mem.set('games', lib); send(); shelf(); } else if (o) { $('dLib').close(); const d = lib[o.dataset.o]; if (d) open_(d); } };
  async function open_(d) { await settle(); unpack(d); mem.set('current', g.id); eye = ai() ? g.human : 1; $('end').dataset.off = 1; stage.setView(eye, top); show(true); think(); }
  $('bLoad').onclick = async () => { try { const r = Orders.readPgn($('pgn').value), t = r.tags; await settle(); restart({ fen: r.fen, foe: 'record', names: t.White || t.Black ? [(t.White || 'Ivory').slice(0, 40), (t.Black || 'Obsidian').slice(0, 40)] : null, result: /^(1-0|0-1|1\/2-1\/2)$/.test(t.Result) ? t.Result : null, date: /^\d{4}\.\d\d\.\d\d$/.test(t.Date) ? t.Date : today() }, r.moves); if (!g.result) verdict(); if (g.result && !g.why) g.why = 'From the loaded record.'; keep(); at = 0; view = posAt(0); eye = 1; stage.setView(1, top); $('pgn').value = ''; $('dLib').close(); show(true); } catch (e) { $('pgnErr').textContent = e.message; } };

  /* ---- New game ---- */
  const form = $('dNew').querySelector('form'), twos = () => { const t = form.foe.value === 'two'; $('fSide').hidden = t; $('lSwing').hidden = !t; }; form.addEventListener('change', twos);
  const askNew = () => { form.foe.value = prefs.level; $('quick').checked = prefs.quick; twos(); $('dNew').returnValue = ''; $('dNew').showModal(); }; $('bNew').onclick = $('bAgain').onclick = askNew;
  $('dNew').addEventListener('close', async () => { if ($('dNew').returnValue !== 'ok') return; const foe = form.foe.value, s = +form.side.value || (Math.random() < .5 ? 1 : -1); prefs.level = foe; prefs.quick = $('quick').checked; savePrefs(); await settle(); restart({ foe, human: foe === 'two' ? 1 : s, swing: foe === 'two' && $('swing').checked }); eye = foe === 'two' ? 1 : s; stage.setView(eye, top); show(true); think(); });

  /* ---- Begin ---- */
  function begin(hot) { const d = hot?.game || lib[mem.get('current')]; if (d && d.n && (hot || !d.result)) { unpack(d); eye = hot?.eye || (ai() ? g.human : 1); } else restart({ foe: prefs.level === 'two' ? 'adept' : prefs.level }); stage.setView(eye, top); setFlat(); setSound(); show(true); think(); if (!g.log.length) later(() => say(g.human > 0 ? 4 : 116, 'We await your orders.', 3200), 900); }
  const hot = window.claude?.hot; hot?.snapshot?.(() => ({ game: pack(), eye })); if (hot?.ready) hot.ready(d => begin(d?.game ? d : null)); else begin(hot?.data?.game ? hot.data : null);
  window.__wc = { get g() { return g; }, get pos() { return pos; }, get busy() { return busy; }, get at() { return at; }, commit, stage, order, prefs };
}
