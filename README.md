# FOOTPRINT – Explore Beyond the Ordinary

A full-stack Karnataka travel planner and hidden-destination discovery platform. Footprint helps travellers discover lesser-known places alongside popular Karnataka destinations, generate day-wise itineraries, estimate trip budgets across transport modes, and save trips to their personal account.

> **Note:** All prices, road distances, durations, and stay/restaurant suggestions returned by the planner are **planning estimates only**, not live booking prices or real-time navigation data.

---

## 1. Project Overview

Footprint combines the original vanilla HTML/CSS/JS frontend with a secure Node.js + Express + MongoDB Atlas backend:

- **User Accounts & Security:** Registration, login, logout (with token revocation), current-user session check, and email-based forgot/reset password flow.
- **Karnataka Destination Explorer:** 43 destinations covering all 31 Karnataka districts stored in MongoDB with search, region filters (`Coastal`, `Malnad`, `North`, `South`), district filters, category filters, and interest matching.
- **Hidden Gem Discovery:** Each destination connects to curated hidden gems with descriptions, approximate coordinates, responsible tourism tips, and permission/local-guide advisories where required.
- **Smart Trip Planner:** Generates day-wise itineraries split into Morning, Afternoon, and Evening slots with approximate Haversine-based distances and interest prioritization.
- **Smart Budget Calculator:** Calculates estimated Transportation, Accommodation, Food, Entry tickets, Activities, and Miscellaneous expenses across 5 transport modes (`Own car`, `Taxi / cab`, `Bus`, `Train`, `Bike / two-wheeler`).
- **Saved Trips Management:** Authenticated CRUD operations where users can save, view, edit, and delete only their own trips.

---

## 2. Technologies Used

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (`Fetch API`)
- **Backend:** Node.js, Express.js
- **Database:** MongoDB Atlas & Mongoose
- **Authentication & Security:** JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit`, `express-validator`, custom NoSQL injection sanitization
- **Email Service:** Nodemailer
- **Testing:** Node.js built-in test runner (`node --test`), Supertest, `mongodb-memory-server`

---

## 3. Project Folder Structure

```text
footprint/
├── frontend/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── assets/
│       └── mountains.jpg
├── backend/
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── budgetController.js
│   │   ├── destinationController.js
│   │   ├── plannerController.js
│   │   └── tripController.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   ├── errorMiddleware.js
│   │   ├── rateLimitMiddleware.js
│   │   └── sanitizeMiddleware.js
│   │   └── validateMiddleware.js
│   ├── models/
│   │   ├── Destination.js
│   │   ├── PasswordReset.js
│   │   ├── Trip.js
│   │   └── User.js
│   ├── postman/
│   │   └── Footprint_API.postman_collection.json
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── budgetRoutes.js
│   │   ├── destinationRoutes.js
│   │   ├── plannerRoutes.js
│   │   └── tripRoutes.js
│   ├── scripts/
│   │   ├── destinationsData.js
│   │   └── seedDestinations.js
│   ├── services/
│   │   ├── budgetService.js
│   │   ├── emailService.js
│   │   └── plannerService.js
│   ├── tests/
│   │   └── api.test.js
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   └── server.js
└── README.md
```

---

## 4. MongoDB Atlas Setup (Beginner Guide)

1. Go to [MongoDB Atlas](https://www.mongodb.com/atlas) and create a free account.
2. Create a free **M0 Shared Cluster** in a region close to you (e.g., Mumbai `ap-south-1`).
3. Under **Database Access**, create a database user with a username and password (save these securely).
4. Under **Network Access**, click **Add IP Address** and add your current IP (or `0.0.0.0/0` for development).
5. Click **Database -> Connect -> Drivers** and copy the connection string. It looks like:
   ```text
   mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/footprint?retryWrites=true&w=majority
   ```
   Replace `<username>` and `<password>` with your database user's credentials (and include `/footprint` before `?` as the database name).

---

## 5. Backend Setup & Environment Variables

1. Open a terminal and move into the `backend` folder:
   ```bash
   cd backend
   ```
2. Install Node.js dependencies:
   ```bash
   npm install
   ```
3. Create your `.env` file by copying `.env.example`:
   - **Windows PowerShell:**
     ```powershell
     Copy-Item .env.example .env
     ```
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```
4. Open `backend/.env` and fill in your values:
   ```env
   PORT=5000
   MONGODB_URI=mongodb+srv://your_user:your_password@cluster0.xxxxx.mongodb.net/footprint?retryWrites=true&w=majority
   JWT_SECRET=replace_with_a_long_random_64_char_secret_string
   JWT_EXPIRES_IN=1d
   FRONTEND_URL=http://localhost:8000
   EMAIL_USER=your_gmail_address@gmail.com
   EMAIL_PASS=your_16_char_gmail_app_password
   EMAIL_FROM=your_gmail_address@gmail.com
   GEOAPIFY_API_KEY=your_geoapify_api_key
   GEOAPIFY_TILE_STYLE=osm-bright
   GOOGLE_CLIENT_ID=your_google_oauth_client_id
   ```

