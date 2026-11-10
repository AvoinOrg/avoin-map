Unified building discovery consumes the Infra direct GIS unified-search-v1 contract.
The two schemas are exact copies of the mounted producer package
`avoin-server-infra/secondary/avoin-map-geocoding/` (2026-11-10).

SHA-256:
- unified-search-v1.schema.json: 569c0b948bcab61bac76f3ee035316b9c85f41e37b5e2111a04492ffc48b094c
- canonical-search-v1.schema.json: c55afa529f335428b4f4f11d43b738be657450bf19075cd7586d6774238e1250

Both local schema IDs and x-text are required. No network schema resolution,
coercion, defaults or removal of unknown fields is permitted. The client deliberately
fixes the eligible building dataset; other search consumers remain unchanged.
Results are ordered source observations, never confirmed identity or saved state.
The consumer must explicitly choose and independently confirm the exact key.

Source: https://geosearch.avoin.org/v1/search; contract and attribution remain
owned by Infra. Preserve returned attribution/coverage in the UI. Do not log,
persist or cache input, keys, cursors or payloads. No automatic retry or fallback.
