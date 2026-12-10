# Deploying Furtu on AletCloud app hosting (no server)

Each repo becomes its own AletCloud **app**. AletCloud builds the repo's Dockerfile, runs it and serves it over HTTPS. There is no server, disk or shell to look after: the data lives in a managed PostgreSQL database and photos in a bucket.

| App name (use these exactly) | Repo | Address | Type |
|---|---|---|---|
| `furtu-api` | furtucompany/backend | `https://furtu-api.app.aletcloud.com` | Web service |
| `furtuweb` | furtucompany/furtuweb | `https://furtuweb.app.aletcloud.com` | Web service |
| `furtu-admin` | furtucompany/admin | `https://furtu-admin.app.aletcloud.com` | Web service |

**Why the names matter:** the website and admin Dockerfiles have these addresses built in as defaults. If a name is taken, or AletCloud gives an app a different address, change the defaults in that repo's Dockerfile (`NEXT_PUBLIC_*` / `VITE_*`) and the matching variables below, then redeploy.

**For every app:**
- Route path: `/`.
- No port setting is needed. Every image listens on the `PORT` AletCloud sets.
- AletCloud detects the Dockerfile and uses it in place of buildpacks. If the form still says "Cloud Native Buildpacks", choose the Dockerfile under **Advanced**.
- Link the database and bucket to `furtu-api` only.

## 1. Database and bucket

1. **Database:** create a PostgreSQL database (latest version) named `furtu-db`.
   - The free *Solo* plan works to start. It has no backups and a 10-connection limit.
   - *Pro* (150 ETB/month) adds backups. Recommended once real enquiries arrive: the admin's System page says the host keeps backups.
2. **Bucket:** create a bucket, e.g. `furtu-media`, with **Public read** turned on. AletCloud may add a prefix to the name; that's fine.

## 2. API: `furtu-api`

1. **New app:** create it from the `furtucompany/backend` repo, as a web service.
2. **Link:** link `furtu-db`, which sets `DATABASE_URL`. Link the bucket, which sets `AWS_*` and `S3_BUCKET`; the API reads those names directly.
3. **Environment variables:** generate the two secrets on your computer with `openssl rand -base64 32` and `openssl rand -hex 24`.

   ```
   PUBLIC_API_URL=https://furtu-api.app.aletcloud.com
   WEB_URL=https://furtuweb.app.aletcloud.com
   ADMIN_URL=https://furtu-admin.app.aletcloud.com
   WEB_REVALIDATE_URL=https://furtuweb.app.aletcloud.com/api/revalidate
   SESSION_SECRET=<openssl rand -base64 32>     # signs sign-in cookies, encrypts the saved mail password and two-step secrets
   REVALIDATE_SECRET=<openssl rand -hex 24>     # the website needs the same value
   DATABASE_SSL=prefer                          # TLS when the database offers it
   DATABASE_POOL_MAX=5                          # the Solo database allows 10 connections
   SEED_ON_START=true                           # first deploy only, see step 6
   BP_NODE_RUN_SCRIPTS=build                    # buildpacks: compile the API before starting it
   SEED_ADMIN_EMAIL=<owner's email>
   SEED_ADMIN_PASSWORD=<a long temporary password, 10+ characters>
   ```

   **Keep `SESSION_SECRET` safe and never change it casually:** changing it signs everyone out, and the saved mail password and everyone's two-step login can no longer be read (they would have to be set up again).
4. **Deploy.** On start, the container:
   - applies database migrations (every deploy)
   - because of `SEED_ON_START=true`: adds the starting products, coffee origins, tea grades, FAQs, contact settings, the website's own photos (media library) and the first administrator, skipping anything that exists
   - makes the bucket's photos publicly readable
5. **Check:** open `https://furtu-api.app.aletcloud.com/health`. It should show `{"status":"ok",…}`. The API explorer is at `/docs`.
6. **After the first successful deploy:** delete `SEED_ADMIN_PASSWORD` and set `SEED_ON_START=false`.

**Photos upload but don't show.** The bucket's public address is assumed to be `<endpoint>/<bucket>`, e.g. `https://s3.aletcloud.com/furtu-media`. If AletCloud shows a different public URL, set `S3_PUBLIC_URL` to it on the API **and** `NEXT_PUBLIC_MEDIA_URL` on the website. Set it before staff upload photos: each uploaded photo's full address is saved in the content.

**No CORS rule is needed on the bucket.** The admin uploads photos through the API, which checks the real file type.

## 3. Email (enquiry alerts, replies, automatic confirmation)

The website saves every enquiry in the admin whether or not email works. To send email, the API must reach a mail server:

