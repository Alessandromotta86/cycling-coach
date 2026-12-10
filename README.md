# CYCLING COACH

PWA iniziale per diario di allenamento ciclistico.

## Pubblicazione su GitHub Pages
1. Carica tutti i file e le cartelle di questo pacchetto nella cartella principale del repository.
2. In GitHub apri **Settings → Pages**.
3. In **Build and deployment**, seleziona **Deploy from a branch**.
4. Seleziona il branch `main` e la cartella `/ (root)`, quindi **Save**.
5. Attendi la pubblicazione: GitHub mostrerà l'indirizzo HTTPS del sito.

## Funzioni presenti
- Diario manuale e riepilogo di km, ore e dislivello.
- Memorizzazione nel browser tramite localStorage.
- Importazione di base GPX/TCX.
- Download di un workout ZWO Sweet Spot 3x10.
- Struttura PWA con manifest e service worker.

## Limiti importanti
- Nessuna autenticazione o sincronizzazione automatica con Garmin Connect o Zwift.
- Nessun backend o database cloud.
- I dati restano nel browser/dispositivo: esportare un backup del browser non è ancora implementato.
- L'importazione GPX/TCX è essenziale e potrebbe non leggere tutti i formati o i campi.
- Non inserire mai chiavi API, password o token in questo repository.
