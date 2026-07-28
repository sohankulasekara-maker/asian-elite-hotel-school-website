# Asian Elite Hotel School — deployment and operations

## What is live

| | |
|---|---|
| URL | https://asian-elite-hotel-school.ryansebastiane.workers.dev |
| Platform | Cloudflare Worker with static assets |
| Account | Ghost Protocol — ryansebastiane@gmail.com (`30dd019ff046ded24a375882b4b630b5`) |
| Worker | `asian-elite-hotel-school` |
| KV namespace | `AEHS_SUBMISSIONS` (`3e77cdba11c948939af937000b011eb1`) |

The site is still plain static HTML/CSS/JS. Open `index.html` in a browser and
it works exactly as before — the worker only intercepts `/api/*`.

> It was briefly deployed to the `fijigroup` Cloudflare account, which gave it a
> `*.fijigroup.workers.dev` address. The school has nothing to do with Fiji
> Group, so it was moved to the Ghost Protocol account and the worker and its KV
> namespace were deleted from `fijigroup`. Do not redeploy it there.
>
> This URL is a staging address either way. The end state is
> `asianelitehotelschool.lk` — see the DNS section below.

## Deploying

```bash
npx wrangler deploy
```

Everything at the repo root is published **except** what `.assetsignore` lists.
That file is the security boundary: anything not listed there is publicly
fetchable. Keep `src`, `wrangler.toml`, `.dev.vars`, `.wrangler` and
`assets/original` in it.

Local development:

```bash
npx wrangler dev          # full site + working forms on :8787
python3 -m http.server    # static only, forms will fail to reach /api
```

## Where form submissions go

Both forms POST JSON to the worker. Every submission is written to KV **first**,
then a notification is attempted. Nothing depends on email being configured, so
an enquiry cannot be lost because a notifier was down.

- `POST /api/enquiry` — contact form. Reference prefix `AE-E`.
- `POST /api/register` — registration form. Reference prefix `AE-R`.

Each visitor gets a reference number (e.g. `AE-R-260728-4I1Q`) on screen. Quote
it back to them when you call.

### Reading submissions

```bash
curl https://asian-elite-hotel-school.ryansebastiane.workers.dev/api/submissions \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

Optional `?kind=enquiry` or `?kind=registration`. Returns newest first.
Without a valid token this returns 401.

## Secrets

Set with `npx wrangler secret put <NAME>`. All are optional except `ADMIN_TOKEN`,
which is already set.

| Secret | Effect if unset |
|---|---|
| `ADMIN_TOKEN` | `/api/submissions` always returns 401 |
| `RESEND_API_KEY` | No email notification; submissions still stored in KV |
| `NOTIFY_EMAIL` | Same — nowhere to send to |
| `NOTIFY_FROM` | Falls back to Resend's shared onboarding sender |

**Email is not switched on yet.** Submissions are being captured, but nobody is
notified automatically — someone has to check `/api/submissions`. To turn email
on, get a Resend API key, verify the school's sending domain, then set
`RESEND_API_KEY`, `NOTIFY_EMAIL` and `NOTIFY_FROM`.

## Abuse protection

- Hidden honeypot field. Filled in means the submission is dropped, but the
  response still looks successful so bots do not learn they were caught.
- 8 submissions per IP per hour, then 429.
- Server-side validation of every field; the browser is never trusted.
- Strict CSP, HSTS, nosniff, `frame-ancestors 'none'` on every response.

If the API is ever unreachable, the forms fall back to a prefilled WhatsApp
message to 077 730 5244 rather than silently failing.

## Connecting asianelitehotelschool.lk

**This is not done yet, and it needs a decision, because it touches the
school's live email.**

DNS sits at ClouDNS. Verified record set as of 2026-07-28:

| Record | Value |
|---|---|
| `NS` | `pns101–104.cloudns.net` |
| `A` (apex) | none — the site has never been connected |
| `www` | none |
| `MX` | `0 mail.mymailportal.lk` → CNAMEs to `mail.postale.io` (AWS) |
| `TXT` (apex) | `v=spf1 mx ~all` |
| `_dmarc` | `v=DMARC1; p=none; rua=mailto:dmarc-reports@asianelitehotelschool.lk` |
| DKIM | none found on the common selectors (default, mail, dkim, selector1/2, google, k1) |

Mail is LK Domain Registry's bundled "Mymail" service, which is Postale.io
underneath. Those four mail records are what must survive any migration.

A Cloudflare Worker custom domain requires an active Cloudflare zone, and
**CNAME (partial) setup — keeping ClouDNS as primary and proxying only some
hostnames — needs a Business plan.** On Free or Pro, moving the nameservers to
Cloudflare is the only way to serve this domain from Cloudflare. A
non-Cloudflare domain also cannot simply CNAME to a Cloudflare one. So the
options really are:

**Option A — move the zone to Cloudflare (recommended).**
1. Add `asianelitehotelschool.lk` as a site in the Cloudflare account.
2. Let Cloudflare import the existing records, then **verify the MX record and
   every other record was carried over** before changing anything.
3. Change nameservers at the registrar from ClouDNS to the Cloudflare pair.
4. Once active, add the custom domain to the worker:
   `npx wrangler deployments domains add asianelitehotelschool.lk`
5. Re-test mail delivery to the school's address.

**Option B — stay on ClouDNS and keep the site on GitHub Pages.**
Add the four GitHub Pages A records on `@` (185.199.108–111.153) and a `www`
CNAME to `sohankulasekara-maker.github.io`. Mail is untouched. **The forms will
not work** on that host, because the `/api/*` worker is not there.

Option B is only worth doing as a stopgap. The whole point of this pass was to
stop enquiries being lost, and Option B reintroduces that.

### Sequence it around the mailbox

LK Domain Registry emailed the domain contact on 2026-07-24 saying the domain is
verified and the school must now **create the mailbox themselves** at
`https://rs.domains.lk/myaccountlogin`. So the mailbox may not exist yet, which
is why there is no DKIM record to find.

Do it in this order:

1. **School creates the mailbox first.** The registry warns the initial
   username cannot be changed afterwards, so use a role address
   (`info@`, `hello@`, `enquiries@`) rather than a person's name.
2. **Re-check DNS afterwards** and capture whatever Postale publishes,
   especially a DKIM selector. Migrating before this means migrating an
   incomplete record set.
3. **Then** move the nameservers, recreating MX, SPF, DMARC and DKIM exactly.
4. Attach the Worker custom domain and re-test mail in both directions.

That mailbox is also the right value for `NOTIFY_EMAIL`, which is what switches
on enquiry alerts for the forms. The two open items close together.

## Things worth knowing

- `html_handling = "none"` and `run_worker_first = true` in `wrangler.toml` are
  both load-bearing. Without the first, every `/page.html` link 307-redirects.
  Without the second, static assets bypass the worker and lose the security
  headers, and `/` stops resolving to `index.html`.
- Source photography lives in `assets/original/` and is excluded from the
  deploy. The site serves generated `.webp` variants (`-sm` 800w, `-lg` up to
  1600w). Regenerate with ImageMagick if the school supplies new photos.
- Photos are credited to Hashan Lokuge Photography in the file watermarks.
