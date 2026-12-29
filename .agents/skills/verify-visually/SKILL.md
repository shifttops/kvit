---
name: verify-visually
description: Use after any UI change, before calling it done. Run the app yourself, exercise every state the change touches, take screenshots and actually look at them — web in a browser, mobile on iOS simulator and Android emulator.
---

# Verify visually

A UI change is not done until **you** ran it and looked at it. Never hand testing back to the
user.

## Steps

1. **Run the automated checks** of the repo you touched: type check, lint, tests.
2. **Start the app** against the **local** backend with dev users only — never production
   credentials. Use the dev URL from the repo's `AGENTS.md`/README.
3. **Drive it** with a browser tool (Playwright or Chrome DevTools MCP) for web, or the
   simulator/emulator for mobile (`adb reverse` to reach a local API on Android; don't commit env
   changes for this).
4. **Exercise every state** the change touches: empty, loading, error, success; hover, focus,
   disabled; light and dark; keyboard open (mobile); mobile 375 / tablet 768 / desktop 1440 (web).
5. **Screenshot each state and read the screenshot back.** A screenshot you did not look at is
   not verification. Compare against the Figma design if one was given.
6. **Check the console / logs** for errors and warnings.
7. **Report** what you exercised, with the screenshots. If something can't run on a simulator
   (native Google/Apple sign-in, push), cover it with a unit test and **say so** — never imply it
   was tested.

## Stop and clean up

Stop any dev server you started (by PID; confirm it's gone).
