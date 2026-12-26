import type {Ingredient} from '../types';
import {Icon} from './Icon';

// What James can't pour itself (anything fizzy), for the guest to add.
export function ManualSteps({manual}: {manual: Ingredient[]}) {
  if (manual.length === 0) return null;
  return (
    <div className="manual">
      <p className="manual__title">Then pour by hand:</p>
      <ul>
        {manual.map((ing) => (
          <li key={ing.name}>
            <Icon name="plus" /> {ing.serving} ml {ing.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
