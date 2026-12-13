import { Plus } from 'lucide-react';
import { LIMITS } from '../../../lib/readiness';
import { Button } from '../../../ui/Button';
import { Notice } from '../../../ui/Feedback';
import { newRequest, type Draft, type Errors, type RequestDraft } from './draft';
import { RequestEditor } from './RequestEditor';

export function RequestsStep({
  draft,
  update,
  updateRequest,
  shown,
  errors,
  liveErrors,
}: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  updateRequest: (id: string, patch: Partial<RequestDraft>) => void;
  shown: (key: string) => string | undefined;
  errors: Errors;
  liveErrors: Errors;
}) {
  return (
    <div className="form-stack">
      <p className="builder__lede">
        Each virtual user sends the switched-on requests in order, then starts again, until time runs out. Up to {LIMITS.MAX_REQUESTS_PER_PLAN} requests.
      </p>
      {shown('requests') && (
        <Notice tone="bad" live>
          {errors.requests}
        </Notice>
      )}
      {draft.requests.map((request, index) => (
        <RequestEditor
          key={request.id}
          request={request}
          index={index}
          count={draft.requests.length}
          errors={Object.fromEntries(Object.entries(errors).filter(([key]) => liveErrors[key]))}
          onChange={patch => updateRequest(request.id, patch)}
          onMove={direction => {
            const list = [...draft.requests];
            const target = index + direction;
            [list[index], list[target]] = [list[target], list[index]];
            update({ requests: list });
          }}
          onRemove={() => update({ requests: draft.requests.filter(item => item.id !== request.id) })}
        />
      ))}
      <div>
        <Button
          disabled={draft.requests.length >= LIMITS.MAX_REQUESTS_PER_PLAN}
          onClick={() => update({ requests: [...draft.requests, newRequest(draft.requests.length)] })}
        >
          <Plus size={16} aria-hidden="true" />
          Add request
        </Button>
      </div>
    </div>
  );
}
