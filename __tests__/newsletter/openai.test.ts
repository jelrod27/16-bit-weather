/** @jest-environment node */
import { callNewsletterModel } from '../../scripts/newsletter/openai';

const request = { model: 'gpt-4.1', instructions: 'Use the supplied sources.', prompt: 'Write the outlook.', maxTokens: 3500, temperature: 0.7 };
const originalKey = process.env.OPENAI_API_KEY;

beforeEach(() => { process.env.OPENAI_API_KEY = 'fixture'; });
afterEach(() => {
  jest.restoreAllMocks();
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
});

it('sends the newsletter prompt and instructions to OpenAI and reads message text', async () => {
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({
    status: 'completed',
    output: [
      { type: 'reasoning' },
      { type: 'message', content: [{ type: 'output_text', text: 'First.' }, { type: 'output_text', text: 'Second.' }] },
    ],
  }));
  await expect(callNewsletterModel(request)).resolves.toBe('First.\nSecond.');
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBe('https://api.openai.com/v1/responses');
  expect(options?.headers).toMatchObject({ Authorization: 'Bearer fixture' });
  expect(JSON.parse(String(options?.body))).toEqual({
    model: 'gpt-4.1', instructions: request.instructions, input: request.prompt,
    max_output_tokens: 3500, temperature: 0.7, store: false,
  });
});

it.each([
  [{ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }, /max_output_tokens/],
  [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] }, /declined/],
  [{ status: 'completed', output: [] }, /no newsletter text/],
] as const)('rejects unusable model output', async (body, error) => {
  jest.spyOn(global, 'fetch').mockResolvedValue(Response.json(body));
  await expect(callNewsletterModel(request)).rejects.toThrow(error);
});

it('reports authentication failure without logging the upstream error body', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(new Response('sensitive response body', {
    status: 401, headers: { 'x-request-id': 'test-request' },
  }));
  await expect(callNewsletterModel(request)).rejects.toThrow(/^OpenAI API 401 \(request test-request\)$/);
});

it.each(['', 'github_pat_fixture', 'sk-ant-fixture'])('rejects a missing or misplaced key before sending a request', async key => {
  process.env.OPENAI_API_KEY = key;
  const fetcher = jest.spyOn(global, 'fetch');
  await expect(callNewsletterModel(request)).rejects.toThrow(/OPENAI_API_KEY/);
  expect(fetcher).not.toHaveBeenCalled();
});
