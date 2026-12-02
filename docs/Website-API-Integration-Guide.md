# TapMind CRM — Website Integration API

For whoever implements the form-submit code on **dev.tapmind.com** (and production, once live). These endpoints let the "Get Started" inquiry form and the "Publisher Yield Notes" newsletter form send data directly into the CRM.

Companion document: `Website-Form-CRM-Integration-Plan-v3.docx` (the original plan/architecture, for background).

---

## 1. Base URL & Authentication

```
Base URL: https://<crm-api-domain>/api
```

There is no user login on the marketing site, so these endpoints don't use normal token-based auth. Instead, every request must include a shared secret header:

```
X-Website-Key: <the key TapMind gives you>
```

**Ask TapMind for this key before you start** — it's an environment variable on their server (`WEBSITE_API_KEY`), not something you generate yourself. Requests without a correct key get `401 Unauthorized`. If TapMind hasn't configured the key yet, you'll get `503 Service Unavailable`.

Store this key server-side if at all possible (e.g. proxy the submit through your own backend). If the form must submit directly from the browser, the key will be visible in your client-side JS — that's expected and accounted for on the CRM side (see the honeypot field below), just don't treat it as a true secret.

### CORS
Your domain(s) need to be allow-listed on the CRM side before browser-based requests will succeed. Send TapMind the exact origin(s) you'll submit from (e.g. `https://dev.tapmind.com`, and later your production domain).

### Rate limit
**10 requests per minute per IP address**, shared across all three endpoints below. Exceeding it returns `429 Too Many Requests`. This shouldn't be reachable by a normal visitor — it's there to blunt scripted abuse.

---

## 2. Honeypot field (required on every request)

Every endpoint below checks for a spam-trap field. **Include a field named `website` in your form that is:**
- Present in the HTML
- Visually hidden from real users (e.g. `position: absolute; left: -9999px` — not `display: none` or `type="hidden"`, which some bots skip)
- Never filled in by a real visitor

If that field arrives non-empty, the CRM silently returns `{ "ok": true }` **without actually saving anything** — this is intentional, so a bot gets no signal it was caught. Just make sure your own form never accidentally populates it.

---

## 3. `POST /public/website-leads` — "Get Started" inquiry form

### Headers
```
Content-Type: application/json
X-Website-Key: <shared key>
```

### Request body

| Field | Type | Required | Notes |
|---|---|---|---|
| `firstName` | string | **Yes** | |
| `lastName` | string | **Yes** | |
| `email` | string | **Yes** | Must be a valid email format |
| `companyName` | string | **Yes** | Maps to "Company / app name" on the form |
| `country` | string | No | Free text |
| `mediationPlatform` | string | No | See suggested values below |
| `monthlyAdRequests` | string | No | See suggested values below |
| `integrationPath` | string | No | See suggested values below |
| `message` | string | No | Free text |
| `hearAboutUs` | string | No | "Where did you hear about us" — free text, e.g. `LinkedIn`, `Google Search`, `Referral` |
| `source` | string | No | Which page/form the submission came from — a short label like `Homepage`, `Contact Page`, `Get Started Page`, not a URL |
| `website` | string | No | **Honeypot — see Section 2. Leave empty on real submissions.** |

All the dropdown fields (`mediationPlatform`, `monthlyAdRequests`, `integrationPath`) are stored as plain text on the CRM side — there's no strict enum validation, so send whatever label text your dropdown uses. For consistency with what TapMind's team expects to see, the suggested values (matching the current live form) are:

- **`mediationPlatform`**: `AppLovin MAX`, `Google AdMob`, `Unity LevelPlay`, `Google Ad Manager`, `In-house / custom`, `None yet`
- **`monthlyAdRequests`**: `Under 10M`, `10M – 100M`, `100M – 500M`, `500M – 1B`, `1B+`
- **`integrationPath`**: `Custom Adapter`, `In-App Orchestration SDK`, `GAM ID`, `VAST Tags`

### Example request

```bash
curl -X POST https://<crm-api-domain>/api/public/website-leads \
  -H "Content-Type: application/json" \
  -H "X-Website-Key: <shared key>" \
  -d '{
    "firstName": "Jane",
    "lastName": "Doe",
    "email": "jane@publisherco.com",
    "companyName": "Publisher Co",
    "country": "United States",
    "mediationPlatform": "Google AdMob",
    "monthlyAdRequests": "10M – 100M",
    "integrationPath": "GAM ID",
    "message": "Looking to switch our mediation stack this quarter.",
    "hearAboutUs": "LinkedIn",
    "source": "Get Started Page",
    "website": ""
  }'
```

