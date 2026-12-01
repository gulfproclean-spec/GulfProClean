# AI phone assistant

An AI voice assistant that answers calls from prospective customers, keeps the
call to about two minutes, collects the few details the team needs for a
callback, and saves a short structured summary in Neon.

Nothing here is live until the steps under **Going live** are done. Every one
of them is the owner's decision: a voice platform account, a phone number,
forwarding the business line, and merging this code.

## What's in this repo

| File | What it is |
| --- | --- |
| `docs/voice-agent/prompt.md` | System prompt and greeting for the assistant. |
| `docs/voice-agent/save-lead-tool.json` | The one tool the assistant calls, `save_lead`, as a JSON schema. |
| `functions/api/voice/lead.js` | The endpoint `save_lead` posts to: `https://gulfproclean.com/api/voice/lead`. |
| `functions/_lib/voice-lead.js` | Reads Vapi, Retell and ElevenLabs tool calls, cleans the fields, builds the summary. |
| `migrations/041_phone_leads.sql`, `042_phone_leads_service_type.sql` | The `phone_leads` table and its residential/commercial column. |
| `test-voice-lead.mjs` | `node test-voice-lead.mjs`. |

## How a call goes

1. Caller rings the AI number (or the business line forwards to it).
2. The assistant greets the caller as Gulf ProClean's assistant (if asked, it
   says it's an automated assistant, never a person) and asks a few short
   questions: home or business, service, city, size, how often, when, name,
   callback number.
3. It reads the details back and calls `save_lead`.
4. `/api/voice/lead` checks the shared secret, cleans every field, and saves
   one row in `phone_leads`: name, callback number, caller ID, city, property
   type, service, size, frequency, timing, optional email and notes, plus a
   summary like:

   ```
   Phone lead (AI assistant)
   Name: Dana Smith
   Callback: (850) 555-0134
   Area: Destin
   Property: Home
   Service: Deep clean
   Size: 3 bed, 2 bath
   How often: Every two weeks
   Start: Next week
   ```

5. The assistant tells the caller someone will get back to them by the next
   business day.

No audio and no full transcript are stored by this site; each row is under
2 KB, so the table stays far inside Neon's free plan. (The voice platform
keeps its own call log and recordings under its own settings; turn recording
off there if you don't want it.)

If `phone_leads` doesn't exist yet, the lead goes into `contact_messages`
(page `phone`) instead, so nothing is lost.

## Settings (Cloudflare Pages > Settings > Variables, Production)

| Name | Value |
| --- | --- |
| `VOICE_AGENT_SECRET` | A long random string, 24+ characters, saved as a **Secret**. The same value goes in the platform's tool header. Until it's set, the endpoint answers 503 and saves nothing. |
| `VOICE_LEAD_DESTINATIONS` | Optional. `neon` (default) saves to Neon only. `neon,email` also emails each lead to the business inbox through the existing Gmail sender. |

## Going live (each step needs the owner's OK)

1. Run `migrations/041_phone_leads.sql` and `042_phone_leads_service_type.sql` on the Neon production branch.
2. Set `VOICE_AGENT_SECRET` in Cloudflare Pages, then merge this branch.
3. Create the assistant on the chosen platform (below), paste in the prompt
   and greeting, and add the `save_lead` tool pointing at
   `https://gulfproclean.com/api/voice/lead` with the header
   `X-GPC-Voice-Secret: <the secret>`.
4. Get a phone number on the platform and test-call it.
5. Keep the business number and forward it: set "forward when busy / no
   answer" on the business line to the AI number, so the owner still picks up
   first and the assistant only takes missed calls. (Or forward everything.)
   Porting the number isn't needed.

### Vapi (recommended to start)

- Assistants > Create: paste the greeting into First Message and
  `prompt.md` into the System Prompt. Pick a low-cost model and voice.
  Turn on "End call function". Set max call duration to 5 minutes.
- Tools > Create Tool > Function: name `save_lead`, parameters from
  `save-lead-tool.json`, Server URL `https://gulfproclean.com/api/voice/lead`,
  add header `X-GPC-Voice-Secret`. Attach the tool to the assistant.
- Phone Numbers > Create: a free Vapi US number, assigned to the assistant.
- Vapi sends the caller ID with each tool call, so the callback number is
  filled even when the caller doesn't say it.

### ElevenLabs Agents

- Create an agent, paste the greeting and prompt.
- Tools > Add tool > Webhook: `save_lead`, POST
  `https://gulfproclean.com/api/voice/lead`, header `X-GPC-Voice-Secret`,
  body parameters from `save-lead-tool.json`, plus `caller_number` set from
  the system variable `system__caller_id` and `call_id` from
  `system__conversation_id`.
- Phone numbers: import a Twilio number (ElevenLabs doesn't sell numbers).

### Retell

- Create a single-prompt agent, paste the prompt and greeting.
- Add a Custom Function `save_lead`, URL
  `https://gulfproclean.com/api/voice/lead`, header `X-GPC-Voice-Secret`,
  parameters from `save-lead-tool.json`. Leave "payload: args only" off so
  Retell sends the call's caller ID.
- Buy a Retell number and bind the agent to it.
