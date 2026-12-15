# Groovy Bugs order requests

The storefront saves order requests for staff review. Pricing, shipping and prepayment are arranged directly with the customer. The setup and rollout instructions for the current API are in the [order request and dashboard implementation report](docs/implementation/2026-11-21-order-request-and-admin.md). The original project overview below is historical.

Groovy Bugs is an open-source, full-stack e-commerce web application for selling custom accessories like posters, tees, tote bags, and more. 

Built with the MERN stack (React, Node.js, Express, MongoDB) enhanced by Vite, TailwindCSS, and Clerk for authentication.

## 🚀 Features

- **Full Catalog & Cart:** Browsing products by category, detailed product pages, responsive shopping cart
- **Authentication:** Secure user authentication via Clerk
- **Admin Roles:** Role-based access control protecting products, orders, and user management routes
- **Checkout:** Order creation with dynamic pricing (e.g., Tees vs Oversized Tees)
- **Security:** Modern robust backend with JWT auth and Mongoose schemas

## 📚 Tech Stack

### Frontend
- React 18
- Vite
- TailwindCSS
- React Router DOM
- Clerk Authentication
- Axios

### Backend
- Node.js
- Express.js
- MongoDB / Mongoose
- JSON Web Tokens (JWT)

## 🛠️ Local Development Setup

### Prerequisites
- Node.js (v18+)
- MongoDB running locally or a MongoDB Atlas URI
- A free [Clerk account](https://clerk.com/) for authentication

### 1. Clone & Install Dependencies

```bash
# Install frontend dependencies
npm install

# Install backend dependencies
cd backend
npm install
```

### 2. Configure Environment Variables

Create `.env` files in both the root and `backend` directories using the provided examples.

**Frontend (`/.env`)**
```env
# Create .env based on .env.example
VITE_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
VITE_API_BASE_URL=http://localhost:4000
```

**Backend (`/backend/.env`)**
```env
# Create backend/.env based on backend/.env.example
PORT=4000
MONGODB_URI=mongodb://localhost:27017/groovy-bugs
FRONTEND_URL=http://localhost:5173
JWT_SECRET=your_secure_random_string
```

### 3. Start Development Servers

You will need two terminal windows to run both servers.

**Terminal 1 (Backend)**
```bash
cd backend
npm run dev
# The backend will start on http://localhost:4000
```

**Terminal 2 (Frontend)**
```bash
npm run dev
# The frontend will start on http://localhost:5173
```

### Email alerts for staff

Newly saved requests can trigger a staff email through Resend. The email contains the request reference and a link to the protected admin dashboard. For a local inbox test, create a sending API key, use `onboarding@resend.dev` as the sender, and use the email address on your Resend account as the recipient. For ongoing use, verify a domain you own and choose a sender address on that domain. [Resend test sender](https://resend.com/changelog/v0-integration) · [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction)

Set `RESEND_API_KEY`, `OWNER_EMAIL_FROM`, `OWNER_EMAIL_TO`, and `STAFF_ORIGIN` in [the backend environment](backend/.env.example). `STAFF_ORIGIN` is the HTTPS address of the storefront for those requests, with no path or trailing slash. Restart the backend to load the values.

The Contact form shares `RESEND_API_KEY` and `OWNER_EMAIL_FROM`. It sends questions, feedback and reviews to `groovy.bugz1@gmail.com`, with the customer’s email as Reply-To. Resend’s test sender works only for the mailbox associated with the Resend account. Use a verified sender domain for production.

Submit a synthetic request and check both the inbox and **Admin requests**. **Accepted by provider** means Resend accepted the email. Inbox delivery is verified separately. The app makes one email attempt per newly saved request. Earlier requests and repeat submissions of the same request trigger zero sends. Requests remain available in the dashboard if an email fails or its outcome is uncertain.

### Automatic WhatsApp alerts for staff

In WhatsApp Manager, create a text template named `groovybugz_new_request` in English (US). Use one positional body variable for the request reference. Example body wording is “New Groovy Bugz order request {{1}} is ready for review in Admin requests.” If you add a button, use a fixed URL to your protected `/admin/orders` page. Wait for Meta to approve the template. [Meta Cloud API setup](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)

In `backend/.env` locally or server environment variables on Vercel, set `WHATSAPP_TRANSPORT=meta` and the five `WHATSAPP_*` provider values in [backend/.env.example](backend/.env.example). Use the sending number’s Phone Number ID, the Graph API version shown in the Meta setup, and an access token with WhatsApp messaging permission. Set `OWNER_WHATSAPP_NUMBER` to the staff recipient with country code. If using Meta’s test number, add that staff number as a test recipient. Restart the backend or redeploy the configured environment.

Submit one synthetic request in development and verify that it appears in Admin requests and that the staff phone receives the alert. Meta acceptance appears as **Accepted by provider**. Saved requests remain in the dashboard if sending fails. Staff can send individual alerts for earlier unconfigured requests from their details.

## 🤝 Contributing
We welcome contributions! Please review our [CONTRIBUTING.md](./CONTRIBUTING.md) guide before submitting pull requests.

## 📝 License
MIT License
