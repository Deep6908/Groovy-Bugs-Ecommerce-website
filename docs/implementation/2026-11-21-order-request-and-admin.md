# Groovy Bugz order requests and staff dashboard

21 November 2026. This report follows the [original audit](../audits/2026-11-21-groovy-bugz-audit.md), [endpoint inventory](../audits/2026-11-21-endpoints.md), and [dependency appendix](../audits/2026-11-21-dependencies.md). Those documents describe the original snapshot. This workspace lacks Git metadata. The [baseline manifest](request-flow-baseline.json) records the source snapshot preserved before editing, excluding live environment files and installed dependencies.

## What changed

A storefront submission now saves a request with catalog-validated items, customer contact details, optional delivery information and an indicative price snapshot. Staff can find the saved request even if automatic WhatsApp notification fails or is unavailable. Pricing, shipping, design approval, prepayment and fulfillment are arranged with the customer outside the website. Requests do not reserve stock, decrement inventory, or feed paid sales, spending or loyalty counters.

| Audit finding | Implementation and evidence |
|---|---|
| F01, F10 and F12 · Role and identity writes | Profile routes accept display names and phone only. Privileged fields and operators are rejected. Arbitrary identity creation is retired. Shared API authentication replaces the old unauthenticated profile lookup. Direct HTTP denial and ownership checks passed. |
| F02 and F04 · Guest ownership and account provisioning | Guest identity is issued by the server. A supplied invalid session never falls back to guest access. Clerk verification precedes local provisioning, which uses the verified provider profile and unique indexes. Email conflicts do not link accounts. Concurrent provisioning and disabled users were exercised with synthetic identity data and MongoDB. |
| F03, F07 and F11 · Request integrity and pricing | Catalog snapshots are server-generated. Availability, size, fit, customization and quantity are checked. Existing catalog size prices are used where applicable. Unpriced variants fall back to a starting price with final price to be confirmed. No oversized premium is invented. Unique scoped idempotency, replay, changed-content conflict, no stock decrement and no spent-counter update were tested. |
| F05 and F26 · Staff transitions | New requests use an explicit lifecycle and conditional updates append actor/time to `statusHistory`. Obsolete payment mutation returns 410. Historical orders remain visible and read-only. Local HTTP and browser checks covered successful and failed actions. |
| F06 and F16 · Confirmation and cart | The browser shows saved only after durable acknowledgement, then verifies access by loading the stored record. Failed saves preserve input and timeout recovery uses the original key. Cart updates use server revisions and canonical responses. Later item changes are preserved. Browser tests covered lost response and concurrent cart edits in the same tab. |
| F08 · Dependencies | Compatible upgrades include Clerk backend 3.31.3, Mongoose 8.24.10 and Express 4.22.3. Unused backend payment, password and messaging packages were removed. Backend runtime audit returned zero affected package entries. The full tree still reported 17 entries (11 high, five moderate, one low), primarily tooling/build dependencies. Maintain the tooling upgrade separately. Clerk React 5 is deprecated and a supported-major migration is deferred. [Clerk advisory](https://github.com/clerk/javascript/security/advisories/GHSA-wpqf-h9rq-rg73), [Mongoose advisories](https://github.com/Automattic/mongoose/security/advisories), [Picomatch advisory](https://github.com/micromatch/picomatch/security/advisories/GHSA-c2c7-rcm5-vvqj). |
| F09, F19 and F20 · Backend baseline | Root npm workspace and lockfile own both packages. Node 22 and npm 10 are specified. Lint, build, integration tests and browser checks pass. Standalone production-mode startup and the serverless handler were exercised locally. Actual Vercel packaging and routing still require staging evidence. |
| F13, F14, F15 and F22 · Related safeguards | Removed global catalog polling, separated API read and mutation rate limits, fixed EmailJS template name, aligned catalog/cart/submission availability, removed raw active-path error logging, and added no-store API responses. Rate limits are per process. EmailJS delivery, edge rate limiting and production privacy/log retention remain unverified. |

Broader design, catalog editing, SEO, monitoring, policy pages, asset work and the customization mockup's connection to ordering remain outside this milestone. The obsolete seed files remain outside setup and were never run.

## Staff dashboard

The existing `/admin/orders` route and its Requests and Product availability views are retained. The role comes from the verified, active MongoDB account. Navigation derives visibility from that same role. The browser clears protected views when identity changes. The prior frontend admin-ID setting is unused and the local role-assignment script now requires an explicitly selected existing account and reviewed database target.

The dashboard lists new and historical records with pagination, literal reference/name/phone search, request status and notification filters. Details show validated options, quantities, customization, contact preference, normalized phone, indicative prices and shipping pending confirmation. Valid customer numbers open a WhatsApp composer. Request history and notification attempts are separate. Staff can refresh the selected request, retry eligible notification failures and review uncertain or unconfigured records. Historical payment fields are preserved in storage without reinterpretation or payment controls.

Server-side admin protection applies to the request list, reference lookup, status and retry actions, and all privileged catalog operations. The detail endpoint also allows the verified owner or a request-specific guest token. Product create/edit APIs use field allowlists and nested size validation. Availability sets the requested boolean state, so retries do not reverse it. The control cannot activate disabled or upcoming items. Product deletion now disables the record and preserves references. There is no new product editor UI. The browser verified account switching and sign-out with synthetic identities, retry and status feedback, populated filters and pagination, and a stock change taking effect in the public catalog.

## API contracts

| Endpoint | Contract |
|---|---|
| `POST /api/orders/guest-session` | Empty body. Issues a signed opaque guest-session token for use in `X-Guest-Token`. |
| `POST /api/orders` and `POST /api/orders/whatsapp` | Same request contract. `Idempotency-Key` plus verified Bearer identity or `X-Guest-Token`. Body includes `items[{productId, quantity, options:{size,fit}, customization}]`, `contact:{name,phone,preferredMethod}`, optional `delivery:{city,state,postalCode,address}` and `notes`. Limits are 30 lines, 50 units per line, 500 characters per customization and 1,000 characters for notes. New save returns 201, identical replay 200, changed payload with same key 409. Response includes saved record, guest access token where applicable and optional manual composer link. |
| `GET /api/orders/:id` | Owner, admin or guest `X-Request-Token` for that record. Order identifiers and display references alone grant no access. Guest credentials and pending recovery data are held in the browser tab's session storage. Closing the tab or clearing storage can remove that recovery path. Signed-in customers can use their request history. |
| `GET /api/orders`, `GET /api/orders/number/:reference`, `GET /api/orders/user/:userId` | Admin list and reference lookup. Customer history requires owner or admin. Admin list accepts `search`, `status`, `notification`, `page`, `limit`. `notification=attention` includes unresolved and historical records. |
| `PUT /api/orders/:id/status` | Admin only. `status`, `expectedStatus` and optional `note`. New requests progress from `submitted` to `contacted`, `declined`, or `cancelled`. `contacted` may become `confirmed`, `declined`, or `cancelled`. `confirmed` may be cancelled. Stale or invalid transition returns 409. |
| `POST /api/orders/:id/notification-retry` | Admin only, empty body. Persisted claim prevents concurrent sends. Ineligible or unconfigured retries return 409. An interrupted claim is marked uncertain without a new send. |
| `POST /api/users/clerk-sync`, `GET /api/auth/me` | Empty synchronization body. Verified primary email and subject come from Clerk. Profile and role responses contain only fields needed by the app. Legacy reset/logout, arbitrary user creation and unused address/wishlist mutations are retired. |
| `GET/PUT /api/cart/:userId` | Owner or admin. GET is read-only. PUT sends canonical item inputs and expected `revision`, then returns current saved cart data. A stale revision returns 409, requiring a reload. Old separate mutation routes return 410. |
| `PATCH /api/products/:id/stock` | Admin only. Requires `{inStock: boolean}`. `GET /api/products/admin/all` returns paginated products. Public product reads and requests apply the same availability rules. |
| `GET /api/health`, `GET /api/ready` | Liveness is separate from readiness. Missing required configuration, unavailable database or missing required indexes prevent readiness. |

## Notification operation

Inspection found only `wa.me` links in the previous code. The runtime transport is `unconfigured`; test adapters are injected only by test entrypoints. The server builds a bounded owner message from stored snapshots, quotes customer text, omits URLs it recognizes in that text, and keeps full request details in the protected dashboard. The optional manual destination is validated on the server. Selecting the link leaves the stored notification status unchanged. Customers see instructions to send in WhatsApp themselves.

`pending` awaits an attempt, and `processing` has a persisted claim. `accepted` records provider acknowledgement. `delivered` requires verified delivery evidence from a transport. `failed` may be retried only after a definite pre-acceptance failure and the stored backoff, up to three attempts. `unknown` covers timeout or interrupted execution where sending may have happened. Staff should verify the outcome with the future provider or contact the customer manually. A submission replay never sends again. Work is awaited inside the invocation. The dashboard is the recovery queue and there is no scheduled worker.

Automatic sending requires approval of a provider and a sender-to-owner arrangement. Before implementation, confirm sender registration, whether the owner destination can receive from that sender, the account's approved recipient and template options, conversation restrictions, length limits, request deduplication and verified delivery callbacks against that provider's current official documentation. Use a server-only credential, test destination and explicit policy for ambiguous sends. No provider-specific behavior or live delivery is implemented.

## Rollout prerequisites

- Install from the root with `npm ci --ignore-scripts`. The backend is part of the root lockfile. Build with `npm run build`. Use `npm start` for standalone hosting, or test the existing Vercel routing from a staging deployment.
- Frontend configuration uses `VITE_CLERK_PUBLISHABLE_KEY`, optional `VITE_API_BASE_URL` and optional `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, `VITE_EMAILJS_PUBLIC_KEY`. Server configuration uses `MONGODB_URI`, `CLERK_SECRET_KEY`, `FRONTEND_URL`, `REQUEST_TOKEN_SECRET`, optional `HOST` and `PORT`, `WHATSAPP_TRANSPORT`, optional `OWNER_WHATSAPP_NUMBER` and `STAFF_ORIGIN`. Keep backend secrets server-only. Review guest recovery implications before rotating the token secret.
- Review the target database and indexes before executing the index preparation command. `node backend/scripts/prepareRequestIndexes.js --confirmed-target` creates declared indexes without modifying existing order documents. On a copy, inspect duplicates/index conflicts first. The additive schema stores new request fields in the existing collection with `contractVersion: 2`. Its partial unique index covers `(idempotencyScope, idempotencyKey)` for version 2 only. The reference, Clerk subject/email and cart-owner uniqueness indexes must exist. Additional indexes support admin date, status, notification and customer history queries.
- Verify existing admin assignments in the intended environment. Earlier code allowed customers to alter their roles, so a previously persisted admin role needs independent review before launch. Validate the real Clerk tenant and provider profile via staging, and confirm backward compatibility with current catalog sizes and legacy records. Have staff confirm the owner destination or explicitly operate through the dashboard while sending is unconfigured. Validate build routing, health, readiness and request recovery with synthetic data before exposing the storefront.

## Verification

`npm run lint`, `npm run build`, `npm test` and `npm run test:browser` passed. The 18 backend checks used real loopback Express HTTP and disposable MongoDB, with synthetic identity/notification adapters. The Clerk SDK separately checked cryptographic verification with a locally signed test token. The four Playwright cases ran installed Chrome with the actual app and local API/database, a fake Clerk UI/session and blocked external browser traffic. These included protected dashboard access, failed notification visibility and retry, persisted status, pagination/search, API failure feedback, cart recovery, and account-change cleanup. The browser recorded no uncaught application exceptions in the tested scenarios. [Run results](checks/results.json), [backend output](checks/backend.txt), [browser output](checks/browser.txt), [backend runtime audit](checks/backend-runtime-audit.json), [full audit](checks/all-dependencies-audit.json).

The build still warns about an older Browserslist data set and bundle size. Real Clerk sign-in, hosted Vercel behavior, production database index preparation and actual WhatsApp delivery remain unverified. No deployment, production migration, real message, payment or business-data write was performed.

## Storefront and catalog handover, 22 November 2026

The storefront now presents Groovy Bugz as a made-to-order showcase. The homepage, shop, gallery, mobile navigation, FAQs, story and contact pages share the new visual style. A customer can request an existing design directly, customize an eligible design with its selected combination intact, or choose an approved base through Create your own. The homepage displays curated originals, favorites and recent arrivals when eligible records exist. Reviews require approved copy and attribution before publication. No popularity or sales figures were added.

### Changed code and findings

| Area | Files and behavior |
| --- | --- |
| Catalog | `shared/catalogTypes.js`, `backend/services/catalog.js`, `backend/services/catalogManifest.js`, `backend/models/Product.js`, `backend/routes/products.js`. Product types and design classifications are additive fields on the existing collection. Curated entries use explicit combinations with optional per-combination pricing. Shop price filters use the advertised product minimum and exclude quotation-only entries. Colour, fabric and GSM must match the same combination. |
| Requests and carts | `backend/services/requestContract.js`, `backend/routes/orders.js`, `backend/routes/cart.js`, `backend/models/Order.js`, `backend/models/Cart.js`, `src/context/CartContext.jsx`, `src/components/RequestForm.jsx`. The server selects authoritative prices, validates combinations and persists the selected material, design, options, quantity, price basis and customization. Current catalog edits do not alter saved snapshots. Historical request contracts and the prior idempotency hash are supported. Unknown shipping and the final quote remain pending. |
| Storefront | `src/App.jsx`, `src/storefront.css`, `src/components/Navbar.jsx`, `src/components/Storefront.jsx`, `src/components/ProductDetails.jsx`, `src/components/CartPage.jsx`, `src/components/OrderConfirmationPage.jsx`, `src/components/Footer.jsx`, `src/services/catalogDisplay.js`. Category URLs and sign-in, profile and history routes were kept. The existing optional EmailJS contact form moved to Contact. The request confirmation copy follows a successful lookup of the saved record. |
| Media | `backend/services/references.js`, `backend/routes/references.js`, `backend/scripts/pruneReferences.js`, `src/components/PolicyVideo.jsx`, `src/services/api.js`, `.env.example`, `backend/.env.example`. Private reference images use a separate storage backend. Public policy video is loaded directly from Mux only after interaction. |
| Admin | `src/components/AdminOrdersPage.jsx` and `backend/services/notifications.js`. Staff can see selected options, indicative range or quotation context, normalized contact links, requested edits and protected downloads. Retry feedback shows the stored notification outcome. The previous `orderHistory` mismatch remains corrected through `statusHistory` with actor/time. Guest and customer direct access fails. Admin availability sets a desired state and cannot activate upcoming, disabled or variant-dependent products with missing options. Curated configuration changes go through the reviewed import. |
| Verification and import | `backend/tests/requests.test.js`, `tests/browser/`, `backend/scripts/importCatalog.js`, `catalog/approved-products.json`, and the root npm lockfile. No one-off data rewrite is required. |

### Preparing and importing products

1. Pick the catalogue photos you want customers to see from the source folder. Approve the design names and which photos represent released originals, examples of previous work or unprinted custom bases. Confirm the badge designs and their fixed price separately. [Google Drive source folder](https://drive.google.com/drive/folders/1u2i2zPexC3bMtJUj824KC-EDBI69e0g7)
2. Confirm material, colour, size, GSM and fit combinations with the supplier. Enter one variant per actual selectable combination. For polos, confirm fabric and GSM together and supply a numeric starting price. Each released badge needs a fixed price. Omit all price fields to use the confirmed defaults for the other product types and for the 180 and 220 GSM oversized tee and cotton tote variants. Explicit `fixed`, `starting` and `range` prices take an INR `price`. Only `range` takes `priceMax`. `quote` takes neither amount. The published minimum should match the lowest advertised choice. Shipping is separate.
3. Host approved catalog photos on a persistent public image service with stable HTTPS URLs, or bundle approved files under `public/images/`. Use a short description of each image in `imageAlt` and each gallery `alt`. Keep customer reference files in the private store. Review all badge records before import, map movie/music/anime collections with `collectionTags`, and assign `featured`, `favorite`, `displayOrder` and `publishedAt` only where supported by real content. New arrivals uses a rolling 60-day publication window. Use one `tote` entry per design, with each approved quality and colour combination in `variants`. Use `Regular cotton` or `Premium cotton` in `quality` for the ₹350–400 and ₹450–500 tiers. Other categories can use `quality` alongside their applicable options. Older tote types remain readable under Tote Bags.
4. Keep working drafts under `catalog/drafts/` and put reviewed entries in `catalog/approved-products.json`. The approved manifest was initially empty. File-level images, publication selections and options were not approved during implementation, and the provided Drive link could not be inspected at file level from this workspace. Use the following structure as a disposable example only.

```json
{
  "products": [
    {
      "approval": "approved",
      "catalogKey": "sample-oversized-tee",
      "slug": "sample-oversized-tee",
      "productType": "oversized-tee",
      "designKind": "original",
      "designKey": "sample-artwork",
      "designName": "Sample artwork",
      "name": "Sample oversized tee",
      "description": "Disposable example for validating the manifest format.",
      "material": "Sample fabric",
      "priceType": "range",
      "price": 850,
      "priceMax": 900,
      "image": "https://example.invalid/images/sample-front.jpg",
      "imageAlt": "Front of the sample printed shirt",
      "gallery": [],
      "variants": [{ "key": "black-m-180", "size": "M", "color": "Black", "gsm": "180", "priceType": "range", "price": 850, "priceMax": 900 }],
      "customizable": true,
      "inStock": false,
      "isActive": false,
      "upcoming": false,
      "featured": false,
      "favorite": false,
      "collectionTags": ["music"],
      "displayOrder": 100
    }
  ]
}
```

5. Validate locally with `node backend/scripts/importCatalog.js catalog/approved-products.json`. This mode checks structure without connecting to MongoDB. Use `designKind: "custom-base"` for Create your own. This kind omits a source `designKey` and requires `customizable: true`. Use `designKind: "showcase"` and `inStock: false` to display previous work without accepting requests. For the upcoming engraved bottle use `upcoming: true` and `inStock: false`.
6. Select a disposable or staging database and create the declared indexes with `node backend/scripts/prepareRequestIndexes.js --confirmed-target`. Confirm the database name in `MONGODB_URI` before running `node backend/scripts/importCatalog.js catalog/approved-products.json --apply --confirmed-target`. Review the counts and verify the storefront. Imports upsert by `catalogKey`, preserve records missing from the manifest and refuse collisions with a different record's slug. Reimporting applies the reviewed fields again, including availability. Update the manifest before reimporting if staff changed an item's availability. Review existing slugs before assigning keys to migrated designs. Classify or disable any old badge or large-poster entries so they use the intended type-specific policy.

### Server and browser configuration

| Setting | Purpose |
| --- | --- |
| `MONGODB_URI`, `CLERK_SECRET_KEY`, `FRONTEND_URL`, `REQUEST_TOKEN_SECRET` | Server runtime, with a named database and the intended Clerk tenant. `REQUEST_TOKEN_SECRET` is independently generated, server-only, and at least 32 characters. |
| `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_API_BASE_URL` | Browser Clerk key from the same tenant and optional API origin. Local Vite proxies `/api` by default. |
| `VITE_CONTACT_EMAIL`, `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, `VITE_EMAILJS_PUBLIC_KEY` | Optional existing-contact configuration. The form relies on the configured public EmailJS service and template. |
| `WHATSAPP_TRANSPORT`, `OWNER_WHATSAPP_NUMBER`, `STAFF_ORIGIN`, `HOST`, `PORT` | Keep `WHATSAPP_TRANSPORT=unconfigured` for this release. Optional manual composer destination and staff URL. Standalone server defaults to loopback port 4000. |
| `REFERENCE_STORAGE_DIR` | Optional private absolute path on a persistent volume, outside web roots and backups exposed to customers. For local or persistent standalone hosting. |
| `REFERENCE_S3_BUCKET`, `REFERENCE_S3_REGION` | Optional production reference storage. Configure the AWS SDK credential chain with a dedicated role or server-only `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and, where applicable, `AWS_SESSION_TOKEN`. |
| `VITE_MUX_PREPAID_ID`, `VITE_MUX_BADGES_ID`, `VITE_MUX_KOLKATA_ID`, `VITE_MUX_ORDERING_ID` | Optional public Mux playback IDs, with corresponding `VITE_MUX_PREPAID_POSTER`, `VITE_MUX_BADGES_POSTER`, `VITE_MUX_KOLKATA_POSTER`, `VITE_MUX_ORDERING_POSTER` public thumbnail URLs. |

### Reference images and Mux

- Reference uploads use signed guest or verified account scope and a per-IP limit. One JPEG, PNG or WebP image is sent per upload, with a 2 MiB cap and a 16-megapixel decode cap. The server verifies bytes and re-encodes each file as JPEG without metadata. Up to three images can be attached to one request. IDs in drafts are tied to the guest session or account that uploaded them. Customers can describe the idea if media is unavailable. If a guest changes tabs or accounts and loses the upload scope, attach the files again in the active session.
- For S3, create a private bucket with Block Public Access and encryption, then allow the application principal `s3:PutObject` and `s3:GetObject` only on `request-references/*`. Set expiry for that prefix at 30 days. For versioned buckets, configure expiry for noncurrent versions as well or use a separate unversioned bucket. The app blocks retrieval after 30 days regardless of the provider's deletion queue. Schedule `node backend/scripts/pruneReferences.js --confirmed-target` for a private filesystem store to remove expired and abandoned files. Authorized staff download through the matching saved request. A downloaded copy is outside this retention mechanism. [S3 lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html) · [S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)
- For the three initial explainers, upload approved on-demand MP4 videos to Mux and publish with a public playback ID. Attach reviewed captions in the Mux asset and use a descriptive title. The app renders a thumbnail or play button and the full policy explanation, with no video preload or autoplay. Verify captions and failure fallback with the actual Mux assets before publishing. [Mux Player](https://www.mux.com/docs/guides/player-api-reference/html)
- Mux's published free plan includes up to ten stored on-demand assets and 100,000 delivery minutes per month. The free player has Mux branding. Exact behavior when a free account exhausts its delivery allowance was unverified from the public documentation and in this workspace. Check the account's usage and confirm its limit behavior with Mux before relying on video availability. Use Organization → Billing → Usage Reports to watch ingest, storage and delivery. Upgrade to Pay As You Go if the account needs more than the free limits, and configure spending alerts. Review stored minutes, delivered minutes, resolution and usage credits before upgrading. The site keeps explanations visible if video is unavailable. [Mux pricing](https://www.mux.com/pricing) · [Free plan details](https://www.mux.com/blog/free-plan) · [Usage reports](https://www.mux.com/docs/changelog/usage-reports-mux-dashboard) · [Spending alerts](https://www.mux.com/docs/pricing/spending-alerts)

### Staff operation and release verification

1. Verify the owner account in Clerk, sign in once to synchronize it, then run `node backend/scripts/makeAdmin.js --confirmed-target --clerk-id <verified-owner-id> --role admin` on the reviewed environment. Review any roles created before the access-control fixes. The storefront shows Admin requests only for a role returned by the backend.
2. Open `/admin/orders` and use the request reference or customer search. Filter Owner notification to Needs attention / uncertain for the recovery queue. Open the saved request to review options, pricing, contact and attachments. For 13 × 19-inch posters, the site requires Kolkata as the reported city and a delivery address. PIN codes are optional. Staff check the address before confirming delivery. Use the recorded transition after contacting the customer. Reconcile an uncertain notification before taking manual action. The confirmed state records request status. Final price, shipping and prepayment are confirmed directly with the customer.
3. Before release, run dependency installation and checks, prepare indexes on a reviewed copy, deploy to a staging target, and check `/api/health` and `/api/ready`. For a local preview, run `npm start` for the API and `npm run dev` for the storefront in separate terminals after configuring the test database and Clerk. Use a verified staging Clerk owner and customer. Recheck request submission, recovery, private S3 access and deletion, Kolkata-only delivery and Mux captions with disposable staging records. Confirm the approved customer-facing product set and contact path from the real URL before launch.
4. Vercel's standard function payload limit is 4.5 MB. This implementation sends one bounded image at a time and delivers Mux video directly from Mux. Verify raw-body handling and the Linux `sharp` binary on the actual function. Review hosted rate-limit behavior and forwarded client IPs before enabling public uploads. Process-local counters alone do not coordinate across function instances. Monitor upload 413/415/429 responses, failed notifications, pending requests, S3 request counts and storage, Atlas storage/index usage and function errors. More uploads, downloads, storage and cross-network transfer can increase S3 charges. Increased Atlas storage and traffic can trigger a tier change. [Vercel function limits](https://vercel.com/docs/functions/limitations) · [S3 pricing](https://aws.amazon.com/s3/pricing/)

| Verification | Evidence |
| --- | --- |
| Local HTTP and database | `npm test` passed 23 tests against loopback Express and disposable MongoDB. Verified direct role and ownership enforcement, duplicate prevention and recovery, snapshot integrity after catalog updates, valid combinations, brand rules, status actor/time, search, pagination, local file size/type/ownership/expiry and two idempotent import applications to the same database. Both Node startup entry points were exercised against disposable data. |
| Local browser | `npm run test:browser` passed six Playwright tests with Chrome, the app, real HTTP/MongoDB and a writable disposable reference directory. Covered the request/admin flow, rejected updates, lost-response recovery, account switching, populated lists, mobile keyboard navigation, original and custom choices, guest PNG upload and admin JPEG download. |
| Mocked and provider checks | Clerk sessions and WhatsApp transport were injected. Clerk SDK signature checks used locally signed tokens. Browser network failure and playback failure were simulated. Production Atlas, live Clerk authentication, AWS S3, Mux asset playback/captions, hosted limits and real WhatsApp messages were unverified. |
| Build and dependencies | `npm run lint`, `npm run build` and the empty-manifest validation passed. Vite reported older Browserslist data and a large lazy Mux chunk. `npm audit --omit=dev` reported eight advisories, six high and two moderate. The named packages were absent from the backend production dependency tree and include frontend build tooling pulled in through Tailwind. Review and update the affected dependency chain before production. |

Launch depends on approved images, verified materials and combinations, badge pricing and a polo starting price, optional Mux videos and reference storage, confirmation of provider behavior, and a staged release check. No live account, catalog, order or deployment was modified.

## Aftershow redesign

| Requirement | Existing implementation | Discovery evidence | Action |
| --- | --- | --- | --- |
| Brand, discovery and navigation | `Navbar`, `Storefront`, scoped CSS | Current routes and mobile menu exist. The earlier brand image path is missing. Originals depend on a featured flag. | Restore supplied logo, update visual tokens, and show published originals when none are featured. |
| Product browsing and customization | Catalog API, `ProductDetails`, stable `variantId` | Original is the default. Eligible customization preserves the current configurator. Some products have long lists of valid combinations. Reference uploads use existing storage. | Keep choice logic and URLs. Improve labels, local loading, upload feedback, and broken image handling. |
| Request and confirmation | `RequestForm`, `CartContext`, order routes | An idempotency key is retained across timeouts. Confirmation fetches the saved record. The price and delivery language is inconsistent between screens. | Improve review and confirmation presentation. Guard recovery and confirmation with existing record identity. |
| Badge, poster and stock rules | Catalog and request services | Backend tests cover original-only badges, city/address for large posters, unpublished stock, and coming-soon items. | Reuse validated product fields and server rules. |
| Upload availability | Reference route and storage service | Private filesystem and S3 adapters exist. Local configuration did not enable a provider. A temporary capability failure currently looks the same as an unconfigured provider. | Keep storage and authorization. Distinguish failed checks, show file progress while uploading and add retry feedback. |
| Policy videos | `PolicyVideo`, `VITE_MUX_*` bindings | Optional IDs, lazy player, textual fallback and captions are already wired. Owner playback IDs remain to be supplied. | Keep integration. Reserve player space and replace failed playback with its error and retry action. |
| Staff and authorization | Clerk, backend roles, `AdminOrdersPage` | Direct authorization and profile allowlists are covered by tests. Current status writes to `statusHistory`. Deep-linked and manually opened details have separate request lifetimes. | Preserve authorization and staff actions. Prevent stale details and give detail loads their own status. |
| Notification and confirmation | Order persistence, transport service, dashboard | Persistence precedes notification. Automatic sending is unconfigured in the runtime. The test provider can simulate failed or ambiguous delivery. | Preserve semantics. Reuse notification text and retry controls. |
| Motion and measured mobile behavior | Existing route states, Playwright fixture | Loading feedback is primarily text. No measured Aftershow baseline. | Add one shared SVG treatment tied to actual operations. Verify reduced motion and record mobile lab measurements. |
| Content gaps | Catalog and configuration | No supplied genuine reviews, policy videos, or approved catalog base for every customization path. | Use available catalog and written policy. The owner supplies missing content. |

### Implementation

- `public/images/logo.jpg` is a byte-for-byte copy of the supplied JPEG. `src/App.jsx`, `src/storefront.css`, `src/components/Navbar.jsx` and `src/components/Storefront.jsx` apply the Aftershow design to the existing routes. Home uses published originals as a fallback for the art showcase. Shop keeps Product type visible and groups secondary filters behind More filters. Gallery images preserve the original framing.
- `src/components/GrooveBug.jsx` adds progress feedback for real loading and saving states and a static checkmark for a confirmed save. It honors reduced-motion preferences and pauses animation when the document is hidden.
- `src/components/ProductDetails.jsx` and `src/services/api.js` preserve the current variant and upload contracts. Upload availability checks distinguish a disabled provider from an HTTP failure. Retrying a check preserves the customization brief. Reference transfer uses progress events when the browser provides a total and an indeterminate indicator otherwise.
- `src/components/CartPage.jsx`, `src/components/RequestForm.jsx` and `src/components/OrderConfirmationPage.jsx` clarify estimates, separate shipping, and the post-confirmation payment instructions. Confirmation verifies the saved request ID and current access scope before displaying success. The existing idempotency and recovery paths remain in use.
- `src/components/PolicyVideo.jsx` reuses the lazy Mux integration and adds a stable video area with retry feedback. Written policy stays visible if playback fails. `src/components/AdminOrdersPage.jsx` cancels stale detail requests and gives staff a separate detail loading and retry state. Both status history writes and the dashboard read use `statusHistory`.

### Verification and release limits

| Check | Evidence |
| --- | --- |
| Local HTTP and persistence | `npm test` passed 25 tests using loopback Express and disposable MongoDB, including direct guest and customer denial, profile role allowlisting, authorized staff, recorded status history, invalid transitions, duplicate prevention, stock and poster delivery policies. |
| Local Chromium browser | `npm run test:browser` passed 10 scenarios. `tests/browser/flow.spec.js` exercises the app, local HTTP/database and private filesystem reference storage. Coverage includes keyboard/mobile navigation, request persistence on notification failure, lost-response retry, account switching, staff search and pagination, upload capability retry and stale detail responses. |
| Simulated dependencies | Browser uses synthetic Clerk identities and a test WhatsApp transport. Playback errors and network failures are injected. Live Clerk, WhatsApp delivery, S3, Mux playback and captions still require provider verification. |
| Running local catalog | Read-only HTTP calls returned 85 public listings, zero standalone custom-base listings and `enabled: false` for reference upload capability. No live records were changed. |
| Build and readability | `npm run lint` and `npm run build` passed. Vite reports outdated Browserslist data and a 1.18 MB lazy Mux player chunk (337 kB gzip). Checked ink on the reading surface at 15.27:1, primary action text at 6.93:1, and dark-surface focus at 10.49:1. |

### Mobile lab measurements

Three cold runs per route in Chromium 158 at 390 × 844 CSS pixels with 4× CPU slowdown, 150 ms network latency, 1.6 Mbps download and 0.75 Mbps upload. The production build used synthetic Clerk and loopback Express with a disposable database seeded from the approved manifest. Third-party requests were excluded. The review used a fixture cart with a selected tote variant. Readiness measures when the first design card or applicable form becomes visible.

| Route | Median first contentful paint | Median largest contentful paint | Median readiness | Median layout shift |
| --- | ---: | ---: | ---: | ---: |
| Home | 2.85 s | 2.90 s | 3.79 s | 0.000 |
| Shop | 2.78 s | 7.44 s | 3.75 s | 0.000 |
| Tote product | 2.68 s | 3.91 s | 3.01 s | 0.000 |
| Review request | 2.68 s | 2.87 s | 2.89 s | 0.000 |

All four pages fit the tested width. Visual review confirmed the full tote photo and the compact Shop filters. The revised layout brought measured shifts to zero in these runs. The Shop product image still painted late on the throttled connection. Hosted performance, field Core Web Vitals and interaction latency remain unmeasured.

Reference uploads can use the existing private filesystem or S3 configuration. Until a provider is enabled, customers can describe their idea in text. The standalone customization page needs an approved custom base. Customers can still customize eligible published designs from their product pages. Add genuine reviews only after they are supplied.

For the videos, configure public playback IDs with `VITE_MUX_PREPAID_ID`, `VITE_MUX_BADGES_ID`, `VITE_MUX_KOLKATA_ID` and optionally `VITE_MUX_ORDERING_ID`. Each supports a matching optional `*_POSTER` setting. Add reviewed captions to the Mux assets and verify playback on staging. Mux lists ten stored on-demand assets and 100,000 monthly delivery minutes on its free plan. [Mux pricing](https://www.mux.com/pricing)

Automatic WhatsApp delivery depends on a configured provider. Video administration, new payment or staff status semantics and cross-instance coordination for hosted rate limits are outside this phase and would require changes beyond the existing presentation and request contracts.

## Underground Archive refinement

- The storefront, product configurator, request pages, account, authentication and staff pages share the dark palette and heading hierarchy. The homepage uses approved apparel, tote and pouch photos in a record-inspired composition. The transparent logo supplied by the owner is used in the header, authentication pages and favicon. WebP derivatives preserve the source artwork and reduce the hero transfer size. The Posters collection uses a frame icon while approved photography is pending.
- Shop cards contain the complete photo and keep the previous results visible while a filter update is in flight. Hover and keyboard focus move the image and arrow slightly. The hero and FAQ entrances run once. Reduced-motion settings stop decorative movement. The Groove Bug remains tied to loading, upload, and request states.
- The standalone customization page uses approved custom bases when available and otherwise lists eligible published designs through the existing catalog endpoint. The running catalog returned zero standalone bases and 79 eligible designs. Radios map simple size and weight groups to approved variants and the configurator keeps the combination selector when needed. The local Pink Floyd oversized sample only lists 220 GSM, so the product text and selection reflect that catalog record.
- Four catalog title families contained literal question marks in stored source strings. The manifest corrects the affected names while preserving slugs and catalog keys. The storefront also formats older stored titles during display. Existing MongoDB records and request snapshots were preserved during this refinement.
- Sign-in and sign-up reuse Clerk styling variables and retain Clerk notices. Profile and order history have dedicated panels and pagination appears only when there is more than one page. Staff presentation uses the same visual tokens and continues to use the existing role checks and request mutations. [Clerk appearance variables](https://clerk.com/docs/react/guides/customizing-clerk/appearance-prop/variables)

### Verification

| Check | Evidence |
| --- | --- |
| Running local site | Chromium screenshots at 1440 × 900 and 390 × 844 for home, Shop, product and customization. Browser widths matched both viewports. Before and after home and Shop screenshots are in `.cache/archive-*-home.png` and `.cache/archive-*-shop.png`. |
| Live Clerk form presentation | Verified both live forms at each viewport, including 44 CSS-pixel fields, on-theme labels and the Clerk footer. This check stopped at form presentation. Authentication and account switching were exercised separately with synthetic accounts. |
| Contrast | Main text 15.79:1, muted text on the raised surface 7.74:1, primary action text 5.65:1, Clerk form labels 14.69:1, configured control border 3.47:1, and focus ring on the raised surface 8.05:1. |
| Browser and persistence | 12 Playwright scenarios and 25 backend tests passed. The scenarios verified focus-driven card motion and reduced motion, fallback customization, priced variants, request recovery, and admin authorization and status behavior. Tests use disposable MongoDB, synthetic Clerk sessions and a test notification transport. |
| Build and catalog | Lint and production build passed. Read-only catalog manifest validation passed for 85 approved records. Vite continued to report outdated Browserslist data and the large lazy Mux chunk. |

The mobile lab repeated the Aftershow conditions with a production build, a disposable local catalog, synthetic Clerk and blocked third-party requests. Median of three cold runs at 390 × 844, 4× CPU slowdown, 150 ms latency, 1.6 Mbps down and 0.75 Mbps up.

| Page | First contentful paint | Largest contentful paint | First card or form visible | Layout shift |
| --- | ---: | ---: | ---: | ---: |
| Home | 3.15 s | 3.33 s | 4.29 s | 0.000 |
| Shop | 2.78 s | 2.78 s | 3.73 s | 0.000 |
| Product | 2.75 s | 3.96 s | 3.06 s | 0.000 |
| Review request | 2.72 s | 2.92 s | 2.93 s | 0.000 |

The Shop heading supplied the largest paint on the tested viewport. The first-card metric records when the catalog was visible. Product photography remains the slowest largest paint in this sample. Hosted performance and field metrics remain unmeasured.
