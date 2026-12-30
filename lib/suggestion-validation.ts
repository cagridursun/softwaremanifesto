import { RequestError, readText } from './security';
import { currentDraft, getVersion } from './content';
import type { SuggestionInput, SuggestionKind } from './participation';
import { isValidId } from './text';

export const SUGGESTION_LIMITS = {
  title: { min: 3, max: 140 },
  text: { min: 10, max: 2000 },
  rationale: { min: 10, max: 1500 },
};

const KINDS: SuggestionKind[] = ['new-principle', 'improve-principle', 'feedback'];

export function suggestionFields(kind: SuggestionKind, body: Record<string, unknown>): { title: string | null; text: string; rationale: string | null } {
  const s = SUGGESTION_LIMITS;
  const title = kind === 'new-principle' ? readText(body.title, { key: 'title', label: 'fieldTitle' }, s.title.min, s.title.max) : null;
  const textLabel = kind === 'feedback' ? 'fieldFeedback' : kind === 'new-principle' ? 'fieldText' : 'fieldChange';
  const text = readText(body.text, { key: 'text', label: textLabel }, s.text.min, s.text.max)!;
  const rationale = readText(body.rationale, { key: 'rationale', label: 'fieldRationale' }, s.rationale.min, s.rationale.max, kind !== 'feedback');
  return { title, text, rationale };
}

/** Kind, principle and version values sent by the client are validated on the server. */
export function validateSuggestionInput(body: Record<string, unknown>): SuggestionInput {
  if (typeof body.kind !== 'string' || !KINDS.includes(body.kind as SuggestionKind)) throw new RequestError(422, 'choose-kind', { field: 'kind' });
  const kind = body.kind as SuggestionKind;
  const draft = currentDraft();

  if (!isValidId(body.version) || (body.version !== draft.meta.id && !getVersion(body.version))) {
    throw new RequestError(409, 'version-updated', { current: { id: draft.meta.id, address: '/' } });
  }

  let principleId: string | null = null;
  if (body.principle !== undefined && body.principle !== null && body.principle !== '') {
    const mapping = draft.meta.principles.find((i) => i.id === body.principle);
    if (!mapping) throw new RequestError(422, 'principle-missing', { field: 'principle' });
    principleId = mapping.id;
  }
  if (kind === 'improve-principle' && !principleId) throw new RequestError(422, 'choose-principle', { field: 'principle' });
  if (kind === 'new-principle') principleId = null;

  return { kind, principleId, versionId: body.version, ...suggestionFields(kind, body) };
}
