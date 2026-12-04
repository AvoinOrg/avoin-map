# Onboarding panels

`OnboardingPanel` is a controlled, nonmodal Base UI popover anchored to an existing
HTMLElement (use a callback ref stored in state). It never creates another trigger.
Use `useOnboardingSequence({ journeyId, steps, scopeKey, onEnd })` for a bounded run.

The caller supplies content, stable ordered IDs/page counts, target refs, eligibility
and activation. Call `start(isOnboardingTargetAvailable(firstTarget))` after initial
registration; an unready start does not consume the run. Render the active tip only,
key the panel by tip ID, and wire `selectTip`, `dismiss`, and
`onTargetLost={() => cancel('target-lost')}`. Pass `tipIndex`, `tipCount` and
`selectTip` to `tipNavigation` for directly selectable journey marks. Explicit
within-tip pagination can still wire `advance`, `previousPage`, `pageIndex`,
`pageCount` and `isLast` through `navigation`. Session/eligibility loss calls
`cancel('eligibility-lost')`.
Pass the current route or owner scope as `scopeKey` to cancel on scope changes.

Completion, close/Escape, target loss and cancellation are terminal for that owner
and journey identity. Array allocation, rerenders, session refresh and target
reappearance do not restart it. Replay requires an explicit new `journeyId`, then
another start. Keep definitions stable throughout an active run. `onEnd` fires once
per terminated identity. Back moves only within the current tip.

The hook does not persist anything. Retain its owner/result above route remounts
when that lifetime is required. First-use detection, durable completion and session
policy belong to F107.3/F107.4; these modules do not implement production Energy
integration. Common code has no applet, authentication, router or storage dependency.

Opening/new tip focuses the selected journey mark, an explicit pagination control,
or the close control when there is no footer.
Page changes retain the current control. Close, Escape and final completion focus
a still-available target. Route/session/target-loss cleanup and unmount never restore
focus into an old route. Outside/focus-out dismissal is disabled by default so users
can keep interacting with the page; opting in ends the run without stealing focus
from the newly focused element.

The body uses Figma's light fill, 5px radius and 12px/18px Arimo typography. The
optional footer adds natural height for selectable journey marks or explicit pagination.
`sx` can set `--onboarding-background` and style `data-onboarding-content` and
`data-onboarding-icon`; final viewport bounds remain enforced. Collision placement
and arrows follow Base UI's resolved side. Long content scrolls above the footer.

Review at `/fi/dev/component-fixtures/onboarding-panels/{open-journey,saved-buildings,account,
multipage,compact-help,session-journey}` (replace `fi` with `en` for English). Session
simulation is fixture-local. The replay button is the only activation reset.
