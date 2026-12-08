# Paid items: the owner's guide

Written for someone who is not a developer. Read it on your phone.
Screens change. If a step does not match what you see, trust the live Google
page linked in Sources at the end. Checked against Google's docs on 2026-12-08.

## 1. What this is

- Two paid packs: cosmetic only, bought once, kept forever.
- Bought through Google Play. Our small server checks every purchase.
- Works offline once bought. Needs a connection only to buy or restore.
- Kept apart from game saves. Resetting a save never removes a purchase.
- Points never buy these items. Points stay free and unlimited.

## 2. How it works

1. The player taps buy. Google Play takes the payment.
2. The game app sends the purchase token to our server.
3. Our server asks Google "is this real, paid, and for this app?".
4. If yes, it saves a hash of the token and tells Google "delivered" (acknowledge).
5. The server signs a small receipt for this one install and sends it back.
6. The game checks the signature with a public key built into the app.
7. The receipt is stored on the phone. Offline play keeps it.
8. If Google refunds the purchase, our server hears about it and, on the next
   connection, sends a signed "revoked" receipt. The item is removed then.

Files:

| File | What it does |
|---|---|
| `docs/PLAN_BILLING.md` | The plan and the exact data format |
| `src/core/billing/` | Game side: catalog, receipts, checks, purchase steps |
| `src/systems/billing.js` | Connects the game to the Android plugin |
| `android/.../billing/BillingPlugin.java` | Talks to Google Play on the phone |
| `android/native/app/build.gradle` | Reads `PURCHASE_SERVER_URL` at build time |
| `server/index.js` | Server start and settings |
| `server/verify.js` | Checks a purchase and signs the receipt |
| `server/play.js` | Calls the Google Play API |
| `server/google-auth.js` | Logs the server in to Google |
| `server/voided.js` | Refund poll and refund push messages |
| `server/sign.js` | Signs receipts |
| `server/.env.example` | List of server settings |

## 3. Owner checklist

Do these in order. Only you can do them.

Never paste into chat: any key file, any `.pem`, the service account JSON,
passwords, or Play Console logins. Safe to share: the public key (a base64 line)
and the server URL. Both are public by design.

You will need a computer for the Cloud steps. Cloud Shell works in a browser.

### A. Play Console

1. Open https://play.google.com/console and sign in.
2. Make sure the app uses package `com.ssi18.palmjacked`. Package names cannot
   change after the first upload. See Known gaps: the Android project still
   says something else.
3. Open Play Console, tap your profile or Settings, and check a payments
   profile exists. If not, create it and add your bank details. You cannot sell
   without one.
4. Open your app. Go to Monetize with Play, then Products, then One-time products.
5. Tap Create one-time product.
6. Product ID: `pack_supporter_01`. Name: Supporter Pack. Add a short description.
7. Fill Tax, compliance and programs. Tap Next.
8. Purchase option: type an option ID, choose Buy.
9. Set the price for your home region (plan: 3.99 USD). Use Set prices, then
   Bulk edit pricing for other regions.
10. Tap Activate.
11. Repeat steps 5 to 10 for `pack_livery_01`, name Livery Pack, price 1.99 USD.
12. Product IDs are permanent. Type them exactly.
13. Go to Manage account, then Play apps settings, then Monetization settings,
    then License testing. Create an email list with your own Google account and
    any helpers. Tap Save changes.
14. Upload a build to the Internal testing track and add the same emails as
    testers (see `docs/PLAY.md`). Purchases need a build the app can bill from.

### B. Google Cloud project

15. Open https://console.cloud.google.com and create a project. Name it
    `rustwater-billing`. Link a billing account (a card is needed even if usage
    stays free).
16. Open Cloud Shell (the terminal icon at the top right).
17. Enable what we use:
    `gcloud services enable androidpublisher.googleapis.com firestore.googleapis.com run.googleapis.com pubsub.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com`
18. Create the database: in the console open Firestore, tap Create database,
    choose Native mode, name it `(default)` (only the default database has a
    free quota), choose a region near you.

### C. The server's Google login (service account)

19. In the console open IAM and Admin, then Service Accounts, then Create
    service account. Name it `rustwater-server`. Copy its email address.