> **Email setup tip:** For Gmail, turn on 2-Step Verification on your Google account, create an **App Password**, and put that 16-character password in `EMAIL_PASS`. If you leave `EMAIL_USER`/`EMAIL_PASS` as placeholders during local testing, the forgot-password API still succeeds and prints the reset link in the backend terminal so you can test password resets without SMTP credentials.

### Google OAuth 2.0 Email Verification Setup (Sign in / Verify with Google)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select your project.
2. Go to **APIs & Services -> OAuth consent screen** (or **Google Auth Platform -> Branding / Audience**), configure **External**, add your app name (`FOOTPRINT`), and add your test Gmail addresses under **Test users** while in testing mode.
3. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**.
4. Choose **Web application** and add **Authorized JavaScript origins**:
   - `http://localhost:8000`
   - `http://localhost:5000`
5. Copy the generated **Client ID** (ends in `.apps.googleusercontent.com`) and paste it into `backend/.env`:
   ```env
   GOOGLE_CLIENT_ID=1234567890-xxxxxxxx.apps.googleusercontent.com
   ```
6. Restart the backend (`npm start`). The **Verify / Sign in with Google** button on the Login/Register page and verification banner will verify the Google ID token via `POST /api/auth/google-verify` and mark `isVerified: true` in MongoDB.

### Geoapify & Leaflet.js Setup (Interactive Map, Live Places & Real-Time Routing)

