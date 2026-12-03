import { useState, type SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthError, type AuthChallenge, type AuthField, type RegistrationRole } from '../../api/types';
import { useAuth } from '../../hooks/useAuth';
import { authLink, paths } from '../../routes';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { RadioGroup, RadioGroupItem } from '../ui/RadioGroup';
import { EmailCodeForm } from './EmailCodeForm';

type FieldErrors = Partial<Record<AuthField, string>>;

const validationMessages: Record<AuthField, string> = {
  name: 'Укажите имя, чтобы мы знали, как к вам обращаться.',
  email: 'Проверьте адрес. Например, name@example.com.',
  password: 'Пароль должен быть от 8 до 128 символов.',
  role: 'Выберите роль.',
};

const roles: { value: RegistrationRole; title: string; description: string }[] = [
  { value: 'renter', title: 'Арендатор', description: 'Арендую оборудование' },
  { value: 'owner', title: 'Владелец', description: 'Сдаю оборудование' },
];

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { login, register } = useAuth();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<AuthChallenge | null>(null);
  const [role, setRole] = useState<RegistrationRole>('renter');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';
  const next = params.get('next');
  const loginUrl = authLink(paths.login, next);
  const title = registering ? 'Регистрация' : 'Вход';
  const loginHint = next?.startsWith('/equipment/') || next?.startsWith('/bookings/')
    ? 'Войдите, чтобы продолжить бронирование.'
    : 'Войдите в аккаунт AERO.';

  function clearError(field: AuthField) {
    setErrors((current) => current[field] ? { ...current, [field]: undefined } : current);
    setFormError('');
  }

  function reportFields(fields: FieldErrors, form: HTMLFormElement) {
    setErrors(fields);
    const firstField = Object.keys(fields)[0];
    if (firstField === 'role') {
      form.querySelector<HTMLElement>('[role="radio"]')?.focus();
    } else if (firstField) {
      const input = form.elements.namedItem(firstField);
      if (input instanceof HTMLInputElement) input.focus();
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const normalizedName = name.trim();
    const normalizedEmail = email.trim();
    const passwordLength = [...password].length;
    const fields: FieldErrors = {};
    setFormError('');
    if (registering && (!normalizedName || [...normalizedName].length > 255)) {
      fields.name = normalizedName ? 'Имя слишком длинное. Введите до 255 символов.' : validationMessages.name;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      fields.email = validationMessages.email;
    }
    if (registering && (passwordLength < 8 || passwordLength > 128)) {
      fields.password = validationMessages.password;
    } else if (!password) {
      fields.password = 'Введите пароль.';
    }
    reportFields(fields, form);
    if (Object.keys(fields).length > 0) return;

    setBusy(true);
    try {
      const credentials = { email: normalizedEmail, password };
      const nextChallenge = registering
        ? await register({ ...credentials, name: normalizedName, role })
        : await login(credentials);
      setPassword('');
      setChallenge(nextChallenge);
    } catch (error) {
      const code = error instanceof AuthError ? error.code : 'unavailable';
      switch (code) {
        case 'invalid_credentials': {
          setPassword('');
          setFormError('Неверный email или пароль.');
          const passwordInput = form.elements.namedItem('password');
          if (passwordInput instanceof HTMLInputElement) passwordInput.focus();
          break;
        }
        case 'email_taken':
          reportFields({ email: 'Пользователь с таким email уже существует.' }, form);
          break;
        case 'validation': {
          const rejectedFields: FieldErrors = {};
          if (error instanceof AuthError) {
            for (const field of error.fields) {
              rejectedFields[field] = registering || field !== 'password'
                ? validationMessages[field]
                : 'Проверьте пароль.';
            }
          }
          if (Object.keys(rejectedFields).length > 0) {
            reportFields(rejectedFields, form);
          } else {
            setFormError('Проверьте данные формы и попробуйте ещё раз.');
          }
          break;
        }
        case 'rate_limited':
          setFormError('Слишком много запросов на отправку кода. Попробуйте позже.');
          break;
        default:
          setFormError('Сервис авторизации недоступен. Попробуйте ещё раз позже.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (challenge) {
    return <EmailCodeForm initial={challenge} onBack={() => setChallenge(null)} />;
  }

  return (
    <section className="mx-auto w-full max-w-sm rounded-xl border border-border bg-background px-[22px] py-6 shadow-sm md:px-6" aria-labelledby="auth-title">
      <div className="mb-7 grid gap-2">
        <h1 id="auth-title" className="text-[32px] leading-tight font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{registering ? 'Выберите роль и создайте аккаунт.' : loginHint}</p>
      </div>
      <form className="grid gap-5" onSubmit={handleSubmit} aria-describedby={formError ? 'auth-form-error' : undefined} noValidate>
        {formError && <p id="auth-form-error" className="text-[13px] leading-[18px] wrap-anywhere text-destructive rounded-control border border-rose-200 bg-rose-50 px-3 py-2.5" role="alert">{formError}</p>}
        {registering && (
          <div className="grid min-w-0 gap-2">
            <label className="text-sm font-semibold" htmlFor="auth-name">Имя</label>
            <Input
              id="auth-name" name="name" autoComplete="name" placeholder="Как к вам обращаться"
              value={name} onChange={(event) => { setName(event.target.value); clearError('name'); }}
              readOnly={busy} required aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'auth-name-error' : undefined}
            />
            {errors.name && <p id="auth-name-error" className="text-[13px] leading-[18px] wrap-anywhere text-destructive" role="alert">{errors.name}</p>}
          </div>
        )}
        <div className="grid min-w-0 gap-2">
          <label className="text-sm font-semibold" htmlFor="auth-email">Email</label>
          <Input
            id="auth-email" name="email" type="email" autoComplete="email" placeholder="name@example.com"
            spellCheck={false} autoCapitalize="none"
            value={email} onChange={(event) => { setEmail(event.target.value); clearError('email'); }}
            readOnly={busy} required aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'auth-email-error' : undefined}
          />
          {errors.email && <p id="auth-email-error" className="text-[13px] leading-[18px] wrap-anywhere text-destructive" role="alert">{errors.email}</p>}
        </div>
        <div className="grid min-w-0 gap-2">
          <label className="text-sm font-semibold" htmlFor="auth-password">Пароль</label>
          <Input
            id="auth-password" name="password" type="password"
            autoComplete={registering ? 'new-password' : 'current-password'}
            placeholder={registering ? 'Придумайте пароль' : 'Введите пароль'}
            value={password} onChange={(event) => { setPassword(event.target.value); clearError('password'); }}
            readOnly={busy} required aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'auth-password-error' : registering ? 'auth-password-hint' : undefined}
          />
          {errors.password ? (
            <p id="auth-password-error" className="text-[13px] leading-[18px] wrap-anywhere text-destructive" role="alert">{errors.password}</p>
          ) : registering && <p id="auth-password-hint" className="text-[13px] leading-[18px] font-normal wrap-anywhere text-muted-foreground">Минимум 8 символов</p>}
        </div>
        {registering && (
          <div className="grid min-w-0 gap-2">
            <span id="auth-role-label" className="text-sm font-semibold">Роль в AERO</span>
            <RadioGroup
              value={role} name="role" required disabled={busy}
              aria-labelledby="auth-role-label" aria-invalid={Boolean(errors.role)}
              aria-describedby={errors.role ? 'auth-role-error' : undefined}
              onValueChange={(value) => {
                if (value === 'renter' || value === 'owner') {
                  setRole(value);
                  clearError('role');
                }
              }}
            >
              {roles.map((option) => (
                <div className="grid grid-cols-[auto_1fr] items-center rounded-control border border-border data-[selected=true]:border-primary data-[selected=true]:bg-gray-100" data-selected={role === option.value} key={option.value}>
                  <RadioGroupItem
                    className="ml-3"
                    value={option.value} id={`auth-role-${option.value}`}
                    aria-labelledby={`auth-role-${option.value}-title`}
                    aria-describedby={`auth-role-${option.value}-description`}
                  />
                  <label className="grid cursor-pointer gap-1 px-3 py-2.5 text-sm font-semibold" htmlFor={`auth-role-${option.value}`}>
                    <span id={`auth-role-${option.value}-title`}>{option.title}</span>
                    <span id={`auth-role-${option.value}-description`} className="text-[13px] leading-[18px] font-normal wrap-anywhere text-muted-foreground">{option.description}</span>
                  </label>
                </div>
              ))}
            </RadioGroup>
            {errors.role && <p id="auth-role-error" className="text-[13px] leading-[18px] wrap-anywhere text-destructive" role="alert">{errors.role}</p>}
          </div>
        )}
        <Button type="submit" className="mt-1 w-full" disabled={busy} aria-busy={busy}>
          {registering ? (busy ? 'Создаём аккаунт…' : 'Создать аккаунт') : (busy ? 'Входим…' : 'Войти')}
        </Button>
      </form>
      <p className="mt-5 text-sm text-muted-foreground [&_a]:font-semibold">
        {registering ? (
          <>Уже есть аккаунт? <Link to={loginUrl}>Войти</Link></>
        ) : (
          <>Нет аккаунта? <Link to={authLink(paths.register, next)}>Зарегистрироваться</Link></>
        )}
      </p>
    </section>
  );
}
