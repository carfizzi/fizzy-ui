import { TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { FzAgent } from '../../../registry/ui/agent';
import { AgentExample } from './agent-example';

// The real SDK and bridge; only Anthropic's answers are scripted.
type Block = { type: string; [key: string]: unknown };
const reply = (stop_reason: string, ...content: Block[]) => ({ id: 'msg', type: 'message', role: 'assistant', model: 'm', stop_reason, content, usage: {} });
const tool = (name: string, input: object = {}) => ({ type: 'tool_use', id: `call-${name}`, name, input });
const text = (text: string) => ({ type: 'text', text });

// CI machines are slow: a whole booking takes more than waitFor's default second there.
const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000 });

async function setup(...replies: object[]) {
  const requests: { url: string; headers: Headers; body: Record<string, unknown[]> }[] = [];
  const sent: { messages: { role: string; content: string | Block[] }[] }[] = [];
  vi.stubGlobal('fetch', (url: unknown, init: RequestInit) => {
    requests.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body as string) });
    sent.push(JSON.parse(init.body as string));
    const { status = 200, ...body } = replies[sent.length - 1] as { status?: number };
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } }));
  });
  // jsdom has no layout: nothing to scroll, no media to match
  const scrolled: string[] = [];
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this.textContent!.trim()); };
  const fixture = TestBed.createComponent(AgentExample);
  fixture.componentRef.setInput('pace', 0);
  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  const button = (name: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === name);
  const send = async () => {
    el.querySelector<HTMLInputElement>('input[type=password]')!.value = 'sk-test';
    button('Send')!.click();
    await fixture.whenStable();
  };
  const log = () => [...el.querySelectorAll('[role=log] p')].map((l) => l.textContent!.trim());
  const results = (i: number) => (sent[i].messages.at(-1)!.content as Block[]).map((b) => ({ isError: b['is_error'], ...JSON.parse(b['content'] as string) }));
    const choose = async (label: string) => {
    el.querySelector<HTMLElement>('[aria-labelledby=setup-title] fz-select')!.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent!.trim() === label)!.click();
    await fixture.whenStable();
  };
  return { fixture, el, button, send, sent, requests, log, results, choose, scrolled };
}

const FILL = tool('act', {
  steps: [
    { ref: 'Guest name', action: 'set', args: { value: 'Ada Lovelace' } },
    { ref: 'Room', action: 'select', args: { value: 'Double' } },
    { ref: 'Arrival', action: 'set', args: { value: '2030-05-03' } },
    { ref: 'Extras', action: 'select', args: { value: 'Breakfast' } },
    { ref: 'Book', action: 'press' },
  ],
});

