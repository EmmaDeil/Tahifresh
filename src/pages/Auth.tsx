import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import styled from 'styled-components';
import { api } from '../api';
import { Button, Empty, Eyebrow, Field, FormCard, displayTitle } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { deliveryAreas, deliveryFees } from '../data/delivery';
import { media } from '../theme';

// Solid backdrop so the site background photo doesn't show behind the forms
const Backdrop = styled.div`
  background: linear-gradient(120deg, #eef4dd, #f8f4e7);
  min-height: 70vh;
`;

const Page = styled.section`
  padding: 70px 20px;
  max-width: 540px;
  margin: auto;

  h1 {
    ${displayTitle}
    font-size: 52px;

    ${media.mobile} {
      font-size: 40px;
    }
  }

  > p {
    font-size: 17px;
    line-height: 1.7;
  }
`;

const Links = styled.p`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin: 0;

  a {
    color: #176a45;
    font-weight: 700;
  }
`;

const ErrorText = styled.p`
  color: #a24b3a;
  font-weight: 600;
  margin: 0;
`;

const AreaField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <Field>
    Delivery area
    <select required value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Select area</option>
      {deliveryAreas.map((a) => (
        <option key={a} value={a}>
          {a} - ₦{deliveryFees[a].toLocaleString()}
        </option>
      ))}
    </select>
  </Field>
);

function SavedAddressForm() {
  const { user, updateAddress } = useAuth();
  const [area, setArea] = useState(user?.area ?? '');
  const [address, setAddress] = useState(user?.address ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('saving');
    setError('');
    try {
      await updateAddress(area, address);
      setState('saved');
    } catch (err) {
      setError((err as Error).message);
      setState('idle');
    }
  };

  return (
    <FormCard onSubmit={submit}>
      <h2 style={{ margin: 0 }}>Delivery address</h2>
      <AreaField
        value={area}
        onChange={(v) => {
          setArea(v);
          setState('idle');
        }}
      />
      <Field>
        Street address
        <input
          required
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setState('idle');
          }}
          autoComplete="street-address"
        />
      </Field>
      {error && <ErrorText role="alert">{error}</ErrorText>}
      <Button $wide disabled={state === 'saving'}>
        {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved ✓' : 'Save address'}
      </Button>
    </FormCard>
  );
}

const Shell = ({ eyebrow, title, intro, children }: {
  eyebrow: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) => (
  <Backdrop>
    <Page>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1>{title}</h1>
      {intro && <p>{intro}</p>}
      {children}
    </Page>
  </Backdrop>
);

// ─── Account / Login ─────────────────────────────────────────────────────────

export function Account() {
  const { user, loading, login, logout } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <Empty>Loading…</Empty>;

  if (user) {
    return (
      <Shell eyebrow="Customer account" title={`Hi, ${user.firstName}`}>
        <FormCard as="div">
          <p style={{ margin: 0 }}>
            <b>
              {user.firstName} {user.lastName}
            </b>
            <br />
            {user.email}
          </p>
          <Button $wide onClick={() => nav('/shop')}>
            Continue shopping
          </Button>
          <Button $wide $variant="secondary" onClick={() => logout()}>
            Log out
          </Button>
        </FormCard>
        <div style={{ height: 20 }} />
        <SavedAddressForm />
      </Shell>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
      nav('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell eyebrow="Customer account" title="Welcome back">
      <FormCard onSubmit={submit}>
        <Field>
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        <Field>
          Password
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </Field>
        {error && <ErrorText role="alert">{error}</ErrorText>}
        <Button $wide disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
        <Links>
          <Link to="/forgot-password">Forgot password?</Link>
          <span>
            New customer? <Link to="/register">Create an account</Link>
          </span>
        </Links>
      </FormCard>
    </Shell>
  );
}

// ─── Register ────────────────────────────────────────────────────────────────

export function Register() {
  const { user, register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirm: '',
    area: '',
    address: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/account" replace />;

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await register({
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        password: form.password,
        area: form.area,
        address: form.address,
      });
      nav('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell eyebrow="Join us" title="Create your account">
      <FormCard onSubmit={submit}>
        <Field>
          First name
          <input required value={form.firstName} onChange={set('firstName')} autoComplete="given-name" />
        </Field>
        <Field>
          Last name
          <input value={form.lastName} onChange={set('lastName')} autoComplete="family-name" />
        </Field>
        <Field>
          Email
          <input type="email" required value={form.email} onChange={set('email')} autoComplete="email" />
        </Field>
        {/* <AreaField value={form.area} onChange={(v) => setForm((f) => ({ ...f, area: v }))} /> */}
        <Field>
          Street address (used for delivery)
          <input required value={form.address} onChange={set('address')} autoComplete="street-address" />
        </Field>
        <Field>
          Password (at least 8 characters)
          <input
            type="password"
            minLength={6}
            required
            value={form.password}
            onChange={set('password')}
            autoComplete="new-password"
          />
        </Field>
        <Field>
          Confirm password
          <input
            type="password"
            minLength={6}
            required
            value={form.confirm}
            onChange={set('confirm')}
            autoComplete="new-password"
          />
        </Field>
        {error && <ErrorText role="alert">{error}</ErrorText>}
        <Button $wide disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
        <Links>
          <span>
            Already have an account? <Link to="/account">Log in</Link>
          </span>
        </Links>
      </FormCard>
    </Shell>
  );
}

// ─── Forgot password ─────────────────────────────────────────────────────────

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Shell
        eyebrow="Check your email"
        title="Reset link sent"
        intro={`If an account exists for ${email}, we have emailed a link to reset your password. It expires in 1 hour.`}
      >
        <Links>
          <Link to="/account">Back to log in</Link>
        </Links>
      </Shell>
    );
  }

  return (
    <Shell
      eyebrow="Forgot password"
      title="Reset your password"
      intro="Enter your email and we will send you a link to choose a new password."
    >
      <FormCard onSubmit={submit}>
        <Field>
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        {error && <ErrorText role="alert">{error}</ErrorText>}
        <Button $wide disabled={busy}>
          {busy ? 'Sending…' : 'Send reset link'}
        </Button>
        <Links>
          <Link to="/account">Back to log in</Link>
          <Link to="/register">Create an account</Link>
        </Links>
      </FormCard>
    </Shell>
  );
}

// ─── Reset password ──────────────────────────────────────────────────────────

export function ResetPassword() {
  const { token = '' } = useParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password }) });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Shell eyebrow="All set" title="Password updated" intro="You can now log in with your new password.">
        <Button as={Link} to="/account" $wide>
          Log in
        </Button>
      </Shell>
    );
  }

  return (
    <Shell eyebrow="Reset password" title="Choose a new password">
      <FormCard onSubmit={submit}>
        <Field>
          New password (at least 8 characters)
          <input
            type="password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field>
          Confirm new password
          <input
            type="password"
            minLength={8}
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
        {error && <ErrorText role="alert">{error}</ErrorText>}
        <Button $wide disabled={busy}>
          {busy ? 'Saving…' : 'Update password'}
        </Button>
        <Links>
          <Link to="/forgot-password">Request a new link</Link>
        </Links>
      </FormCard>
    </Shell>
  );
}
