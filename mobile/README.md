# AeroGuard mobile

From this directory, use Node 24 and run `npm ci` followed by `npm start`. Open with a compatible Expo SDK 58 client. Choose guest access and the sample Delhi coordinates to explore offline.

## Data

Without configuration the app uses illustrative, synthetic values. To send requests to an existing HTTP deployment, set `EXPO_PUBLIC_API_URL=https://your-host.example/stage` in `.env.local` and restart Expo. Use a device-reachable base URL. The client posts JSON to /plan, /simulate and /validate. No credentials belong in this public setting.

The API requires weather inputs. The app supplies synthetic hourly outdoor temperatures and particles even when the scientific engine is connected. Forecasts are estimates. Location and wake time use the entered values. Display times follow the phone clock. Cost uses the currency of the entered tariff.

The demo profile and rooms are stored unencrypted on one device. Use sample details. Sign-in matches the saved email without verifying identity. Signing out retains the profile. Creating a new demo replaces it after confirmation. Notifications are an in-app list only.

## Checks

Run `npm test`, `npm run typecheck` and `npx expo export --platform all` for model tests, TypeScript and native JS bundles.


