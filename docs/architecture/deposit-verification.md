# Deposit evidence and rewards policy

USB `passage_observed` stays an immutable observation in the local operation journal. The snapshot exposes `passageObserved`; confirmed count remains zero and no transaction/outbox/points entry is created. Optional manual-passage mode permits another supervised inspection or finishing after the bridge verifies clearance. It does not approve material, collection or rewards, and stays disabled by default.

Current inputs do not identify PET. Simulated gate/deposit events remain available only in isolated development/mock mode with demonstration provenance. Real acceptance is uncommissioned: new USB transaction claims are rejected centrally even if `RESIDENT_POINTS_PER_BOTTLE` is configured. There is no invented review policy or automatic approval switch.

Historical receipts and balances are not rewritten. An identical existing receipt can be replayed for reconciliation; changed content conflicts. Existing pending USB claims require explicit policy/evidence review and cannot turn into newly awarded points. Operators may run `resident:review-usb-history` against a backed-up store for aggregate historical USB counts/points, without printing resident identities or altering balances. No real account database is used by regression tests.

Before real credit is enabled, approve independent deposit/collection and material evidence or a separately authenticated review workflow with documented authority, decisions and immutable audit trail. Define how ambiguous, rejected and duplicated observations are handled. Physical sensor measurements, a servo ACK and a position signal are each insufficient alone.

Local mock transactions still use atomic writes/outbox, immutable submissions, leases, bounded backoff and idempotent receipts. Offline failure never fabricates a confirmation. The observation-only path cannot enqueue new points.

Rewards remain closed until program rules exist. `REWARD_CATALOG_APPROVED=false` is the default. An approved private `REWARD_CATALOG_FILE` may supply `schemaVersion: approved-catalog-1`, a version and items with `id`, `name`, `description`, and positive integer `points`. No catalog, prices or inventory are seeded. This is a read-only catalog foundation: redemption stays server-side rejected until atomic debit, inventory, cancellation and fulfillment policies are approved and implemented.
