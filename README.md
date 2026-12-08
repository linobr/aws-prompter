# AWS Prompter

Ein lokales AWS-Cockpit mit einer Übersicht für EC2, CloudWatch-Alarme und fehlgeschlagene Backup-Jobs. Das Prompt-Fenster beantwortet Fragen zu denselben Daten.

Der erste Stand ist **rein lesend**. Die App erstellt, verändert und löscht keine AWS-Ressourcen. Infrastruktur aus einem Prompt ist das Ausbauziel.

## Lokal starten

Voraussetzung ist Node.js 22 oder neuer.

```sh
npm ci
npm run dev
```

Öffne [http://127.0.0.1:3000](http://127.0.0.1:3000). Beim ersten Start kannst du die App einrichten oder **Demo verwenden** wählen. Die Demo braucht kein AWS-Konto und keinen OpenAI-Schlüssel. Sie ruft keine AWS- oder OpenAI-APIs auf. Über das Profil-Symbol oben rechts gelangst du jederzeit zu **Einstellungen**.

## Eigenes AWS-Testkonto anbinden

1. Verwende ein AWS-CLI-Profil mit temporären Zugangsdaten, etwa via IAM Identity Center. Gib der Rolle nur die drei Leserechte aus [examples/iam-read-policy.json](examples/iam-read-policy.json). Das Beispiel erlaubt nur `eu-central-1`. Passe für eine andere Region `aws:RequestedRegion` in der Policy an.
2. Bei einem SSO-Profil meldest du dich mit `aws sso login --profile aws-prompter-readonly` an. Ersetze den Profilnamen durch deinen eigenen.
3. Öffne **Einstellungen**, wähle **Live** und gib die Region und den Profilnamen ein. Das Cockpit verwendet dein bestehendes Profil. AWS-Zugangsschlüssel gehören nicht in das Cockpit.
4. Gib für den Live-Chat einen [OpenAI API-Schlüssel](https://platform.openai.com/api-keys) ein und speichere. Ohne Schlüssel funktioniert die AWS-Übersicht trotzdem. OpenAI verrechnet API-Nutzung separat vom ChatGPT-Abo. Die gespeicherten Einstellungen gelten sofort.

Die App speichert deine Einstellungen lokal in `.aws-prompter/settings.json`. Ein eingegebener OpenAI-Schlüssel liegt dort als Klartext mit Dateizugriff nur für den lokalen Benutzer. Die App zeigt danach nur noch den Status an, nie den gespeicherten Schlüssel. Der Ordner ist von Git ausgeschlossen. `.env.local` bleibt als alternative Konfiguration möglich. In der App gespeicherte Werte haben Vorrang. Das Entfernen eines in der App gespeicherten Schlüssels lässt einen vorhandenen `OPENAI_API_KEY` aus `.env.local` wieder gelten.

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
