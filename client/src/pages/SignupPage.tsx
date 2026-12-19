import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { BRAND_NAME, MESSAGES, fieldErrors, signupSchema } from '@shop/shared';
import { signup } from '../api/auth';
import { ApiError } from '../api/http';
import { FormField } from '../components/FormField';
import styles from '../styles/Form.module.css';

const EMPTY = { firstName: '', lastName: '', email: '', password: '', confirmPassword: '' };

export function SignupPage() {
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const bind = (key: keyof typeof EMPTY) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })),
    error: errors[key],
  });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = signupSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await signup(parsed.data);
      navigate('/login', { replace: true, state: { notice: MESSAGES.ACCOUNT_CREATED } });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_EXISTS') setErrors({ email: err.message });
      else if (err instanceof ApiError && err.fields) setErrors(err.fields);
      else setFormError(err instanceof ApiError ? err.message : MESSAGES.GENERIC_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
      <form className={styles.card} onSubmit={onSubmit} noValidate aria-labelledby="signup-title">
        <h1 id="signup-title" className={styles.title}>
          {BRAND_NAME}
        </h1>
        <h2 className={styles.subtitle}>Create account</h2>
        {formError ? (
          <p role="alert" className={styles.formError}>
            {formError}
          </p>
        ) : null}
        <FormField label="First Name" name="firstName" autoComplete="given-name" {...bind('firstName')} />
        <FormField label="Last Name" name="lastName" autoComplete="family-name" {...bind('lastName')} />
        <FormField label="Email" name="email" type="email" autoComplete="email" {...bind('email')} />
        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          {...bind('password')}
        />
        <FormField
          label="Confirm Password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          {...bind('confirmPassword')}
        />
        <button type="submit" className={styles.submit} disabled={submitting}>
          Sign up
        </button>
        <p className={styles.alt}>
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </form>
    </main>
  );
}
