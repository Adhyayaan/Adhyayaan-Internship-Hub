# Schema migrations

Schema changes are version-controlled SQL files that an operator reviews and approves. Nothing applies them automatically:
- no deploy runs `db push` any more;
- no process changes its schema at startup;
- `scripts/deploy-production.sh` refuses to start a commit while its databases are behind it.

Each service has its own database, and its migrations live in `deploy/migrations/<service>/`, in the order given by `meta/_journal.json`. The first migration is `0000_baseline.sql`. The ledger in each database is `adhyayaan_ops.schema_migrations`, which records the service, tag, file hash, plan hash, who applied it and when.

## Changing a schema (developer)

1. Edit the Drizzle schema in `lib/db/src/schema/`. If the table's owner changes, also update `artifacts/api-server/src/services/data-ownership.ts`. Then regenerate the per-service schema files:
   `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tools/service-data-access.mts`
2. Generate a migration for each service whose tables changed:
   `SERVICE=learning pnpm --filter @workspace/db run migrations:generate --name add_log_tags`
3. Read the generated SQL. Prefer additive changes: new tables, new nullable columns, or columns with defaults. That way the previous release still runs on the new schema, and a rollback is just a deploy of the old commit. Never edit a migration that has been applied anywhere; add a new one.
4. `pnpm local setup` applies it locally, using the same tool and the same files. Run the suites.
5. Commit the SQL and the `meta/` files with the schema change. CI fails if the schema and the migrations disagree (the "Migrations match the schema" step).

## Applying in production (operator)

```bash
sudo /etc/apps/adhyayaan-production/scripts/production-migrations.sh status
sudo /etc/apps/adhyayaan-production/scripts/production-migrations.sh plan
```

`plan` prints every pending statement and a **plan hash** that covers exactly those files.

1. Review the plan. The reviewer is not the author of the change.
2. Take a backup of the affected databases: `sudo -u postgres pg_dump -Fc adhyayaan_prod_<service> > ...`
3. Apply:

   ```bash
   sudo /etc/apps/adhyayaan-production/scripts/production-migrations.sh apply --approve <plan hash> --by "<operator name>"
   ```

4. Deploy the commit: `scripts/deploy-production.sh <sha>`. Its `check` now passes.

`apply` runs only the plan you approved. If any pending file changed after you ran `plan`, the hash no longer matches and nothing is applied.

How a migration runs:
- Each migration runs in its own transaction, as the service's owner group (`SET ROLE adhyayaan_prod_<service>_owner`), with a 10-second lock timeout. A failure rolls that migration back completely and records nothing.
- Afterwards, the runtime role gets row access to every table, and only row access: it can never alter or drop them.

The tool refuses three situations, which `tests/migrations.test.ts` covers:
- an applied file whose content changed;
- an applied migration that is missing from the repository, meaning the database is newer than the code;
- a pending migration ordered before one that is already applied.

Locally, `pnpm local setup` approves the plan itself; that is the only place approval is automatic.
