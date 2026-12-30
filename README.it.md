# Agentic Family Tree

Un archivio di famiglia da costruire con un agente di IA, dove ogni fatto dice da dove viene e ogni ipotesi è disegnata come ipotesi.

**[In English](README.md)** · [Guida alla ricerca in Italia](docs/ricerca-in-italia.md)

![Un albero a ventaglio. Gli antenati provati hanno il bordo pieno, i probabili tratteggiato, le piste sono a righe.](docs/images/tree.png)

*La famiglia nelle immagini è inventata.*

Gli agenti di IA sono veloci nella storia di famiglia, e altrettanto veloci a inventarla. Questo progetto dà loro regole che non possono saltare: un programma controlla l'archivio e si rifiuta di costruirlo se un legame non ha una fonte, se qualcosa è detto provato e nessuno ha visto il documento, o se ci finiscono i dettagli di una persona vivente.

## Che cosa c'è

- **Un sito privato in un solo file.** Albero, documenti, cronologia, mappa, racconto e domande aperte. Funziona senza internet, anche sul telefono, in italiano e in inglese.
- **Un sito per la famiglia, se lo volete.** I parenti entrano con Google, li approvate voi uno per uno, e una chat risponde alle loro domande. Gira su un vostro piccolo server e non spedisce email. [Come si fa](docs/sito-online.md).
- **I gradi.** Provato, Probabile, Possibile, Irrisolto, Smentito, ognuno con il suo perché. Di ogni antenato si vede l'anello più debole che lo lega a voi.
- **Il diario, non solo il risultato.** Che cosa si è cercato, che cosa non c'era, le lettere e le risposte, le idee sbagliate: resta tutto, in file semplici e in Git. [Come funziona](docs/working-in-git.md) (in inglese), con le [pagine della famiglia inventata](example/HANDOFF.md) come modello.
- **Istruzioni e sette skill** che Claude Code, Codex e Antigravity leggono allo stesso modo.
- **Una [guida alla ricerca in Italia](docs/ricerca-in-italia.md):** siti, archivi, anni coperti, come cercare, che cosa dice la legge, e una lettera pronta.
- **Una libreria Python,** un server MCP e due agenti LangChain: uno risponde a domande sull'archivio, [l'altro fa ricerca](docs/library.md#an-agent-that-does-research) e vi propone quello che trova. I viventi restano fuori, se non dite altrimenti.

## Provarlo

```
git clone https://github.com/endamaco/agentic-family-tree.git
cd agentic-family-tree
python3 tools/build.py
```

Aprite `dist/family-archive.html`: ci troverete la famiglia Selvani, che non esiste.

## Fare il proprio

La vostra famiglia ha bisogno di una copia **privata**. Non usate «Fork»: il fork di un deposito pubblico è pubblico.

1. Su GitHub create un deposito nuovo e vuoto, **Private**.
2. Sul vostro computer:

```
git clone https://github.com/endamaco/agentic-family-tree.git la-mia-famiglia
cd la-mia-famiglia
git remote rename origin public
git remote set-url --push public never-push-here
git remote add origin https://github.com/VOI/la-mia-famiglia.git
git push -u origin main
```

3. Aprite la cartella con il vostro agente e scrivete:

> Leggi AGENTS.md e aiutami a cominciare l'archivio della mia famiglia.

Da quel momento Git si rifiuta di mandare la vostra famiglia in un deposito che tutti possono leggere. Quando il progetto migliora, `python3 tools/update.py` mostra le novità e `python3 tools/update.py --apply` le porta nella vostra copia, senza toccare i dati.

Il resto delle istruzioni, in inglese: [per cominciare](docs/getting-started.md), [formato dei dati](docs/data-format.md), [libreria](docs/library.md).

## Riservatezza

- Dei viventi si vede solo il nome, e così di chi non si sa se sia morto.
- Il file unico non si collega a niente. Il sito online non mostra niente prima dell'accesso, e la sua chat lascia fuori i viventi che non sono parenti stretti di chi chiede.
- Quello che date al vostro agente di IA va all'azienda che lo gestisce: decidete voi che cosa mostrargli.

## Crediti e licenza

L'idea e l'aspetto partono dall'[albero di Tyler Beauchamp](https://x.com/TylerJBeauchamp/status/2135126507156906114). Una vista riprende alcune idee di [Found](https://github.com/0xBreadguy/found). Tutto il resto è in [CREDITS.md](CREDITS.md).

Open source, con [licenza MIT](LICENSE). I [contributi](CONTRIBUTING.md) sono benvenuti, soprattutto guide ad altre regioni e altri paesi.
