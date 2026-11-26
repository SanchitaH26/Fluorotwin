# FluoroTwin mobile

Patient and doctor app for Android, built with Expo SDK 58.

Live updates and push notifications need a **development build**, not Expo Go. Expo Go on Android does not support remote push since SDK 53.

## One-time setup (on the laptop)

1. Install Node.js LTS (v20 or newer) and Python 3.12 (for the backend).
2. Create a free Expo account at https://expo.dev/signup.
3. From `mobile/`:
   ```
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```
   `init` writes your project ID into `app.json`. Keep that change.

## Build the Android development app (once, then after native changes)

From `mobile/`:
```
npx eas-cli@latest build --profile development --platform android
```

- Build runs in Expo's cloud. The free tier allows a limited number of builds and may queue for a long time at peak times.
- When it finishes, open the link on the phone and install the APK. Allow installs from this source when Android asks.
- If Android asks about Google Play Protect, choose the option to install anyway.

## Run the backend

From `backend/`, with the virtual environment set up:
```
.venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Find the laptop's Wi-Fi IPv4 address with `ipconfig`. Then set it in `mobile/.env`:
```
EXPO_PUBLIC_API_URL=http://<laptop-IP>:8000
```

The phone and laptop must be on the same Wi-Fi. Allow Python through the Windows firewall on private networks when prompted.

## Run the app

From `mobile/`:
```
npx expo start --dev-client -c
```

Open the FluoroTwin development app on the phone and scan the QR code. Keep the laptop and phone on the same Wi-Fi.

## Test order

1. Register a doctor account on the phone (choose "Doctor or dentist"), then sign out.
2. Register a parent account (choose "Parent or guardian" and tick the consent box). Add a child and send a tooth photo to the doctor.
3. Sign in as the doctor. The new case appears without a refresh, and a push notification arrives when the app is in the background.
4. Open the case, write a response, and send it.
5. Sign in as the parent. The case updates to "Doctor responded" without a refresh.

## Checks

From `mobile/`:
- `npx tsc --noEmit`
- `npx eslint src`
- `npx expo-doctor`

## Troubleshooting

- **"Cannot reach the server":** check that the backend is running, that `EXPO_PUBLIC_API_URL` matches the laptop's current IP, and that both devices are on the same Wi-Fi.
- **No push notifications:** confirm you installed the development build (not Expo Go), that notifications are allowed for the app, and that `app.json` contains a `projectId`.
- **After changing `.env`:** restart with `npx expo start --dev-client -c`.
