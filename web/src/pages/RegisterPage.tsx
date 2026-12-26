import {useState} from 'react';
import type {FormEvent} from 'react';
import {Link, Navigate, useNavigate} from 'react-router-dom';
import {authApi} from '../api/services';
import {useAuthStore} from '../auth/authStore';
import {validateRegisterForm} from '../lib/registerForm';
import {connectWebSocket} from '../realtime/websocket';

export function RegisterPage() {
  const accessToken = useAuthStore(s => s.accessToken);
  const setTokens = useAuthStore(s => s.setTokens);
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (accessToken) {
    return <Navigate to="/devices" replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateRegisterForm({
      firstName,
      lastName,
      email,
      password,
      consentAccepted,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const {data} = await authApi.register({
        email: email.trim(),
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        consentAccepted: 'true',
      });
      if (!data.success || !data.data?.accessToken || !data.data.refreshToken) {
        const message = data.message ?? 'Could not create account.';
        setError(
          message.toLowerCase().includes('already registered')
            ? `${message} Use Sign in if you already have an account.`
            : message,
        );
        return;
      }
      setTokens(
        data.data.accessToken,
        data.data.refreshToken,
        data.data.profile?.email ?? email.trim(),
        data.data.profile ?? null,
      );
      connectWebSocket();
      navigate('/devices', {replace: true});
    } catch (err: unknown) {
      const raw =
        (err as {response?: {data?: {message?: string}}})?.response?.data;
      const message =
        raw?.message ?? 'Could not create account. Check the form and try again.';
      setError(
        message.toLowerCase().includes('already registered')
          ? `${message} Use Sign in if you already have an account.`
          : message,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={e => void onSubmit(e)}>
        <div className="auth-brand">
          <img
            src={`${import.meta.env.BASE_URL}app-logo.png`}
            alt=""
            className="auth-logo"
            width={64}
            height={64}
          />
          <h1>Parent Control</h1>
          <p className="muted">Create your parent account</p>
        </div>
        {error ? <div className="error">{error}</div> : null}
        <label>
          First name
          <input
            type="text"
            autoComplete="given-name"
            placeholder="Jane"
            value={firstName}
            onChange={e => {
              setFirstName(e.target.value);
              setError(null);
            }}
            required
          />
        </label>
        <label>
          Last name
          <input
            type="text"
            autoComplete="family-name"
            placeholder="Doe"
            value={lastName}
            onChange={e => {
              setLastName(e.target.value);
              setError(null);
            }}
            required
          />
        </label>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={e => {
              setEmail(e.target.value);
              setError(null);
            }}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            value={password}
            onChange={e => {
              setPassword(e.target.value);
              setError(null);
            }}
            required
            minLength={8}
          />
        </label>
        <label className="auth-consent">
          <input
            type="checkbox"
            checked={consentAccepted}
            onChange={e => {
              setConsentAccepted(e.target.checked);
              setError(null);
            }}
          />
          <span>
            I confirm lawful parental monitoring with informed consent from my child.
          </span>
        </label>
        <button className="btn primary btn-block" type="submit" disabled={loading}>
          {loading ? 'Creating account…' : 'Sign up'}
        </button>
        <p className="muted tiny" style={{marginTop: 4, textAlign: 'center'}}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
