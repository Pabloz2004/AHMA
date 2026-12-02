// The validation defaults that are not in the design documents live in shared/rules.json,
// so the client and the server use the same numbers.
import rules from '../../../shared/rules.json' with { type: 'json' };
import messages from '../../../shared/messages.json' with { type: 'json' };

export const RULES = rules;
export const MSG = messages;
