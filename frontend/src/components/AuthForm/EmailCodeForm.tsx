import { useEffect, useState, type SubmitEvent } from 'react';
import { AuthError, type AuthChallenge } from '../../api/types';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

const errorMessages = {
  invalid_code: 'Неверный код. Проверьте письмо и попробуйте ещё раз.',
  expired_code: 'Срок действия кода истёк. Запросите новый код или начните заново.',
  attempts_exhausted: 'Попытки проверки исчерпаны. Начните заново.',
  rate_limited: 'Слишком много запросов. Попробуйте позже.',
  email_taken: 'Этот email уже зарегистрирован. Вернитесь к форме входа.',
};

function messageFor(error: unknown, fallback: string) {
  if (error instanceof AuthError && error.code in errorMessages) {
    return errorMessages[error.code as keyof typeof errorMessages];
  }
  return fallback;
}

export function EmailCodeForm({ initial, onBack }: { initial: AuthChallenge; onBack(): void }) {
  const { verify, resend } = useAuth();
  const [challenge, setChallenge] = useState(initial);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [sentAgain, setSentAgain] = useState(false);
  const [pending, setPending] = useState<'verify' | 'resend' | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [now, setNow] = useState(Date.now);
  const retrySeconds = Math.max(0, Math.ceil((Date.parse(challenge.resend_at) - now) / 1000));

  useEffect(() => {
    if (retrySeconds === 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [retrySeconds, now]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || exhausted) return;
    setError('');
    if (code.length !== 6) {
      setError('Введите шестизначный код из письма.');
      return;
    }

    setPending('verify');
    try {
      await verify(challenge.challenge_id, code);
    } catch (reason) {
      setError(messageFor(reason, 'Не удалось проверить код. Попробуйте ещё раз.'));
      if (reason instanceof AuthError && reason.code === 'attempts_exhausted') {
        setExhausted(true);
      }
    } finally {
      setPending(null);
    }
  }

  async function resendCode() {
    if (pending || retrySeconds > 0 || exhausted) return;
    setPending('resend');
    setError('');
    try {
      setChallenge(await resend(challenge.challenge_id));
      setCode('');
      setNow(Date.now());
      setSentAgain(true);
    } catch (reason) {
      setError(messageFor(reason, 'Не удалось отправить письмо. Попробуйте позже.'));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="mx-auto w-full max-w-sm rounded-xl border border-border bg-background px-[22px] py-6 shadow-sm md:px-6" aria-labelledby="email-code-title">
      <h1 id="email-code-title" className="text-[32px] leading-tight font-bold tracking-tight">Проверьте почту</h1>
      <p className="mt-2 wrap-anywhere text-sm text-muted-foreground">
        Отправили шестизначный код на <strong>{challenge.email}</strong>. Код действует 5 минут.
      </p>
      {sentAgain && !error && <p className="mt-3 text-sm text-muted-foreground" role="status">Новый код отправлен.</p>}
      <form className="mt-6 grid gap-4" onSubmit={submit} noValidate>
        <div className="grid gap-2">
          <label htmlFor="email-code" className="text-sm font-semibold">Код из письма</label>
          <Input id="email-code" name="code" inputMode="numeric" autoComplete="one-time-code"
            autoFocus maxLength={6} value={code} readOnly={pending !== null} required
            aria-invalid={Boolean(error)} aria-describedby={error ? 'email-code-error' : undefined}
            onChange={(event) => {
              setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6));
              setError('');
            }} />
          {error && <p id="email-code-error" className="text-sm text-destructive wrap-anywhere" role="alert">{error}</p>}
        </div>
        <Button type="submit" disabled={pending !== null || exhausted}>
          {pending === 'verify' ? 'Проверяем…' : 'Подтвердить код'}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="link" onClick={resendCode}
          disabled={pending !== null || retrySeconds > 0 || exhausted}>
          {pending === 'resend' ? 'Отправляем…' : retrySeconds ? `Отправить снова через ${retrySeconds} с` : 'Отправить код снова'}
        </Button>
        <Button type="button" variant="link" onClick={onBack} disabled={pending !== null}>Назад</Button>
      </div>
    </section>
  );
}
