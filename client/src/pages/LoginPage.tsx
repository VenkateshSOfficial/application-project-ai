import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { BRAND_NAME, MESSAGES, fieldErrors, loginSchema } from '@shop/shared';
import { ApiError } from '../api/http';
import { FormField } from '../components/FormField';
import { safeReturnPath } from '../routes/ProtectedRoute';
import { useAuth } from '../state/AuthContext';
import styles from '../styles/Form.module.css';

export function LoginPage() {
  const { status, login, notice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: unknown; notice?: unknown } | null;
  const from = safeReturnPath(state?.from);
  const created = typeof state?.notice === 'string' ? state.notice : undefined;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') return <Navigate to={from ?? '/'} replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await login(parsed.data);
      navigate(from ?? '/', { replace: true });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : MESSAGES.GENERIC_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
      <form className={styles.card} onSubmit={onSubmit} noValidate aria-labelledby="login-title">
        <h1 id="login-title" className={styles.title}>
          {BRAND_NAME}
        </h1>
        <h2 className={styles.subtitle}>Log in</h2>
        {notice === 'session-expired' ? (
          <p role="status" className={styles.info}>
            {MESSAGES.SESSION_EXPIRED}
          </p>
        ) : null}
        {created ? (
          <p role="status" className={styles.info}>
            {created}
          </p>
        ) : null}
        {formError ? (
          <p role="alert" className={styles.formError}>
            {formError}
          </p>
        ) : null}
        <FormField
          label="Username"
          name="username"
          type="text"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <button type="submit" className={styles.submit} disabled={submitting}>
          Log in
        </button>
        <p className={styles.alt}>
          New user? <Link to="/signup">Sign up</Link>
        </p>
      </form>
    </main>
  );
}
