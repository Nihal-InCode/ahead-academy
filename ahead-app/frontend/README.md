# Ahead Academy Web App

The Next.js 16 frontend for Ahead Academy.

## Features
- 🔐 Secure Login (Admin, Faculty, Guest Portal)
- 📊 Teacher Attendance Management
- 📝 Student List (Class & Subject-specific Roster)
- 📱 PWA Ready (Mobile-first Ahead Academy theme)
- ⚡ Fast Performance (Next.js 16 App Router)

## Getting Started

### 1. Prerequisites
- Node.js v18+

### 2. Setup Environment
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
Update `NEXT_PUBLIC_API_URL` with your Railway backend URL:
```env
NEXT_PUBLIC_API_URL=https://your-railway-backend.up.railway.app
```

### 3. Run the App Locally

From the repository root, start both the API and frontend together:

```bash
npm run dev
```

The frontend runs at `http://localhost:3000` and the API at `http://localhost:8080`.
To open the app from another device on the same network, use this computer's LAN
address for the frontend; API requests will use that same host on port `8080`.

## Deployment to Vercel

1. **Connect to Vercel**: 
   - Go to [Vercel](https://vercel.com) and import `ahead-academy`.
2. **Configure Settings**:
   - **Framework Preset**: Next.js
   - **Root Directory**: `ahead-app/frontend`
   - **Environment Variables**: Add `NEXT_PUBLIC_API_URL` (your Railway backend URL).
3. **Deploy**: Click "Deploy".
