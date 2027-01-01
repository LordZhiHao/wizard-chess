/* Browser versions of the features that Claude supplies when the game runs there: file download, spoken orders, offline use. */
(function () {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const downloads = { async save({ filename, data }) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type: 'application/x-chess-pgn' })); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); } };
  function dictation() {
    let rec = null, want = false; const on = { partial() { }, final() { }, state() { } };
    return {
      onPartial(f) { on.partial = f; }, onFinal(f) { on.final = f; }, onState(f) { on.state = f; },
      start() { return new Promise((ok, no) => {
        rec = new SR(); rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true; want = true;
        rec.onstart = () => { on.state({ state: 'listening' }); ok(); };
        rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) { const text = e.results[i][0].transcript.trim(); (e.results[i].isFinal ? on.final : on.partial)({ text }); } };
        rec.onerror = e => { if (e.error === 'no-speech') return; want = false; no({ code: e.error === 'not-allowed' ? 'not_granted' : e.error }); };
        rec.onend = () => { if (want) { try { rec.start(); return; } catch { } } want = false; on.state({ state: 'idle' }); };
        rec.start();
      }); },
      async stop() { want = false; rec && rec.stop(); }
    };
  }
  window.claude = { async use(n) { return n === 'downloads' ? downloads : n === 'dictation' && SR && isSecureContext ? dictation() : null; } };
  if ('serviceWorker' in navigator && isSecureContext && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
