/* Adattatore di piattaforma.
   Dentro Claude l'app usa gli strumenti messi a disposizione da Claude (window.claude).
   Come sito indipendente questo file li sostituisce con equivalenti standard:
   - downloads  -> download del browser
   - dictation  -> riconoscimento vocale del browser (Chrome, Edge, Safari)
   - sample     -> assistente Claude tramite un proxy tuo (opzionale, vedi config.js)
   - db         -> dati condivisi su Supabase (opzionale, vedi config.js)
   - user       -> non usato                                                            */
(function () {
  if (window.claude && window.claude.use) return;
  var CFG = window.APP_CONFIG || {}, impl = {};

  impl.downloads = function () {
    return { save: function (o) {
      return new Promise(function (res) {
        var a = document.createElement("a"), url = URL.createObjectURL(o.data);
        a.href = url; a.download = o.filename; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); res(); }, 1000);
      });
    } };
  };

  impl.dictation = function () {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null, cb = { s: [], p: [], f: [] };
    return {
      start: function () {
        return new Promise(function (res, rej) {
          rec = new SR(); rec.lang = "it-IT"; rec.continuous = true; rec.interimResults = true;
          rec.onstart = function () { cb.s.forEach(function (f) { f({ state: "listening" }); }); res(); };
          rec.onerror = function (e) { if (e.error === "not-allowed" || e.error === "service-not-allowed") rej({ code: "not_granted" }); };
          rec.onend = function () { cb.s.forEach(function (f) { f({ state: "idle" }); }); };
          rec.onresult = function (ev) {
            var fin = "", part = "";
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
              var r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else part += r[0].transcript;
            }
            if (fin) cb.f.forEach(function (f) { f({ text: fin.trim() }); });
            else if (part) cb.p.forEach(function (f) { f({ text: part.trim() }); });
          };
          rec.start();
        });
      },
      stop: function () { if (rec) rec.stop(); },
      onState: function (f) { cb.s.push(f); }, onPartial: function (f) { cb.p.push(f); }, onFinal: function (f) { cb.f.push(f); }
    };
  };

  impl.user = function () { return null; };

  /* ---------- Assistente Claude tramite proxy ---------- */
  impl.sample = function () {
    if (!CFG.aiProxyUrl) return null;
    function call(body, signal) {
      return fetch(CFG.aiProxyUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: signal })
        .then(function (r) {
          if (r.status === 429) throw { code: "rate_limited" };
          if (!r.ok) throw { code: "unknown", message: "HTTP " + r.status };
          return r.json();
        });
    }
    function b64(file) {
      return new Promise(function (res, rej) {
        var fr = new FileReader();
        fr.onload = function () { res(String(fr.result).split(",")[1]); };
        fr.onerror = rej; fr.readAsDataURL(file);
      });
    }
    var sample = function (input, opts) {
      opts = opts || {};
      var msgs = input.map(function (m) { return { role: m.role, content: m.content }; }), full = "";
      var tools = (opts.tools || []).map(function (t) { return { name: t.name, description: t.description, input_schema: t.inputSchema }; });
      function step(n) {
        if (n > 8) return Promise.resolve({ text: full, truncated: true });
        if (opts.signal && opts.signal.aborted) return Promise.reject({ code: "cancelled", text: full });
        var body = { model: CFG.aiModel, max_tokens: 2000, messages: msgs };
        if (tools.length) body.tools = tools;
        return call(body, opts.signal).then(function (res) {
          var text = res.content.filter(function (b) { return b.type === "text"; }).map(function (b) { return b.text; }).join("");
          if (text) { full += (full ? "\n" : "") + text; if (opts.onText) opts.onText({ text: full }); }
          var uses = res.content.filter(function (b) { return b.type === "tool_use"; });
          if (res.stop_reason !== "tool_use" || !uses.length) return { text: full, truncated: res.stop_reason === "max_tokens" };
          msgs.push({ role: "assistant", content: res.content });
          return Promise.all(uses.map(function (u) {
            var tool = (opts.tools || []).filter(function (t) { return t.name === u.name; })[0];
            return Promise.resolve().then(function () { return tool.execute(u.input); })
              .then(function (o) { return { type: "tool_result", tool_use_id: u.id, content: typeof o === "string" ? o : JSON.stringify(o) }; },
                    function (e) { return { type: "tool_result", tool_use_id: u.id, content: String((e && e.message) || e), is_error: true }; });
          })).then(function (results) { msgs.push({ role: "user", content: results }); return step(n + 1); });
        });
      }
      return step(0);
    };
    sample.json = function (prompt, opts) {
      opts = opts || {};
      var imgs = opts.images || [];
      return Promise.all(imgs.map(function (f) { return b64(f).then(function (d) { return { type: "image", source: { type: "base64", media_type: f.type || "image/jpeg", data: d } }; }); }))
        .then(function (blocks) {
          return call({ model: CFG.aiModel, max_tokens: 4000, messages: [{ role: "user", content: blocks.concat([{ type: "text", text: prompt }]) }] }, opts.signal);
        })
        .then(function (res) {
          var text = res.content.filter(function (b) { return b.type === "text"; }).map(function (b) { return b.text; }).join("");
          var m = text.match(/\{[\s\S]*\}/);
          try { return JSON.parse(m ? m[0] : text); } catch (e) { throw { code: "invalid_json" }; }
        });
    };
    sample.limits = function () {
      return Promise.resolve({ maxPromptBytes: 250000, images: { maxCount: 5, maxInputBytes: 4500000, mediaTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"] } });
    };
    return sample;
  };

  /* ---------- Dati condivisi su Supabase ---------- */
  impl.db = function () {
    var S = CFG.supabase;
    if (!S || !S.url || !S.anonKey) return null;
    function loadLib() {
      if (window.supabase && window.supabase.createClient) return Promise.resolve();
      return new Promise(function (res, rej) {
        var s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
        s.onload = res; s.onerror = function () { rej(new Error("supabase")); }; document.head.appendChild(s);
      });
    }
    function login(sb) {
      return sb.auth.getSession().then(function (r) {
        if (r.data && r.data.session) return;
        return new Promise(function (done) {
          var o = document.createElement("div");
          o.style.cssText = "position:fixed;inset:0;background:rgba(17,26,20,.55);display:flex;align-items:center;justify-content:center;z-index:999;font-family:Figtree,system-ui,sans-serif";
          o.innerHTML = '<form style="background:#fff;border-radius:14px;padding:22px;width:min(360px,92vw);box-shadow:0 10px 32px rgba(0,0,0,.3)"><h2 style="margin:0 0 4px;font-size:20px;color:#016930">Accesso</h2><p style="margin:0 0 14px;color:#5a6a5f;font-size:14px">Inserisci le credenziali che ti ha dato l\u2019amministratore.</p><input id="lg-m" type="email" placeholder="Email" autocomplete="username" style="width:100%;padding:10px;margin-bottom:8px;border:1px solid #d9e3d5;border-radius:10px;font:inherit"><input id="lg-p" type="password" placeholder="Password" autocomplete="current-password" style="width:100%;padding:10px;margin-bottom:8px;border:1px solid #d9e3d5;border-radius:10px;font:inherit"><div id="lg-e" style="color:#a85d00;font-size:13px;min-height:18px"></div><button style="width:100%;padding:11px;border:0;border-radius:10px;background:#016930;color:#fff;font:inherit;font-weight:600;cursor:pointer">Accedi</button></form>';
          document.body.appendChild(o);
          o.querySelector("form").onsubmit = function (e) {
            e.preventDefault();
            sb.auth.signInWithPassword({ email: o.querySelector("#lg-m").value.trim(), password: o.querySelector("#lg-p").value }).then(function (r) {
              if (r.error) { o.querySelector("#lg-e").textContent = "Credenziali non valide."; return; }
              o.remove(); done();
            });
          };
        });
      });
    }
    return loadLib().then(function () {
      var sb = window.supabase.createClient(S.url, S.anonKey);
      return login(sb).then(function () { return adapter(sb); });
    }).catch(function () { return null; });
  };

  function adapter(sb) {
    function snap(col, min) {
      var q = sb.from("docs").select("id,data").eq("col", col);
      if (min) q = q.gte("date", min);
      return q.then(function (r) {
        if (r.error) throw r.error;
        return { docs: r.data.map(function (x) { return { id: x.id, exists: true, data: function () { return JSON.parse(JSON.stringify(x.data)); } }; }), metadata: { fromCache: false } };
      });
    }
    function listen(col, min, next, err) {
      var alive = true, t = null;
      function load() { snap(col, min).then(function (s) { if (alive) next(s); }, function (e) { if (alive && err) err({ code: "unknown", message: e && e.message }); }); }
      load();
      var ch = sb.channel("c-" + col + "-" + Math.random().toString(36).slice(2))
        .on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: "col=eq." + col }, function () { clearTimeout(t); t = setTimeout(load, 150); })
        .subscribe();
      var poll = setInterval(load, 30000);
      return function () { alive = false; clearInterval(poll); sb.removeChannel(ch); };
    }
    function fail(e) {
      var c = e && e.code;
      throw { code: c === "42501" ? "not_granted" : c === "P0002" ? "invalid_argument" : "unknown", message: e && e.message };
    }
    return {
      collection: function (col) {
        var min = null;
        var q = {
          where: function (f, op, v) { if (f === "date" && op === ">=") min = v; return q; },
          onSnapshot: function (next, err) { return listen(col, min, next, err); },
          doc: function (id) {
            return {
              set: function (data) { return sb.from("docs").upsert({ col: col, id: id, data: data, date: data.date || null }).then(function (r) { if (r.error) fail(r.error); }); },
              update: function (data) { return sb.rpc("doc_update", { p_col: col, p_id: id, p_data: data }).then(function (r) { if (r.error) fail(r.error); }); }
            };
          }
        };
        return q;
      }
    };
  }

  window.claude = { use: function (n) { try { return Promise.resolve(impl[n] ? impl[n]() : null); } catch (e) { return Promise.resolve(null); } } };
})();
