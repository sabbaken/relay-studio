# Relay API

- This NestJS app uses TypeORM and SQLite. Put schema changes in `src/database/migrations/` and register them in `src/database/database.options.ts`.
- Keep public banner delivery and event handling separate from authenticated Studio writes. Draft edits must preserve the published snapshot until publication.
- Keep SQLite and uploaded media together under `RELAY_DATA_DIR`. Root `pnpm test` exercises the real API against temporary databases.
