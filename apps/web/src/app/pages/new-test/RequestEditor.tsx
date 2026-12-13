import type { TestRequestMethod } from '@proofscale/shared';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '../../../ui/Button';
import { SelectField, Switch, TextAreaField, TextField } from '../../../ui/Field';
import { METHODS, type Errors, type RequestDraft } from './draft';

export function RequestEditor({
  request,
  index,
  count,
  errors,
  onChange,
  onMove,
  onRemove,
}: {
  request: RequestDraft;
  index: number;
  count: number;
  errors: Errors;
  onChange: (patch: Partial<RequestDraft>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const key = `req.${request.id}`;
  const hiddenError = !!(errors[`${key}.query`] || errors[`${key}.headers`] || errors[`${key}.body`]);
  const hasExtras = !!(request.query.trim() || request.headers.trim() || request.body.trim());
  const [open, setOpen] = useState(hasExtras);
  const expanded = open || hiddenError;
  return (
    <fieldset className={`req${request.enabled ? '' : ' is-off'}`}>
      <legend className="sr-only">Request {index + 1}</legend>
      <div className="req__top">
        <span className="req__index mono" aria-hidden="true">
          {index + 1}
        </span>
        <SelectField
          label="Method"
          className="req__method"
          value={request.method}
          onChange={event => onChange({ method: event.target.value as TestRequestMethod })}
        >
          {METHODS.map(method => (
            <option key={method}>{method}</option>
          ))}
        </SelectField>
        <TextField
          label="Path"
          className="req__path"
          mono
          value={request.path}
          placeholder="/health"
          spellCheck={false}
          autoCapitalize="off"
          error={errors[`${key}.path`]}
          onChange={event => onChange({ path: event.target.value })}
        />
        <div className="req__tools">
          <Switch label="Include" checked={request.enabled} onChange={event => onChange({ enabled: event.target.checked })} />
          <IconButton label={`Move request ${index + 1} up`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={16} />
          </IconButton>
          <IconButton label={`Move request ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown size={16} />
          </IconButton>
          <IconButton label={`Remove request ${index + 1}`} disabled={count === 1} onClick={onRemove}>
            <Trash2 size={16} />
          </IconButton>
        </div>
      </div>
      <TextField label="Name" value={request.name} error={errors[`${key}.name`]} onChange={event => onChange({ name: event.target.value })} />
      <button type="button" className="req__more" aria-expanded={expanded} onClick={() => setOpen(!expanded)}>
        {expanded ? 'Hide query, headers and body' : hasExtras ? 'Show query, headers and body' : 'Add query, headers or a body'}
      </button>
      {expanded && (
        <div className="req__extras">
          <TextAreaField
            label="Query parameters"
            optional
            mono
            rows={3}
            value={request.query}
            placeholder={'page=1\nlimit=20'}
            hint="One per line, as name=value."
            error={errors[`${key}.query`]}
            onChange={event => onChange({ query: event.target.value })}
          />
          <TextAreaField
            label="Headers"
            optional
            mono
            rows={3}
            value={request.headers}
            placeholder={'Accept: application/json'}
            hint="One per line, as Name: value. Authorization and Cookie are not allowed."
            error={errors[`${key}.headers`]}
            onChange={event => onChange({ headers: event.target.value })}
          />
          <TextAreaField
            label="JSON body"
            optional
            mono
            rows={4}
            value={request.body}
            placeholder={'{ "sku": "A-100", "quantity": 1 }'}
            hint="POST, PUT and PATCH only. Up to 64 KB."
            error={errors[`${key}.body`]}
            onChange={event => onChange({ body: event.target.value })}
          />
        </div>
      )}
    </fieldset>
  );
}
