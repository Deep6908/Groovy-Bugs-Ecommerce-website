# Groovy Bugz

[Groovy Bugz](https://groovy-bugs.vercel.app/) is the official storefront for our startup. We make music-inspired apparel, totes, posters, badges and accessories to order. Customers can browse our original designs or request customization for eligible products.

Development and contributions are limited to the Groovy Bugz team and collaborators we authorize. See the [team development guide](CONTRIBUTING.md) for our workflow.

## How the storefront works

- Customers can submit standard and custom requests as guests or sign in at checkout. Signing in merges compatible guest selections into the account cart. Staff confirm the design, final price, shipping and prepayment directly with the customer.
- Signed-in customers can review saved requests and their history in **My requests** and start a WhatsApp enquiry with the relevant request reference.
- Customers can add a guest request to **My requests** using their private claim code and a Clerk-verified phone matching checkout. Staff can issue a one-time 24-hour code for a guest request with a valid recorded phone after checking the original customer conversation.
- Staff review requests and update their status from the protected admin dashboard. Resend and WhatsApp alerts can be configured separately from the request-saving flow.

## Stack

React 18, Vite, React Router and Tailwind CSS power the storefront. The API uses Node.js, Express and MongoDB with Mongoose. Clerk handles sign-in, and Vercel hosts the storefront and API.

## Local development

Use Node.js 22.12 or later in the Node 22 series, npm 10, a local or team-approved test MongoDB database, and the team's development Clerk instance.

1. Run `npm ci` from the repository root. The root workspace installs the frontend and backend dependencies.
2. Copy [`.env.example`](.env.example) to `.env` and set `VITE_CLERK_PUBLISHABLE_KEY` to the development publishable key. Leave `VITE_API_BASE_URL` empty to use the local Vite API proxy.
3. Copy [`backend/.env.example`](backend/.env.example) to `backend/.env`. Set `MONGODB_URI`, the matching `CLERK_SECRET_KEY`, `FRONTEND_URL=http://localhost:5173` and a random `REQUEST_TOKEN_SECRET` of at least 32 characters. Keep server credentials out of browser configuration and Git.
4. In two terminals at the repository root, run `npm run dev --workspace backend` and `npm run dev`. The API runs on port 4000 and the storefront on port 5173 by default.

See the [order request and dashboard implementation guide](docs/implementation/2026-11-21-order-request-and-admin.md) for test database indexes, catalog setup and rollout details.

## Checks and deployment

```sh
npm run lint
npm test
npm run test:browser
npm run build
```

Review changes on a Vercel Preview before merging to `main` for Production. Keep Preview and Production environment variables scoped separately. After deployment, check the catalog and `/api/ready`, then verify sign-in and the request flow in the intended environment.

The Clerk Core 3 release uses the existing `VITE_CLERK_PUBLISHABLE_KEY` at build time and `CLERK_SECRET_KEY` at API runtime. Confirm that both Production values belong to the same Clerk production instance and that Production `FRONTEND_URL` includes the exact storefront origin `https://www.groovybugz.in` without a trailing slash. The API uses that allowlist for CORS and Clerk JWT authorized parties. Keep development and preview credentials and origins scoped to their own environments.

If `VITE_API_BASE_URL` points to a separate API origin, verify that its host forwards `OPTIONS` to the API and that a preflight with the Production storefront origin allows the `Authorization` header. Also check a signed-in request to `/api/auth/me` on the deployed storefront to validate the production key pair and token origin.

Deploy the storefront and API together from the updated workspace lockfile on Node 22. After the production deploy, open `/sign-up` in a fresh browser and compare `window.Clerk.version` with the production minimum in Clerk Dashboard → Protect → Protections. Clerk's default minimum is `6.42.3`. With the existing protection enabled, exercise a sign-up and email verification with a controlled inbox, then confirm sign-in, reload, session refresh, sign-out and account synchronization. Check that a guest cart survives sign-in and merges, and that authenticated API calls succeed only for the permitted account or staff role. [Clerk minimum-version protection](https://clerk.com/docs/guides/protect/protections/require-minimum-clerkjs-version)

Before deploying the checkout lifecycle changes, run `npm run prepare:indexes --workspace backend -- --confirmed-target` against the intended MongoDB database. This adds the TTL index for shared request rate limits. Existing requests and references require no backfill. Keep `REQUEST_TOKEN_SECRET` stable across releases so guest submissions can recover using their original scope.

Enable phone verification in the Clerk instance while keeping the existing email registration flow. Customers can add and verify their checkout number in Clerk's profile settings before claiming a past request. [Clerk phone verification setup](https://clerk.com/docs/guides/development/custom-flows/account-updates/add-phone)

## Staff communication

**Email.** Set `RESEND_API_KEY`, `OWNER_EMAIL_FROM`, `OWNER_EMAIL_TO` and `STAFF_ORIGIN` to enable staff email alerts. Set `STAFF_ORIGIN` to the HTTPS storefront origin without a path or trailing slash. The Contact form also uses `RESEND_API_KEY` and `OWNER_EMAIL_FROM`. For production, use a verified sender domain. [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction)

**WhatsApp.** Set `OWNER_WHATSAPP_NUMBER` in international format to enable the manual share and enquiry links. For optional automatic staff alerts, configure the `WHATSAPP_*` values in [`backend/.env.example`](backend/.env.example), set `WHATSAPP_TRANSPORT=meta`, and use an approved template with one request-reference variable. [Meta WhatsApp Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
