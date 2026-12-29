# Mettere l'archivio online, solo per la famiglia

**[In English](online-site.md)**

Per la maggior parte delle famiglie basta il file unico. Questa parte serve se vuoi che i parenti aprano l'archivio da qualsiasi telefono e trovino sempre l'ultima versione. È facoltativa, e il file continua a funzionare come prima.

- I parenti entrano con il loro account Google. **Approvi tu ogni persona** e puoi toglierla quando vuoi.
- Prima dell'accesso non si vede niente: né nomi, né immagini, né di chi è l'archivio.
- Se vuoi, una **chat** risponde alle domande sull'archivio con Claude. Costa, quindi ha limiti giornalieri.
- **Il sito non spedisce email.** Quando qualcuno chiede di entrare, vedi un avviso la prossima volta che apri l'archivio. Quando l'hai approvato, glielo dici tu.

## Che cosa serve

- Un computer sempre acceso, con Linux e [Docker](https://docs.docker.com/engine/install/): un piccolo server in affitto, oppure un Raspberry Pi 4 o 5 a casa. Basta 1 GB di memoria.
- Un indirizzo web, per esempio `famiglia.example.com`, che porti a quel computer.
- Un account Google. Per la chat, anche una chiave API di Claude.

Ci vuole circa un'ora. Un agente può guidarti: chiedigli di leggere questa pagina. **Scrivi le chiavi solo nel file `deploy/.env` sul server.** Mai in Git, e mai in una chat con l'agente.

## 1. Accesso con Google

1. [Crea un progetto](https://console.cloud.google.com/projectcreate).
2. Nella [panoramica](https://console.cloud.google.com/auth/overview) scegli un nome e il pubblico **Esterno**. Non caricare un logo: farebbe partire una verifica.
3. In [Pubblico](https://console.cloud.google.com/auth/audience) premi **Pubblica app**. Chiunque potrà provare ad accedere, ma vede l'archivio solo chi approvi tu.
4. In [Client](https://console.cloud.google.com/auth/clients) creane uno di tipo **Applicazione web**. In «URI di reindirizzamento autorizzati» scrivi esattamente:

   `https://famiglia.example.com/google/return`
5. Tieni aperta la pagina: servono **ID client** e **Client secret**.

## 2. Una chiave per la chat (facoltativa)

Senza chiave il sito funziona e la chat resta spenta.

1. Crea una chiave nella [Claude Console](https://platform.claude.com/settings/keys).
2. Metti [lì](https://platform.claude.com/settings/limits) anche un tetto di spesa mensile. È l'ultima protezione, soprattutto perché per te i limiti del sito non valgono.

## 3. Sul server

Il server deve poter leggere il tuo deposito privato. Su GitHub apri **Settings → Deploy keys** del deposito e aggiungi una chiave **senza** permesso di scrittura ([come si fa](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys#deploy-keys)). Poi:

```
git clone git@github.com:TU/la-mia-famiglia.git
cd la-mia-famiglia
cp deploy/env.example deploy/.env
nano deploy/.env
cd deploy
docker compose up -d --build
```

| Riga | Che cosa scrivere |
|---|---|
| `DOMAIN` | il tuo indirizzo web, senza `https://` |
| `ADMIN_EMAIL` | il tuo indirizzo Google: sei tu che curi il sito |
| `GOOGLE_ID`, `GOOGLE_SECRET` | dal punto 1 |
| `ANTHROPIC_API_KEY` | dal punto 2, oppure niente |
| `TZ` | il tuo fuso orario, per esempio `Europe/Rome` |

Le porte 80 e 443 devono essere aperte verso internet. Il certificato per `https` arriva da solo.

**Hai già un server web, o non vuoi aprire porte a casa.** Avvia solo l'archivio con `docker compose up -d --build archive` e fai puntare il tuo server web, o un tunnel (Cloudflare Tunnel, Tailscale Funnel), a `http://localhost:3100`. Se l'indirizzo è condiviso con altro, scrivi `BASE_URL=https://example.com/archive`, inoltra le richieste senza togliere il percorso e registra su Google `https://example.com/archive/google/return`.

## 4. Prova

Da un telefono, **senza il Wi-Fi di casa**:

1. `https://famiglia.example.com/data.js` risponde «Accedi di nuovo». Se vedi dei nomi, fermati e spegni il sito con `docker compose down`.
2. `https://famiglia.example.com` chiede l'accesso. Entra con l'indirizzo scritto in `ADMIN_EMAIL`.
3. Dal cerchio in alto a destra apri **Pannello** e collega te stesso alla tua scheda.
4. Chiedi a un parente di accedere. Riapri l'archivio: vedi «Una persona chiede di entrare». Approvala, poi avvisala tu.

## 5. Aggiornamenti

Dopo aver inviato una modifica al deposito, sul server lancia:

```
deploy/update.sh
```

Prende la versione nuova, la prepara e la avvia. Se non parte, torna quella di prima e nel sito vedi un avviso. Perché lo faccia da solo ogni dieci minuti, lancia `crontab -e` e aggiungi questa riga con il tuo percorso:

```
*/10 * * * * /home/tu/la-mia-famiglia/deploy/update.sh
```

Da quel momento, chi può scrivere nel tuo deposito decide che cosa vedono i parenti. Attiva la verifica in due passaggi su GitHub.

## Che cosa sa la chat dei viventi

- I parenti possono chiedere di tutti i defunti, e dei viventi solo se sono **loro stessi, il coniuge, un genitore, un figlio, un fratello o una sorella**. Per questo vanno collegati alla loro scheda, nel pannello.
- Di un vivente Claude riceve nome, data di nascita (se il tuo archivio la tiene) e legami di famiglia, e niente altro.
- I nomi degli altri vengono tolti prima che qualcosa esca dal server, anche dalla domanda. Lo fa un programma che confronta i nomi, quindi non è perfetto. Possono sfuggire un soprannome che l'archivio non conosce o una persona descritta senza nome. Può sfuggire anche un nome scritto in minuscolo che è pure una parola comune, come «felice» o «vera».
- Tu puoi chiedere di chiunque, quindi le tue domande possono mandare a Claude qualsiasi vivente dell'archivio.
- Le conversazioni non si salvano sul server. Anthropic le tratta secondo le condizioni del tuo account API.

Prima di accendere la chat, chiediti se i tuoi parenti sarebbero d'accordo. Puoi spegnerla dal pannello. Le regole sono in `server/src/living.js`.

I parenti approvati vedono **tutto il sito**, con i nomi di tutti i viventi, come nel file unico.

## Se qualcosa non va

```
cd deploy
docker compose logs --tail 50
docker compose up -d --force-recreate      # dopo una modifica a .env
```

- **Google dice `redirect_uri_mismatch`:** l'indirizzo del punto 1 è diverso da quello vero, anche solo per una lettera.
- **Manca il certificato:** l'indirizzo non porta ancora a questo computer, oppure la porta 80 è chiusa.

I dati del server (chi può entrare, i permessi, le spese) stanno in un volume Docker. Per copiarli:

```
docker compose cp archive:/data ./backup
```

La copia contiene gli indirizzi dei parenti: tienila privata, e fuori da Git.
