'use client';

import { useEffect, useRef, useState } from 'react';

export default function SettingsDialog({ settings, loading, loadError, onReload, onSave, onClose }) {
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    closeButton.current?.focus();
    return () => {
      if (element.open) element.close();
    };
  }, []);

  function close() {
    if (!saving) onClose();
  }

  return (
    <dialog className="settings-dialog" ref={dialog} aria-labelledby="settings-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="settings-header">
        <div>
          <h2 id="settings-title">Einstellungen</h2>
          <p>Wähle, welche Daten dein Cockpit verwenden soll.</p>
        </div>
        <button className="secondary-button settings-close" ref={closeButton} type="button" aria-label="Einstellungen schliessen" onClick={close} disabled={saving}>
          <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {settings ? (
        <SettingsForm settings={settings} saving={saving} setSaving={setSaving} onSave={onSave} onClose={close} />
      ) : (
        <div className="settings-content">
          {loading ? <p role="status">Einstellungen werden geladen …</p> : <><p className="notice error" role="alert">{loadError || 'Die Einstellungen sind momentan nicht verfügbar.'}</p><button type="button" className="secondary-button" onClick={onReload}>Erneut laden</button></>}
        </div>
      )}
    </dialog>
  );
}

function SettingsForm({ settings, saving, setSaving, onSave, onClose }) {
  const [mode, setMode] = useState(settings.mode);
  const [removeKey, setRemoveKey] = useState(false);
  const [error, setError] = useState('');
  const keyInput = useRef(null);
  const errorNotice = useRef(null);
  const saveLock = useRef(false);
  const keySource = settings.openAIKeySource;

  async function submit(event) {
    event.preventDefault();
    if (saveLock.current) return;
    const values = new FormData(event.currentTarget);
    const key = keyInput.current?.value.trim() || '';
    const patch = {
      mode,
      region: values.get('region').trim(),
      awsProfile: values.get('awsProfile').trim(),
      openAIModel: values.get('openAIModel').trim(),
      onboardingDone: true,
      ...(key ? { openAIKey: key } : removeKey ? { openAIKey: null } : {}),
    };
    setError('');
    saveLock.current = true;
    setSaving(true);
    try {
      await onSave(patch);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Die Einstellungen konnten nicht gespeichert werden.');
      requestAnimationFrame(() => errorNotice.current?.focus());
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  function toggleRemoveKey() {
    if (keyInput.current) keyInput.current.value = '';
    setRemoveKey((value) => !value);
  }

  return (
    <form className="settings-form" onSubmit={submit}>
      <div className="settings-content">
        <fieldset className="settings-mode" disabled={saving}>
          <legend>Datenquelle</legend>
          <div className="settings-mode-options">
            <label className="settings-option">
              <input type="radio" name="mode" value="demo" checked={mode === 'demo'} onChange={() => setMode('demo')} />
              <span><strong>Demo</strong><small>Beispieldaten ohne Zugangsdaten</small></span>
            </label>
            <label className="settings-option">
              <input type="radio" name="mode" value="live" checked={mode === 'live'} onChange={() => setMode('live')} />
              <span><strong>Live</strong><small>Echte AWS-Daten, nur Lesezugriff</small></span>
            </label>
          </div>
        </fieldset>

        <section className="settings-section">
          <h3>AWS-Konto</h3>
          <div className="settings-fields">
            <label className="settings-field">
              <span>Region</span>
              <input name="region" defaultValue={settings.region} placeholder="eu-central-1" maxLength={40} autoComplete="off" spellCheck={false} required disabled={saving} />
            </label>
            <label className="settings-field">
              <span>AWS-Profil</span>
              <input name="awsProfile" defaultValue={settings.awsProfile} placeholder="Standardprofil" maxLength={128} autoComplete="off" spellCheck={false} disabled={saving} />
            </label>
          </div>
          <p className="settings-key-help">Verwende ein AWS-CLI-Profil auf diesem Gerät. Bei AWS SSO meldest du dich im Terminal an: <code>aws sso login --profile &lt;profilname&gt;</code>.</p>
        </section>

        <section className="settings-section">
          <div className="settings-secret-head">
            <h3>OpenAI für den Chat</h3>
            <span className="settings-key-status" data-configured={settings.openAIKeyConfigured && !removeKey}>
              {removeKey ? 'Wird entfernt' : settings.openAIKeyConfigured ? 'Schlüssel vorhanden' : 'Kein Schlüssel'}
            </span>
          </div>
          <label className="settings-field">
            <span>OpenAI API-Schlüssel <small>(optional)</small></span>
            <input ref={keyInput} type="password" placeholder={settings.openAIKeyConfigured && !removeKey ? 'Leer lassen zum Beibehalten' : 'sk-…'} maxLength={1024} autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={saving} onInput={() => setRemoveKey(false)} />
          </label>
          <p className="settings-key-help">Nur für den Live-Chat nötig. Der Schlüssel wird lokal auf der Serverseite gespeichert und nicht wieder im Browser angezeigt.</p>
          {keySource === 'env' && <p className="settings-key-help">Der vorhandene Schlüssel stammt aus der Server-Umgebung.</p>}
          <div className="settings-key-help">
            <a className="settings-link" href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">API-Schlüssel bei OpenAI erstellen <span aria-hidden="true">↗</span></a>
            {keySource === 'settings' && <button type="button" className="settings-link" onClick={toggleRemoveKey} disabled={saving}>{removeKey ? 'Entfernen rückgängig machen' : 'Gespeicherten Schlüssel entfernen'}</button>}
          </div>
          {removeKey && <p className="settings-key-help">Falls in der Server-Umgebung ein Schlüssel gesetzt ist, wird dieser wieder verwendet.</p>}
        </section>

        <details className="settings-advanced">
          <summary>Erweitert</summary>
          <label className="settings-field">
            <span>OpenAI-Modell</span>
            <input name="openAIModel" defaultValue={settings.openAIModel} placeholder="Standardmodell verwenden" maxLength={100} autoComplete="off" spellCheck={false} disabled={saving} />
          </label>
        </details>
        {error && <p ref={errorNotice} tabIndex={-1} className="notice error" role="alert">{error}</p>}
      </div>
      <div className="settings-footer">
        <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Abbrechen</button>
        <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Speichert …' : 'Speichern'}</button>
      </div>
    </form>
  );
}