20. Give it the roles Cloud Datastore User and Secret Manager Secret Accessor.
21. Go back to Play Console home (not inside an app). Open Users and
    permissions, then Invite new users.
22. Paste the service account email.
23. Under Account permissions tick only: View financial data, orders and
    cancellation survey responses, and Manage orders and subscriptions.
24. Tap Invite user, then confirm. Do not tick anything else.
25. Today the server needs a key file for this account. Create it in Cloud
    Shell: `gcloud iam service-accounts keys create sa.json --iam-account=EMAIL`
26. Store it: `gcloud secrets create play-sa --data-file=sa.json`
27. Delete the file right away: `shred -u sa.json` (or `rm sa.json`).
    Never download it to your phone or computer, never send it to anyone.
28. Later, when the server supports keyless login (see Known gaps), you will
    delete this key and the secret and let Cloud Run use its own identity.

### D. Signing key (the receipt stamp)

29. In Cloud Shell run:
    `openssl ecparam -name prime256v1 -genkey -noout -out sign.pem`
30. Store it: `gcloud secrets create signing-key --data-file=sign.pem`
31. Print only the public part:
    `openssl ec -in sign.pem -pubout -outform DER | base64 -w0`
32. Copy that one line and send it to me in chat. It is the public key. It is
    safe. I put it in the app.
33. Delete the private file: `shred -u sign.pem`. The private key now lives only
    in Secret Manager.
34. Pick a key id such as `k1` (lowercase letters, digits, dashes).

### E. Deploy the server

35. In Cloud Shell, get the code (the `server/` folder from our GitHub repo)
    with `git clone`, then `cd` into `server`.
36. Wait for the server Dockerfile and Firestore store to be merged. Today the
    server only has memory and file storage, which do not survive on Cloud Run
    (see Known gaps). Do not deploy for real before that.
37. Deploy:
    `gcloud run deploy rustwater-billing --source . --region REGION --allow-unauthenticated --service-account rustwater-server@PROJECT.iam.gserviceaccount.com --set-env-vars PACKAGE_NAME=com.ssi18.palmjacked,SIGNING_KEY_ID=k1,STORE=firestore,TRUST_PROXY=1 --set-secrets PLAY_SERVICE_ACCOUNT_JSON=play-sa:latest,SIGNING_KEY_PEM=signing-key:latest`
38. Public access is expected: the app calls it directly. The server itself
    rejects bad requests and checks Google's signed tokens on the refund routes.
