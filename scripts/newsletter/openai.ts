/** Model used for all newsletter writing and editorial checks. */
const LUNA_MODEL = 'gpt-5.6-luna';
export const DEFAULT_MODEL = process.env.NEWSLETTER_OPENAI_MODEL || LUNA_MODEL;

// The Responses API counts reasoning and visible output against a single limit.
const LUNA_REASONING_ALLOWANCE = 4096;

interface NewsletterRequest {
  prompt: string;
  instructions?: string;
  model?: string;
  maxTokens: number;
  temperature: number;
}

interface ModelResponse {
  status: string;
  incomplete_details?: { reason?: string };
  output?: Array<{
    type: string;
    content?: Array<{ type: string; text?: string }>;
  }>;
}

export async function callNewsletterModel(request: NewsletterRequest): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is required for newsletter generation');
  if (/^(github_pat_|gh[pousr]_|sk-ant-)/.test(key)) {
    throw new Error('OPENAI_API_KEY must contain an OpenAI API key');
  }

  const model = request.model ?? DEFAULT_MODEL;
  const isLuna = model === LUNA_MODEL || model.startsWith(LUNA_MODEL + '-');
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      model,
      input: request.prompt,
      instructions: request.instructions,
      max_output_tokens: request.maxTokens + (isLuna ? LUNA_REASONING_ALLOWANCE : 0),
      reasoning: isLuna ? { effort: 'medium' } : undefined,
      // GPT-4.1 supports sampling. Other model families use their own defaults.
      temperature: /^gpt-4\.1(?:$|-)/.test(model) ? request.temperature : undefined,
      store: false,
    }),
  });

  // API errors can echo a credential. Only log the status and request ID.
  if (!response.ok) {
    const requestId = response.headers.get('x-request-id');
    throw new Error(`OpenAI API ${response.status}${requestId ? ` (request ${requestId})` : ''}`);
  }
  const data: ModelResponse = await response.json();
  if (data.status !== 'completed') {
    throw new Error(`OpenAI response ${data.status}: ${data.incomplete_details?.reason ?? 'no completed answer'}`);
  }
  const content = (data.output ?? []).filter(item => item.type === 'message').flatMap(item => item.content ?? []);
  if (content.some(part => part.type === 'refusal')) throw new Error('OpenAI declined the newsletter request');
  const text = content.filter(part => part.type === 'output_text').map(part => part.text).join('\n').trim();
  if (!text) throw new Error('OpenAI returned no newsletter text');
  return text;
}
