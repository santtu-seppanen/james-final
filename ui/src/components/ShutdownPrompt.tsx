import {useState} from 'preact/hooks';
import {shutDown} from '../api';
import {Icon} from './Icon';

// Asks before switching the Pi off: it takes a power cycle to get it back.
export function ShutdownPrompt({onStarted, onCancel}: {onStarted: () => void; onCancel: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await shutDown();
      onStarted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not shut down');
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Shut down James">
      <div className="modal modal--glass">
        <Icon name="power" size={64} className="modal__icon" />
        <h2 className="modal__title">Shut down James?</h2>
        <p className="modal__text">To start again, switch the power off and back on.</p>
        {error && (
          <p className="notice notice--error" role="alert">
            <Icon name="warning" /> {error}
          </p>
        )}
        <div className="modal__actions">
          <button className="button button--danger button--xl" onClick={confirm} disabled={busy}>
            {busy ? 'Shutting down…' : 'Shut down'}
          </button>
          <button className="button button--lg" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
