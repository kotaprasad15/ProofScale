import { normaliseTargetUrl } from '../../../lib/pendingTarget';
import { Checkbox, Choice, TextField } from '../../../ui/Field';
import type { Draft, Errors } from './draft';

export function TargetStep({
  draft,
  update,
  shown,
  errors,
  knownTargets,
  needsAuthorization,
}: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  shown: (key: string) => string | undefined;
  errors: Errors;
  knownTargets: string[];
  needsAuthorization: boolean;
}) {
  return (
    <div className="form-stack">
      <TextField
        label="Plan name"
        value={draft.name}
        placeholder="Checkout API before release"
        error={shown('name')}
        onChange={event => update({ name: event.target.value })}
      />
      <TextField
        label="Base address"
        mono
        value={draft.targetBaseUrl}
        placeholder="https://api.example.com"
        list="known-targets"
        inputMode="url"
        spellCheck={false}
        autoCapitalize="off"
        hint="Requests in the next step are sent to paths under this address. HTTPS is required for anything outside localhost."
        error={shown('targetBaseUrl')}
        onChange={event => update({ targetBaseUrl: event.target.value })}
        onBlur={() => {
          const url = normaliseTargetUrl(draft.targetBaseUrl);
          if (url && url !== draft.targetBaseUrl) update({ targetBaseUrl: url });
        }}
      />
      <datalist id="known-targets">
        {knownTargets.map(url => (
          <option key={url} value={url} />
        ))}
      </datalist>
      <div className="field">
        <span className="field__label" id="env-label">
          Environment
        </span>
        <div className="choices choices--2" role="radiogroup" aria-labelledby="env-label">
          <Choice
            name="environment"
            value="staging"
            checked={draft.environment === 'staging'}
            onChange={() => update({ environment: 'staging' })}
            title="Staging"
            description="A test copy of your service. Runs start straight away."
          />
          <Choice
            name="environment"
            value="production"
            checked={draft.environment === 'production'}
            onChange={() => update({ environment: 'production' })}
            title="Production"
            description="Live traffic shares the service. Every run asks for confirmation first."
          />
        </div>
      </div>
      {needsAuthorization && (
        <div className="field">
          <Checkbox
            checked={draft.authorized}
            onChange={event => update({ authorized: event.target.checked })}
            label="I own this API or have written permission to load-test it"
            description="Ratecap blocks private and reserved addresses, but it cannot check who owns a public one."
            aria-invalid={shown('authorized') ? true : undefined}
          />
          {shown('authorized') && (
            <p className="field__error" role="alert">
              {errors.authorized}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
