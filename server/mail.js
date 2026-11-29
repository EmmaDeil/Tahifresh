import nodemailer from 'nodemailer';

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'thahiworld@gmail.com';

// Without SMTP settings, emails are printed to the console so the flow can be tested locally
const transporter = SMTP_HOST
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: Number(SMTP_PORT) === 465,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

if (!SMTP_HOST) console.warn('SMTP_HOST not set: emails will be logged, not sent.');

const from = MAIL_FROM || SMTP_USER || 'Tahi Fresh <no-reply@tahifresh.local>';

const naira = (n) => `₦${n.toLocaleString('en-NG')}`;
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function details(o) {
  const rows = o.items
    .map(
      (i) =>
        `<tr><td style="padding:6px 0">${esc(i.name)} (${esc(i.unit)}) × ${i.quantity}</td>` +
        `<td style="padding:6px 0;text-align:right">${naira(i.price * i.quantity)}</td></tr>`
    )
    .join('');

  const where =
    o.method === 'delivery'
      ? `Delivery to ${esc(o.address)}, ${esc(o.area)}`
      : `Pick-up at ${esc(o.address)}`;

  return `
    <table style="width:100%;border-collapse:collapse;border-top:1px solid #ddd;border-bottom:1px solid #ddd">${rows}</table>
    <p style="margin:12px 0 0">Subtotal: ${naira(o.subtotal)}</p>
    <p style="margin:4px 0">${o.method === 'delivery' ? 'Delivery' : 'Pick-up'}: ${o.deliveryFee ? naira(o.deliveryFee) : 'Free'}</p>
    <p style="margin:4px 0;font-size:18px"><b>Total: ${naira(o.total)}</b></p>
    <p>${where}</p>
    <p>Payment: ${esc(o.payment)}</p>
    ${o.note ? `<p>Note: ${esc(o.note)}</p>` : ''}`;
}

const send = async (mail) => {
  const info = await transporter.sendMail(mail);
  if (!SMTP_HOST) console.log(info.message);
};

export async function sendOrderEmails(o) {
  const adminMail = {
    from,
    to: ADMIN_EMAIL,
    replyTo: o.customer.email,
    subject: `New order ${o.id} - ${naira(o.total)} (${o.method})`,
    html: `<h2>New order ${o.id}</h2>
      <p><b>${esc(o.customer.name)}</b><br>${esc(o.customer.email)}<br>${esc(o.customer.phone)}</p>
      ${details(o)}`,
  };

  const customerMail = {
    from,
    to: o.customer.email,
    subject: `Order received - ${o.id}`,
    html: `<h2>Thank you, ${esc(o.customer.name)}!</h2>
      <p>We have received your order <b>${o.id}</b>. We will email you as it is packed and on its way.</p>
      ${details(o)}
      <p>Tahi Fresh</p>`,
  };

  // Each email is independent: the order is already saved, so a failure must not lose it
  const [admin, customer] = await Promise.allSettled([send(adminMail), send(customerMail)]);
  [admin, customer].forEach((r) => r.status === 'rejected' && console.error(`Email failed for ${o.id}`, r.reason));
  return {
    adminEmailSent: admin.status === 'fulfilled',
    customerEmailSent: customer.status === 'fulfilled',
  };
}

const SITE_URL = (process.env.SITE_URL || 'http://localhost:5173').replace(/\/$/, '');

const statusCopy = (o) =>
  ({
    packed: ['Your order is packed', 'Your order has been packed and is getting ready.'],
    in_transit: ['Your order is on its way', `Your order is on its way to ${esc(o.address)}.`],
    ready_for_pickup: [
      'Your order is ready for pick-up',
      `Your order is ready. Please collect it at ${esc(o.address)}.`,
    ],
    delivered: [
      o.method === 'pickup' ? 'Order collected' : 'Order delivered',
      `Your order has been ${o.method === 'pickup' ? 'collected' : 'delivered successfully'}. Thank you for shopping with us!`,
    ],
    cancelled: [
      'Your order was cancelled',
      'Your order has been cancelled. If you did not expect this, please reply to this email.',
    ],
  })[o.status];

export async function sendStatusEmail(o) {
  const copy = statusCopy(o);
  if (!copy) return false;
  const [heading, text] = copy;

  const feedback =
    o.status === 'delivered'
      ? `<p>We would love to hear how we did:</p>
         <p><a href="${SITE_URL}/#/feedback/${o.feedbackToken}" style="background:#176a45;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">Leave feedback</a></p>`
      : '';

  try {
    await send({
      from,
      to: o.customer.email,
      subject: `${heading} - ${o.id}`,
      html: `<h2>${heading}</h2><p>Hi ${esc(o.customer.name)},</p><p>${text}</p>
        <p>Order number: <b>${o.id}</b></p>${feedback}<p>Tahi Fresh</p>`,
    });
    return true;
  } catch (err) {
    console.error(`Status email failed for ${o.id}`, err);
    return false;
  }
}

export async function sendPasswordResetEmail(user, link, minutes) {
  try {
    await send({
      from,
      to: user.email,
      subject: 'Reset your Tahi Fresh password',
      html: `<h2>Reset your password</h2><p>Hi ${esc(user.firstName)},</p>
        <p>We received a request to reset your password. This link works once and expires in ${minutes} minutes.</p>
        <p><a href="${link}" style="background:#176a45;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
        <p>If you didn't ask for this, you can ignore this email and your password will stay the same.</p>
        <p>Tahi Fresh</p>`,
    });
  } catch (err) {
    console.error('Password reset email failed', err);
  }
}

export async function sendFeedbackNotice(o, rating, comment) {
  try {
    await send({
      from,
      to: ADMIN_EMAIL,
      replyTo: o.customer.email,
      subject: `Feedback for ${o.id}: ${rating}/5`,
      html: `<h2>New feedback for order ${o.id}</h2>
        <p><b>${esc(o.customer.name)}</b> rated <b>${rating}/5</b></p>
        <p>${comment ? esc(comment) : '(no comment)'}</p>`,
    });
  } catch (err) {
    console.error(`Feedback notice failed for ${o.id}`, err);
  }
}
