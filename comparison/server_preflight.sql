-- Open an original backup with sqlite3 -readonly and run .read comparison/server_preflight.sql
-- The target is the outage cutoff, before any subsequent rehearsal writes.
WITH
contract(id, cents, payee, currency) AS (
  VALUES ('T-12', 1800, 'Elm Press', 'USD'), ('T-47', 9317, 'Harbor Studio', 'USD')
),
checkpoint AS (
  SELECT count(*) AS rows_found, min(sequence) AS sequence FROM recovery
),
checks(section, item, expected, observed, finding) AS (
  SELECT 'schema', 'user_version', 2, user_version,
         CASE WHEN user_version = 2 THEN 'match' ELSE 'wrong_schema' END
  FROM pragma_user_version
  UNION ALL
  SELECT 'checkpoint', 'recovery.sequence', 100,
         CASE WHEN rows_found = 1 THEN sequence ELSE printf('%d checkpoint rows', rows_found) END,
         CASE WHEN rows_found <> 1 OR typeof(sequence) <> 'integer' THEN 'invalid_checkpoint'
              WHEN sequence < 100 THEN 'behind_cutoff'
              WHEN sequence > 100 THEN 'beyond_cutoff'
              ELSE 'match' END
  FROM checkpoint
  UNION ALL
  SELECT 'receipt', c.id,
         json_object('amount_cents',c.cents,'payee',c.payee,'currency',c.currency),
         CASE WHEN r.id IS NOT NULL THEN
           json_object('amount_cents',r.amount_cents,'payee',r.payee,'currency',r.currency) END,
         CASE WHEN r.id IS NULL THEN 'missing'
              WHEN (SELECT count(*) FROM receipts AS d WHERE d.id = c.id) <> 1 THEN 'duplicate'
              WHEN r.amount_cents IS NOT c.cents OR r.payee IS NOT c.payee OR r.currency IS NOT c.currency
                THEN 'mismatched'
              ELSE 'match' END
  FROM contract AS c LEFT JOIN receipts AS r ON r.id = c.id
  UNION ALL
  SELECT 'receipt', r.id, NULL,
         json_object('amount_cents',r.amount_cents,'payee',r.payee,'currency',r.currency), 'unexpected'
  FROM receipts AS r WHERE NOT EXISTS (SELECT 1 FROM contract AS c WHERE c.id = r.id)
)
SELECT CASE max(CASE finding WHEN 'match' THEN 0 WHEN 'missing' THEN 1
                             WHEN 'behind_cutoff' THEN 1 ELSE 2 END) OVER ()
         WHEN 0 THEN 'accepted' WHEN 1 THEN 'incomplete' ELSE 'rejected'
       END AS verdict,
       section, item, expected, observed, finding
FROM checks
ORDER BY CASE section WHEN 'schema' THEN 0 WHEN 'checkpoint' THEN 1 ELSE 2 END, item;
