<div align="center">
<img width="1200" height="475" alt="SplitShare Banner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# SplitShare

A modern expense splitting and group expense management application built with React, TypeScript, and Firebase.

## Features

- 📊 **Dashboard** - Overview of your expenses and balances
- 👥 **Groups** - Create and manage expense groups with friends
- 💰 **Expenses** - Add, split, and track shared expenses
- 🤝 **Settle Up** - Track and settle debts between friends
- 📈 **Analytics** - Visualize spending patterns
- 👤 **Usernames** - Find and add people by username; emails are only for signing in

## Tech Stack

- **Frontend**: React + TypeScript + Vite
- **Backend**: Firebase (Firestore, Authentication)
- **Mobile**: Capacitor (Android)
- **Styling**: CSS

## Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn
- Firebase project (for authentication and database)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Shyamnath-Sankar/SplitShare.git
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up Firebase:
   - Create a Firebase project at [console.firebase.google.com](https://console.firebase.google.com)
   - Enable Firestore and Authentication
   - Copy `.env.example` to `.env.local` and add your Firebase config:
   ```
   VITE_FIREBASE_API_KEY=your_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your_project_id
   VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   ```

4. Run the app:
   ```bash
   npm run dev
   ```

### Running without touching live data

This uses the Firebase emulators, which need Java. Sign in with any made-up Google account.

```bash
npm run emulators    # in one terminal
npm run dev:local    # in another
```

`npm run test:rules` checks `firestore.rules` against the emulator.

### Deploying the Firestore rules

Hosting the app doesn't update the database rules. When `firestore.rules` changes, deploy it **before** the app:

```bash
npx firebase-tools@14 login
npx firebase-tools@14 deploy --only firestore:rules
```

### Building for Android

Needs Android Studio Otter (2025.2.1) or newer, with JDK 21 and the Android 16 (API 36) SDK.

```bash
npm install
npm run android:sync      # builds the web code and copies it into android/
npx cap open android
```

**Google sign-in uses the old Firebase project for now.** Google allows the app's signing fingerprint in only one project, and it is still registered in `gen-lang-client-0128511535`. So the web client ID in `android/app/google-services.json` is that project's, and `splitshare-1b3ce` accepts it (Authentication > Google > Safelist client IDs). Don't replace the file with a fresh download until the fingerprint has moved to `splitshare-1b3ce`.

#### On GitHub

The **Android release** workflow builds the bundle on every push to `main` and attaches it to the run, under Artifacts. It never uploads to Google Play. To get a signed bundle, add these under Settings > Secrets and variables > Actions:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | The upload key file as base64. In PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\upload-key.jks")) \| Set-Clipboard` |
| `ANDROID_KEYSTORE_PASSWORD` | The key file's password |
| `ANDROID_KEY_ALIAS` | The key's alias |
| `ANDROID_KEY_PASSWORD` | The key's password, often the same as the file's |

Raise `versionCode` in `android/app/build.gradle` above the highest one in Play Console before each release.

#### On your computer


1. Raise `versionCode` in `android/app/build.gradle` above the highest one in Play Console.
2. Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in the upload key. Git ignores the copy.
3. In `android/`, run `./gradlew bundleRelease` (`gradlew.bat` on Windows). The bundle is `android/app/build/outputs/bundle/release/app-release.aab`.

## Project Structure

```
src/
├── components/     # Reusable UI components
├── context/        # React context providers
├── pages/          # Page components
├── utils/          # Utility functions
├── firebase.ts     # Firebase configuration
├── types.ts        # TypeScript types
└── App.tsx         # Main app component
```

## License

MIT
