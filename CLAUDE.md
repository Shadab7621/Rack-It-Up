# Obex (Rack It Up) - project rules for Claude

Read `README.md` and `progress.md` first. These rules apply to this repo only.

## Model and quota policy (quota is limited until the hackathon ends)
- **Default model: Sonnet.** Use it for normal coding, UI building, tests, git, docs and small fixes.
- **Escalate to Opus only for genuinely hard problems:** a bug still unexplained after two focused attempts, a risky cross-module design decision, or a security/verifier correctness question. Do it by calling the Agent tool with `model: "opus"` and a self-contained prompt, once, then return to Sonnet. Never run long sessions on Opus.
- Before escalating, load the `advisor` skill (`.claude/skills/advisor/SKILL.md`) for the decision rules and effort levels.
- Do not spawn subagents for work you can do inline. No "just in case" reviews, no repeated full-page screenshot loops.
- Run the cheapest check that proves a change: one targeted pytest file, then the full suite once before committing.

## Workflow rules
- Never commit or push to `main`. Work on a feature branch and open a PR (see README section 11).
- Commit through the OxCode agent for the bonus track (`oxcode "<commit task>"`).
- Update `progress.md` after every push.
- If `engine/patch.py` or any demo `.tf` fixture changes, regenerate the Gemini cache (`engine/cache/`) with the API key, or offline demos show PARTIAL.
- Never commit `.env` or API keys.

## UI rules
- Design source of truth: `web/DESIGN.md` (create it before building UI). Look: clean, developer-grade, light-first, one semantic colour each (red = blocked, green = verified, amber = cost). No gradients/glow filler.
- Use the design skills in this order: `interface-design` + `taste-skill`, then `dataviz` for charts, `frontend-ui-engineering` to build, `design-deslop` and `design-review` to finish, `playwright-cli` for one verification pass.
- Approved libraries for the redesign: shadcn/ui, motion, GSAP (+ScrollTrigger), Lenis, React Bits (2-3 components max), three.js (hero only, lazy-loaded, with a static fallback for mobile and reduced motion).