1. Go to [Geoapify MyProjects](https://myprojects.geoapify.com/) and sign up / log in (no credit card required for the free tier of 3,000 credits/day).
2. Click **Add a new project** (e.g., `Footprint`).
3. Under **API Keys**, copy your generated API key.
4. Geoapify automatically includes all required APIs on that single key:
   - **Map Tiles API** (renders `osm-bright` tiles inside Leaflet.js)
   - **Geocoding API** (resolves any starting city or custom destination)
   - **Places API v2** (discovers live tourist attractions, hidden gems, restaurants, and stays)
   - **Routing API** (calculates real-time road routes, distances, travel times, and polylines)
5. Open `backend/.env` and paste your key into `GEOAPIFY_API_KEY`:
   ```env
   GEOAPIFY_API_KEY=your_actual_geoapify_key
   ```
6. Restart the backend (`npm start`). If `GEOAPIFY_API_KEY` is left unset, Leaflet still renders with OpenStreetMap standard tiles and Haversine estimates.

---

## 6. Seed Karnataka Destinations (All 31 Districts)

Populate MongoDB with all 43 Karnataka destinations covering all 31 districts and their hidden gems:

```bash
cd backend
npm run seed
```

Expected output:
```text
Seeded 43 Karnataka destinations into MongoDB.
```

You can safely re-run `npm run seed` anytime; it updates destinations without creating duplicates.

### Enrich with Live Geoapify Places Data (Real Coordinates, Restaurants & Stays)

With `GEOAPIFY_API_KEY` set in `backend/.env`, populate verified GPS coordinates for every attraction & hidden gem, real restaurants, and real stays into MongoDB:

```bash
cd backend
npm run enrich
# Or test a single destination first:
node scripts/enrichDestinations.js --only=Coorg
```

---

## 7. Start the Backend Server

- **Standard mode:**
  ```bash
  cd backend
  npm start
  ```
- **Development mode (auto-restarts on edits):**
  ```bash
  cd backend
  npm run dev
  ```

Verify the server is running by opening `http://localhost:5000/api/health` in your browser. You should see:
```json
{ "success": true, "service": "FOOTPRINT Travel Planner API", "status": "ok" }
```

---

## 8. Frontend Setup & Connecting to Backend

`frontend/app.js` automatically detects the backend URL:
- When you serve `frontend/` on `http://localhost:8000`, it sends API requests to `http://localhost:5000/api`.
- When you open `http://localhost:5000/` directly, Express also serves the static frontend from `frontend/` and uses `/api`.

To run the frontend separately on port `8000`:

```bash
cd frontend
python -m http.server 8000
```

Then visit `http://localhost:8000` in your browser (with the backend running on port `5000`).

---

## 9. API Documentation

Base URL: `http://localhost:5000/api`

### Authentication (`/api/auth`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Register with `fullName`, `email`, `password`, `confirmPassword`; returns JWT & user |
| `POST` | `/auth/login` | Public | Log in with `email`, `password`, optional `rememberMe`; returns JWT & user |
| `POST` | `/auth/logout` | Public/Token | Invalidates active JWT and confirms logout |
| `GET` | `/auth/me` | Protected | Returns the currently authenticated user |
| `POST` | `/auth/forgot-password` | Public | Generates hashed reset token (15 min expiry) and emails reset link |
| `POST` | `/auth/reset-password` | Public | Resets password using `{ token, password, confirmPassword }` |

### Destinations & Hidden Gems (`/api/destinations`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/destinations` | Public | Get all destinations; supports `?region=`, `?category=`, `?interest=`, `?q=` |
| `GET` | `/destinations/search` | Public | Search destinations by keyword (`?q=`) plus region/category/interest filters |
| `GET` | `/destinations/:id` | Public | Get destination by MongoDB `_id` or name (e.g., `/destinations/Coorg`) |
| `GET` | `/destinations/:id/hidden-gems` | Public | Get hidden gems with coordinates, permission notes, and `?interests=` ranking |

### Smart Trip Planner (`/api/planner`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/planner/generate` | Public | Generates day-wise itinerary, hidden gems, distance estimate, and budget breakdown |
| `POST` | `/planner/regenerate` | Public | Regenerates itinerary with updated `totalBudget` or `travelStyle` (`Budget`/`Standard`/`Premium`) |

**Sample `POST /api/planner/generate` Request:**
```json
{
  "startingLocation": "Bengaluru",
  "destination": "Coorg",
  "numberOfDays": 3,
  "numberOfTravellers": 2,
  "totalBudget": 20000,
  "transportationMode": "Own car",
  "interests": ["Nature and waterfalls", "Adventure"]
}
```

### Budget Calculator (`/api/budget`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/budget/calculate` | Public | Returns itemized estimates, cost per person, cost per day, and remaining budget |

### Saved Trips (`/api/trips`)

All routes require header: `Authorization: Bearer <your_jwt_token>`

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/trips` | Protected | Save a generated trip for the logged-in user |
| `GET` | `/trips` | Protected | Get all trips belonging to the logged-in user |
| `GET` | `/trips/:id` | Protected | Get one saved trip (owner only) |
| `PUT` | `/trips/:id` | Protected | Update a saved trip and recalculate itinerary/budget (owner only) |
| `DELETE` | `/trips/:id` | Protected | Delete a saved trip (owner only) |

---

## 10. Testing

### Automated API Test Suite

The backend includes a full automated test suite using `node --test`, `supertest`, and an isolated in-memory MongoDB server (`mongodb-memory-server`) so you can verify every endpoint without modifying your Atlas database:

```bash
cd backend
npm test
```

### Testing with Postman

1. Open Postman and click **Import**.
2. Select `backend/postman/Footprint_API.postman_collection.json`.
3. Make sure your backend is running (`npm start`) and seeded (`npm run seed`).
4. Run **Auth -> Register User** or **Login User** first — the collection test script automatically saves the returned JWT into the `{{token}}` collection variable.
5. Run requests under **Destinations**, **Trip Planner & Budget**, and **Saved Trips**. Saving a trip automatically captures `{{tripId}}` for Get/Update/Delete requests.

---

## 11. Deployment Instructions

### Deploying the Backend (Render / Railway)

1. Push the `footprint` repository to GitHub (confirm `.env` is ignored by `.gitignore`).
2. Create a new **Web Service** pointing to the `backend` directory:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Add all environment variables from `.env.example` in the hosting dashboard (`MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `FRONTEND_URL`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`).
4. Run `npm run seed` once via the host's one-off shell or locally pointing to the same `MONGODB_URI`.

### Deploying the Frontend (Netlify / Vercel / Static Hosting)

1. Deploy the `frontend/` folder as a static site (no build step required).
2. If your backend is hosted on a different domain (e.g. `https://footprint-api.onrender.com`), set `FRONTEND_URL` on the backend to your deployed frontend URL, and before loading `app.js` in `frontend/index.html` (or via a small config script), set:
   ```html
   <script>window.FOOTPRINT_API_URL = 'https://your-backend-domain.com/api';</script>
   ```
   Alternatively, if you deploy the whole project on Render/Railway, `server.js` already serves `frontend/` at `/` alongside `/api/*` on the same origin.
