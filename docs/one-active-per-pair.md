# One active signal per pair + reserved gold slot

Approved 29 Dec 2026 after the board showed 14 active signals with
opposite calls live together and no gold signal (crowded out).

## Rule (approve_and_insert_signal -> one_active_decision)
- No open call on the pair: allowed.
- Open call TP-protected (TP1/2/3 hit, still running): never
  superseded; new setup blocked (`protected_active_signal_exists`).
- Opposite direction at >= existing score: regime flip — newest wins,
  old call marked CLOSED / SUPERSEDED after the new one is stored.
  Lower score: blocked (`conflicting_active_signal_lower_score`).
- Same direction: only score +4 refreshes the call; otherwise blocked
  as duplicate (no churn).
- Opposite directions never sit ACTIVE/UPCOMING together, any strategy.

Superseded rows stay visible in Results / Recent Outcomes with a grey
"Superseded" badge and are excluded from wins, losses, win rate and R
(`supersededCount` reported separately). They do not spend a daily slot.

## Cleanup
`dedupe_open_signals()` runs on startup seed import and after
`/signals-import`: per symbol keep protected > ACTIVE > score > newest,
supersede the rest. Seed history updated the same way (14 active -> 7
active, 7 superseded, gold -1R closed and BTC TP1 protected preserved).

## Reserved gold slot
- XAU/USD scans first in Strategy A/B/C.
- Gold bypasses the daily cap and session-slot reserve (bounded by
  one-active-per-pair).
- Strategy A non-gold active cap is MAX-1 while no gold call is open,
  so a slot is always waiting for gold; gold itself is cap-exempt and
  the scan never breaks before reaching it.