```js
// Browser fetch example
await fetch('https://<crm-api-domain>/api/public/website-leads', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Website-Key': '<shared key>',
  },
  body: JSON.stringify({
    firstName, lastName, email, companyName,
    country, mediationPlatform, monthlyAdRequests, integrationPath, message, hearAboutUs,
    source: 'Get Started Page',
    website: '', // honeypot — must stay empty
  }),
})
```

### Responses

| Status | Body | Meaning |
|---|---|---|
| `200` | `{ "ok": true }` | Success (or silently-dropped spam — see Section 2) |
| `400` | `{ "error": "First name, last name, work email, and company/app name are required." }` | A required field was missing |
| `400` | `{ "error": "Enter a valid email address." }` | Email failed format validation |
| `401` | `{ "error": "Unauthorized" }` | Missing/incorrect `X-Website-Key` |
| `429` | `{ "error": "Too many requests. Please try again shortly." }` | Rate limit hit |
| `503` | `{ "error": "This endpoint is not configured yet." }` | TapMind hasn't set `WEBSITE_API_KEY` on their end yet |
| `500` | `{ "error": "Could not process your submission. Please try again." }` | Something failed server-side — safe to show the user a generic retry message |

The response body never contains any internal CRM data (no IDs, no record details) — treat every `200` as "submission received," nothing more.

---

## 4. `POST /public/newsletter-subscribe` — newsletter sign-up forms

There are **two separate mailing lists** the site can submit to this same endpoint, distinguished by the `type` field: the **"Publisher Yield Notes"** popup and the plain **"Newsletter"** sign-up elsewhere on the site. The same email address can be subscribed to both independently — send the correct `type` for whichever form the visitor used.

### Headers
Same as above (`Content-Type`, `X-Website-Key`).

### Request body

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | string | **Yes** | Must be a valid email format |
| `type` | string | No | `"Publisher Yield Notes"` or `"Newsletter"`. Defaults to `"Newsletter"` if omitted or not one of these two exact values — **send it explicitly** so submissions land against the right list. |
| `name` | string | No | Not collected by the current live forms, but supported if you add a name field later |
| `source` | string | No | Same as above — a short page label, not a URL |
| `website` | string | No | **Honeypot — must stay empty** |

### Example request

```bash
curl -X POST https://<crm-api-domain>/api/public/newsletter-subscribe \
  -H "Content-Type: application/json" \
  -H "X-Website-Key: <shared key>" \
  -d '{
    "email": "reader@publisherco.com",
    "type": "Publisher Yield Notes",
    "source": "Newsletter",
    "website": ""
  }'
```

### Responses

Same status/shape pattern as Section 3 (`200 { ok: true }`, `400` for a missing/invalid email, `401`/`429`/`503`/`500` identical to above). Re-submitting the same email **for the same `type`** is safe and expected — it won't create a duplicate or error, it just re-confirms that subscription (useful if someone unsubscribed and changes their mind). Submitting the same email for the *other* `type` creates a separate subscription, not a duplicate.

---

## 5. `POST /public/newsletter-unsubscribe`

For an unsubscribe link/page on the site (e.g. a one-click link from a newsletter email).

### Headers
Same as above.

### Request body

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | string | **Yes** | |
| `type` | string | No | `"Publisher Yield Notes"` or `"Newsletter"`. **Omit it to unsubscribe the email from both lists at once** — only include it if the unsubscribe link is specific to one list. |

### Example request

```bash
curl -X POST https://<crm-api-domain>/api/public/newsletter-unsubscribe \
  -H "Content-Type: application/json" \
  -H "X-Website-Key: <shared key>" \
  -d '{ "email": "reader@publisherco.com" }'
```

### Responses

| Status | Body |
|---|---|
| `200` | `{ "ok": true }` — always, even if that email was never subscribed. This is intentional: an unsubscribe page should never reveal whether a given address is/was on the list. |
| `400` | `{ "error": "Email is required." }` |
| `401` / `429` / `503` | Same as above |

---

## 6. Implementation checklist

- [ ] Get the `X-Website-Key` value from TapMind
- [ ] Confirm your submitting domain(s) are added to the CRM's CORS allow-list
- [ ] Add a hidden honeypot field named `website` to both forms (visually hidden, not `display:none`/`type=hidden`)
- [ ] Client-side required-field validation before submitting (mirrors Section 3's required list) — the API also validates, but don't rely on a round-trip for basic UX
- [ ] Handle `429`/`500` with a generic "please try again" message — don't surface raw error text to the visitor
- [ ] Test a real submission end-to-end, then confirm with TapMind that it shows up correctly on their side (Leads list for the inquiry form, Newsletter Subscribers for the footer form)
- [ ] If/when the newsletter emails actually go out, wire the unsubscribe link/page to Section 5
