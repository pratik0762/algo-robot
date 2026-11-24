# Paytm Money OAuth 2.0 Flow & Session Lifecycle

## 1. Overview
Paytm Money Open API implements OAuth 2.0 authorization code flow. Because tokens are valid until 06:00 AM IST of the following morning without refresh tokens, authentication is managed automatically via backend redirect capture.

---

## 2. Sequence Diagram

```
+----------+             +--------------+             +-------------+             +---------------+
|  Browser |             | Algo Backend |             | Paytm Login |             |  PostgreSQL   |
+----------+             +--------------+             +-------------+             +---------------+
     |                          |                            |                            |
     | 1. Connect Paytm Money   |                            |                            |
     |------------------------->|                            |                            |
     |                          | 2. Generate random state   |                            |
     |                          |-------------------------------------------------------->|
     |                          | 3. Redirect to login URL   |                            |
     |<-------------------------|                            |                            |
     |                                                       |                            |
     | 4. User enters credentials & TOTP                     |                            |
     |------------------------------------------------------>|                            |
     |                                                       |                            |
     | 5. Redirects to /api/paytm/auth/callback?requestToken=...&state=...                |
     |------------------------->|                                                         |
                                | 6. Validate & consume one-time state                    |
                                |-------------------------------------------------------->|
                                | 7. pm.generate_session(requestToken)                   |
                                |------------------------------------>|                   |
                                | 8. Returns accessToken & publicToken|                   |
                                |<------------------------------------|                   |
                                | 9. Vault AES-256 encrypted tokens                       |
                                |-------------------------------------------------------->|
                                | 10. Auto-trigger WebSocket & callbacks                  |
                                | 11. Return auto-closing success HTML                    |
     |<-------------------------|                                                         |
```

---

## 3. Endpoints

### `GET /api/paytm/auth/login`
- Query Params: `state` (optional).
- Returns: HTTP 307 Redirect to `https://login.paytmmoney.com/merchant-login?apiKey={apiKey}&state={state}`.

### `GET /api/paytm/auth/callback`
- Query Params: `requestToken`, `state`.
- Consumes state from database to protect against CSRF and replay attacks.
- Automatically exchanges `requestToken` for access tokens via `PMClient.generate_session()`.
- Emits `window.postMessage({ type: 'PAYTM_AUTH_SUCCESS' }, '*')` and returns auto-closing confirmation page.

### `GET /api/paytm/auth/status`
- Safe status query that returns masked credentials (`masked_key: "abc...123"`), session status, and token expiry time without revealing raw secrets.

### `POST /api/paytm/auth/logout`
- Revokes active session, terminates WebSocket connection, and securely removes vaulted token cache.