1. **Ask AletCloud support first** whether apps may make outbound SMTP connections (ports 587 and 465). Many hosts block them to stop spam. Without this, test emails fail with a connection or timeout error.
2. Then, in the admin, go to **Email** and enter the mail server (for example your domain's mailbox provider, or a sending service such as Brevo or Mailgun), send a test email, and switch on the automatic reply if wanted. The password is stored encrypted.
3. Alternatively set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` on the API; the admin's own settings win when filled in.

Enquiry alerts go to the **Settings → Enquiry alerts to** address.

## 4. Website: `furtuweb`

1. **New app:** create it from `furtucompany/furtuweb`, as a web service.
2. **Environment variables.** AletCloud builds with Cloud Native Buildpacks, not the Dockerfile, so the `NEXT_PUBLIC_*` addresses must be set here: they are compiled in at build time.
   ```
   API_URL=https://furtu-api.app.aletcloud.com
   NEXT_PUBLIC_API_URL=https://furtu-api.app.aletcloud.com
   NEXT_PUBLIC_SITE_URL=https://furtuweb.app.aletcloud.com
   NEXT_PUBLIC_MEDIA_URL=https://s3.aletcloud.com
   BP_NODE_RUN_SCRIPTS=build
   REVALIDATE_SECRET=<same value as the API>
   ```
   With your own domain, use those addresses instead (see "Custom domain").
3. **Deploy.**
4. **Check:**
   - The website address shows the products.
   - Hiding a product in the admin removes it from the website within a second or two.
   - Sending the quote form makes an enquiry appear in the admin.

## 5. Admin: `furtu-admin`

1. **New app:** create it from `furtucompany/admin`, as a web service (the free Solo plan is enough).
2. **Environment variables** (compiled in at build time, like the website's):
   ```
   VITE_API_URL=https://furtu-api.app.aletcloud.com
   VITE_WEB_URL=https://furtuweb.app.aletcloud.com
   STORAGE_ORIGIN=https://s3.aletcloud.com
   BP_NODE_RUN_SCRIPTS=build
   ```
   After the deploy, the build log should print `[furtu-admin] API <your API address>`. If it shows a different address, the variables did not reach the build.
3. Open the admin address, sign in with the seed account, then change the password (**Account**) and turn on two-step login.

## 6. Staff accounts when nobody can sign in

Administrators add staff, reset passwords and turn off someone's two-step login in the admin (**Users**). If no administrator can sign in, run the staff tool from your computer against the database:

1. In the database settings, turn on **public access**, and copy the external connection string.
2. In the backend folder (after `npm ci`):
   ```bash
   DATABASE_URL='<external connection string>' DATABASE_SSL=prefer npm run staff -- list
   DATABASE_URL='<external connection string>' DATABASE_SSL=prefer npm run staff -- reset-password <email>
   DATABASE_URL='<external connection string>' DATABASE_SSL=prefer npm run staff -- reset-two-step <email>
   DATABASE_URL='<external connection string>' DATABASE_SSL=prefer npm run staff -- add someone@furtutrading.com "Their Name" editor
   ```
   It needs only `DATABASE_URL` (and `DATABASE_SSL`). New passwords are printed once; share them privately.
3. Turn public access off again.

## Releases

- **Automatic deploys:** pushing to `main` on GitHub redeploys that app, if auto-deploy is on in the app settings. Otherwise press **Deploy**.
- **Migrations:** they run automatically when the new API version starts. Keep schema changes additive, because the old version keeps serving until the new one is healthy.
- **Rollback:** redeploy the previous commit from the app's deploy history.
- **Backups:** besides the database plan's backups, an administrator can download a full JSON copy from **System** at any time (photos stay in the bucket).

## Custom domain

Furtu uses **furtu.org**: the website on `furtu.org`, the API on `api.furtu.org` and the admin on `admin.furtu.org`.
1. **Add the domains:** in each app's settings, add its domain (`furtuweb`: `furtu.org` and `www.furtu.org`), then add the TXT and A (or CNAME) records AletCloud shows at the domain's DNS provider.
2. **API variables:** `PUBLIC_API_URL=https://api.furtu.org`, `WEB_URL=https://furtu.org`, `ADMIN_URL=https://admin.furtu.org`, `WEB_REVALIDATE_URL=https://furtu.org/api/revalidate`.
3. **Website variables:** `API_URL` and `NEXT_PUBLIC_API_URL` = `https://api.furtu.org`, `NEXT_PUBLIC_SITE_URL=https://furtu.org`.
4. **Admin variables:** `VITE_API_URL=https://api.furtu.org`, `VITE_WEB_URL=https://furtu.org`.
5. Redeploy all three. `admin.furtu.org` and `api.furtu.org` are the same site, so the sign-in cookie works. Staff sign in again after a domain change (the cookie belongs to the API's address).

## Costs (AletCloud list prices, before VAT)

| | Plan | ETB/month |
|---|---|---|
| Admin app (least traffic) | Solo | free |
| API and website | Pro, 360 each | 720 |
| Database | Solo / Pro (with backups) | free / 150 |
| Bucket, 5 GB | | 50 |
| **Total** | | **≈ 770 to 920** |

Check current prices in the AletCloud console before ordering; these are the list prices used for LENS.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| API log: `Invalid environment variables` | A variable from step 2 is missing or too short; the log names it |
| API log: connection or TLS errors | Check the database is linked; `DATABASE_SSL=prefer` falls back to a plain connection inside AletCloud's network |
| `too many connections` | Lower `DATABASE_POOL_MAX`, or move to the Pro database |
| Admin: "This request did not come from the Furtu admin." | `ADMIN_URL` on the API doesn't match the admin's real address exactly (no trailing slash) |
| Admin login works but the next page asks you to sign in again | Same as above, or the browser blocks the API's cookie: the admin and API must both be on `*.app.aletcloud.com` (or both on your own domain) |
| Website changes appear late | `REVALIDATE_SECRET` differs between the API and the website, or `WEB_REVALIDATE_URL` is wrong |
| Photo upload fails / System says storage cannot be reached | Bucket not linked, or `AWS_*` / `S3_BUCKET` wrong |
| Test email: timeout or connection refused | Outbound SMTP is blocked; see step 3 |
| Enquiry form: "Too many requests" for everyone | AletCloud's proxy chain changed: set `TRUSTED_PROXY_HOPS` (default 1) so the visitor's real address is used |