39. Copy the service URL it prints (https://....run.app). It is safe to share.
    Also add the four push and poll settings from step 40 and 45 with
    `gcloud run services update`.

### F. Refund messages from Google (Pub/Sub)

40. Settings to add: `PUSH_AUDIENCE` (the URL `SERVICE_URL/v1/rtdn`),
    `PUSH_SA_EMAIL` (the push account from step 43).
41. In the console open Pub/Sub, then Topics, then Create topic. Name it
    `play-rtdn`.
42. Open the topic, then Permissions, then Add principal:
    `google-play-developer-notifications@system.gserviceaccount.com`, role
    Pub/Sub Publisher. Save.
43. Create a service account `rtdn-push`. On the Cloud Run service open
    Permissions and give `rtdn-push` the role Cloud Run Invoker. (Not needed if the
    service is public, but harmless.) Grant the Pub/Sub service agent
    (`service-PROJECT_NUMBER@gcp-sa-pubsub.iam.gserviceaccount.com`) the role
    Service Account Token Creator.
44. In Pub/Sub open Subscriptions, then Create subscription. Topic
    `play-rtdn`. Delivery type Push. Endpoint `SERVICE_URL/v1/rtdn`. Tick Enable
    authentication, pick `rtdn-push`, set audience to `SERVICE_URL/v1/rtdn`.
    Tap Create.
45. In Play Console open your app, then Monetize with Play, then Monetization
    setup. In Real-time developer notifications tap Enable real-time
    notifications. Topic name: `projects/PROJECT_ID/topics/play-rtdn`.
    Choose notifications for subscriptions and all voided purchases. Tap Send
    Test Message, then Save changes.

### G. Daily refund check (Cloud Scheduler)

46. Create a service account `poll-sa` (no roles needed).
47. Set `POLL_AUDIENCE` to `SERVICE_URL/v1/voided-poll` and `POLL_SA_EMAIL` to
    the `poll-sa` email on the Cloud Run service.
48. Open Cloud Scheduler, tap Create job. Name `voided-poll`. Frequency
    `0 * * * *` (hourly). Target HTTP, URL `SERVICE_URL/v1/voided-poll`,
    method POST, header `content-type: application/json`, body `{}`.
49. Under Auth header choose Add OIDC token, service account `poll-sa`,
    audience the same URL. Create. Tap Force run once to test.

### H. Build the app with the server URL

50. In GitHub open the repo, then Settings, then Secrets and variables, then
    Actions, then the Variables tab, then New repository variable.
51. Name `PURCHASE_SERVER_URL`, value the service URL (plain https, no quotes).
    It is not a secret, so a variable is fine.
52. Tell me, and I wire the workflow to pass it into the Android build.
    Empty means purchase checks are off.

### I. Alerts

53. In the console open Monitoring, then Uptime checks, then Create. Target the
    service URL. Add an email alert to yourself.
54. Why it matters: if the server stays down, Google refunds unacknowledged
    purchases after 3 days. Players would lose what they paid for.
55. Also add an alert on Cloud Run 5xx errors. See Known gaps about the missing
    health URL.

## 4. Costs

Estimates, not quotes. Prices are from Google's pages on 2026-12-08.

| Item | Free each month | Our expected use |
|---|---|---|
| Cloud Run | 2 million requests, 180,000 vCPU-seconds, 360,000 GiB-seconds | Far below the limit (estimate) |
| Firestore | 1 GiB, 50,000 reads, 20,000 writes per day (default database only) | Far below (estimate) |
| Pub/Sub | 10 GiB of traffic | Tiny (estimate) |
| Cloud Scheduler | 3 jobs per billing account | 1 job |
| Secret Manager | Small free amount, check the page | A few cents at most (estimate) |

- The Cloud Run free tier is quoted for US regions. Other regions can cost a little.
- Plan estimate: 0 to 2 USD a month at launch. This is a guess.
- Google's fee on each sale is not an estimate, but it varies by region and
  program. The current page lists, for the US, UK, EEA, Australia and Japan,
  10% on the first 1M USD a year plus a 5% billing fee, and higher rates after.
  Other markets list 15% on the first 1M USD, then 30%. Read the page before
  you set prices. Tax is extra and varies.

## 5. Data safety and privacy

What the server stores:

| Data | Why | Shared? |
|---|---|---|
| SHA-256 hash of the purchase token | Stop reuse, find refunds | No |
| Random install id (not linked to a person) | Bind a receipt to one install | No |
| Product id and state (owned, revoked) | Know what to unlock | No |

Not collected: name, email, Google account, advertising id, location.
Google Play itself handles payment details. We never see them.

Play Console Data safety form (suggested answers, check each against what you see):

- Data collected: Purchase history. Device or other IDs (the random install id).
- Purpose: App functionality.
- Shared with third parties: No.
- Processed ephemerally: No, stored until deleted.
- Required: Yes for buying, no for play.
- Encrypted in transit: Yes.
- Users can ask for deletion: Yes, by email.
- Account creation: none.

Short paragraph for `public/privacy.html`:

> Paid items. If you buy a pack, the app sends Google Play's purchase token
> to our purchase server. The server checks it with Google and stores a
> one-way hash of the token, a random install id made by the app, and the
> product name. We do not collect your name, email or advertising id and we do
> not share this data. Payment is handled by Google Play. To ask us to delete
> your purchase records, email the contact address on this page. Deleting the
> records means we can no longer restore the pack on a new install, though
> Google Play still shows your purchase.

## 6. Threat model

| Threat | What stops it | What does not |
|---|---|---|
| Edit the saved receipt on the phone | Signature check fails | Nothing |
| Copy a receipt to another phone | Receipt is bound to one install id | Nothing |
| Reuse one token on many installs | Server limits to 10 installs per token | A shared Google account within that cap |
| Fake purchase token | Server asks Google, checks package and product | Nothing |
| Fake refund or push message | Google signed token, audience and account checked | Nothing |
| Server flooded with requests | Rate limits, 4 KB body cap | A large attack can still cost money; set a budget alert |
| Rooted phone or patched APK | Nothing client side can stop it | Accepted: items are cosmetic. Play Integrity later if abuse shows |
| Refunded player who stays offline | Item removed on next connection | They keep it until they go online (accepted) |
| Server down for 3 days | Uptime alert (you act) | Google then auto-refunds unacknowledged purchases |
| Leaked service account key | Least privilege roles, rotate the key | Damage within View financial data and Manage orders |
| Leaked signing key | Key id rotation: new key, new app release | Receipts from the old key keep working until the app drops it |

## 7. Testing

1. Add your account as a license tester (step 13).
2. Install the internal-test build on your phone.
3. Buy a pack. Licence testers are not charged real money.
4. Test payment methods to pick in the Play sheet:

   | Choice | Result |
   |---|---|
   | Test instrument, always approves | Buy works |
   | Test instrument, always declines | Buy fails |
   | Slow test card, approves after a few minutes | Shows pending, then works |
   | Slow test card, declines after a few minutes | Shows pending, then fails |

5. Test refund: Play Console, Orders, refund and revoke. Open the game online and
   confirm the item goes away.
6. If the app does not deliver, Google refunds a tester purchase after 3 minutes
   (that is how you see a failed acknowledge).
7. `ALLOW_TEST_PURCHASES=1` lets the server accept test purchases. Use it only
   on a separate test deployment. Never on the real one: the setting should
   stay unset in production.

## 8. Later

- Rewarded ads (opt in): the name `cap.noads` is reserved. Nothing is built.
- iOS: records have a `store` field, so StoreKit can slot in later.
- Play Integrity: add only if abuse shows up.

## 9. Known gaps

1. The Android plugin is not compiled in CI yet. Google downloads were blocked
   in the build sandbox. First real compile will happen on a normal machine.
2. Not wired into the game menus yet.
3. Keyless login is not supported yet. `server/google-auth.js` reads a service
   account JSON key from `PLAY_SERVICE_ACCOUNT_JSON`. Cloud Run can give a
   service its own identity with no key file, which is safer. The server
   needs a metadata-server token mode first. Until then use the key in Secret
   Manager (steps 25 to 27).
4. Package name mismatch: the Android project uses `io.github.dmo18.rustwater`.
   The plan says `com.ssi18.palmjacked`. Switch before creating products.
5. `server/index.js` accepts `STORE` of `memory` or `file` only. No Firestore
   adapter and no Dockerfile exist yet (plan tasks 3.4). Cloud Run disks are
   temporary, so receipts and token hashes would be lost on restart.
6. The server answers only POST. There is no health URL, so an uptime check on
   the main address would see an error. Ask for a `/healthz` before step 53, or
   alert on Cloud Run 5xx instead.
7. `PLAY_SERVICE_ACCOUNT_JSON`, `SIGNING_KEY_PEM`, `PUSH_*` and `POLL_*` are all
   required to start. Missing ones stop the server on purpose.
8. The Play Console and Cloud menus change often. Re-check each step as you go.
9. The fee text in section 4 was read by an automated page reader. Confirm it
   on Google's page.

## Sources

- https://support.google.com/googleplay/android-developer/answer/16430488 (create one-time products)
- https://developers.google.com/android-publisher/getting_started (service account and Play permissions)
- https://developer.android.com/google/play/billing/getting-ready (RTDN setup)
- https://developer.android.com/google/play/billing/test (test payment methods)
- https://support.google.com/googleplay/android-developer/answer/6062777 (license testers)
- https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions (authenticated push)
- https://docs.cloud.google.com/run/docs/deploying-source-code (deploy from source)
- https://cloud.google.com/run/pricing (Cloud Run free tier)
- https://cloud.google.com/firestore/pricing (Firestore free quota)
- https://cloud.google.com/pubsub/pricing (Pub/Sub free tier)
- https://cloud.google.com/scheduler/pricing (Scheduler free jobs)
- https://support.google.com/googleplay/android-developer/answer/112622 (Google Play service fees)
