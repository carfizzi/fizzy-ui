import { TestBed } from '@angular/core/testing';
import { FzSettings, FzSettingsBlock } from './settings-block';
import { FzToaster } from './toast';

const ADA: FzSettings = { name: 'Ada', email: 'ada@example.com', bio: '', language: 'it', productUpdates: true, securityAlerts: false, weeklyDigest: true };

async function setup() {
  const fixture = TestBed.createComponent(FzSettingsBlock);
  fixture.componentRef.setInput('settings', ADA);
  document.body.appendChild(fixture.nativeElement);
  const saved: FzSettings[] = [];
  fixture.componentInstance.save.subscribe((v) => saved.push(v));
  const show = vi.spyOn(TestBed.inject(FzToaster), 'show').mockReturnValue(0);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const input = (label: string) => el.querySelector<HTMLInputElement>(`#${[...el.querySelectorAll('label')].find((l) => l.textContent === label)!.htmlFor}`)!;
  const click = async (text: string) => {
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === text)!.click();
    await fixture.whenStable();
  };
  return { fixture, el, input, click, saved, show };
}

describe('FzSettingsBlock', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('shows [settings]: text fields, the language and the switches; sections are named regions', async () => {
    const { el, input } = await setup();
    expect(input('Name').value).toBe('Ada');
    expect(input('Email').value).toBe('ada@example.com');
    expect(el.querySelector('fz-select')!.textContent).toContain('Italiano');
    expect([input('Product updates').checked, input('Security alerts').checked, input('Weekly digest').checked]).toEqual([true, false, true]);
    expect(input('Weekly digest').getAttribute('aria-describedby')).toBeTruthy(); // its description
    const regions = [...el.querySelectorAll('section')].map((s) => el.querySelector(`#${s.getAttribute('aria-labelledby')}`)!.textContent);
    expect(regions).toEqual(['Profile', 'Notifications']);
  });

  it('Save: an empty name is an error and nothing is saved; valid values are emitted with a toast; Reset puts [settings] back', async () => {
    const { fixture, el, input, click, saved, show } = await setup();
    input('Name').value = '';
    input('Name').dispatchEvent(new Event('input'));
    await click('Save changes');
    expect([...el.querySelectorAll('[role=alert]')].map((e) => e.textContent!.trim())).toEqual(['Enter your name.']);
    expect(saved).toEqual([]);
    expect(show).not.toHaveBeenCalled();

    input('Name').value = 'Ada Lovelace';
    input('Name').dispatchEvent(new Event('input'));
    input('Security alerts').click();
    await click('Save changes');
    expect(saved).toEqual([{ ...ADA, name: 'Ada Lovelace', securityAlerts: true }]);
    expect(show).toHaveBeenCalledWith('Settings saved');

    await click('Reset');
    await fixture.whenStable();
    expect([input('Name').value, input('Security alerts').checked]).toEqual(['Ada', false]);
  });
});
