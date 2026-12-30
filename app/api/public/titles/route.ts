import type { OutputSchema } from '@/contracts/ai/v1/core.cjs';
import { waitForOperationalWebRuntime } from '@/lib/ai/operational-readiness';
import { getMessagesTask } from '@/lib/ai/task-runtime';
import { titleTrialVersion } from '@/lib/ai/public-seo-output.cjs';
import { isLang } from '@/lib/language';
import { reserveTitleTrial } from '@/lib/public-title-limit';
import { publicTitleInstructions } from '@/utils/prompts';

const schema: OutputSchema = {
  type: 'object', additionalProperties: false, required: ['titles'],
  properties: { titles: { type: 'array', minItems: 3, maxItems: 3,
    items: { type: 'string', minLength: 3, maxLength: 100 } } },
};
// A cold instance needs about 13 s to start the AI runtime before the call itself.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const invalidText = /[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

async function readInput(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
      || request.headers.get('sec-fetch-site') === 'cross-site' || !request.body) return;
  // Bound the bytes before JSON parsing, including requests without Content-Length.
  const reader = request.body.getReader();
  const bytes = new Uint8Array(2048);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        void reader.cancel().catch(() => {});
        return;
      }
      bytes.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
  if (!isLang(body?.lang) || typeof body.topic !== 'string' || Object.keys(body).length !== 2
      || body.topic.length > 200 || invalidText.test(body.topic)) return;
  const topic: string = body.topic.trim();
  if (topic.length < 3 || !/[\p{L}\p{N}]/u.test(topic) || /^https?:\/\/\S+$/i.test(topic)) return;
  return { topic, lang: body.lang };
}

function readTitles(text: string, topic: string) {
  const { titles } = JSON.parse(text);
  if (!Array.isArray(titles) || titles.length !== 3) throw Error();
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
  const seen = new Set([normalize(topic)]);
  const digits = (s: string) => s.normalize('NFKC')
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).match(/\p{Nd}+/gu) ?? [];
  const numbers = new Set(digits(topic));
  return titles.map((title: unknown) => {
    if (typeof title !== 'string' || title.trim().length < 3 || title.length > 100
        || invalidText.test(title) || /[<>]|https?:\/\/|www\./i.test(title)
        || !/\p{L}/u.test(title) || seen.has(normalize(title))) throw Error();
    for (const n of digits(title)) {
      if (!numbers.has(n) || (/^(?:19|20)\d{2}$/.test(n) && Number(n) < new Date().getFullYear())) throw Error();
    }
    seen.add(normalize(title));
    return title.trim();
  });
}

// Starts the runtime while the visitor types. No model call, no quota, no cost.
export async function GET(request: Request) {
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return new Response(null, { status: 204, headers });
  await waitForOperationalWebRuntime().catch(() => {});
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request) {
  const input = await readInput(request).catch(() => undefined);
  if (!input) return Response.json({ error: 'invalid_topic' }, { status: 400, headers });
  try {
    if (!await reserveTitleTrial(request)) {
      return Response.json({ error: 'rate_limited' }, { status: 429, headers });
    }
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]);
    const task = await getMessagesTask({
      serviceId: 'public-seo', taskType: 'public.seo-tip', instructionsVersion: titleTrialVersion,
      language: input.lang, outputSchema: schema,
    }, { signal });
    const result = await task.create({
      max_tokens: 200, system: publicTitleInstructions(input.lang),
      messages: [{ role: 'user', content: JSON.stringify({ topic: input.topic }) }],
    }, { signal });
    if (result.incomplete || result.accounting?.state !== 'settled' || result.accounting.replay
        || result.execution?.status !== 'completed' || result.execution.usage.costMicros == null) throw Error();
    return Response.json({ titles: readTitles(result.content[0].text, input.topic) }, { headers });
  } catch {
    return Response.json({ error: 'service_unavailable' }, { status: 503, headers });
  }
}
