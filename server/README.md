# Smart Meter Texas intake

The static site defaults to client-reviewed email. It does not submit a form to GitHub or retain a database on the visitor's computer. The client must send the message. The email address in the site settings is the recipient.

## Optional direct submission

Run the service on a private host with Node.js 24.2+ and persistent encrypted storage. Use a dedicated service account. Keep the database, backups and any exports outside the web root and repository. Restrict access to staff who handle requests.

1. Run `node --test server/intake.test.mjs` with SITE_ORIGIN unset.
2. Start the service with `SMT_DATA_DIR=/var/lib/mora-intake node server/intake.mjs`. Set SITE_ORIGIN to the exact HTTPS origin if moving from GitHub Pages. Port 8787 is bound to loopback by default.
3. Publish only POST and OPTIONS for /smt through an HTTPS reverse proxy with rate limits, a 16 KiB body limit and request body logging disabled. Origin checks are not authentication. Do not expose the storage directory.
4. Set SMT_ENDPOINT in the site config to the full HTTPS endpoint ending in /smt. Test with synthetic data in staging. Confirm the stored request, consent, and handling of retries before releasing. Update the privacy notice with the storage location, retention policy and contact details before accepting live submissions.

For manual review use a restricted local SQLite client on the host. The service has no public read route or notification service. Check for new requests regularly.

```sql
SELECT id, received_utc, status, json_extract(details, '$.fullName') AS name
FROM requests WHERE status = 'new' ORDER BY received_utc;
```

Open the selected record by ID to view the details. Confirm the customer and meter information before initiating a request through your authorized Smart Meter Texas provider account. The form records a request only. Verify approval in SMT before retrieving any usage. Update status manually and remove completed records and backups according to your retention policy.
