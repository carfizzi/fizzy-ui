import type Anthropic from '@anthropic-ai/sdk';

// The only code that knows a provider: the bridge, the form and the loop are the same for all.

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface Request {
  apiKey: string;
  system: string;
  /** The conversation in the provider's own format: replies go back exactly as they came (reasoning and signatures included). */
  messages: unknown[];
  signal: AbortSignal;
}

export interface Provider {
  /** Who speaks in the chat. */
  name: string;
  company: string;
  model: string;
  /** Sends the conversation; `messages` are the reply, to append to it. */
  ask(request: Request): Promise<{ messages: unknown[]; text: string; calls: ToolCall[] }>;
  /** What the tools returned, as messages to append. */
  results(results: { call: ToolCall; output: string; failed: boolean }[]): unknown[];
}

// Plain JSON Schema, which every provider takes. act() checks what it receives, so no strict mode (each has its own rules).
const TOOLS = [
  {
    name: 'snapshot',
    description: 'Lists the controls on the page: ref, kind, label, state, actions, and description (hints and validation errors).',
    parameters: { type: 'object' as const, properties: {} },
  },
  {
    name: 'act',
    description:
      'Runs steps on the controls, in order, and stops at the first error. Each step names a control by ref or label and one of its actions. ' +
      'args.value is the text to set (a date as YYYY-MM-DD) or the label of the option to select or deselect; press takes no args.',
    parameters: {
      type: 'object' as const,
      properties: {
        steps: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ref: { type: 'string' },
              action: { type: 'string', enum: ['set', 'clear', 'select', 'deselect', 'press'] },
              args: { type: 'object', properties: { value: { type: 'string' } } },
            },
            required: ['ref', 'action'],
          },
        },
      },
      required: ['steps'],
    },
  },
];

/** Claude: the Messages API, through Anthropic's SDK (loaded on the first message). */
const claude: Provider = {
  name: 'Claude',
  company: 'Anthropic',
  model: 'claude-opus-5-5',
  async ask({ apiKey, system, messages, signal }) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    try {
      const response = await new Anthropic({ apiKey, dangerouslyAllowBrowser: true }).beta.messages.create(
        {
          model: this.model,
          max_tokens: 16000,
          output_config: { effort: 'low' },
          // if a safety check declines the request, another model answers it
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system,
          tools: TOOLS.map(({ parameters, ...tool }) => ({ ...tool, input_schema: parameters })),
          messages: messages as Anthropic.Beta.BetaMessageParam[],
        },
        { signal },
      );
      if (response.stop_reason === 'refusal') throw new Error('Claude declined this request.');
      if (response.stop_reason === 'max_tokens') throw new Error('The answer was cut off.');
      return {
        messages: [{ role: 'assistant', content: response.content }],
        text: response.content.flatMap((b) => (b.type === 'text' ? b.text : [])).join('\n'),
        calls: response.content.filter((b) => b.type === 'tool_use'),
      };
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) throw new Error('The API key is not valid.');
      if (error instanceof Anthropic.RateLimitError) throw new Error('Too many requests: try again in a moment.');
      if (error instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Anthropic: check your connection.');
      throw error;
    }
  },
  results: (results) => [
    { role: 'user', content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.call.id, content: r.output, is_error: r.failed })) },
  ],
};

/** OpenAI's Responses API, which xAI serves too. `store: false`: the provider keeps no copy, the page sends the conversation. */
function responses(provider: Pick<Provider, 'name' | 'company' | 'model'>, url: string, options: object = {}): Provider {
  return {
    ...provider,
    async ask({ apiKey, system, messages, signal }) {
      const reply = await post<ResponsesReply>(provider.company, url, apiKey, signal, {
        model: provider.model,
        instructions: system,
        input: messages,
        tools: TOOLS.map((tool) => ({ type: 'function', ...tool, strict: false })),
        store: false,
        include: ['reasoning.encrypted_content'],
        ...options,
      });
      if (reply.status === 'incomplete') throw new Error('The answer was cut off.');
      return {
        messages: reply.output,
        text: reply.output.flatMap((item) => (item.type === 'message' ? (item.content ?? []).map((part) => part.text ?? part.refusal ?? '') : [])).join('\n'),
        calls: reply.output.flatMap((item) => (item.type === 'function_call' ? { id: item.call_id!, name: item.name!, input: parse(item.arguments) } : [])),
      };
    },
    results: (results) => results.map((r) => ({ type: 'function_call_output', call_id: r.call.id, output: r.output })),
  };
}

/** Gemini, through its Chat Completions endpoint. */
const gemini: Provider = {
  name: 'Gemini',
  company: 'Google',
  model: 'gemini-4-hydrogen',
  async ask({ apiKey, system, messages, signal }) {
    const reply = await post<ChatReply>('Google', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', apiKey, signal, {
      model: this.model,
      messages: [{ role: 'system', content: system }, ...messages],
      // a function without arguments has no parameters
      tools: TOOLS.map(({ parameters, ...tool }) => ({
        type: 'function',
        function: Object.keys(parameters.properties).length ? { ...tool, parameters } : tool,
      })),
    });
    const { message, finish_reason } = reply.choices[0];
    if (finish_reason === 'length') throw new Error('The answer was cut off.');
    return {
      messages: [message],
      text: message.content ?? message.refusal ?? '',
      calls: (message.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, input: parse(c.function.arguments) })),
    };
  },
  results: (results) => results.map((r) => ({ role: 'tool', tool_call_id: r.call.id, content: r.output })),
};

export const PROVIDERS: Provider[] = [
  claude,
  responses({ name: 'GPT', company: 'OpenAI', model: 'gpt-6.3-astra' }, 'https://api.openai.com/v1/responses', { reasoning: { effort: 'low' } }),
  gemini,
  responses({ name: 'Grok', company: 'xAI', model: 'grok-4.7' }, 'https://api.x.ai/v1/responses'),
];

interface ResponsesReply {
  status?: string;
  output: { type: string; call_id?: string; name?: string; arguments?: string; content?: { text?: string; refusal?: string }[] }[];
}

interface ChatReply {
  choices: {
    finish_reason: string;
    message: { content?: string | null; refusal?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] };
  }[];
}

async function post<T>(company: string, url: string, apiKey: string, signal: AbortSignal, body: object): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
    signal,
  }).catch((error) => {
    throw signal.aborted ? error : new Error(`Could not reach ${company}: check your connection.`);
  });
  if (response.ok) return response.json();
  if (response.status === 401) throw new Error('The API key is not valid.');
  if (response.status === 429) throw new Error('Too many requests, or no credit left: try again in a moment.');
  // { error: { message } }, { error: "…" } or [{ error: { message } }], depending on who answers
  const problem = [await response.json().catch(() => null)].flat()[0]?.error;
  throw new Error(`${company} refused the request: ${problem?.message ?? problem ?? response.status}`);
}

/** A model can write broken JSON: act() then answers that the steps are missing, and the model tries again. */
function parse(json: string | undefined): unknown {
  try {
    return JSON.parse(json ?? '');
  } catch {
    return undefined;
  }
}
