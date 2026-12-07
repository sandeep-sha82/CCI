# SevaDesk mobile app

Android-first Expo / React Native app for assisted document and public-service applications. The same project can build for iOS.

## Included

- Browse service categories and price cards without signing in.
- Require an account before adding a service to a cart or placing a request.
- Sign in or register with an email/password or phone/password; phone signup verifies an SMS OTP. Google OAuth is wired through Supabase.
- Customer request history and progress view.
- Admin dashboard for categories, service descriptions/prices, and request status changes.
- Server-side order pricing via the `place_service_order` Postgres function. Payment fields are present for a later integration; checkout does not collect payment now.
- Supabase Edge Function for emailing the admin after an order request.

The initial UI uses example catalog cards when Supabase is not configured. Authentication and order actions stay disabled until Supabase is configured.

## Run on Android

1. Install Node.js 22.13+ or 24.3+ (Node 24 LTS is recommended; avoid Node 25 for this SDK).
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (a Supabase publishable/anon key; never use the service-role key in the app).
3. Run `npm install` and `npx expo install --fix` to align Expo modules with the SDK installed by the current Expo CLI.
4. Run `npx expo start`, then scan the QR code with Expo Go or use an Android emulator. For Google OAuth/native configuration, use a development build.

Expo's current SDK and Supabase's React Native quickstart are the package compatibility references: <https://docs.expo.dev/versions/latest/> and <https://supabase.com/docs/guides/auth/quickstarts/react-native>.

## Build an installable Android APK

The `preview` profile in `eas.json` creates an APK that can be installed directly on an Android phone or emulator. From this project folder:

```sh
npm install --global eas-cli
eas login
eas build:configure
eas build --platform android --profile preview
```

On the first build, EAS will ask to create/link the Expo project and configure Android signing credentials; you can let EAS generate and manage the keystore. In the Expo dashboard, add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` as environment variables for the `preview` environment so sign-in and orders work in the APK. The build page provides a link to download and install the APK when it completes. The `production` profile is set to create an Android App Bundle (AAB) for Play Store distribution.

## Supabase setup

1. Run `supabase/schema.sql` in the Supabase SQL Editor.
2. Create the first admin user in Supabase Authentication, then insert that user's UUID into `public.service_admins` using the SQL comment at the bottom of the schema file. Do not make every signed-up user an admin.
3. In Supabase Authentication, enable Email and Phone providers as desired. Configure phone SMS/OTP settings with an SMS provider. In Authentication → URL Configuration → Redirect URLs, add `sevadesk://auth/callback` and `sevadesk://auth/google`. For Expo Go during local development, also allow `exp://**/--/auth/callback`. The signup email link returns to the app, exchanges the confirmation token, and displays a congratulations screen. If you customized the Supabase confirmation email template, keep its link based on `{{ .ConfirmationURL }}` so the app redirect is preserved. For Google, enable the Google provider and add the Google client credentials to Supabase.
4. Add the notification Edge Function:

   ```sh
   supabase functions deploy notify-order
   supabase secrets set RESEND_API_KEY=re_... ADMIN_NOTIFICATION_EMAIL=admin@example.com EMAIL_FROM='SevaDesk orders <orders@your-domain.example>'
   ```

   Verify the sender domain with Resend before using the custom `EMAIL_FROM`. Without the function secrets, orders still save and remain visible to admins, but email notification is not sent.

If the Supabase schema was already installed, run the updated `supabase/schema.sql` again to add the database guard that blocks deleting a service while it has a request that is not completed or cancelled. The admin screen also checks first and explains why deletion is blocked.

## Privacy and payment

This starter stores account identifiers, selected service names, order totals, and status. It does not ask for or store Aadhaar numbers, PAN numbers, document scans, or passwords in application tables. Before adding document uploads or identity data, add a reviewed access model, retention/deletion rules, and appropriate consent/privacy disclosures. The service is independent and should not be presented as an official government app.

The order schema includes payment status/provider/reference fields for a later gateway. When integrating payments, create checkout sessions and verify signed provider webhooks on a trusted server or Edge Function; never place secret keys in the mobile app.
