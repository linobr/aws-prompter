'use client';

import { useEffect, useRef, useState } from 'react';
import SettingsDialog from './settings-dialog';

const icons = {
  cube: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9m-4-15.75 8 4.5"/></>,
  grid: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  server: <><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M12 7.5h5m-5 9h5"/></>,
  pulse: <path d="M2 12h5l3-7 4 14 3-7h5"/>,
  backup: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v13c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11.5c0 1.7 3.6 3 8 3s8-1.3 8-3"/></>,
  pin: <><path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  shield: <><path d="m12 3 7 3v6c0 4-2.5 6.5-7 9-4.5-2.5-7-5-7-9V6l7-3Z"/><path d="m9 12 2 2 4-4"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M19 11a7 7 0 0 0-11.6-4.6L5 8m14 8-2.4 1.6A7 7 0 0 1 5 13"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  up: <path d="M12 20V4m-6 6 6-6 6 6"/>,
  spark: <><path d="M12 2c1.3 5.6 3.4 7.7 9 9-5.6 1.3-7.7 3.4-9 9-1.3-5.6-3.4-7.7-9-9 5.6-1.3 7.7-3.4 9-9Z"/><path d="M20 16v6m-3-3h6"/></>,
  user: <><circle cx="12" cy="7.5" r="3.3" /><path d="M5 20v-1.5a4.5 4.5 0 0 1 4.5-4.5h5a4.5 4.5 0 0 1 4.5 4.5V20" /></>,
};

const resources = [
  { id: 'instances', label: 'EC2-Instanzen', icon: 'server', tone: 'amber', columns: ['Instanz', 'Status', 'Typ', 'Zone'] },
  { id: 'alarms', label: 'Aktive Alarme', icon: 'pulse', tone: 'red', columns: ['Alarm', 'Status', 'Grund', 'Aktualisiert'] },
  { id: 'backups', label: 'Fehlgeschlagene Backups', nav: 'Backups', icon: 'backup', tone: 'violet', columns: ['Ressource', 'Status', 'Zeitpunkt', 'Grund'] },
];

const suggestions = [
  'Was braucht meine Aufmerksamkeit?',
  'Welche Backups sind fehlgeschlagen?',
  'Welche EC2-Instanzen laufen?',
];

const MAX_MESSAGE_LENGTH = 2400;
const MAX_HISTORY_LENGTH = 14000;
const statuses = { running: 'Läuft', stopped: 'Gestoppt', pending: 'Startet', stopping: 'Stoppt', terminated: 'Beendet', ALARM: 'Alarm', FAILED: 'Fehlgeschlagen', ABORTED: 'Abgebrochen', EXPIRED: 'Abgelaufen', PARTIAL: 'Teilweise' };
const dateFormat = new Intl.DateTimeFormat('de-CH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' });

