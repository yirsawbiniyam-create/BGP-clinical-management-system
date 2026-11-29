# Security Specification - BGR Police ID & Health Department System

## 1. Data Invariants
- Police Digital ID records (`ids`) remain restricted: only `approved` and non-deleted active records can be verified or linked into the Clinic system.
- Clinic Medical Card numbers (`00001`, `00002`, ...) are strictly unique per Police ID (`police_id_number`) so duplicate cards cannot be issued.
- Public waiting room queue display (`clinic_queue_display`) NEVER stores patient names, phone numbers, or clinical diagnoses — only `card_number`, `queue_number`, `current_stage`, `stage_status`, `assigned_room`, and `assigned_doctor_name`.
- Duty attendance (`clinic_attendance` with `mode == 'duty'`) requires an existing Admin-registered `clinic_duty_roster` entry for that `staff_id` and `duty_date`.
- Pharmacy stock (`clinic_inventory`) cannot drop below `0` on dispensing.
- `clinic_users` passwords are stored as PBKDF2-SHA-256 hashes (auto-upgraded on first login if seeded or legacy).
- Admin credentials (`admin` / `admin` initial seed) and asset uploads (`police_logo`, `health_logo`, `bgr_flag`, `eth_flag`) are restricted to authenticated `Administrator` profiles.

## 2. The "Dirty Dozen" Payloads (Denial Tests)
1. **Identity Spoofing**: Creating a `clinic_visits` or `print_logs` document claiming another user's UID or bypassing profile verification.
2. **Privilege Escalation**: A non-Admin clinic staff user attempting to create or modify `clinic_duty_roster` or `clinic_users` roles.
3. **PII Leak on Waiting Screen**: Attempting to inject patient `full_name_am` or `diagnosis` into `clinic_queue_display` (blocked by `hasOnly(...)`).
4. **Unapproved Police ID Linkage**: Linking a `pending` or `deleted` Police ID to issue a medical card.
5. **ID Poisoning**: Injecting >128 char or special-character document IDs into `clinic_*` collections.
6. **Unauthorized Duty Clock-In**: Attempting to record `mode: 'duty'` attendance without a matching `clinic_duty_roster` entry.
7. **Resource Exhaustion**: Sending >1MB payloads into text fields (`chief_complaint`, `clinical_notes`, etc.).
8. **Negative Inventory Bypass**: Updating `clinic_inventory.quantity` to `< 0`.
9. **Ghost Fields / Shadow Update**: Adding unexpected keys like `isVerified: true` to `clinic_patients` or `clinic_inventory`.
10. **Unauthorized Asset Tampering**: Non-admin user overwriting `assets/police_logo` or `assets/bgr_flag`.
11. **Inactive Staff Access**: Disabled (`active: false`) clinic user attempting mutations.
12. **Bulk Credential Scraping**: Unscoped `list` query on `clinic_users` or `users` without `limit <= 1` by non-admins.
