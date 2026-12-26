import {useRef, useState} from 'preact/hooks';
import {Icon} from './Icon';
import {ManualSteps} from './ManualSteps';
import type {Ingredient} from '../types';

interface Props {
  // Shot mode puts five shot glasses on the belt instead of one glass.
  shots: boolean;
  // Mixers the guest adds afterwards: the optics can't pour anything fizzy.
  manual: Ingredient[];
  // Starts the pour. Resolves to an error message, or null once it started.
  onConfirm: () => Promise<string | null>;
  onCancel: () => void;
}

// Shown over the pour screen before anything is poured. There is no glass
// sensor, so the guest has to say the glass is in place - the pour starts
// only after that.
export function GlassPrompt({shots, manual, onConfirm, onCancel}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Shots need their own carriage, which someone has to fit by hand: ask first.
  const [carriageReady, setCarriageReady] = useState(!shots);
  const carriageReadyAt = useRef(0);

  async function confirm() {
    // This button lands where "Yes, it is" was: a double tap must not start the pour.
    if (Date.now() - carriageReadyAt.current < 700) return;
    setBusy(true);
    setError('');
    const problem = await onConfirm();
    // On success App starts the countdown and this prompt goes away.
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  if (!carriageReady) {
    return (
      <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Check the shot carriage">
        <div className="modal modal--glass">
          <Icon name="warning" size={64} className="modal__icon--warn" />
          <h2 className="modal__title">Is the shot carriage installed?</h2>
          <p className="modal__text">Without it the shots pour onto the table.</p>
          <div className="modal__actions">
            <button
              className="button button--primary button--xl"
              onClick={() => {
                carriageReadyAt.current = Date.now();
                setCarriageReady(true);
              }}>
              Yes, it is
            </button>
            <button className="button button--lg" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Check the glass">
      <div className="modal modal--glass">
        <Icon name="glass" size={64} className="modal__icon" />
        <h2 className="modal__title">{shots ? 'Set the shot glasses' : 'Set your glass'}</h2>
        <p className="modal__text">
          {shots ? 'Put five shot glasses on the carriage, then tap the button.' : 'Put your glass on the platform, then tap the button.'}
        </p>
        <ManualSteps manual={manual} />
        {error && (
          <p className="notice notice--error" role="alert">
            <Icon name="warning" /> {error}
          </p>
        )}
        <div className="modal__actions">
          <button className="button button--primary button--xl" onClick={confirm} disabled={busy}>
            {busy ? 'Starting…' : shots ? 'Glasses are ready' : 'Glass is ready'}
          </button>
          <button className="button button--lg" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
