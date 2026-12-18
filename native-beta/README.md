# HabeshaLoop native mobile beta (0.1.0)

Independent SwiftUI app for iPhone/iPad (iOS 16+) and Android native Java app (Android 8+, API 26). Both use the existing dedicated HabeshaLoop project with its public publishable key; account sessions are in memory and require re-login on restart/expiration. No service-role keys or Stripe secrets. No web view wrapper. The website and main branch are unaffected.

## Test scope
- 23 existing sourced directory records, all 50 US states plus DC, 20 categories and 18 professional specialties.
- Approved community posts, search, filters, rolling 24h/7d/30d/60d post age, detail view, external business website.
- Email/password registration and login, logout, moderated text listing submissions, account's listings, cloud bookmarks, report listing, explicit account deletion.
- Offline directory; remote failures show a visible status. No test-fixture public posts.
- Deliberately disabled: Stripe payments, Google OAuth, listing photos, inbox/messaging, password reset flow, moderator screens, and push notifications. These are outstanding parity/production requirements. Email confirmation uses existing Supabase config and must be tested; no deep-link configuration or session persistence is provided in this initial beta.

## Build and test
GitHub Actions workflow builds an unsigned iOS simulator app and debug Android APK. Artifact availability depends on successful GitHub runners. These are **not** signed store builds.

iOS on macOS: install Xcode and XcodeGen, then `cd native-beta/ios`, `xcodegen generate` and open `HabeshaLoop.xcodeproj`. Select an iPhone/iPad simulator and Run. For an actual iPhone or TestFlight, select your development team and registered bundle ID, set signing/provisioning, configure the real app icon, archive and upload a test build only; do not submit for App Review until acceptance.

Android in Android Studio: open `native-beta/android`, use JDK 17, Gradle 8.9, Android SDK 35. Build/debug on an emulator or device. Alternatively `gradle :app:assembleDebug :app:lintDebug`. APK output is `app/build/outputs/apk/debug/app-debug.apk`. For Play internal testing, prepare a signed release AAB and register package ownership in Play Console; do not submit to production.

## End-to-end acceptance checklist (not yet passed)
1. Native build succeeds on both CI jobs; launch and navigate on iPhone/iPad and Android emulator/physical device.
2. Guest: 23 sourced directory records; search, state/service specialty/date filters, empty states, offline and refresh.
3. User A: register and confirm email with an authorized test inbox; sign in, create professional listing, see it in My listings; guest must not see it pending.
4. Moderator via existing authorized web console: approve synthetic QA listing; guest sees it; verify the four date boundaries in controlled test fixtures.
5. User B: sign in separately, bookmark A's approved listing and report QA listing; other users cannot see bookmarks or protected records. Sign out: account state cleared.
6. Account deletion on a disposable authorized test account after explicit confirmation; confirm backend deletion and public removal; clean up all synthetic records.
7. Complete missing native capabilities, moderation safeguards, privacy/disclosure and policy review, real-device accessibility and poor-network testing; confirm valid store signing and current SDK requirements. Keep payments off until sandbox end-to-end, refunds/disputes, tax and app-store billing review pass. No public store submission until these checks pass.
