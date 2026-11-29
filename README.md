# Tahi Fresh storefront

A React + TypeScript (Vite) grocery storefront with a small Node order server that saves orders, emails the admin and customers, and lets you track each order through to delivery and customer feedback.

## Features

- Product catalogue, categories, basket and checkout.
- **Delivery or on-site pick-up.** Delivery is a fixed fee per area, free above a set order value. Pick-up is free.
- **Order emails.** The admin and the customer are both emailed when an order is placed.
- **Order tracking.** From the admin page you move an order forward and the customer is emailed at each step:
  - Delivery: order received → packed → on transit → delivered
  - Pick-up: order received → packed → ready for pick-up → delivered (collected)
  - An order can be cancelled until it is delivered.
- **Feedback.** The "delivered" email links to a feedback page (1–5 stars and a comment). The admin is emailed the feedback, and it is shown on the order in the admin page.
- **Customer accounts.** Register, log in and log out against the server. The session survives a page refresh, and checkout prefills the customer's name and email.
  - **Saved delivery address:** registration collects a delivery area and street address. Customers can change it on their account page. At checkout a logged-in customer chooses "Use my saved address" or "Deliver to a different address", and the delivery fee follows the chosen area.
  - **Forgot password:** `/#/forgot-password` emails a single-use link (valid for 1 hour) to `/#/reset-password/<token>`. The same message is shown whether or not the email has an account, and resetting a password signs the customer out everywhere.
  - Passwords are hashed with scrypt; sessions are random tokens stored hashed on the server (30 days).
  - The pages link to each other: login ⇄ create account, and login → forgot password.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/` | The storefront (React). |
| `src/data/products.ts` | Product catalogue and category images. |
| `src/data/delivery.ts` | Delivery areas, fees, free-delivery threshold and the pick-up address. |
| `src/data/orderStatus.ts` | Order statuses and the allowed flow. Shared by the server and the admin page. |
| `src/pages/Admin.tsx` | Admin order dashboard at `/#/admin`. |
| `src/pages/Feedback.tsx` | Customer feedback page at `/#/feedback/:token`. |
| `src/pages/Auth.tsx` | Login (`/#/account`), register, forgot password and reset password pages. |
| `src/context/AuthContext.tsx` | Keeps the logged-in customer and talks to `/api/auth/*`. |
| `server/` | Node order server (Express, SQLite, Nodemailer). `server/auth.js` holds the account endpoints. |

The server imports `src/data/*.ts` directly, so prices and delivery fees are defined once and always calculated on the server, never trusted from the browser.

## Run locally

Requires **Node 22.18 or newer** (the server uses the built-in SQLite module and runs the shared TypeScript files directly).

```bash
npm install
cp .env.example .env     # then edit .env (see below)
npm run server           # order server on http://localhost:4000
npm run dev              # storefront on http://localhost:5173
```

On Windows PowerShell use `Copy-Item .env.example .env`.

If `SMTP_HOST` is empty the server prints emails to its console instead of sending them, which is handy for testing.

## Configuration

Server settings live in `.env` (never commit it). See [.env.example](./.env.example).

| Variable | Description |
| --- | --- |
| `ADMIN_EMAIL` | Receives new-order and feedback emails. |
| `MAIL_FROM` | Sender shown on emails, e.g. `"Tahi Fresh <orders@yourdomain.com>"`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP account. Resend: `smtp.resend.com`, port `465`, user `resend`, password = API key. Gmail: `smtp.gmail.com`, port `465`, an app password. |
| `ADMIN_TOKEN` | Secret used to sign in to the admin page. Use a long random value. Admin access is disabled when empty. |
| `SITE_URL` | Public URL of the storefront, used for the feedback and password-reset links in emails. |
| `CLIENT_ORIGINS` | Comma-separated sites allowed to call the API (CORS). |
| `TRUST_PROXY` | Set to `1` when the server sits behind a proxy so rate limiting sees real client IPs. |
| `DB_PATH` | SQLite file location. Defaults to `server/data/orders.db`. |

The storefront reads **`VITE_API_URL`** at build time (default `http://localhost:4000`). Set it to your deployed server's URL before building for production.

## Admin page

Open `/#/admin`, enter your `ADMIN_TOKEN`, and use **Mark as …** to advance an order. The customer is emailed automatically; the page tells you if that email could not be sent. The page is not linked from the site menu.

## Changing delivery fees and the pick-up address

Edit `src/data/delivery.ts` (`deliveryFees`, `FREE_DELIVERY_ABOVE`, `PICKUP_ADDRESS`). The checkout form and the server both use it. Restart the server after changing it.

## Deployment

- **Storefront:** `npm run deploy` publishes `dist` to GitHub Pages (`base` is `/Tahifresh/` in `vite.config.ts`). Remember to build with `VITE_API_URL` set to the live server.
- **Server:** GitHub Pages cannot run it. Host `npm run server` on a Node host (Render, Railway, a VPS, ...), set the environment variables above, and add the storefront's address to `CLIENT_ORIGINS` and `SITE_URL` (for GitHub Pages, `SITE_URL=https://emmadeil.github.io/Tahifresh`).
- **Persistence:** orders are stored in a SQLite file. Hosts with an ephemeral disk lose it on redeploy, so put `DB_PATH` on a persistent volume or move to a hosted database.

## Production checklist

- Connect a payment provider (Paystack, Flutterwave, ...). Payment choice is currently only recorded on the order.
- Link orders to customer accounts (a "my orders" page) and add email verification.
- Replace placeholder legal, business and contact text.
- Move product data to a database/API and add inventory management.
- Add rate limiting and monitoring appropriate to your host.
