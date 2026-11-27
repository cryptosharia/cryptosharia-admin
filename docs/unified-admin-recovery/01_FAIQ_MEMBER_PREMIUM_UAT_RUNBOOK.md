# Member-Premium UAT Runbook (Mar'ie Faiq)

## 1. Entitlement & Scope Model

CryptoSharia Academy does **not** use a single `premium` scope or automatic payment-to-Academy sync. Access is granted explicitly per learning scope via `academy_grants` (`Hak Akses Siswa` in Unified Admin), bounded by `state = 'active'` and `starts_at <= now() <= expires_at`.

### Active Production Scopes (24 total)

| Subject | Scope IDs |
| --- | --- |
| Analisis Fundamental | `fundamental-l1`, `fundamental-l2`, `fundamental-l3`, `fundamental-l4`, `fundamental-l5`, `fundamental-l6` |
| Fikih Muamalah | `muamalah-l1`, `muamalah-l2`, `muamalah-l3`, `muamalah-l4`, `muamalah-l5`, `muamalah-l6` |
| Analisis Teknikal | `technical-l1`, `technical-l2`, `technical-l3`, `technical-l4`, `technical-l5`, `technical-l6` |
| Web3 & Blockchain | `web3-l1`, `web3-l2`, `web3-l3`, `web3-l4`, `web3-l5`, `web3-l6` |

## 2. Admin Preparation Procedure

1. Confirm Mar'ie Faiq's registered **normal member** account (`role = member`, **not** `admin`/`super_admin`).
2. Log in to `https://admin.cryptosharia.id` as an authorized administrator (`super_admin` or `admin`).
3. Open **Academy CMS -> Hak Akses Siswa** (`/academy/grants`).
4. Search for Faiq's account by name or email.
5. Grant the approved scopes (e.g. a temporary **7-day** UAT window from `starts_at` to `expires_at`).
6. To revoke after UAT (or test revocation), click **Cabut / Revoke** on the grant row in `/academy/grants`.

## 3. Member UAT Checklist (`https://academy.cryptosharia.id`)

- [ ] **UAT-01 Login:** Faiq logs in as a normal `member` account.
- [ ] **UAT-02 Catalog Visibility:** Public curriculum catalog displays subjects, levels, and chapters.
- [ ] **UAT-03 Accessible Lessons:** Published lessons covered by granted scopes open and play YouTube video.
- [ ] **UAT-04 Restricted Lessons:** Lessons outside granted scopes (or `draft`/`review`/`archived`) are blocked.
- [ ] **UAT-05 Progress & Completion:** Saving lesson progress and marking a lesson complete persists across refresh.
- [ ] **UAT-06 Resume Learning:** Returning to Academy resumes from saved progress.
- [ ] **UAT-07 Mobile & Session:** Responsive layout works on mobile; logout clears session cleanly.
- [ ] **UAT-08 Grant Revocation:** After Admin revokes a grant in `/academy/grants`, previously accessible restricted lesson media is denied on refresh/API call.

## 4. Defect Reporting Format

```text
Test case ID:
Feature:
Device:
Browser:
Steps to reproduce:
Expected result:
Actual result:
Screenshot:
Severity (P0/P1/P2/P3):
```
