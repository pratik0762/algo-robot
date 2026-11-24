# Paytm Money Token Security & Credential Protection

## 1. Principles of Token Protection
1. **Never Log Sensitive Credentials:**
   - `api_key`, `api_secret`, `access_token`, `public_access_token`, and `read_access_token` are strictly omitted from standard logs.
   - Any status returned to frontend uses `mask_credential()` producing masked strings (e.g. `PM_KEY_***` or `abc...xyz`).

2. **Authenticated Encryption at Rest (AES-256-GCM):**
   - Both disk token caches (`backend/app/data/.paytm_token_cache.json`) and PostgreSQL credential records are symmetrically encrypted using authenticated AES-256-GCM via `encryption_service`.
   - Master key is configured via `ENCRYPTION_MASTER_KEY` (32-byte hex string).

3. **In-Memory Thread Safety:**
   - Centralized singleton `PaytmMoneyAuthService` protects token read/write operations using `threading.RLock`.

4. **One-Time OAuth State Verification:**
   - Generated state tokens have a 10-minute validity window and are deleted immediately upon consumption, preventing CSRF or replay attacks.

5. **Token Expiration Policy:**
   - Paytm Money tokens expire daily at 06:00 AM IST.
   - When a session expires, the system gracefully enters `STANDBY` mode and prompts for re-authentication rather than generating false session heartbeats.
