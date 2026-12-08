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
| `server/google-auth.js` | Logs the server in to Google (metadata token, or key) |
| `server/voided.js` | Refund poll and refund push messages |
| `server/sign.js` | Signs receipts |
| `server/.env.example` | List of server settings |
| `server/Dockerfile`, `server/cloudbuild.yaml` | Build the server image |
| `server/store-firestore.js` | Firestore storage (`STORE=firestore`) |

## 3. Owner checklist

Do these in order. Only you can do them.

Never paste into chat: any key file, any `.pem`, the service account JSON,
passwords, or Play Console logins. Safe to share: the public key (a base64 line)
and the server URL. Both are public by design.

You will need a computer for the Cloud steps. Cloud Shell works in a browser.

### A. Play Console

1. Open https://play.google.com/console and sign in.
2. Make sure the app uses package `com.ssi18.palmjacked`. Package names cannot
   change after the first upload. In this branch the app package is still
   `io.github.dmo18.rustwater`; another branch renames it to
   `com.ssi18.palmjacked` before any Play products exist.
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
    `purchase-server`. Link a billing account (a card is needed even if usage
    stays free).
16. Open Cloud Shell (the terminal icon at the top right).
17. Enable what we use:
    `gcloud services enable androidpublisher.googleapis.com firestore.googleapis.com run.googleapis.com pubsub.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com`
18. Create the database: in the console open Firestore, tap Create database,
    choose Native mode, name it `(default)` (only the default database has a
    free quota), choose a region near you.

### C. The server's Google login (service account)

19. In the console open IAM and Admin, then Service Accounts, then Create
    service account. Name it `purchase-server`. Copy its email address.
20. Give it the role Cloud Datastore User (Firestore access) and nothing else
    here. Its access to the signing key is granted on that one secret in step 27,
    not on the whole project.
21. Go back to Play Console home (not inside an app). Open Users and
    permissions, then Invite new users.
22. Paste the service account email.
23. Under Account permissions tick only: View financial data, orders and
    cancelation survey responses, and Manage orders and subscriptions.
24. Tap Invite user, then confirm. Do not tick anything else.
25. No key file is needed. The server uses `AUTH=metadata`: Cloud Run hands it
    a token for this service account. Do not create or download a key. (Only
    `AUTH=key` needs one, for running outside Google Cloud. Not recommended.)

### D. Signing key (the receipt stamp)

26. In Cloud Shell run:
    `openssl ecparam -name prime256v1 -genkey -noout -out sign.pem`
27. Store it: `gcloud secrets create signing-key --data-file=sign.pem`
    Then let only the server account read it:
    `gcloud secrets add-iam-policy-binding signing-key --member=serviceAccount:purchase-server@PROJECT.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor`
28. Print only the public part:
    `openssl ec -in sign.pem -pubout -outform DER | base64 -w0`
29. Copy that one line and send it to me in chat. It is the public key. It is
    safe. I put it in the app.
30. Delete the private file: `shred -u sign.pem`. The private key now lives only
    in Secret Manager.
31. Pick a key id such as `k1` (lowercase letters, digits, dashes).

### E. Deploy the server

32. In Cloud Shell, get the code (the `server/` folder from our GitHub repo)
    with `git clone`, then `cd` into `server`.
33. Build the image. `gcloud run deploy --source .` only finds a Dockerfile at
    the top of the folder it uploads, and ours is `server/Dockerfile` (it needs
    the repo root as build context), so use Cloud Build with the config in
    `server/cloudbuild.yaml`. From the repo root, create the image store once:
    `gcloud artifacts repositories create purchases --repository-format=docker --location=REGION`
    then build:
    `gcloud builds submit --config server/cloudbuild.yaml --substitutions=_IMAGE=REGION-docker.pkg.dev/PROJECT/purchases/server .`
34. Deploy that image (run in the repo root, no key secret needed):
    `gcloud run deploy purchase-server --image REGION-docker.pkg.dev/PROJECT/purchases/server --region REGION --allow-unauthenticated --service-account purchase-server@PROJECT.iam.gserviceaccount.com --set-env-vars AUTH=metadata,PACKAGE_NAME=com.ssi18.palmjacked,SIGNING_KEY_ID=k1,STORE=firestore,FIRESTORE_PROJECT_ID=PROJECT,TRUST_PROXY=1,PUSH_AUDIENCE=https://pending.invalid/v1/rtdn,PUSH_SA_EMAIL=pending@pending.invalid,POLL_AUDIENCE=https://pending.invalid/v1/voided-poll,POLL_SA_EMAIL=pending@pending.invalid --max-instances 3 --set-secrets SIGNING_KEY_PEM=signing-key:latest`
    The four `pending.invalid` values are stand-ins: the server refuses to start
    without those settings, and the real values need the service URL, which
    exists only after this first deploy. Until you replace them (steps 37 and
    44) the refund routes reject every caller, which is the safe side.
    `--max-instances 3` caps what a flood of requests can cost.
    Keep `TRUST_PROXY=1` only while the app calls the `run.app` URL directly;
    behind a load balancer the rate limit would see the balancer's address.
