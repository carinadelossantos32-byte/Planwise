# PlanWise Malolos

### Geo-Enabled Responsible Parenthood and Family Planning Management System with Barangay-Level Mapping

PlanWise Malolos is a web-based management system designed to support Responsible Parenthood and Family Planning (RPFP) operations in the City of Malolos, Bulacan. It provides a centralized platform for managing client records, monitoring contraceptive inventory, visualizing geographic data through Google Maps, and generating reports.

The system aims to improve data organization, monitoring, and reporting by transitioning from manual recordkeeping methods, such as paper forms, logbooks, and physical spot maps, to a digital management platform.

## Project Overview

PlanWise is developed to assist authorized personnel in managing family planning information and related operational activities. Through its integrated modules, the system helps organize client records, monitor contraceptive supplies, visualize client distribution across barangays, and generate reports for monitoring and decision-making.

## Features and Modules

### 1. Login and Authentication
- Provides a login interface for authorized users via Firebase Authentication.
- Enforces Role-Based Access Control (RBAC) through Firestore (`users/{email}`), separating **CPD (`cpd`)** and **City Health Office / RHU (`health`)** permissions.

### 2. Dashboard
- Displays key statistics related to family planning operations.
- Presents summaries of client records, family planning methods, referrals, and other relevant indicators.

### 3. Client Records
- Syncs field submissions directly from **KoboToolbox** (`koboSync`, `koboSyncPrivate`, and `syncKoboSignature`).
- Supports viewing, adding, and updating client records (`clients_public`, `clients_private`, `clients_referred`).
- Enforces non-destructive recordkeeping: records are archived rather than permanently deleted.

### 4. Inventory Management
- Monitors available contraceptive supplies across Rural Health Units (`rhu` and `rhu/{rhuId}/batches`).
- Restricts stock modifications exclusively to `health` personnel while allowing `cpd` read access.
- Triggers automated email notifications via **Brevo SMTP** for low-stock thresholds (`checkLowStock`) and upcoming batch expirations (`checkExpiringStock`).

### 5. GIS Map
- Integrates Google Maps JavaScript API, MarkerClusterer, and Turf.js for barangay-level visualization.
- Automatically geocodes client addresses (`geocodeAddressBatch` via Google Geocoding API with OpenStreetMap Nominatim fallback) and reverse-geocodes GPS coordinates (`reverseGeocodeBatch`).

### 6. Reports
- Generates printable PDF and Excel reports (`jsPDF`, `ExcelJS`) filtered by reporting period, barangay, or family planning method.
- Renders high-resolution barangay map snapshots (`staticMapImage`) and embeds synced client signatures (`getClientSignatureImages`).

### 7. Settings and Access Control
- Manages low-stock thresholds, expiration notice periods (`lowStock/lowStockLimit`), and staff role assignments.

## Technologies Used

| Category | Technology |
|---|---|
| Frontend | React 19, Vite 8, DaisyUI / CSS |
| Programming Languages | JavaScript (ES Modules), HTML, CSS |
| Backend & Serverless | Firebase Cloud Functions v2 (Node.js 24, `asia-southeast1`) |
| Database & Storage | Cloud Firestore, Firebase Storage |
| Authentication | Firebase Authentication |
| Field Data Collection | KoboToolbox REST API v2 |
| Email Notifications | Brevo SMTP Relay (`nodemailer`) |
| Mapping and Geolocation | Google Maps JS API, Geocoding API, Maps Static API, Turf.js, Nominatim |
| UI/UX Design | Figma |
| Version Control | Git and GitHub |

## System Architecture & Cloud Functions

All backend functions are deployed in the **`asia-southeast1`** region (`functions/index.js`):

| Function Name | Trigger Type | Purpose |
| :--- | :--- | :--- |
| `checkExpiringStock` | Scheduled (`08:00 Asia/Manila` daily) | Checks RHU stock batches against configured notice months and emails all staff via Brevo. |
| `checkLowStock` | Firestore (`rhu/{rhuId}` update) | Sends Brevo low-stock alert emails when `stockByMethod` drops to or below threshold limits. |
| `koboSync` | HTTPS Request (Auth Token) | Fetches and normalizes public client submissions from KoboToolbox Form 1. |
| `koboSyncPrivate` | HTTPS Request (Auth Token) | Fetches and normalizes private client submissions from KoboToolbox Form 2. |
| `syncKoboSignature` | HTTPS Callable | Downloads Kobo signature attachments, saves them to Firebase Storage, and links URLs to Firestore. |
| `geocodeAddressBatch` | HTTPS Callable | Converts Malolos client addresses into coordinates using Google Geocoding API (30-day cache) + Nominatim fallback. |
| `reverseGeocodeBatch` | HTTPS Callable | Resolves GPS coordinates into street addresses with Firestore caching. |
| `staticMapImage` | HTTPS Callable | Generates static PNG maps with barangay boundaries and color-coded markers for PDF exports. |
| `getClientSignatureImages` | HTTPS Callable | Securely retrieves client signature images from Cloud Storage for PDF report embedding. |

## Project Structure

