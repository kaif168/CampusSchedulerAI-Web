# CampusSchedulerAI-Web

Unified institutional web platform extending the existing **CampusSchedulerAI** Android Studio application (`com.campusscheduler.ai`), sharing the same Firebase project (`campusschedulerai-pro`), user accounts, role permissions, and Cloud Firestore academic data.

## Technology Stack
- **Frontend:** React 18, TypeScript, React Router v6, Vite 5
- **Styling:** Tailwind CSS v3 + Lucide React Icons
- **Backend / Sync:** Firebase Web SDK v10 (Firebase Auth + Cloud Firestore)
- **Imports & Exports:** SheetJS (`xlsx`) for `.xlsx` / `.csv` import & 2-sheet Excel export, `jsPDF` for A4 Landscape Timetables & Audit Report PDFs

## Live Deployment
- **Production URL:** https://campusschedulerai-pro.web.app
- **Firebase Project:** `campusschedulerai-pro` (shared with the CampusSchedulerAI Android app)

## Running Locally
```bash
npm install
npm run dev
```
Open `http://localhost:5173` and sign in using your existing CampusSchedulerAI Firebase credentials (Official Owner, College Admin, Teacher, or Student).

## Production Build & Firebase Hosting Deploy
```bash
npm run build
npx -y firebase-tools@latest deploy --only hosting --project campusschedulerai-pro
```
