# AWS Prompter

**Sieh auf einen Blick, welche EC2-Instanzen laufen, welche CloudWatch-Alarme aktiv sind und welche Backups fehlgeschlagen sind. Frag im Chat nach, wenn du Details brauchst.**

Läuft lokal mit Node.js 22 oder neuer. **Heute nur Lesezugriff.** Die App erstellt, ändert und löscht keine AWS-Ressourcen.

[Schnellstart](#schnellstart) · [Demo oder Live](#demo-oder-live) · [Live einrichten](#live-einrichten) · [Daten und Schlüssel](#daten-und-schlüssel) · [Fehler beheben](#fehler-beheben)

![AWS Prompter im Demo-Modus. Links sind Ressourcen und CloudWatch-Alarme zu sehen, rechts eine Antwort des Assistenten.](docs/demo-dashboard.jpg)

*Ansicht mit Beispieldaten. Kein verbundenes AWS-Konto.*

## Schnellstart

1. Klone das Repository.

   ```sh
   git clone https://github.com/linobr/aws-prompter.git
   cd aws-prompter
   ```

2. Solange [PR #1](https://github.com/linobr/aws-prompter/pull/1) noch offen ist, wechsle auf den Entwicklungsbranch. Nach dem Merge kannst du diesen Schritt überspringen.

   ```sh
   git switch --track origin/codex/aws-cockpit-mvp
   ```

3. Installiere die Abhängigkeiten und starte die App.

   ```sh
   npm ci
   npm run dev
   ```

4. Öffne [http://127.0.0.1:3000](http://127.0.0.1:3000) und wähle **Demo verwenden**. Probiere im Chat beispielsweise «Was braucht meine Aufmerksamkeit?»

## Demo oder Live

| | Demo | Live |
| --- | --- | --- |
| **Übersicht** | Beispieldaten, kein AWS-Konto nötig | Daten aus einem AWS-Profil und einer AWS-Region |
| **Chat** | Lokale Antworten aus den Beispieldaten | OpenAI beantwortet Fragen zu den AWS-Daten |
| **Zugänge** | Keine Schlüssel, keine AWS- oder OpenAI-Aufrufe | AWS-Leseprofil für die Übersicht, OpenAI API-Schlüssel nur für den Chat |

Live erfasst **EC2-Instanzen**, aktive **CloudWatch-Metrik- und Composite-Alarme** sowie **fehlgeschlagene AWS-Backup-Jobs**, die in den letzten sieben Tagen erstellt wurden. Die App kennzeichnet Teillisten und fehlgeschlagene Abfragen.

## Live einrichten

1. Verwende ein AWS-CLI-Profil mit Leserechten, möglichst aus einem Testkonto. Die [IAM-Beispielrichtlinie](examples/iam-read-policy.json) erlaubt die drei benötigten Abfragen in `eu-central-1`. Passe für eine andere Region `aws:RequestedRegion` an.
2. Melde dich bei einem SSO-Profil im Terminal an. Ersetze den Beispielnamen durch deinen Profilnamen.

   ```sh
   aws sso login --profile aws-prompter-readonly
   ```

3. Klicke oben rechts auf das **Profil-Symbol**. Wähle in **Einstellungen** den Modus **Live** und trage AWS-Region und AWS-Profil ein. Du musst keine AWS-Zugangsschlüssel in der App eingeben.
4. Wenn du den Live-Chat möchtest, trage einen [OpenAI API-Schlüssel](https://platform.openai.com/api-keys) ein. OpenAI verrechnet die API-Nutzung separat vom ChatGPT-Abo. Die AWS-Übersicht funktioniert auch ohne OpenAI-Schlüssel.
5. Wähle **Speichern**. Die Einstellungen gelten ohne Neustart.

<details>
<summary>Alternative mit .env.local</summary>

Kopiere [`.env.example`](.env.example) nach `.env.local`. Setze `AWS_PROMPTER_MODE=live`, `AWS_REGION` und bei Bedarf `AWS_PROFILE`. Für den Chat setzt du zusätzlich `OPENAI_API_KEY`. Mit `OPENAI_MODEL` kannst du das Standardmodell `gpt-5-mini` ersetzen.

Starte die App nach einer Änderung an `.env.local` neu. In der App gespeicherte Werte haben Vorrang. Entfernst du den in der App gespeicherten OpenAI-Schlüssel, gilt ein vorhandener Schlüssel aus der Server-Umgebung wieder.

</details>

## Daten und Schlüssel

- **AWS** — Die Übersicht liest direkt über das AWS SDK. Der Chat kann nur dieselben drei Lesefunktionen aufrufen.
- **OpenAI** — Im Live-Chat gehen dein Prompt, der jüngste Chatverlauf und begrenzte Lesedaten an OpenAI. Dazu können Region, Zustände, Anzahlen, Zeitpunkte und Ressourcen-IDs gehören. AWS-Zugangsdaten, Tags, Anzeigenamen und rohe Fehlermeldungen werden aus AWS nicht an das Modell weitergegeben. Gib keine vertraulichen Daten in den Prompt ein.
- **Lokaler Schlüssel** — Die App speichert ihre Einstellungen in `.aws-prompter/settings.json`. Ein dort gespeicherter Schlüssel liegt im Klartext mit privaten Dateirechten. Die App zeigt nach dem Speichern nur den Status. Git ignoriert den Ordner.
- **Betrieb** — Die App bindet an `127.0.0.1` und hat keine Benutzeranmeldung. Sie ist nicht für öffentliche oder gemeinsam genutzte Installationen ausgelegt.

## Fehler beheben

| Problem | Was prüfen? |
| --- | --- |
| AWS-Daten fehlen oder sind leer | Konto, Profil, Region und IAM-Rechte prüfen. Bei abgelaufener SSO-Sitzung erneut anmelden. |
| Der Live-Chat ist deaktiviert | Unter **Einstellungen** einen OpenAI API-Schlüssel speichern. Die AWS-Übersicht bleibt nutzbar. |
| Die Live-KI antwortet nicht | Schlüssel, Modellname und API-Guthaben prüfen. Die Demo funktioniert unabhängig davon. |

## Entwicklung

```sh
npm test
npm run build
```

Die Tests verwenden Demo-Daten und simulierte AWS- und OpenAI-Antworten. Sie benötigen keine API-Schlüssel. Ein Test mit einem echten AWS-Konto steht noch aus. Infrastruktur aus Prompts zu planen ist ein Ausbauziel, keine Funktion dieses Stands.
