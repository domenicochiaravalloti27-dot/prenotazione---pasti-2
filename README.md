# Prenotazioni pasti · Centro cottura

Applicazione web per gestire prenotazioni delle scuole, menu, produzione, confezionamento, stampe e anagrafiche di un centro cottura.
È un sito statico (HTML, CSS e JavaScript, nessuna fase di build) che si pubblica su GitHub Pages.

## 1. Cosa c'è nel repository

```
index.html              pagina principale
config.js               unico file da modificare per attivare le funzioni opzionali
assets/css/app.css      stile (colori CIRFOOD nelle variabili all'inizio)
assets/js/app.js        l'applicazione
assets/js/platform.js   adattatori: download, dettatura, assistente Claude, dati condivisi
assets/js/logo.js       logo incorporato
supabase/schema.sql     tabella e regole per i dati condivisi (opzionale)
worker/ai-proxy.js      proxy per l'assistente Claude (opzionale)
.github/workflows/      pubblicazione automatica su GitHub Pages
```

## 2. Provarlo subito sul tuo computer

Apri `index.html` con il browser (meglio Chrome o Edge). Funziona già così: i dati restano nel browser di chi lo usa.
Se preferisci un piccolo server locale: `python3 -m http.server 8000` e poi apri http://localhost:8000.

## 3. Pubblicarlo su GitHub

1. Crea un account su github.com e un nuovo repository (consigliato **privato**, vedi sezione 7).
2. Carica tutti i file di questa cartella (pulsante "Add file › Upload files", oppure `git push`).
3. Vai in **Settings › Pages** e, in "Build and deployment", scegli **Source: GitHub Actions**.
4. Al primo caricamento sul ramo `main` il file `.github/workflows/pages.yml` pubblica il sito. L'indirizzo compare in Settings › Pages
   (di solito `https://NOME-UTENTE.github.io/NOME-REPOSITORY/`).
5. Ogni modifica caricata su `main` aggiorna il sito da sola.

Nota: GitHub Pages da repository privato richiede un piano a pagamento (Pro, Team o Enterprise). In alternativa Cloudflare Pages o Netlify
pubblicano repository privati anche gratuitamente: basta collegare il repository e indicare la cartella principale come cartella da pubblicare.

## 4. Dati condivisi con il team (opzionale, Supabase)

Senza questo passaggio ogni persona vede solo i propri dati. Con Supabase (piano gratuito) tutti vedono gli stessi dati, in tempo reale.

1. Crea un progetto su https://supabase.com.
2. In **SQL Editor › New query** incolla il contenuto di `supabase/schema.sql` ed esegui (Run).
3. In **Authentication › Users** crea gli utenti (email e password) e **disattiva le registrazioni libere**
   (Authentication › Providers › Email › "Allow new users to sign up" = off).
4. In **Project Settings › API** copia *Project URL* e la chiave *anon public* e incollali in `config.js`:
   ```js
   supabase: { url: "https://xxxx.supabase.co", anonKey: "eyJ..." }
   ```
5. Ricarica il sito: compare la schermata di accesso. Chi entra vede i dati condivisi; la prima persona che vuole portare i dati
   già inseriti nel proprio browser usa il pulsante "Carica i dati di questo browser nel database condiviso".

La chiave *anon* può stare nel sito: la protezione è data dall'accesso con password e dalle regole in `schema.sql`.
Non usare mai la chiave *service_role* nel sito.

## 5. Assistente Claude, foto e lettura di PDF non standard (opzionale)

L'assistente, la lettura delle foto, l'interpretazione di testi dettati o incollati e la lettura dei capitolati in PDF/foto usano l'API di Anthropic.
La chiave API non deve mai stare nel sito: si usa un piccolo proxy.

1. Crea una chiave API su https://console.anthropic.com (l'uso è a pagamento, a consumo).
2. Crea un Cloudflare Worker (gratuito) con il contenuto di `worker/ai-proxy.js`.
3. Nelle impostazioni del Worker aggiungi: `ANTHROPIC_API_KEY` (come segreto) e `ALLOWED_ORIGIN` (l'indirizzo del tuo sito, senza barra finale).
4. Incolla l'indirizzo del Worker in `config.js`: `aiProxyUrl: "https://nome.account.workers.dev"`.

Attenzione ai costi e agli abusi: chi conosce l'indirizzo del proxy e usa il tuo sito potrebbe consumare credito. Per un uso aziendale proteggi il Worker
(per esempio con Cloudflare Access) e imposta un limite di spesa nella console Anthropic.
Foto e testi vengono inviati ad Anthropic per la lettura: se contengono nomi di minori, valuta l'informativa privacy.

## 6. Cosa funziona senza configurare nulla

Prenotazioni, menu, scuole, diete, ricette, confezionamento, fabbisogno materie prime, stampe dal browser e PDF, importazione da Excel e da PDF con il lettore interno,
dettatura vocale (dove il browser la supporta). Le librerie per PDF ed Excel si caricano da internet (cdnjs/jsdelivr); per un uso senza internet
scaricale e sostituisci gli indirizzi in `index.html` e in `assets/js/app.js`.

## 7. Sicurezza e privacy

- L'app tratta **nomi di minori e diete sanitarie**: sono dati particolari (GDPR). Non inserire dati reali nel repository né in esempi.
- Su GitHub Pages il sito è pubblico: chiunque conosca l'indirizzo vede l'applicazione (non i dati, che stanno nel browser o in Supabase dietro accesso).
- Il logo CIRFOOD è un marchio: usalo solo se autorizzato e tieni il repository privato.
- Salvataggi: in modalità locale i dati stanno nel browser (se cancelli i dati di navigazione si perdono): usa spesso Anagrafica › Dati e backup.

## 8. Modifiche

- Colori: variabili `--acc`, `--acc2` ecc. all'inizio di `assets/css/app.css`.
- Logo: sostituisci la stringa in `assets/js/logo.js` con un tuo PNG in base64.
- Ogni sezione dell'app è una funzione `render...` / `wire...` in `assets/js/app.js`.

## 9. Limiti noti

- Le parti Supabase e proxy dell'assistente sono state provate con simulatori, non su un vero progetto Supabase/Cloudflare: fai una prova con dati finti prima dell'uso.
- Nessun controllo di ruoli: tutti gli utenti di Supabase possono modificare tutto.
- Nessuna storia delle modifiche (audit) e nessuna integrazione con gestionali o bilance.
