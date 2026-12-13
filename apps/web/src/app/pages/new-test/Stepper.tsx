import { STEPS } from './draft';

export function Stepper({ step, reached, onSelect }: { step: number; reached: number; onSelect: (step: number) => void }) {
  return (
    <ol className="stepper" aria-label="Steps">
      {STEPS.map((label, index) => {
        const state = index === step ? 'current' : index < step || index <= reached ? 'open' : 'locked';
        return (
          <li key={label} className={`stepper__item is-${state}`}>
            {state === 'locked' ? (
              <span className="stepper__label">
                <span className="stepper__num mono" aria-hidden="true">
                  {index + 1}
                </span>
                {label}
              </span>
            ) : (
              <button type="button" className="stepper__label" aria-current={state === 'current' ? 'step' : undefined} onClick={() => onSelect(index)}>
                <span className="stepper__num mono" aria-hidden="true">
                  {index + 1}
                </span>
                {label}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
