# Munasaba

Munasaba is an event planning marketplace that brings customers, equipment suppliers, and service providers together in one place. It helps people organize weddings, conferences, parties, and other occasions by finding venues, booking services and catering, and purchasing or renting event equipment.

Customers can explore and compare options, check availability, and manage their orders and bookings. Suppliers and providers can manage their listings, inventory, and incoming requests. The project aims to make planning an event simpler, clearer, and more organized from discovery through delivery and return.

## Features

### Public pages
- Home page with categories, items for sale and for rent, most requested items, venues, services and catering, and ready-made packages
- About, Contact, and Packages pages, plus a 404 page
- English and Arabic, with a full right-to-left layout for Arabic
- Currency switching

### Accounts and authentication
- Email and password login, and sign-in with Google (Firebase Authentication)
- Step-by-step registration wizard (role, name, phone, email, password, reCAPTCHA) with validation on every step
- Email verification with a 6-digit one-time code (EmailJS)
- Optional face login (camera, with a blink check) and fingerprint or Windows Hello login (WebAuthn) on the same device
- Forgot password, login attempt limits, and automatic logout after 30 minutes of inactivity
- Profile, addresses, notifications, contracts, reviews, and account status pages

### Customer journey
- Marketplace with advanced search and product details
- Shop with cart and checkout
- Equipment rentals with availability calendar and rental checkout
- Services, venues, and catering bookings
- Event planning: create events, add requirements, and track them
- Order and delivery tracking

### Suppliers
- Seller area (`/seller`) for equipment owners: dashboard, listings, inventory, orders, and financial reports
- Service providers: manage services and incoming bookings
- Supplier accounts are reviewed by an admin before they can use the dashboard

### Administration
- Admin area (`/admin`): dashboard, users, companies, products, services and service providers, categories, transactions, bookings, contact inbox, and reports and analytics

### AI tools
- Shopping and user assistant
- Equipment AI, event designer, room scanner, and quote analyzer with RFQ comparison
- Admin assistant and admin intelligence

## Tech stack

| Area | Technology |
| --- | --- |
| Framework | Angular 22 (NgModules with lazy-loaded feature modules) |
| Language | TypeScript 6 |
| Reactive programming | RxJS 7.8 |
| Authentication | Firebase 13 |
| Email codes | EmailJS |
| Face recognition | @vladmandic/face-api |
| Mock backend | MockAPI (one project per team member) |
| AI | Ollama (local) and NVIDIA API through the dev-server proxy |
| Other libraries | jsPDF, qrcode, @imgly/background-removal, onnxruntime-web |
| Testing | Vitest with jsdom |
| Formatting | Prettier |

## Project structure

```text
src/app/
  core/          Shared services: api/, auth/ (auth service, guards, OTP), models/
  features/      One folder per feature, each with pages/, components/, data-access/
    account/  admin/  ai/  catering/  events/  marketplace/  public/
    rentals/  seller/  services/  shop/  venues/
  layouts/       App shells: public-layout/, seller-layout/, admin-layout/
  shared/        Reusable components/, pipes/, validators/
src/environments/  environment.ts and environment.development.ts
```

## Getting started

Prerequisites: Node.js and npm.

```bash
npm install
npm start          # same as ng serve, opens on http://localhost:4200
npm run build      # production build in dist/
npm test           # unit tests
npm run test:cycle # main customer-cycle test suite, single run
```

## Configuration

App settings live in `src/environments/environment.ts` (production) and `src/environments/environment.development.ts` (development):

- `firebase`: the web app config from Firebase console > Project settings > General > Your apps
- `emailjs`: service ID, template ID, and public key from the EmailJS dashboard
- `api`: MockAPI base URLs for each feature area
- `equipmentAi` and the NVIDIA model settings for the AI tools

The NVIDIA API key is not stored in the code. Put it in a local `.env` file in the project root; `proxy.conf.js` reads it during `ng serve`, so the key never reaches the browser. `.env` is git-ignored, so never commit real keys.

## User roles

| Role | What they can do |
| --- | --- |
| Customer | Browse, buy, rent, book services and venues, plan events, track orders |
| Equipment owner | Sell and rent out equipment from the seller area |
| Service provider | Offer services such as catering or photography and manage bookings |
| Admin | Approve suppliers, moderate content, and monitor transactions, bookings, and reports |

## Team

| # | Member | Area |
| --- | --- | --- |
| 1 | Fatima Tawalbeh | Accounts and authentication, public pages |
| 2 | Amal Obaidat | Marketplace and seller area |
| 3 | Anas Ghawanmeh | Shop, cart, and checkout |
| 4 | Saja Diabat | Rentals |
| 5 | Deyaa Alwardat | Services and bookings |
| 6 | Ahmad Ali | Event planning and AI tools |
| 7 | Omar Alsmadi | Admin dashboard and platform reports |

## License

This project was built as a team university project. All rights reserved by the team members.
