import {useEffect, useState} from 'preact/hooks';
import type {Bottle, PourResult, Recipe} from '../types';
import {drinkColor, rgbString} from '../drinkColor';
import {useCountdown} from '../hooks';
import {recipeImage} from '../images';
import {BottleStrip} from './BottleStrip';
import {Icon} from './Icon';
import {ManualSteps} from './ManualSteps';

interface Props {
  recipe: Recipe;
  bottles: Bottle[];
  servos: boolean[];
  // null while the guest is still setting the glass: nothing is poured yet.
  result: PourResult | null;
  onStop: () => Promise<unknown>;
  onDone: () => void;
}

// The countdown is local: the server says how long the pour takes and pours
// by itself, so this screen just has to look right until then. If the pour
// ends early the server says so (pourError) and App shows another screen.
export function PouringScreen({recipe, bottles, servos, result, onStop, onDone}: Props) {
  const color = drinkColor(recipe);
  const secondsLeft = useCountdown(result ? result.pourTime : 0);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    if (!result) return;
    const id = window.setTimeout(onDone, result.pourTime);
    return () => window.clearTimeout(id);
    // onDone changes with every render of App; one timer for this pour is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  function stop() {
    setStopping(true);
    onStop().catch(() => setStopping(false));
  }

  const activeIndex = servos.findIndex(Boolean);
  const activeBottle = activeIndex >= 0 ? bottles[activeIndex] : undefined;
  const total = result ? Math.ceil(result.pourTime / 1000) : 0;
  const progress = total > 0 ? 1 - secondsLeft / total : 0;

  return (
    <div
      className="pouring"
      style={{
        ['--drink' as string]: rgbString(color),
        ['--drink-soft' as string]: rgbString(color, 0.22),
      }}
      aria-live="polite">
      <div className="pouring__bg" aria-hidden="true" />

      <header className="pouring__header">
        <img src={recipeImage(recipe)} alt="" className="pouring__thumb" aria-hidden="true" />
        <div>
          <p className="pouring__eyebrow">Now pouring</p>
          <h1 className="pouring__name">{recipe.friendlyname}</h1>
        </div>
      </header>

      <div className="pouring__center">
        <div className="pouring__count" role="timer" aria-label={`${secondsLeft} seconds left`}>
          {result ? secondsLeft : '–'}
        </div>
        <p className="pouring__status">
          {!result
            ? 'Waiting for the glass'
            : activeBottle && activeBottle.name !== 'empty'
              ? `Pouring ${activeBottle.name}`
              : secondsLeft > 0
                ? 'Getting ready…'
                : 'Almost done'}
        </p>
        <div className="progress" aria-hidden="true">
          <div className="progress__bar" style={{width: `${Math.round(progress * 100)}%`}} />
        </div>
        {result && <ManualSteps manual={recipe.ingredients.filter((i) => i.manual)} />}
      </div>

      <div className="pouring__bottles">
        <BottleStrip bottles={bottles} active={servos} activeColor={rgbString(color)} layout="horizontal" />
      </div>

      <footer className="pouring__actions">
        {result && (
          <button className="button button--danger button--xl pouring__stop" onClick={stop} disabled={stopping}>
            <Icon name="stop" size={32} /> {stopping ? 'Stopping…' : 'Stop'}
          </button>
        )}
      </footer>
    </div>
  );
}