```text
Planwise/
└── capstone-project/
    ├── functions/
    │   ├── .env                 # Local Brevo SMTP credentials (gitignored)
    │   ├── .env.example         # Template for Cloud Functions environment variables
    │   ├── index.js             # Cloud Functions v2 (Kobo sync, Brevo alerts, Geocoding, Maps)
    │   └── package.json         # Backend dependencies (Node 24)
    ├── public/                  # Static assets
    ├── src/
    │   ├── assets/              # Images and icons
    │   ├── components/          # Reusable UI components and modals
    │   ├── data/                # Barangay boundaries and reference data
    │   ├── pages/               # Application views (Dashboard, Client Records, Inventory, GIS Map, Reports, Settings, Login)
    │   ├── utils/               # Helper functions and formatters
    │   ├── App.jsx              # Root router and layout wrapper
    │   ├── firebase-config.js   # Firebase SDK initialization (Auth, Firestore, Storage, Functions)
    │   └── main.jsx             # React entry point
    ├── .env.example             # Template for frontend environment variables
    ├── .firebaserc              # Firebase project alias (planwise-5e5fe)
    ├── .gitignore               # Git ignore rules
    ├── firebase.json            # Hosting, Functions, Firestore, and Storage configuration
    ├── firestore.rules          # Role-based Firestore security rules (cpd vs. health)
    ├── storage.rules            # Cloud Storage upload validation and access rules
    ├── package.json             # Frontend dependencies and Vite scripts
    └── vite.config.js           # Vite build configuration
```

## System Requirements

- **Node.js v24** and **npm** (required for Cloud Functions compatibility)
- **Firebase CLI** (`npm install -g firebase-tools`)
- **Git**
- Access to the client's Firebase / Google Cloud project, KoboToolbox account, and Brevo SMTP account

## Getting Started (Local Setup)

### 1. Clone the Repository and Install Dependencies

```bash
git clone <NEW_CLIENT_REPOSITORY_URL>
cd capstone-project
npm install
```

Install Cloud Functions dependencies:

```bash
cd functions
npm install
cd ..
```

### 2. Configure Environment Variables & Secrets

1. **Frontend Configuration:** Verify `src/firebase-config.js` points to the active Firebase project and ensure `.env` is configured using `.env.example`:
   ```env
   VITE_GOOGLE_MAPS_API_KEY=your_frontend_google_maps_api_key
   ```
2. **Backend SMTP Configuration:** Copy `functions/.env.example` to `functions/.env` and fill in the verified Brevo credentials:
   ```env
   BREVO_LOGIN=your_brevo_smtp_login
   BREVO_SMTPKEY=your_brevo_smtp_key
   BREVO_FROM_EMAIL=verified_office_sender@malolos.gov.ph
   ```
3. **Firebase Secret Manager (Production API Keys):** Register the external API secrets in Firebase:
   ```bash
   firebase functions:secrets:set KOBO_TOKEN
   firebase functions:secrets:set GOOGLE_MAPS_KEY
   firebase functions:secrets:set GOOGLE_STATIC_KEY
   ```

### 3. Run the Development Server

```bash
# Start the Vite frontend server (http://localhost:5173)
npm run dev

# Optional: Start local Firebase Functions emulator
cd functions && npm run serve
```

## Deployment

### 1. Authenticate and Select Project

```bash
firebase login
firebase use planwise-5e5fe
```

### 2. Build the Production Bundle

```bash
npm run build
```

### 3. Deploy to Firebase

```bash
# Deploy Hosting, Cloud Functions, Firestore Rules, and Storage Rules
firebase deploy
```

To deploy individual components:

```bash
firebase deploy --only hosting
firebase deploy --only functions
firebase deploy --only firestore:rules,storage
```

## Security & Data Privacy Architecture

- **Role-Based Access Control:** Staff accounts must exist in both **Firebase Authentication** and the Firestore **`users/{email}`** collection with `role: "cpd"` or `role: "health"`.
- **Immutable Client Records:** `firestore.rules` prevents client-side deletion (`allow delete: if false`) across all client and inventory collections to preserve audit trails.
- **Protected Storage:** Referral slip uploads (`referral_slips/`) are restricted to authenticated image files under 10 MB. Client signatures (`signatures/`) are closed to direct client writes and managed exclusively by Cloud Functions.
- **API Key Restrictions:** Frontend Google Maps keys must be restricted by HTTP referrer (authorized domains only), while backend Geocoding, Static Maps, and KoboToolbox tokens are isolated inside Google Cloud Secret Manager.

## Team Members and Module Assignments

| Team Member | Assigned Module(s) |
|---|---|
| Lheriza Miranda | Client Records |
| Carina Delos Santos | Inventory and Settings |
| Ariane Guballa | GIS Map |
| Margareth Ignacio | Dashboard and Login |
| Janelle Santos | Reports |

## Project Information

- **Project Name:** PlanWise Malolos
- **Project Type:** Web-Based Management System with GIS Integration
- **Domain:** Responsible Parenthood and Family Planning
- **Institution:** Bulacan State University
- **Project Location:** City of Malolos, Bulacan, Philippines
- **Repository:** PlanWise
````[cite: 2, 3, 4, 5, 6, 7, 8, 9, 11]