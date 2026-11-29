import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { api } from '../api';
import { Button, Field, PageTitle, Section } from '../components/ui';
import { isClosed, nextStatus, statusLabels, type OrderStatus } from '../data/orderStatus';
import type { FulfilmentMethod } from '../data/delivery';
import { colors } from '../theme';

type AdminOrder = {
  id: string;
  createdAt: string;
  status: OrderStatus;
  method: FulfilmentMethod;
  customer: { name: string; email: string; phone: string };
  area: string;
  address: string;
  note: string;
  payment: string;
  items: { name: string; unit: string; price: number; quantity: number }[];
  total: number;
  deliveryFee: number;
  feedback: { rating: number; comment: string } | null;
};

const TOKEN_KEY = 'tahifresh-admin-token';

const Card = styled.div`
  background: #fff;
  border-radius: 12px;
  padding: 20px;
  display: grid;
  gap: 8px;
  margin-bottom: 16px;

  p {
    margin: 0;
  }
`;

const Head = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
`;

const Badge = styled.span<{ $status: OrderStatus }>`
  padding: 4px 12px;
  border-radius: 20px;
  font-size: 13px;
  font-weight: 700;
  background: ${(p) =>
    p.$status === 'delivered' ? '#d9f0e1' : p.$status === 'cancelled' ? '#f6dcd6' : '#fbeccc'};
  color: ${(p) => (p.$status === 'cancelled' ? '#a24b3a' : colors.green)};
`;

const Actions = styled.div`
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 6px;
`;

const Narrow = styled.form`
  max-width: 380px;
  margin: 0 auto;
  display: grid;
  gap: 14px;
`;

const ErrorText = styled.p`
  color: #a24b3a;
  font-weight: 600;
`;

export default function Admin() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [input, setInput] = useState('');
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  const logout = useCallback((reason = '') => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken('');
    setOrders(null);
    setError(reason);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await api<{ orders: AdminOrder[] }>('/api/admin/orders', {}, token);
      setOrders(data.orders);
      setError('');
    } catch (err) {
      const msg = (err as Error).message;
      msg.includes('token') ? logout(msg) : setError(msg);
    }
  }, [token, logout]);

  useEffect(() => {
    if (token) load();
  }, [token, load]);

  const changeStatus = async (o: AdminOrder, status: OrderStatus) => {
    if (status === 'cancelled' && !window.confirm(`Cancel order ${o.id}?`)) return;
    setBusy(o.id);
    setMessage('');
    try {
      const r = await api<{ emailSent: boolean }>(
        `/api/admin/orders/${o.id}/status`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        token
      );
      setMessage(
        `${o.id}: ${statusLabels[status]}. ${r.emailSent ? 'Customer emailed.' : 'The customer email could not be sent.'}`
      );
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  if (!token) {
    return (
      <Section>
        <PageTitle>
          <h1>Admin</h1>
        </PageTitle>
        <Narrow
          onSubmit={(e) => {
            e.preventDefault();
            sessionStorage.setItem(TOKEN_KEY, input.trim());
            setToken(input.trim());
            setInput('');
            setError('');
          }}
        >
          <Field>
            Admin token
            <input type="password" required value={input} onChange={(e) => setInput(e.target.value)} />
          </Field>
          {error && <ErrorText role="alert">{error}</ErrorText>}
          <Button>Sign in</Button>
        </Narrow>
      </Section>
    );
  }

  return (
    <Section>
      <PageTitle>
        <h1>Orders</h1>
        <p>Move an order forward and the customer is emailed automatically.</p>
      </PageTitle>

      <Actions style={{ marginBottom: 20 }}>
        <Button $variant="secondary" onClick={load}>
          Refresh
        </Button>
        <Button $variant="secondary" onClick={() => logout()}>
          Sign out
        </Button>
      </Actions>

      {message && <p>{message}</p>}
      {error && <ErrorText role="alert">{error}</ErrorText>}
      {orders && !orders.length && <p>No orders yet.</p>}

      {orders?.map((o) => {
        const next = nextStatus(o.method, o.status);
        return (
          <Card key={o.id}>
            <Head>
              <b>{o.id}</b>
              <Badge $status={o.status}>{statusLabels[o.status]}</Badge>
            </Head>
            <p>
              {o.customer.name} · {o.customer.email} · {o.customer.phone}
            </p>
            <p>
              {o.method === 'delivery' ? `Delivery to ${o.address}, ${o.area}` : `Pick-up at ${o.address}`}
            </p>
            <p>{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
            <p>
              <b>₦{o.total.toLocaleString()}</b> (delivery ₦{o.deliveryFee.toLocaleString()}) · {o.payment}
            </p>
            {o.note && <p>Note: {o.note}</p>}
            <small>{new Date(o.createdAt).toLocaleString()}</small>
            {o.feedback && (
              <p>
                Feedback: {'★'.repeat(o.feedback.rating)}
                {'☆'.repeat(5 - o.feedback.rating)} {o.feedback.comment}
              </p>
            )}
            {!isClosed(o.status) && (
              <Actions>
                {next && (
                  <Button disabled={busy === o.id} onClick={() => changeStatus(o, next)}>
                    Mark as {statusLabels[next].toLowerCase()}
                  </Button>
                )}
                <Button
                  $variant="secondary"
                  disabled={busy === o.id}
                  onClick={() => changeStatus(o, 'cancelled')}
                >
                  Cancel order
                </Button>
              </Actions>
            )}
          </Card>
        );
      })}
    </Section>
  );
}