function Icon({ name, size = 20, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}

function displayDate(value) {
  if (!value) return '–';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '–' : dateFormat.format(date);
}

function chatHistory(messages) {
  const selected = [];
  let remaining = MAX_HISTORY_LENGTH;
  for (let i = messages.length - 1; i >= 0 && selected.length < 11; i -= 1) {
    const message = messages[i];
    const content = message.content.slice(0, MAX_MESSAGE_LENGTH);
    if (content.length > remaining) break;
    selected.unshift({ role: message.role, content });
    remaining -= content.length;
  }
  if (selected[0]?.role === 'assistant') selected.shift();
  return selected;
}

function Status({ value }) {
  const tone = value === 'running' ? 'green' : ['ALARM', 'FAILED', 'ABORTED', 'EXPIRED', 'PARTIAL'].includes(value) ? 'red' : 'neutral';
  return <span className={`state ${tone}`}><i />{statuses[value] || value || 'Unbekannt'}</span>;
}

function DetailRows({ resource, items }) {
  return items.map((item, index) => {
    if (resource === 'instances') return (
      <tr key={item.id || index}>
        <td><strong>{item.name || item.id || 'Ohne Namen'}</strong>{item.name && item.id && <small>{item.id}</small>}</td>
        <td><Status value={item.state} /></td><td>{item.type || '–'}</td><td>{item.availabilityZone || '–'}</td>
      </tr>
    );
    if (resource === 'alarms') return (
      <tr key={item.name || index}>
        <td><strong>{item.name || 'Ohne Namen'}</strong></td><td><Status value={item.state} /></td>
        <td className="reason">{item.reason || '–'}</td><td>{displayDate(item.updatedAt)}</td>
      </tr>
    );
    return (
      <tr key={item.id || index}>
        <td><strong>{item.resourceName || item.id || 'Ohne Namen'}</strong>{item.resourceType && <small>{item.resourceType}</small>}</td>
        <td><Status value={item.state} /></td><td>{displayDate(item.createdAt)}</td><td className="reason">{item.message || '–'}</td>
      </tr>
    );
  });
}

export default function Home() {
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState('');
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState('instances');
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [provider, setProvider] = useState(null);
  const [settings, setSettings] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsReadError, setSettingsReadError] = useState('');
  const [onboardingPending, setOnboardingPending] = useState(false);
  const [onboardingError, setOnboardingError] = useState('');
  const [settingsFeedback, setSettingsFeedback] = useState('');
  const overviewRequest = useRef(null);
  const settingsRequest = useRef(null);
  const chatRequest = useRef(null);
  const settingsButton = useRef(null);
  const settingsOpener = useRef(null);
  const chatScroll = useRef(null);
  const details = useRef(null);

  async function loadOverview() {
    overviewRequest.current?.abort();
    const controller = new AbortController();
    overviewRequest.current = controller;
    const { signal } = controller;
    setLoading(true);
    setOverviewError('');
    try {
      const res = await fetch('/api/overview', { cache: 'no-store', signal });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Übersicht konnte nicht geladen werden.');
      if (!signal.aborted) setOverview(body);
    } catch (error) {
      if (!signal.aborted) setOverviewError(error instanceof TypeError ? 'Der Server ist momentan nicht erreichbar.' : error.message);
    } finally {
      if (!signal.aborted) setLoading(false);
      if (overviewRequest.current === controller) overviewRequest.current = null;
    }
  }

  async function loadSettings() {
    settingsRequest.current?.abort();
    const controller = new AbortController();
    settingsRequest.current = controller;
    setSettingsLoading(true);
    setSettingsReadError('');
    try {
      const res = await fetch('/api/settings', { cache: 'no-store', signal: controller.signal });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) throw new Error(body?.error || 'Einstellungen konnten nicht geladen werden.');
      if (!controller.signal.aborted) setSettings(body);
    } catch (error) {
      if (!controller.signal.aborted) setSettingsReadError(error instanceof TypeError ? 'Der Server ist momentan nicht erreichbar.' : error.message);
    } finally {
      if (!controller.signal.aborted) setSettingsLoading(false);
      if (settingsRequest.current === controller) settingsRequest.current = null;
    }
  }

  useEffect(() => {
    void loadOverview();
    void loadSettings();
    return () => {
      overviewRequest.current?.abort();
      settingsRequest.current?.abort();
      chatRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    const viewport = chatScroll.current;
    if (viewport && (messages.length > 0 || pending || chatError)) viewport.scrollTop = viewport.scrollHeight;
  }, [messages, pending, chatError]);

  function selectResource(id, scroll = false) {
    setActive(id);
    if (scroll) details.current?.scrollIntoView({ block: 'nearest' });
  }

  function openSettings(event) {
    settingsOpener.current = event.currentTarget;
    setSettingsOpen(true);
    setSettingsFeedback('');
  }

  function closeSettings() {
    setSettingsOpen(false);
    requestAnimationFrame(() => {
      const target = settingsOpener.current?.isConnected ? settingsOpener.current : settingsButton.current;
      target?.focus();
    });
  }

  async function patchSettings(changes) {
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) throw new Error(body?.error || 'Einstellungen konnten nicht gespeichert werden.');
      setSettings(body);
      return body;
    } catch (error) {
      throw error instanceof TypeError ? new Error('Der Server ist momentan nicht erreichbar.') : error;
    }
  }

  async function dismissOnboarding() {
    setOnboardingError('');
    setOnboardingPending(true);
    try {
      await patchSettings({ onboardingDone: true });
      setSettingsFeedback('Der Demo-Modus bleibt aktiv.');
    } catch (error) {
      setOnboardingError(error.message);
    } finally {
      setOnboardingPending(false);
    }
  }

  function clearChat() {
    chatRequest.current?.abort();
    chatRequest.current = null;
    setMessages([]);
    setDraft('');
    setPending(false);
    setChatError('');
    setProvider(null);
  }

  async function saveSettings(changes) {
    const next = await patchSettings(changes);
    const scopeChanged = ['mode', 'region', 'awsProfile'].some((key) => settings?.[key] !== next[key]);
    if (settings?.scopeId !== next.scopeId) clearChat();
    if (scopeChanged) setOverview(null);
    void loadOverview();
    closeSettings();
    setSettingsFeedback('Einstellungen gespeichert.');
  }

  async function sendPrompt(prompt) {
    const content = prompt.trim();
    if (!content || chatRequest.current || chatDisabled) return;
    if (content.length > MAX_MESSAGE_LENGTH) {
      setChatError(`Deine Frage darf höchstens ${MAX_MESSAGE_LENGTH} Zeichen enthalten.`);
      return;
    }
    const controller = new AbortController();
    chatRequest.current = controller;
    const previous = messages;
    const next = [...previous, { role: 'user', content }];
    setDraft('');
    setChatError('');
    setMessages(next);
    setPending(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: chatHistory(next), scopeId: settings.scopeId }),
        signal: controller.signal,
      });
      const body = await res.json();
      if (controller.signal.aborted) return;
      if (res.status === 409) {
        clearChat();
        setSettings(null);
        setOverview(null);
        setChatError(body.error || 'Die Einstellungen haben sich geändert. Prüfe den aktuellen Modus.');
        void loadSettings();
        void loadOverview();
        return;
      }
      if (!res.ok || !body.answer) throw new Error(body.error || 'Der Assistent konnte nicht antworten.');
      setProvider(body.provider);
      setMessages([...next, { role: 'assistant', content: body.answer }]);
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessages(previous);
      setDraft(content);
      setChatError(error instanceof TypeError ? 'Der Server ist momentan nicht erreichbar.' : error.message);
    } finally {
      if (chatRequest.current === controller) {
        chatRequest.current = null;
        setPending(false);
      }
    }
  }

  const config = resources.find((resource) => resource.id === active);
  const items = overview?.[active] || [];
  const detailError = overview?.errors?.[active];
  const dataMode = overview?.mode ?? settings?.mode;
  const isDemo = dataMode === 'demo';
  const region = overview?.region || settings?.region;
  const showOnboarding = settings?.mode === 'demo' && !settings.onboardingDone;
  const liveChatDisabled = settings?.mode === 'live' && !settings.openAIKeyConfigured;
  const chatDisabled = !settings?.scopeId || liveChatDisabled;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Zum Inhalt springen</a>
      <div className="sr-only" role="status">{settingsFeedback}</div>
      <aside className="sidebar">
        <a className="brand" href="#main" aria-label="AWS Prompter, zur Übersicht">
          <span className="brand-mark"><Icon name="cube" size={23} /></span>
          <span><strong>AWS Prompter</strong><small>Cloud-Cockpit</small></span>
        </a>
        <nav aria-label="Hauptnavigation" className="nav-list">
          <p className="nav-caption">Arbeitsbereich</p>
          <a className="nav-item home-link" href="#main"><Icon name="grid" size={18} />Übersicht</a>
          <p className="nav-caption nav-resources">Ressourcen</p>
          {resources.map((resource) => (
            <button className={`nav-item${active === resource.id ? ' selected' : ''}`} type="button" aria-pressed={active === resource.id} onClick={() => selectResource(resource.id, true)} key={resource.id}>
              <Icon name={resource.icon} size={18} />{resource.nav || resource.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer"><Icon name="shield" size={17} /><span>Nur Lesezugriff</span></div>
      </aside>

      <main className="workspace" id="main">
        <header className="toolbar">
          <div className="breadcrumbs">Arbeitsbereich <span aria-hidden="true">/</span> <strong>Übersicht</strong></div>
          <div className="toolbar-controls">
            <span className={`mode-badge ${isDemo ? 'demo' : dataMode === 'live' ? 'live' : ''}`}><i />{isDemo ? 'Demo-Daten' : dataMode === 'live' ? 'Live-Daten' : loading ? 'Lädt' : 'Keine Daten'}</span>
            {region && <span className="region-badge"><Icon name="pin" size={15} />{region}</span>}
            <button className="secondary-button" onClick={() => loadOverview()} disabled={loading} type="button"><Icon className={loading ? 'spinning' : ''} name="refresh" size={16} /><span>Aktualisieren</span></button>
            <button className="secondary-button settings-trigger" ref={settingsButton} type="button" aria-label="Einstellungen" title="Einstellungen" aria-haspopup="dialog" onClick={openSettings}><Icon name="user" size={19} /></button>
          </div>
        </header>

        <div className="workspace-body">
          <section aria-labelledby="overview-title" className="dashboard">
            <div className="intro">
              <div className="eyebrow"><span /> Cloud-Betrieb</div>
              <h1 id="overview-title">Infrastruktur im Überblick</h1>
              <p>Prüfe Ressourcen, Alarme und Backups an einem Ort.</p>
            </div>
            {showOnboarding && (
              <section className="onboarding-notice" aria-labelledby="onboarding-title">
                <span className="settings-notice-icon"><Icon name="user" size={18} /></span>
                <div className="onboarding-copy">
                  <h2 id="onboarding-title">Willkommen im Cockpit</h2>
                  <p>Probiere die Demo aus oder verbinde dein AWS-Konto mit Lesezugriff.</p>
                  <div className="onboarding-actions">
                    <button className="primary-button" type="button" onClick={openSettings} disabled={onboardingPending}>Einrichten</button>
                    <button className="secondary-button" type="button" onClick={dismissOnboarding} disabled={onboardingPending}>{onboardingPending ? 'Speichert …' : 'Demo verwenden'}</button>
                  </div>
                  {onboardingError && <p className="notice error" role="alert">{onboardingError}</p>}
                </div>
              </section>
            )}
            {overviewError && <p className="notice error" role="alert">{overviewError}{overview && ' Die letzte erfolgreiche Übersicht bleibt sichtbar.'}</p>}

            <div className="metric-grid" aria-label="Ressourcen auswählen">
              {resources.map((resource) => {
                const data = overview?.[resource.id];
                const hasError = Boolean(overview?.errors?.[resource.id]);
                const hasPartialData = Boolean(overview?.truncated?.[resource.id]);
                const count = resource.id === 'instances' ? data?.filter((item) => item.state === 'running').length : data?.length;
                const note = hasError && !hasPartialData ? 'Nicht verfügbar' : resource.id === 'instances' ? 'Laufend' : resource.id === 'alarms' ? 'Im Status Alarm' : 'Letzte 7 Tage';
                return (
                  <button type="button" key={resource.id} className={`metric-card ${resource.tone}${active === resource.id ? ' active' : ''}`} aria-pressed={active === resource.id} onClick={() => selectResource(resource.id)}>
                    <span className="metric-icon"><Icon name={resource.icon} size={21} /></span>
                    <span className="metric-name">{resource.label}</span>
                    <span className="metric-bottom"><strong>{(hasError && !hasPartialData) || count === undefined ? '–' : `${hasPartialData ? '≥' : ''}${count}`}</strong><small>{note}</small><Icon className="metric-arrow" name="arrow" size={16} /></span>
                  </button>
                );
              })}
            </div>

            <section className="details panel" aria-labelledby="resource-title" ref={details} aria-busy={loading}>
              <div className="panel-header"><div><h2 id="resource-title">{config.label}</h2><p>{active === 'instances' ? 'Instanzen in der ausgewählten Region' : active === 'alarms' ? 'CloudWatch-Alarme im Status Alarm' : 'Fehlgeschlagene AWS-Backup-Jobs der letzten 7 Tage'}</p></div><span className="count-badge">{overview && (!detailError || items.length > 0) ? `${overview.truncated?.[active] ? '≥' : ''}${items.length}` : '–'}</span></div>
              {detailError && <p className="notice error detail-notice" role="alert">{detailError}</p>}
              {loading && !overview ? <p className="detail-notice" role="status">AWS-Übersicht wird geladen …</p> : !overview ? <p className="detail-notice">Keine Übersicht verfügbar.</p> : items.length === 0 ? (!detailError && <p className="detail-notice">{active === 'alarms' ? 'Keine aktiven Alarme.' : active === 'backups' ? 'Keine fehlgeschlagenen Backups im Zeitraum.' : 'Keine EC2-Instanzen in dieser Region.'}</p>) : (
                <div className="table-scroll" tabIndex={0} role="region" aria-label={config.label}>
                  <table><thead><tr>{config.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody><DetailRows resource={active} items={items} /></tbody></table>
                </div>
              )}
              {overview?.truncated?.[active] && <p className="panel-footer">Teilliste. Es gibt weitere Einträge.</p>}
              {overview?.generatedAt && <p className="panel-footer">Stand {displayDate(overview.generatedAt)} (Schweizer Zeit)</p>}
            </section>
          </section>

          <section className="assistant-panel panel" aria-labelledby="assistant-title">
            <div className="assistant-heading"><span className="assistant-icon"><Icon name="spark" size={20} /></span><div><h2 id="assistant-title">AWS-Assistent</h2><p>{provider === 'openai' ? 'OpenAI' : provider === 'demo' || isDemo ? 'Demo-Assistent' : 'Lesezugriff'}</p></div></div>
            <div className="chat-scroll" ref={chatScroll} role="log" aria-label="Chatverlauf" aria-live="polite">
              {liveChatDisabled ? <div className="chat-config-notice">
                <strong>Der Live-Chat ist noch nicht eingerichtet.</strong>
                <p>Das AWS-Dashboard funktioniert ohne OpenAI. Für den Chat brauchst du einen API-Schlüssel.</p>
                <button className="secondary-button" type="button" onClick={openSettings}>API-Schlüssel einrichten</button>
              </div> : !settings && settingsReadError ? <div className="chat-config-notice">
                <strong>Die Chat-Einstellungen konnten nicht geladen werden.</strong>
                <button className="secondary-button" type="button" onClick={openSettings}>Einstellungen prüfen</button>
              </div> : messages.length === 0 ? <div className="chat-empty">
                <span className="empty-icon"><Icon name="spark" size={25} /></span><h3>Was möchtest du wissen?</h3>
                <p>Frag nach laufenden Instanzen, aktiven Alarmen oder fehlgeschlagenen Backups.</p>
                <div className="suggestions">{suggestions.map((suggestion) => <button type="button" key={suggestion} disabled={pending || chatDisabled} onClick={() => sendPrompt(suggestion)}>{suggestion}<Icon name="arrow" size={15} /></button>)}</div>
              </div> : <div className="messages">{messages.map((message, index) => <div key={index} className={`message ${message.role}`}><span>{message.role === 'assistant' ? 'AWS-Assistent' : 'Du'}</span><p>{message.content}</p></div>)}</div>}
              {pending && <p className="chat-pending">Antwort wird vorbereitet …</p>}
              {chatError && <p className="notice error chat-error" role="alert">{chatError}</p>}
            </div>
            <form className="chat-form" onSubmit={(event) => { event.preventDefault(); sendPrompt(draft); }}>
              <label className="sr-only" htmlFor="prompt">Frage zum AWS-Konto</label>
              <div className="prompt-box"><input id="prompt" maxLength={MAX_MESSAGE_LENGTH} autoComplete="off" placeholder={liveChatDisabled ? 'API-Schlüssel fehlt' : 'Frage stellen …'} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={pending || chatDisabled} /><button type="submit" disabled={!draft.trim() || pending || chatDisabled} aria-label="Frage senden"><Icon name="up" size={19} /></button></div>
              <p><Icon name="shield" size={12} />Der Assistent ändert keine AWS-Ressourcen.</p>
            </form>
          </section>
        </div>
      </main>
      {settingsOpen && <SettingsDialog settings={settings} loading={settingsLoading} loadError={settingsReadError} onReload={loadSettings} onSave={saveSettings} onClose={closeSettings} />}
    </div>
  );
}
