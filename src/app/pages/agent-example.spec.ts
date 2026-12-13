import { TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { FzAgent } from '../../../registry/ui/agent';
import { AgentExample } from './agent-example';

// The real SDK and bridge; only Anthropic's answers are scripted.
type Block = { type: string; [key: string]: unknown };
const reply = (stop_reason: string, ...content: Block[]) => ({ id: 'msg', type: 'message', role: 'assistant', model: 'm', stop_reason, content, usage: {} });
const tool = (name: string, input: object = {}) => ({ type: 'tool_use', id: `call-${name}`, name, input });
const text = (text: string) => ({ type: 'text', text });

async function setup(...replies: object[]) {
  const sent: { messages: { role: string; content: string | Block[] }[] }[] = [];
  vi.stubGlobal('fetch', (_: unknown, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string));
    const { status = 200, ...body } = replies[sent.length - 1] as { status?: number };
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } }));
  });
  const fixture = TestBed.createComponent(AgentExample);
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
  return { fixture, el, button, send, sent, log, results };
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

describe('AgentExample', () => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  beforeAll(() => ['showPopover', 'hidePopover', 'togglePopover'].forEach((m) => (proto[m] ??= () => {})));
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('Claude reads the form, fills it, and books once the person allows it', async () => {
    const { el, button, send, sent, log, results } = await setup(reply('tool_use', tool('snapshot')), reply('tool_use', FILL), reply('end_turn', text('Booked.')));
    await send();
    await vi.waitFor(() => expect(button('Allow')).toBeTruthy());
    expect(results(1)[0].nodes.map((n: { label: string }) => n.label)).toEqual(['Guest name', 'Room', 'Arrival', 'Extras', 'Book']); // not the key
    expect(JSON.stringify(sent)).not.toContain('sk-test');
    expect((await axe.run(el, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).violations).toEqual([]);

    button('Allow')!.click();
    await vi.waitFor(() => expect(log().at(-1)).toBe('Claude: Booked.'));
    expect(results(2)[0]).toMatchObject({ isError: false, ok: true, done: 5 });
    expect(el.textContent).toContain('Booked: Ada Lovelace, double room, Fri May 03 2030.');
  });

  it('a denied step goes back to Claude as an error; the next message keeps the conversation', async () => {
    const { el, button, send, sent, log, results } = await setup(reply('tool_use', FILL), reply('end_turn', text('Not booked.')), reply('end_turn', text('Anything else?')));
    await send();
    await vi.waitFor(() => expect(button('Deny')).toBeTruthy());
    button('Deny')!.click();
    await vi.waitFor(() => expect(log().at(-1)).toBe('Claude: Not booked.'));
    expect(results(1)[0]).toMatchObject({ isError: true, ok: false, done: 4, error: { code: 'denied' } });
    expect(el.textContent).not.toContain('Booked:');

    el.querySelector<HTMLInputElement>('form input:not([type=password])')!.value = 'Thanks';
    await send();
    await vi.waitFor(() => expect(log().at(-1)).toBe('Claude: Anything else?'));
    expect(sent[2].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
  });

  it('Stop ends a run that waits for the person, and the unfinished turn is not sent again', async () => {
    const { button, send, sent, log } = await setup(reply('tool_use', FILL), reply('end_turn', text('Hello.')));
    await send();
    await vi.waitFor(() => expect(button('Stop') && button('Allow')).toBeTruthy());
    button('Stop')!.click();
    await vi.waitFor(() => expect(log().at(-1)).toBe('Note: Stopped.'));
    expect(button('Allow')).toBeUndefined();
    await vi.waitFor(() => expect(button('Stop')).toBeUndefined());
    await send();
    await vi.waitFor(() => expect(log().at(-1)).toBe('Claude: Hello.'));
    expect(sent[1].messages.length).toBe(1);
  });

  it('says what went wrong, and lets go of the bridge when it leaves', async () => {
    const { fixture, send, log } = await setup({ status: 401, type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, reply('refusal'));
    await send();
    await vi.waitFor(() => expect(log().at(-1)).toBe('Note: The API key is not valid.'));
    await send();
    await vi.waitFor(() => expect(log().at(-1)).toContain('Claude declined'));
    fixture.destroy();
    expect(TestBed.inject(FzAgent).allow).toBeUndefined();
  });
});
