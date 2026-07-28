# Asian Elite Hotel School — Website

Website for **Asian Elite Hotel School**, a TVEC-registered hospitality and
culinary training school in Colombo, Sri Lanka (Reg. No. P01/0912). Programmes in
Professional Cookery, Bakery & Patisserie, Food & Beverage and Front Office, with
placement at star class hotels.

**Live:** https://asian-elite-hotel-school.ryansebastiane.workers.dev

## Pages
| File | Page |
|------|------|
| `index.html` | Home |
| `about.html` | About the school |
| `courses.html` | Courses and fees |
| `register.html` | Registration / enrolment |
| `contact.html` | Contact |
| `404.html` | Not found |

## Structure
```
├── *.html            # the site, plain HTML, no build step
├── css/style.css     # design system + all components
├── js/main.js        # nav, counters, form validation and submission
├── src/worker.js     # Cloudflare Worker: serves the site, handles /api/*
├── wrangler.toml     # deploy config
├── .assetsignore     # what must NOT be published — keep this exhaustive
└── assets/
    ├── *.webp        # generated, what the site actually serves
    └── original/     # source photography, excluded from the deploy
```

## Run locally

Plain static, no build step:

```bash
python3 -m http.server 8080   # forms will fail — no /api backend
```

With working forms:

```bash
npx wrangler dev
```

## Deploy

```bash
npx wrangler deploy
```

See **[DEPLOY.md](DEPLOY.md)** for form submissions, secrets, abuse protection
and the `asianelitehotelschool.lk` DNS cutover (which is still outstanding and
affects the school's email — read before touching DNS).

## Notes

- Forms POST to the worker and are persisted to KV before any notification is
  attempted, so an enquiry is never lost. Each submission returns a reference
  number to the visitor.
- Email notification is **not yet enabled** — see DEPLOY.md.
- Photography by Hashan Lokuge Photography.

## Contact
- **Phone:** 077 730 5244
- **Address:** 14/3 Frances Road, Wellawatte, Colombo 6

---
Built by [NeuroMonkey](mailto:neuromonkey.ai@gmail.com) and
[Ghost Protocol](https://ghosts.lk).
