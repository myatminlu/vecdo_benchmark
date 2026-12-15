Add given_name / family_name to customers (expand step)

Migration adds two nullable columns (metadata-only). New code writes the
parts and name together; rows without parts get them derived on read.
backfill-customer-names fills old rows in keyset batches of short
statements, never touches rows that already have parts, and can be re-run
after the deploy.
