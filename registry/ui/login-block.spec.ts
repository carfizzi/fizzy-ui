import { TestBed } from '@angular/core/testing';
import { FzLogin, FzLoginBlock } from './login-block';

async function setup() {
  const fixture = TestBed.createComponent(FzLoginBlock);
  document.body.appendChild(fixture.nativeElement);
  const signedIn: FzLogin[] = [];
  fixture.componentInstance.signIn.subscribe((v) => signedIn.push(v));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
  };
  const errors = () => [...el.querySelectorAll('[role=alert]')].map((e) => e.textContent!.trim());
  return { el, type, submit, errors, signedIn };
}

describe('FzLoginBlock', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('labels every field, with autocomplete for password managers', async () => {
    const { el } = await setup();
    const [email, password, remember] = [...el.querySelectorAll('input')];
    expect(el.querySelector(`label[for="${email.id}"]`)!.textContent).toBe('Email');
    expect(el.querySelector(`label[for="${password.id}"]`)!.textContent).toBe('Password');
    expect(el.querySelector(`label[for="${remember.id}"]`)!.textContent).toBe('Remember me');
    expect([email.autocomplete, password.autocomplete]).toEqual(['email', 'current-password']);
    expect(el.querySelector('h1')!.textContent).toBe('Sign in');
  });

  it('sending it empty shows both errors and signs nobody in; a valid form emits signIn', async () => {
    const { el, type, submit, errors, signedIn } = await setup();
    await submit();
    expect(errors()).toEqual(['Enter an email address like name@example.com.', 'Enter your password.']);
    expect(el.querySelector('input[type=email]')!.getAttribute('aria-invalid')).toBe('true');
    expect(signedIn).toEqual([]);

    await type('input[type=email]', 'not-an-email');
    await type('input[type=password]', 'secret');
    await submit();
    expect(errors()).toEqual(['Enter an email address like name@example.com.']);
    expect(signedIn).toEqual([]);

    await type('input[type=email]', 'ada@example.com');
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await submit();
    expect(errors()).toEqual([]);
    expect(signedIn).toEqual([{ email: 'ada@example.com', password: 'secret', remember: true }]);
  });
});
