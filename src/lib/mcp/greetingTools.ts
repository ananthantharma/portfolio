// Greetings for the daily task: who to message today, and a log so nobody is messaged twice.
import {InputError} from '@/lib/greetings';
import {claimMessage, dueToday, finishMessage, isGreetingsAdmin} from '@/lib/greetingsServer';

import {str, type Tool, ToolError, type ToolResult} from './helpers';

/** Owner only, and problems the AI can act on come back as plain messages. */
const guarded = (run: Tool['run']): Tool['run'] => async (a, userEmail): Promise<ToolResult> => {
  if (!isGreetingsAdmin(userEmail)) throw new ToolError('This tool is only for the site’s owner.');
  try {
    return await run(a, userEmail);
  } catch (e) {
    if (e instanceof InputError) throw new ToolError(e.message);
    throw e;
  }
};

export const GREETING_TOOLS: Tool[] = [
  {
    name: 'greetings_today',
    title: 'Today’s greetings',
    description:
      'Birthday and holiday messages due today (Toronto time) and not handled yet, one entry per contact, as JSON. "contact" is the exact name in the phone’s contacts. If "about" has isChild true, write to the contact, who is the parent, about the child. "sample" shows the tone wanted for a holiday. "recentTexts" are earlier messages: do not repeat them. If "paused" is true, send nothing. "peopleCount" is 0 when the list has not been set up yet.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
    annotations: {readOnlyHint: true},
    run: guarded(async (_a, userEmail) => {
      const today = await dueToday(userEmail);
      return {text: JSON.stringify(today, null, 1), summary: `${today.due.length} due on ${today.date}`};
    }),
  },
  {
    name: 'greeting_claim',
    title: 'Claim a greeting',
    description: 'Call right before tapping Send, with the exact text. It logs the message and only succeeds once per contact per day. If it returns an error, do not send.',
    inputSchema: {
      type: 'object',
      properties: {contact: {type: 'string', description: 'The contact, exactly as given by greetings_today'}, text: {type: 'string', description: 'The exact message about to be sent'}},
      required: ['contact', 'text'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false},
    run: guarded(async (a, userEmail) => {
      const claim = await claimMessage(userEmail, str(a, 'contact', {required: true, max: 120}), str(a, 'text', {required: true, max: 1000}));
      return {text: `Claimed. Send it once to "${claim.contact}", then call greeting_result.`, summary: 'Claimed a message'};
    }),
  },
  {
    name: 'greeting_result',
    title: 'Record a greeting’s result',
    description: 'Record what happened to a claimed message: "sent", "failed" (only when it certainly did not go out) or "already_wished".',
    inputSchema: {
      type: 'object',
      properties: {
        contact: {type: 'string', description: 'The contact, exactly as given by greetings_today'},
        status: {type: 'string', enum: ['sent', 'failed', 'already_wished']},
        detail: {type: 'string', description: 'Optional short reason'},
      },
      required: ['contact', 'status'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false},
    run: guarded(async (a, userEmail) => {
      const status = str(a, 'status', {required: true, max: 20});
      await finishMessage(userEmail, str(a, 'contact', {required: true, max: 120}), status, str(a, 'detail', {max: 300}));
      return {text: `Recorded as ${status}.`, summary: status};
    }),
  },
];
