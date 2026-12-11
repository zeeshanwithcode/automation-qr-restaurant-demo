# MongoDB Atlas Backup, Recovery & Data Retention Policy

## 1. Backup Strategy
- **Staging / Dev (Atlas M0/M2):** Scheduled `mongodump` backups stored in encrypted object storage before schema changes or major releases.
- **Production (Recommended Atlas M10+):**
  - Enable **Cloud Backups** with daily snapshots (retained 30 days) and **Continuous Cloud Backup (Point-in-Time Recovery)** for minute-level restore before accidental corruption.
- **Manual Snapshot Command:**
  ```powershell
  mongodump --uri="$env:MONGODB_URI" --archive="backup-$(Get-Date -Format 'yyyyMMdd-HHmm').gz" --gzip
  ```

## 2. Restore Procedure
1. Verify target cluster and ensure application writes are paused or isolated.
2. Restore from Atlas Cloud Backup snapshot (preferred) or `mongorestore`:
   ```powershell
   mongorestore --uri="$env:MONGODB_URI" --archive="backup-YYYYMMDD-HHmm.gz" --gzip --nsInclude="restaurant_automation.*"
   ```
3. Run `GET /api/health/ready` and verify `orders`, `payments`, `tables`, and `owners` counts.

## 3. Data Retention & Financial Integrity Rules
- **NEVER delete:** `Order`, `Payment`, `WebhookEvent`, or `AuditLog` records.
- **NEVER erase unpaid balances:** Inactive `TableSession` records with `outstandingBalancePaise > 0` transition to `EXPIRED_PENDING_PAYMENT` and remain preserved for owner resolution.
- **Safe Cleanup:** Only expired, revoked `AdminSession` tokens older than 30 days may be pruned if needed; financial and audit collections are retained indefinitely for accounting and compliance.