35. Public access is expected: the app calls it directly. The server itself
    rejects bad requests and checks Google's signed tokens on the refund routes.
36. Copy the service URL it prints (https://....run.app). It is safe to share.
    Also add the four push and poll settings (steps 37 and 44) with
    `gcloud run services update --update-env-vars`.

### F. Refund messages from Google (PubSub)

37. Settings to add: `PUSH_AUDIENCE` (the URL `SERVICE_URL/v1/rtdn`),
    `PUSH_SA_EMAIL` (the push account from step 40).
38. In the console open PubSub, then Topics, then Create topic. Name it
    `play-rtdn`.
39. Open the topic, then Permissions, then Add principal:
    `google-play-developer-notifications@system.gserviceaccount.com`, role
    PubSub Publisher. Save.
40. Create a service account `rtdn-push`. On the Cloud Run service open
    Permissions and give `rtdn-push` the role Cloud Run Invoker. (Not needed if the
    service is public, but harmless.) If the console asks for it, grant the
    PubSub service agent
    (`service-PROJECT_NUMBER@gcp-sa-pubsub.iam.gserviceaccount.com`) the role
    Service Account Token Creator on the `rtdn-push` account only (open that
    account, then Permissions). Never grant it on the whole project: that
    would let it act as every service account, the server's included.
41. In PubSub open Subscriptions, then Create subscription. Topic
    `play-rtdn`. Delivery type Push. Endpoint `SERVICE_URL/v1/rtdn`. Tick Enable
    authentication, pick `rtdn-push`, set audience to `SERVICE_URL/v1/rtdn`.
    Tap Create.
42. In Play Console open your app, then Monetize with Play, then Monetization
    setup. In Real-time developer notifications tap Enable real-time
    notifications. Topic name: `projects/PROJECT_ID/topics/play-rtdn`.
    Choose notifications for subscriptions and all voided purchases. Tap Send
    Test Message, then Save changes.

### G. Daily refund check (Cloud Scheduler)

43. Create a service account `poll-sa` (no roles needed).
44. Set `POLL_AUDIENCE` to `SERVICE_URL/v1/voided-poll` and `POLL_SA_EMAIL` to
    the `poll-sa` email on the Cloud Run service.
45. Open Cloud Scheduler, tap Create job. Name `voided-poll`. Frequency
    `0 * * * *` (hourly). Target HTTP, URL `SERVICE_URL/v1/voided-poll`,
    method POST, header `content-type: application/json`, body `{}`.
46. Under Auth header choose Add OIDC token, service account `poll-sa`,
    audience the same URL. Create. Tap Force run once to test.

### H. Build the app with the server URL

47. In GitHub open the repo, then Settings, then Secrets and variables, then
    Actions, then the Variables tab, then New repository variable.
48. Name `PURCHASE_SERVER_URL`, value the service URL (plain https, no quotes).
    It is not a secret, so a variable is fine.
49. Tell me, and I wire the workflow to pass it into the Android build.
    Empty means purchase checks are off.

### I. Alerts

50. In the console open Monitoring, then Uptime checks, then Create. Protocol
    HTTPS, host the service host name, path `/healthz` (it answers
    `{"ok":true}` and touches neither Firestore nor Google Play). Add an email
    alert to yourself.
51. Why it matters: if the server stays down, Google refunds unacknowledged
    purchases after 3 days. Players would lose what they paid for.
52. Also add an alert on Cloud Run 5xx errors.

### Server settings

Same list as `server/.env.example`. Missing required ones stop the server on purpose.

| Name | Meaning |
|---|---|
| `AUTH` | Required. `metadata` (recommended, keyless) or `key` |
| `PLAY_SERVICE_ACCOUNT_JSON` | Only with `AUTH=key` |
| `PACKAGE_NAME`, `SIGNING_KEY_ID`, `SIGNING_KEY_PEM` | Required. App package, receipt key id, receipt private key |
| `PUSH_AUDIENCE`, `PUSH_SA_EMAIL`, `POLL_AUDIENCE`, `POLL_SA_EMAIL` | Required. Check Google's signed refund messages |
| `STORE` | Required. `memory`, `file` or `firestore` (only firestore survives on Cloud Run) |
| `FIRESTORE_PROJECT_ID` | Required with `STORE=firestore`. The runtime service account needs Cloud Datastore User |
| `FILE_STORE_PATH` | Required with `STORE=file` |
| `PORT` | Optional, default 8080 |
| `ALLOW_TEST_PURCHASES` | Optional, test deployments only |
| `TRUST_PROXY` | Optional, set `1` on Cloud Run |
| `PLAY_LOOKUPS_PER_IP`, `PLAY_LOOKUPS_PER_INSTALL`, `PLAY_LOOKUPS_GLOBAL` | Optional. Google Play lookups allowed per minute per IP (default 60), per install (default 40) and in total (default 3000). Over the limit, the rest of a request is answered `busy` and the app retries later |

## 4. Costs

Estimates, not quotes. Prices are from Google's pages on 2026-12-08.

| Item | Free each month | Our expected use |
|---|---|---|
| Cloud Run | 2 million requests, 180,000 vCPU-seconds, 360,000 GiB-seconds | Far below the limit (estimate) |
| Firestore | 1 GiB, 50,000 reads, 20,000 writes per day (default database only) | Far below (estimate) |
| PubSub | 10 GiB of traffic | Tiny (estimate) |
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
| Reuse one token on many installs | Server limits to 10 installs per token (the install that bought is always served) | Sharing within that cap; a token is as good as the purchase, so it must stay on the device |
| Fake purchase token | Server asks Google, checks package and product | Nothing |
| Fake refund or push message | Google signed token, audience and account checked | Nothing |
| Server flooded with requests | Rate limits, 4 KB body cap | A large attack can still cost money; set a budget alert |
| Using up the Google Play API quota | Play lookups are budgeted per IP, per install and in total; answers from our own records cost nothing | A wide attack from many IPs can hit the total ceiling: real buyers then get `busy` and retry later |
| Rooted phone or patched APK | Nothing client side can stop it | Accepted: items are cosmetic. Play Integrity later if abuse shows |
| Refunded player who stays offline | Item removed on next connection | They keep it until they go online (accepted) |
| Server down for 3 days | Uptime alert (you act) | Google then auto-refunds unacknowledged purchases |
| Pending purchase completes while the app stays closed | Google's purchase push message: the server re-checks with Google, stores it and acknowledges it; the app gets its receipt on next launch | Needs the push subscription set up; without it Google refunds after 3 days |
| Leaked service account key | Least privilege roles, rotate the key | Damage within View financial data and Manage orders |
| Leaked signing key | Key id rotation: new key, new app release | Receipts from the old key keep working until the app drops it |

## 7. Testing

1. Add your account as a license tester (step 13).
2. Install the internal-test build on your phone.
3. Buy a pack. License testers are not charged real money.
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
3. The Play Console and Cloud menus change often. Re-check each step as you go.
4. The Play lookup budget is kept in memory per server instance, so the real
   ceiling is the limit times the number of instances (`--max-instances 3`).
4. The fee text in section 4 was read by an automated page reader. Confirm it
   on Google's page.

## Sources

- https://support.google.com/googleplay/android-developer/answer/16430488 (create one-time products)
- https://developers.google.com/android-publisher/getting_started (service account and Play permissions)
- https://developer.android.com/google/play/billing/getting-ready (RTDN setup)
- https://developer.android.com/google/play/billing/test (test payment methods)
- https://support.google.com/googleplay/android-developer/answer/6062777 (license testers)
- https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions (authenticated push)
- https://docs.cloud.google.com/run/docs/deploying-source-code (deploy from source; Dockerfile must be in the source root, otherwise build with Cloud Build then deploy the image)
- https://docs.cloud.google.com/build/docs/build-push-docker-image (Cloud Build with a config file)
- https://docs.cloud.google.com/run/docs/authenticating/service-to-service (metadata server on Cloud Run)
- https://cloud.google.com/run/pricing (Cloud Run free tier)
- https://cloud.google.com/firestore/pricing (Firestore free quota)
- https://cloud.google.com/pubsub/pricing (PubSub free tier)
- https://cloud.google.com/scheduler/pricing (Scheduler free jobs)
- https://support.google.com/googleplay/android-developer/answer/112622 (Google Play service fees)
