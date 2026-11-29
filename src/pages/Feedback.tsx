import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import styled from 'styled-components';
import { api } from '../api';
import { Button, ButtonLink, Empty, Field, PageTitle, Section } from '../components/ui';

type FeedbackInfo = {
  orderId: string;
  customerName: string;
  items: string[];
  canSubmit: boolean;
  submitted: boolean;
};

const Form = styled.form`
  max-width: 480px;
  margin: 0 auto;
  display: grid;
  gap: 16px;
  background: #fff;
  border-radius: 12px;
  padding: 28px;
`;

const Stars = styled.div`
  display: flex;
  gap: 6px;

  button {
    background: none;
    border: 0;
    font-size: 36px;
    line-height: 1;
    cursor: pointer;
    color: #e0a32e;
  }
`;

const ErrorText = styled.p`
  color: #a24b3a;
  font-weight: 600;
  margin: 0;
`;

export default function Feedback() {
  const { token = '' } = useParams();
  const [info, setInfo] = useState<FeedbackInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    api<FeedbackInfo>(`/api/feedback/${encodeURIComponent(token)}`)
      .then(setInfo)
      .catch((e: Error) => setLoadError(e.message));
  }, [token]);

  if (loadError) {
    return (
      <Empty>
        <h1>Feedback unavailable</h1>
        <p>{loadError}</p>
        <ButtonLink to="/">Back to home</ButtonLink>
      </Empty>
    );
  }
  if (!info) return <Empty>Loading…</Empty>;

  if (thanks || info.submitted || !info.canSubmit) {
    return (
      <Empty>
        <span>{info.canSubmit ? '💚' : '⏳'}</span>
        <h1>
          {thanks
            ? 'Thank you for your feedback!'
            : info.submitted
              ? 'Feedback already received'
              : 'Not available yet'}
        </h1>
        <p>
          {info.canSubmit
            ? 'We really appreciate you taking the time.'
            : 'Feedback opens once your order has been delivered.'}
        </p>
        <ButtonLink to="/shop">Continue shopping</ButtonLink>
      </Empty>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setError('Please choose a rating.');
    setSending(true);
    setError('');
    try {
      await api(`/api/feedback/${encodeURIComponent(token)}`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      });
      setThanks(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Section>
      <PageTitle>
        <h1>How did we do?</h1>
        <p>
          Hi {info.customerName}, tell us about order {info.orderId}.
        </p>
      </PageTitle>
      <Form onSubmit={submit}>
        <Stars role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} star${n > 1 ? 's' : ''}`}
              onClick={() => setRating(n)}
            >
              {n <= rating ? '★' : '☆'}
            </button>
          ))}
        </Stars>
        <Field>
          Comments (optional)
          <textarea rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        {error && <ErrorText role="alert">{error}</ErrorText>}
        <Button disabled={sending}>{sending ? 'Sending…' : 'Send feedback'}</Button>
        <Link to="/">Skip</Link>
      </Form>
    </Section>
  );
}
