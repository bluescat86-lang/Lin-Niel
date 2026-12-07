# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths must reject reads and writes.
2. **Public Showroom vs. Private Leads & Cloud Media**:
   - `vehicles`, `accessories`, `catalogs`, `knowledge_base`, and `site_settings` are readable publicly ONLY when `isPublished == true` (admin can read drafts). Writes are strictly restricted to verified admins (`request.auth.token.email_verified == true` and primary admin email `bluescat86@gmail.com` or `admins/{uid}`).
   - `cloud_media` stores permanent verified images and chunked PDFs (`base64Data <= 750KB`), allowing `get` only by exact ID when `isPublished == true`, disallowing public `list`, and restricting writes strictly to verified admins.
   - `ai_controls` stores the manual live AI kill-switch (`aiManualPaused`) and monthly alert threshold, readable at `global` and writable strictly by verified admins.
   - `leads` contain customer PII (`customerName`, `phone`, `lineId`). Public visitors may create a new lead only with `status == 'new'` and server timestamp `createdAt == request.time`, and CANNOT read, list, update, or delete any lead.
3. **Strict Shape & Size Bounds**: Every document enforces exact `hasAll` and `hasOnly` keys, bounded string lengths, numeric ranges (`>= 0`), bounded arrays (`<= 20`), and regex-hardened document IDs (`^[a-zA-Z0-9_\-]+$`).
4. **No List-Query Lookups**: `allow list` rules evaluate `resource.data` and token claims directly without `get()` or `exists()`.
5. **Immutable Timestamps & Identity**: `createdAt` on leads cannot be spoofed or modified; `admins` self-escalation is blocked unless verified primary admin.

## 2. Dirty Dozen Payloads (Must All Yield PERMISSION_DENIED)
1. Unauthenticated write to `/vehicles/rav4` -> Denied (`request.auth == null`).
2. Signed-in non-admin (`user@example.com`, `email_verified: true`) write to `/vehicles/rav4` -> Denied (`!isAdmin()`).
3. Unverified admin email spoof (`bluescat86@gmail.com`, `email_verified: false`) write to `/vehicles/rav4` -> Denied (`email_verified != true`).
4. Shadow field injection on `/vehicles/rav4` (`extraAdminFlag: true`) -> Denied (`hasOnly` check).
5. Poisoned oversized ID `/vehicles/${'a'.repeat(300)}` -> Denied (`isValidId`).
6. Invalid type on `/vehicles/rav4` (`startingPrice: "free"`) -> Denied (`is number`).
7. Unauthenticated `get` or `list` on `/leads` -> Denied (PII isolation).
8. Authenticated non-admin `get` on `/leads/lead-1` -> Denied (`!isAdmin()`).
9. Public `create` on `/leads/lead-1` with `status: 'completed'` -> Denied (`status == 'new'` invariant).
10. Public `create` on `/leads/lead-1` with forged `createdAt` timestamp -> Denied (`createdAt == request.time`).
11. Non-admin self-registration into `/admins/attackerUid` with `role: 'admin'` -> Denied.
12. Draft scraping via `list` on `/vehicles` where `isPublished == false` by non-admin -> Denied (`resource.data.isPublished == true`).
