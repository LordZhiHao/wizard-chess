/* Chess rules and a small search engine. Used by the page, and again inside a Web Worker for thinking.
   Board is 0x88: square = rank*16 + file, rank 0 is White's first rank. Pieces: 1 pawn 2 knight 3 bishop 4 rook 5 queen 6 king, negative for Black.
   Move is an int: from | to<<7 | promotion<<14 | flag<<17 (1 en passant, 2 castle, 3 double step). */
(function (root) {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const L = ' PNBRQK';
  const from = m => m & 127, to = m => m >> 7 & 127, promo = m => m >> 14 & 7, flag = m => m >> 17 & 3;
  const name = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
  const sq = n => (n.charCodeAt(1) - 49) * 16 + n.charCodeAt(0) - 97;
  const ND = [33, 31, 18, 14, -33, -31, -18, -14], BD = [17, 15, -17, -15], RD = [16, 1, -16, -1], KD = [...BD, ...RD];
  const CM = new Uint8Array(128).fill(15);
  CM[4] = 12; CM[0] = 13; CM[7] = 14; CM[116] = 3; CM[112] = 7; CM[119] = 11;
  let seed = 20270101;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const Z1 = Int32Array.from({ length: 13 * 128 }, rnd), Z2 = Int32Array.from({ length: 13 * 128 }, rnd);
  const X1 = Int32Array.from({ length: 160 }, rnd), X2 = Int32Array.from({ length: 160 }, rnd); // 0 side, 1-16 castling, 20+ ep file

  class Chess {
    constructor(fen = START) { this.load(fen); }
    load(fen) {
      const p = fen.trim().split(/\s+/); this.b = new Int8Array(128); this.ks = [0, 0];
      const rows = p[0].split('/'); if (rows.length !== 8) throw Error('That position has the wrong number of ranks.');
      rows.forEach((row, i) => { let f = 0; for (const c of row) { if (c > '0' && c < '9') f += +c; else { const t = L.indexOf(c.toUpperCase()), s = (7 - i) * 16 + f++; if (t < 1 || f > 8) throw Error('That position has an unknown piece.'); this.b[s] = c < 'a' ? t : -t; if (t === 6) this.ks[c < 'a' ? 0 : 1] = s; } } });
      this.stm = p[1] === 'b' ? -1 : 1; this.cr = 0; for (const c of p[2] || '-') this.cr |= { K: 1, Q: 2, k: 4, q: 8 }[c] || 0;
      this.ep = p[3] && p[3] !== '-' ? sq(p[3]) : -1; this.half = +p[4] || 0; this.full = +p[5] || 1; this.h = []; this.hash();
    }
    hash() { let a = 0, c = 0; for (let s = 0; s < 120; s++) if (!(s & 136) && this.b[s]) { const i = (this.b[s] + 6) * 128 + s; a ^= Z1[i]; c ^= Z2[i]; } this.z1 = a; this.z2 = c; }
    k1() { return this.z1 ^ (this.stm > 0 ? 0 : X1[0]) ^ X1[1 + this.cr] ^ (this.ep < 0 ? 0 : X1[20 + (this.ep & 7)]); }
    k2() { return this.z2 ^ (this.stm > 0 ? 0 : X2[0]) ^ X2[1 + this.cr] ^ (this.ep < 0 ? 0 : X2[20 + (this.ep & 7)]); }
    placement() { let o = ''; for (let r = 7; r >= 0; r--) { let e = 0; for (let f = 0; f < 8; f++) { const p = this.b[r * 16 + f]; if (!p) { e++; continue; } if (e) o += e; e = 0; o += p > 0 ? L[p] : L[-p].toLowerCase(); } if (e) o += e; if (r) o += '/'; } return o; }
    fen() { return `${this.placement()} ${this.stm > 0 ? 'w' : 'b'} ${['K', 'Q', 'k', 'q'].filter((_, i) => this.cr >> i & 1).join('') || '-'} ${this.ep < 0 ? '-' : name(this.ep)} ${this.half} ${this.full}`; }
    // Position identity for the repetition rule: en passant counts only when the capture is really legal.
    key() { const ep = this.ep >= 0 && this.legal().some(m => flag(m) === 1) ? name(this.ep) : '-'; return `${this.placement()} ${this.stm} ${this.cr} ${ep}`; }
    attacked(s, by) {
      const b = this.b, P = by, d = by > 0 ? -1 : 1;
      let t = s + d * 16 - 1; if (!(t & 136) && b[t] === P) return true; t += 2; if (!(t & 136) && b[t] === P) return true;
      for (const o of ND) { t = s + o; if (!(t & 136) && b[t] === 2 * by) return true; }
      for (const o of KD) { t = s + o; if (!(t & 136) && b[t] === 6 * by) return true; }
      for (const o of BD) { t = s + o; while (!(t & 136)) { const p = b[t] * by; if (p) { if (p === 3 || p === 5) return true; break; } if (b[t]) break; t += o; } }
      for (const o of RD) { t = s + o; while (!(t & 136)) { const p = b[t] * by; if (p) { if (p === 4 || p === 5) return true; break; } if (b[t]) break; t += o; } }
      return false;
    }
    check(side = this.stm) { return this.attacked(this.ks[side > 0 ? 0 : 1], -side); }
    gen(caps = false) {
      const b = this.b, me = this.stm, out = [], up = me * 16, last = me > 0 ? 7 : 0, home = me > 0 ? 1 : 6;
      const pawn = (f, t, fl) => { if (t >> 4 === last) for (const p of caps ? [5] : [5, 2, 4, 3]) out.push(f | t << 7 | p << 14); else out.push(f | t << 7 | fl << 17); };
      for (let s = 0; s < 120; s++) {
        if (s & 136) { s += 7; continue; }
        const p = b[s] * me; if (p <= 0) continue;
        if (p === 1) {
          let t = s + up;
          if (!b[t] && (!caps || t >> 4 === last)) { pawn(s, t, 0); if (!caps && s >> 4 === home && !b[t + up]) pawn(s, t + up, 3); }
          for (const o of [up - 1, up + 1]) { t = s + o; if (t & 136) continue; if (b[t] * me < 0) pawn(s, t, 0); else if (t === this.ep) pawn(s, t, 1); }
        } else {
          const D = p === 2 ? ND : p === 3 ? BD : p === 4 ? RD : KD, slide = p > 2 && p < 6;
          for (const o of D) { let t = s + o; while (!(t & 136)) { const c = b[t] * me; if (c > 0) break; if (c < 0 || !caps) out.push(s | t << 7); if (c || !slide) break; t += o; } }
          if (p === 6 && !caps) {
            const r = me > 0 ? 0 : 112, k = me > 0 ? 1 : 4;
            if (s === r + 4 && this.cr & k * 3 && !this.attacked(s, -me)) {
              if (this.cr & k && !b[r + 5] && !b[r + 6] && b[r + 7] === 4 * me && !this.attacked(r + 5, -me)) out.push(s | r + 6 << 7 | 2 << 17);
              if (this.cr & k * 2 && !b[r + 3] && !b[r + 2] && !b[r + 1] && b[r] === 4 * me && !this.attacked(r + 3, -me)) out.push(s | r + 2 << 7 | 2 << 17);
            }
          }
        }
      }
      return out;
    }
    put(s, p) { const o = this.b[s]; if (o) { const i = (o + 6) * 128 + s; this.z1 ^= Z1[i]; this.z2 ^= Z2[i]; } this.b[s] = p; if (p) { const i = (p + 6) * 128 + s; this.z1 ^= Z1[i]; this.z2 ^= Z2[i]; } }
    make(m) {
      const f = from(m), t = to(m), fl = flag(m), me = this.stm, p = this.b[f], cs = fl === 1 ? t - me * 16 : t, c = this.b[cs];
      this.h.push({ m, c, cs, cr: this.cr, ep: this.ep, half: this.half, z1: this.z1, z2: this.z2, k1: this.k1(), k2: this.k2() });
      if (c) this.put(cs, 0); this.put(f, 0); this.put(t, promo(m) ? promo(m) * me : p);
      if (fl === 2) { const k = t > f; this.put(k ? t + 1 : t - 2, 0); this.put(k ? t - 1 : t + 1, 4 * me); }
      if (p === 6 * me) this.ks[me > 0 ? 0 : 1] = t;
      this.cr &= CM[f] & CM[t]; this.ep = fl === 3 ? f + me * 16 : -1;
      this.half = c || p === me ? 0 : this.half + 1; if (me < 0) this.full++; this.stm = -me;
    }
    unmake() {
      const u = this.h.pop(), f = from(u.m), t = to(u.m), b = this.b, me = this.stm = -this.stm;
      const p = promo(u.m) ? me : b[t]; b[t] = 0; b[f] = p; if (u.c) b[u.cs] = u.c;
      if (flag(u.m) === 2) { const k = t > f; b[k ? t - 1 : t + 1] = 0; b[k ? t + 1 : t - 2] = 4 * me; }
      if (p === 6 * me) this.ks[me > 0 ? 0 : 1] = f;
      this.cr = u.cr; this.ep = u.ep; this.half = u.half; this.z1 = u.z1; this.z2 = u.z2; if (me < 0) this.full--;
    }
    pass() { this.h.push({ m: -1, ep: this.ep, half: this.half, k1: this.k1(), k2: this.k2() }); this.ep = -1; this.half = 0; this.stm = -this.stm; }
    unpass() { const u = this.h.pop(); this.ep = u.ep; this.half = u.half; this.stm = -this.stm; }
    legal() { return this.gen().filter(m => { this.make(m); const ok = !this.check(-this.stm); this.unmake(); return ok; }); }
    san(m) {
      const f = from(m), t = to(m), p = Math.abs(this.b[f]), cap = this.b[t] || flag(m) === 1; let s;
      if (flag(m) === 2) s = t > f ? 'O-O' : 'O-O-O';
      else if (p === 1) s = (cap ? name(f)[0] + 'x' : '') + name(t) + (promo(m) ? '=' + L[promo(m)] : '');
      else {
        const twins = this.legal().filter(x => to(x) === t && from(x) !== f && Math.abs(this.b[from(x)]) === p).map(from); let d = '';
        if (twins.length) d = !twins.some(x => (x & 7) === (f & 7)) ? name(f)[0] : !twins.some(x => x >> 4 === f >> 4) ? name(f)[1] : name(f);
        s = L[p] + d + (cap ? 'x' : '') + name(t);
      }
      this.make(m); if (this.check()) s += this.legal().length ? '+' : '#'; this.unmake(); return s;
    }
    bare() { // neither side can ever mate
      const minor = []; for (let s = 0; s < 120; s++) if (!(s & 136) && this.b[s]) { const p = Math.abs(this.b[s]); if (p === 6) continue; if (p !== 2 && p !== 3) return false; minor.push(p === 3 ? 10 + ((s >> 4) + s & 1) : 2); }
      return minor.length < 2 || minor.every(x => x === 10) || minor.every(x => x === 11);
    }
  }

  /* ---------- Search ---------- */
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PST = [null,
    [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20]];
  const KE = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
  const PASS = [0, 5, 10, 20, 35, 60, 100, 0], PH = [0, 0, 1, 1, 2, 4, 0];
  function evaluate(g) {
    const b = g.b; let s = 0, ph = 0, bw = 0, bb = 0; const wp = new Array(8).fill(9), bp = new Array(8).fill(-1), pw = [], wk = g.ks[0], bk = g.ks[1];
    for (let i = 0; i < 120; i++) {
      if (i & 136) { i += 7; continue; }
      const p = b[i]; if (!p) continue; const t = p > 0 ? p : -p, r = i >> 4, f = i & 7; ph += PH[t];
      if (t === 6) continue;
      if (p > 0) { s += VAL[t] + PST[t][(7 - r) * 8 + f]; if (t === 3) bw++; if (t === 1) { pw.push(i); if (r < wp[f]) wp[f] = r; else s -= 12; } }
      else { s -= VAL[t] + PST[t][r * 8 + f]; if (t === 3) bb++; if (t === 1) { pw.push(-i - 1); if (r > bp[f]) bp[f] = r; else s += 12; } }
    }
    if (bw > 1) s += 30; if (bb > 1) s -= 30;
    for (const x of pw) {
      if (x >= 0) { const r = x >> 4, f = x & 7; if (bp[f] < r && (f < 1 || bp[f - 1] <= r) && (f > 6 || bp[f + 1] <= r)) s += PASS[r]; }
      else { const i = -x - 1, r = i >> 4, f = i & 7; if (wp[f] > r && (f < 1 || wp[f - 1] >= r) && (f > 6 || wp[f + 1] >= r)) s -= PASS[7 - r]; }
    }
    const e = Math.min(24, ph) / 24, w = (7 - (wk >> 4)) * 8 + (wk & 7), k = (bk >> 4) * 8 + (bk & 7);
    s += (PST[6][w] - PST[6][k]) * e + (KE[w] - KE[k]) * (1 - e);
    if (ph < 8 && Math.abs(s) > 250) { // drive the losing king to the edge and bring ours closer
      const win = s > 0 ? 1 : -1, l = win > 0 ? bk : wk, cen = Math.max(3 - (l & 7), (l & 7) - 4) + Math.max(3 - (l >> 4), (l >> 4) - 4), d = Math.abs((wk & 7) - (bk & 7)) + Math.abs((wk >> 4) - (bk >> 4));
      s += win * (cen * 12 + (14 - d) * 5);
    }
    return (s * g.stm | 0) + 8;
  }
  const MATE = 30000, TN = 1 << 19; let T = null;
  function search(g, { depth = 30, ms = 1e9, noise = 0 } = {}) {
    T = T || { a: new Int32Array(TN), b: new Int32Array(TN), m: new Int32Array(TN), s: new Int16Array(TN), d: new Int8Array(TN), f: new Uint8Array(TN) };
    const end = Date.now() + ms, kill = [], hist = new Int32Array(13 * 128); let nodes = 0, stop = false;
    const order = (ms_, tt, ply) => { const b = g.b, k = kill[ply] || 0; return ms_.map(m => { const c = flag(m) === 1 ? 1 : Math.abs(b[to(m)]), p = Math.abs(b[from(m)]); return [m === tt ? 1e9 : c || promo(m) ? 1e7 + c * 100 - p + promo(m) * 50 : m === k ? 1e6 : hist[(b[from(m)] + 6) * 128 + to(m)], m]; }).sort((x, y) => y[0] - x[0]); };
    const tick = () => { if (!(++nodes & 1023) && Date.now() > end) stop = true; };
    function q(a, b, ply) {
      tick(); if (stop) return 0;
      const inC = g.check(); let best = -MATE + ply;
      if (!inC) { best = evaluate(g); if (best >= b || ply > 40) return best; if (best > a) a = best; }
      for (const [, m] of order(g.gen(!inC), 0, 99)) {
        if (!inC && !promo(m) && best + 1e4 > 1e4 && evalGain(m) + best + 200 < a) continue;
        g.make(m); if (g.check(-g.stm)) { g.unmake(); continue; } const s = -q(-b, -a, ply + 1); g.unmake(); if (stop) return 0;
        if (s > best) { best = s; if (s > a) a = s; if (a >= b) break; }
      }
      return best;
    }
    const evalGain = m => flag(m) === 1 ? 100 : VAL[Math.abs(g.b[to(m)])];
    function ab(d, a, b, ply, nul) {
      const inC = g.check(); if (inC) d++; if (d <= 0) return q(a, b, ply); tick(); if (stop) return 0;
      const k1 = g.k1(), k2 = g.k2();
      if (g.half > 99 || g.bare()) return 0;
      for (let i = g.h.length - 2, n = g.half; i >= 0 && n > 1; i -= 2, n -= 2) if (g.h[i].k1 === k1 && g.h[i].k2 === k2) return 0;
      const i = k1 & TN - 1; let tt = 0;
      if (T.a[i] === k1 && T.b[i] === k2) { tt = T.m[i]; if (T.d[i] >= d && ply) { let s = T.s[i]; if (s > MATE - 200) s -= ply; if (s < -MATE + 200) s += ply; const f = T.f[i]; if (f === 0 || f === 1 && s >= b || f === 2 && s <= a) return s; } }
      if (!inC && nul && d > 2 && b < MATE - 200) { let big = 0; for (let s = 0; s < 120; s++) if (!(s & 136)) { const p = g.b[s] * g.stm; if (p > 1 && p < 6) { big = 1; break; } } if (big && evaluate(g) >= b) { g.pass(); const s = -ab(d - 3, -b, -b + 1, ply + 1, false); g.unpass(); if (stop) return 0; if (s >= b) return b; } }
      let best = -MATE * 2, bm = 0, n = 0; const a0 = a;
      for (const [o, m] of order(g.gen(), tt, ply)) {
        const quiet = o < 1e6; g.make(m); if (g.check(-g.stm)) { g.unmake(); continue; }
        let s; n++;
        if (n === 1) s = -ab(d - 1, -b, -a, ply + 1, true);
        else { const r = quiet && n > 4 && d > 2 && !inC ? 1 + (n > 12 ? 1 : 0) : 0; s = -ab(d - 1 - r, -a - 1, -a, ply + 1, true); if (s > a && (r || s < b)) s = -ab(d - 1, -b, -a, ply + 1, true); }
        g.unmake(); if (stop) return 0;
        if (s > best) { best = s; bm = m; if (s > a) a = s; if (a >= b) { if (quiet) { kill[ply] = m; hist[(g.b[from(m)] + 6) * 128 + to(m)] += d * d; } break; } }
      }
      if (!n) return inC ? -MATE + ply : 0;
      let st = best; if (st > MATE - 200) st += ply; if (st < -MATE + 200) st -= ply;
      T.a[i] = k1; T.b[i] = k2; T.m[i] = bm; T.s[i] = st; T.d[i] = d; T.f[i] = best >= b ? 1 : best > a0 ? 0 : 2;
      return best;
    }
    let list = g.legal().map(m => ({ m, s: 0 })); if (!list.length) return null;
    for (let i = list.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [list[i], list[j]] = [list[j], list[i]]; }
    let best = list[0], done = 0;
    for (let d = 1; d <= depth && !stop; d++) {
      let a = -MATE * 2, top = null;
      for (const r of list) {
        g.make(r.m); let s;
        if (noise || !top) s = -ab(d - 1, -MATE * 2, noise ? MATE * 2 : -a, 1, true);
        else { s = -ab(d - 1, -a - 1, -a, 1, true); if (s > a) s = -ab(d - 1, -MATE * 2, -a, 1, true); }
        g.unmake(); if (stop) break; r.s = s; if (!top || s > a) { a = s; top = r; }
      }
      if (top && (!stop || top !== list[0])) best = { ...top }; if (stop) break; done = d;
      list.sort((x, y) => (y === top) - (x === top) || y.s - x.s);
      if (Math.abs(a) > MATE - 200 || !noise && list.length === 1) break;
    }
    if (noise && best.s < MATE - 200) { let w = -1e9; for (const r of list) { const s = r.s + Math.random() * noise; if (s > w) { w = s; best = r; } } }
    return { move: best.m, score: best.s, depth: done, nodes };
  }
  const LEVELS = { novice: { depth: 1, noise: 170 }, adept: { depth: 3, noise: 35 }, master: { ms: 1600 }, hint: { ms: 800 } };

  root.ChessKit = { Chess, START, L, from, to, promo, flag, name, sq, search, LEVELS, VAL };
  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope)
    root.onmessage = e => { const { id, fen, moves, level } = e.data, g = new Chess(fen); moves.forEach(m => g.make(m)); root.postMessage({ id, ...search(g, LEVELS[level]) }); };
})(typeof self !== 'undefined' ? self : globalThis);
