# AWS Prompter

Ein lokales AWS-Cockpit mit einer Übersicht für EC2, CloudWatch-Alarme und fehlgeschlagene Backup-Jobs. Das Prompt-Fenster beantwortet Fragen zu denselben Daten.

Der erste Stand ist **rein lesend**. Die App erstellt, verändert und löscht keine AWS-Ressourcen. Infrastruktur aus einem Prompt ist das Ausbauziel.

## Lokal starten

Voraussetzung ist Node.js 22 oder neuer.

```sh
npm ci
npm run dev
```

Öffne [http://127.0.0.1:3000](http://127.0.0.1:3000). Ohne Konfiguration startet die Demo mit Beispieldaten. Die Demo braucht kein AWS-Konto und keinen OpenAI-Schlüssel. Sie ruft keine AWS- oder OpenAI-APIs auf.

## Eigenes AWS-Testkonto anbinden

1. Verwende ein AWS-CLI-Profil mit temporären Zugangsdaten, etwa via IAM Identity Center. Gib der Rolle nur die drei Leserechte aus [examples/iam-read-policy.json](examples/iam-read-policy.json). Das Beispiel erlaubt nur `eu-central-1`. Passe für eine andere Region `aws:RequestedRegion` in der Policy an.
2. Bei einem SSO-Profil meldest du dich mit `aws sso login --profile aws-prompter-readonly` an. Ersetze den Profilnamen durch deinen eigenen.
3. Kopiere `.env.example` nach `.env.local` und setze `AWS_PROMPTER_MODE=live`, `AWS_PROFILE` und `AWS_REGION`. Starte den Server neu. Die Übersicht funktioniert ohne OpenAI-Schlüssel.
4. Setze für das Prompt-Fenster zusätzlich `OPENAI_API_KEY` in `.env.local`. Über `OPENAI_MODEL` kannst du bei Bedarf ein Modell mit Function Calling wählen. OpenAI verrechnet API-Nutzung separat vom ChatGPT-Abo.

AWS Prompter arbeitet jeweils in einer Region. Die Übersicht zeigt EC2-Instanzen, CloudWatch-Metrik- und Composite-Alarme im Zustand `ALARM` sowie fehlgeschlagene AWS-Backup-Jobs, die innerhalb der letzten sieben Tage erstellt wurden. Sie kennzeichnet unvollständige oder nicht abrufbare Listen.

## Wie der Chat arbeitet

Die Übersicht liest direkt per AWS SDK. Im Live-Modus nutzt das Prompt-Fenster die OpenAI Responses API. Der Server sendet den Prompt mit dem jüngsten Chatverlauf an OpenAI. Das Modell kann nur die drei eingebauten Lesefunktionen auswählen. Ihre Zusammenfassungen können AWS-Region, Anzahlen, Zustände, Zeitpunkte, EC2-Instanz-IDs und Backup-Job-IDs enthalten. AWS-Zugangsdaten, Ressourcenanzeigenamen, rohe AWS-Fehlermeldungen und Tags werden nicht aus AWS an das Modell weitergegeben. Vertrauliche Angaben gehören auch nicht in den Prompt.

Die App ist für lokalen Einzelbetrieb ausgelegt. Sie lauscht auf `127.0.0.1` und hat kein Benutzer-Login. Veröffentliche oder tunnel sie nicht ins Internet. Für eine gemeinsame oder öffentlich gehostete Version braucht es zuerst Anmeldung und eine serverseitige Zugriffskontrolle pro Konto.

## Prüfen

```sh
npm test
npm run build
```

Die automatisierten Tests verwenden Demo-Daten und simulierte Antworten. Dafür werden keine Cloud-Ressourcen oder API-Schlüssel benötigt.
