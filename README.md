# CYCLING COACH

PWA statica iniziale, pensata per iPhone e browser moderni.

## Funzioni presenti
- Diario attività con inserimento manuale.
- Importazione di file GPX e TCX (controllare i valori dopo l'import).
- Dati salvati localmente nel browser.
- Esportazione backup JSON e ripristino.
- Esportazione di due workout Zwift in formato ZWO.
- Installazione PWA e cache offline.

## Limiti importanti
- Nessuna sincronizzazione automatica Garmin Connect o Zwift.
- Nessun login/OAuth e nessun backend.
- FIT non supportato direttamente in questa versione.
- I dati restano sul dispositivo/browser: esportare regolarmente un backup.
- Non inserire mai chiavi API, password o token in questi file o nel repository.

## Pubblicazione
Caricare il contenuto della cartella nel repository GitHub. Per usare GitHub Pages con GitHub Free, in genere il repository deve essere pubblico. Prima di renderlo pubblico, ricordare che il codice client è visibile a chiunque: non deve contenere segreti. Se si mantiene il repository privato, servirà un servizio di hosting compatibile con repository privati oppure un piano GitHub che supporti Pages per repository privati.

Per attivare Pages: Settings → Pages → Build and deployment → Deploy from a branch → branch `main`, folder `/ (root)` → Save. Attendere la pubblicazione e aprire l'URL HTTPS indicato da GitHub.

Su iPhone: aprire il sito in Safari → Condividi → Aggiungi alla schermata Home.

## Integrazione Garmin
L'eventuale collegamento Garmin Personal API va progettato separatamente, per uso personale e nel rispetto delle condizioni Garmin. Non inserire la chiave in questo repository, nel frontend o in chat. Questa PWA non usa né conserva la chiave.
