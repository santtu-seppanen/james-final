import {useState} from 'preact/hooks';
import {Icon} from './Icon';

// Backend unreachable (socket dropped and stayed down). Pouring already
// in progress carries on on the Pi, so App only shows this outside the
// pouring screen. Retry is a plain reload - simplest thing that also
// picks up a freshly deployed UI.
export function OfflineScreen() {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="system-screen" role="alert">
      <Icon name="offline" size={96} className="system-screen__icon" />
      <h1 className="system-screen__title">James is offline</h1>
      <p className="system-screen__text">Can't reach the bar backend. Check the Pi, then try again.</p>
      <button
        className="button button--primary button--xl"
        onClick={() => {
          setRetrying(true);
          window.location.reload();
        }}
        disabled={retrying}>
        <Icon name="refresh" /> {retrying ? 'Retrying…' : 'Try again'}
      </button>
    </div>
  );
}

// First load, before bottles/recipes have arrived.
export function LoadingScreen() {
  return (
    <div className="system-screen" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <h1 className="system-screen__title">Waking James up…</h1>
    </div>
  );
}

// The pour ended early: somebody pressed Stop, or the carriage failed.
export function PourStoppedScreen({message, onHome}: {message: string; onHome: () => void}) {
  return (
    <div className="system-screen" role="alert">
      <Icon name="warning" size={96} className="system-screen__icon" />
      <h1 className="system-screen__title">Pour stopped</h1>
      <p className="system-screen__text">{message}</p>
      <button className="button button--primary button--xl" onClick={onHome}>
        <Icon name="home" /> Back to the menu
      </button>
    </div>
  );
}

// Shown from the moment the Pi accepts the shutdown until the screen goes dark.
export function ShuttingDownScreen() {
  return (
    <div className="system-screen" role="status">
      <Icon name="power" size={96} className="system-screen__icon" />
      <h1 className="system-screen__title">Shutting down…</h1>
      <p className="system-screen__text">
        Wait until the screen is dark and the Pi’s green light has stopped blinking, then switch off the power.
      </p>
    </div>
  );
}
