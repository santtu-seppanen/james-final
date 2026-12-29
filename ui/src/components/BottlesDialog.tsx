import type {Bottle} from '../types';
import {bottleLevel} from '../drinkColor';

// The bottles in slot order with what is left, the bottle size and the dose.
export function BottlesDialog({bottles, onClose}: {bottles: Bottle[]; onClose: () => void}) {
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Bottles">
      <div className="modal bottles">
        <h2 className="modal__title">Bottles</h2>
        <ul className="bottles__list">
          {bottles.map((bottle, i) => {
            const level = bottleLevel(bottle);
            const state = level.isSlotUnused ? 'unused' : level.isEmpty || level.isLow ? 'low' : 'ok';
            const left = Math.round(Number(bottle.capacity));
            const size = Math.round(Number(bottle.originalCapacity) || left);
            return (
              <li key={i} className={`bottles__row bottles__row--${state}`}>
                <span className="bottles__name">
                  {i + 1}. {level.isSlotUnused ? 'empty slot' : bottle.name}
                </span>
                {!level.isSlotUnused && (
                  <span className="bottles__amount">
                    {left} / {size} ml{level.isEmpty ? ' · empty' : level.isLow ? ' · low' : ''}
                    <br />
                    dose {Number(bottle.serving)} ml
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <button className="button button--lg" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