describe('AgentExample', { timeout: 30_000 }, () => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  beforeAll(() => ['showPopover', 'hidePopover', 'togglePopover'].forEach((m) => (proto[m] ??= () => {})));
  afterEach(() => {
    TestBed.resetTestingModule(); // ends a run still going, before its stubs go away
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('Claude reads the form, fills it, and books once the person allows it', async () => {
    const { el, button, send, sent, log, results } = await setup(reply('tool_use', tool('snapshot')), reply('tool_use', FILL), reply('end_turn', text('Booked.')));
    await send();
    await until(() => expect(button('Allow')).toBeTruthy());
    expect(results(1)[0].nodes.map((n: { label: string }) => n.label)).toEqual(['Guest name', 'Room', 'Arrival', 'Extras', 'Book']); // not the key
    expect(JSON.stringify(sent)).not.toContain('sk-test');
    expect((await axe.run(el, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).violations).toEqual([]);

    button('Allow')!.click();
    await until(() => expect(log().at(-1)).toBe('Claude: Booked.'));
    expect(results(2)[0]).toMatchObject({ isError: false, ok: true, done: 5 });
    expect(el.textContent).toContain('Booked: Ada Lovelace, double room, Fri May 03 2030.');
  });

  it('a denied step goes back to Claude as an error; the next message keeps the conversation', async () => {
    const { el, button, send, sent, log, results } = await setup(reply('tool_use', FILL), reply('end_turn', text('Not booked.')), reply('end_turn', text('Anything else?')));
    await send();
    await until(() => expect(button('Deny')).toBeTruthy());
    button('Deny')!.click();
    await until(() => expect(log().at(-1)).toBe('Claude: Not booked.'));
    expect(results(1)[0]).toMatchObject({ isError: true, ok: false, done: 4, error: { code: 'denied' } });
    expect(el.textContent).not.toContain('Booked:');

    el.querySelector('textarea')!.value = 'Thanks';
    await send();
    await until(() => expect(log().at(-1)).toBe('Claude: Anything else?'));
    expect(sent[2].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
  });

  it('Stop ends a run that waits for the person, and the unfinished turn is not sent again', async () => {
    const { el, button, send, sent, log } = await setup(reply('tool_use', FILL), reply('end_turn', text('Hello.')));
    await send();
    await until(() => expect(button('Stop') && button('Allow')).toBeTruthy());
    button('Stop')!.click();
    await until(() => expect(log().at(-1)).toBe('Note: Stopped.'));
    expect(el.querySelector('textarea')!.value).toContain('Ada Lovelace'); // back, to send it again
    expect(button('Allow')).toBeUndefined();
    await until(() => expect(button('Stop')).toBeUndefined());
    await send();
    await until(() => expect(log().at(-1)).toBe('Claude: Hello.'));
    expect(sent[1].messages.length).toBe(1);
    expect(el.querySelector('textarea')!.value).toBe('');
  });

  it('says what went wrong, and lets go of the bridge when it leaves', async () => {
    const { fixture, send, log } = await setup({ status: 401, type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, reply('refusal'));
    await send();
    await until(() => expect(log().at(-1)).toBe('Note: The API key is not valid.'));
    await send();
    await until(() => expect(log().at(-1)).toContain('Claude declined'));
    fixture.destroy();
    expect(TestBed.inject(FzAgent).allow).toBeUndefined();
  });

  // The same conversation in the other providers' formats; `opaque` fields must go back untouched.
  const steps = JSON.stringify(FILL.input);
  const OTHERS = [
    ...[['GPT', 'OpenAI', 'https://api.openai.com/v1/responses'], ['Grok', 'xAI', 'https://api.x.ai/v1/responses']].map(([name, company, url]) => {
      const call = (name: string, args: string) => [{ type: 'reasoning', encrypted_content: `opaque-${name}` }, { type: 'function_call', call_id: `c-${name}`, name, arguments: args }];
      return {
        name, company, url,
        replies: [{ output: call('snapshot', '{}') }, { output: call('act', steps) }, { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Booked.' }] }] }],
        history: 'input',
        reply: call('act', steps),
        result: { type: 'function_call_output', call_id: 'c-act', output: expect.stringContaining('"ok":true') },
      };
    }),
    (() => {
      const call = (name: string, args: string) => ({ role: 'assistant', content: null, tool_calls: [{ id: `c-${name}`, type: 'function', function: { name, arguments: args }, extra_content: `opaque-${name}` }] });
      return {
        name: 'Gemini', company: 'Google', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        replies: [call('snapshot', '{}'), call('act', steps), { role: 'assistant', content: 'Booked.' }].map((message) => ({ choices: [{ finish_reason: 'stop', message }] })),
        history: 'messages',
        reply: [call('act', steps)],
        result: { role: 'tool', tool_call_id: 'c-act', content: expect.stringContaining('"ok":true') },
      };
    })(),
  ];

  it.each(OTHERS)('$name books through the same loop, and gets its own messages back untouched', async (p) => {
    const { el, button, choose, send, requests, log } = await setup(...p.replies);
    await choose(`${p.name} (${p.company})`);
    await send();
    await until(() => expect(button('Allow')).toBeTruthy());
    expect(el.textContent).toContain(`${p.name} wants to press “Book”.`);
    button('Allow')!.click();
    await until(() => expect(log().at(-1)).toBe(`${p.name}: Booked.`));
    expect(el.textContent).toContain('Booked: Ada Lovelace, double room, Fri May 03 2030.');
    expect(requests.map((r) => r.url)).toEqual([p.url, p.url, p.url]);
    expect(requests[0].headers.get('authorization')).toBe('Bearer sk-test');
    expect(requests[2].body[p.history].slice(-1 - p.reply.length)).toEqual([...p.reply, p.result]);
  });

  it('another model starts a new conversation, with its own key', async () => {
    const { el, choose, send, requests, log } = await setup(reply('end_turn', text('Hi.')), OTHERS[0].replies[2]);
    await send();
    await until(() => expect(log().at(-1)).toBe('Claude: Hi.'));
    await choose('GPT (OpenAI)');
    expect(log().at(-1)).toBe('Note: New conversation with GPT.');
    expect(el.querySelector('[fzAlert]')!.textContent).toContain('straight to OpenAI');
    expect(el.querySelector<HTMLInputElement>('input[type=password]')!.value).toBe('');
    el.querySelector('textarea')!.value = 'Hello';
    await send();
    await until(() => expect(log().at(-1)).toBe('GPT: Booked.'));
    expect(requests[1].body['input']).toEqual([{ role: 'user', content: 'Hello' }]);
    // what the notice promises: the key goes to the provider chosen, and is written nowhere
    expect(requests.map((r) => new URL(r.url).host)).toEqual(['api.anthropic.com', 'api.openai.com']);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie])).not.toContain('sk-test');
  });

  it.each([
    ['a string', { status: 400, error: 'Incorrect API key provided.' }, 'Note: xAI refused the request: Incorrect API key provided.'],
    ['an object', { status: 400, error: { message: 'No such model.' } }, 'Note: xAI refused the request: No such model.'],
    ['a 401', { status: 401, error: 'x' }, 'Note: The API key is not valid.'],
    ['an empty answer', { status: 200, output: [] }, 'Note: Grok gave no answer.'],
  ])('reads a problem sent as %s', async (_, answer, note) => {
    const { choose, send, log } = await setup(answer);
    await choose('Grok (xAI)');
    await send();
    await until(() => expect(log().at(-1)).toBe(note));
  });

  it('broken arguments go back to the model as an error, not to the page', async () => {
    const broken = { output: [{ type: 'function_call', call_id: 'c', name: 'act', arguments: '{"steps": [' }] };
    const { choose, send, requests, log } = await setup(broken, OTHERS[1].replies[2]);
    await choose('Grok (xAI)');
    await send();
    await until(() => expect(log().at(-1)).toBe('Grok: Booked.'));
    expect(JSON.parse((requests[1].body['input'].at(-1) as { output: string }).output)).toMatchObject({ ok: false, error: { code: 'invalid' } });
  });

  it('marks the control in use, one at a time, and brings it, the question and the answer into view', async () => {
    const { fixture, el, button, send, log, scrolled } = await setup(reply('tool_use', FILL), reply('end_turn', text('Done.')));
    fixture.componentRef.setInput('pace', 20);
    const marked: string[] = [];
    new MutationObserver(() => {
      const now = [...el.querySelectorAll('[data-acting]')].map((e) => (e.querySelector('label') ?? e).textContent!.trim()).join('+');
      if (now !== marked.at(-1)) marked.push(now);
    }).observe(el, { subtree: true, attributeFilter: ['data-acting'] });
    await send();
    await until(() => expect(button('Allow')).toBeTruthy());
    expect(marked).toEqual(['Guest name', 'Room', 'Arrival', 'Extras', 'Book']);
    await fixture.whenStable();
    expect(scrolled.at(-1)).toContain('Claude wants to press “Book”.');
    button('Allow')!.click();
    await until(() => expect(log().at(-1)).toBe('Claude: Done.'));
    await until(() => expect(scrolled.at(-1)).toBe('Claude: Done.'));
    expect(el.querySelector('[data-acting]')).toBeNull();
  });

  it('Enter sends; Shift+Enter and an input method do not; nothing is sent without a key', async () => {
    const { fixture, el, sent, log } = await setup(reply('end_turn', text('Hi.')));
    const enter = (init: object = {}) => el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }));
    enter();
    el.querySelector<HTMLInputElement>('input[type=password]')!.value = 'sk-test';
    enter({ shiftKey: true });
    enter({ isComposing: true });
    await fixture.whenStable();
    expect(sent.length).toBe(0);
    enter();
    await until(() => expect(log().at(-1)).toBe('Claude: Hi.'));
  });

  it('leaving the page while the model works ends the run quietly', async () => {
    const { fixture, button, send } = await setup(reply('tool_use', FILL));
    await send();
    await until(() => expect(button('Allow')).toBeTruthy());
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve, 50)); // an error after this fails the run as unhandled
    expect(TestBed.inject(FzAgent).allow).toBeUndefined();
  });
});
