# 008: Stitch interface refinement

User brief: apply the supplied stitch_talentflow designs across the React application, use design skills, and reference LinkedIn.

## Reference hierarchy
The supplied Stitch images are the visual source for this task. LinkedIn contributes navigation grouping and social/product layout conventions. apps/web/DESIGN.md records the chosen tokens, screen families and acceptance criteria. The unrelated Resend reference in root DESIGN.md is not the style target for this task.

## Implementation
- Shared header, active navigation, accessible tools menu and mobile navigation.
- Self-hosted Vietnamese typography and shared form / button / surface styles.
- Stitch network layout with real API data, invitations and search.
- Consistent feed, messages, CV, saved jobs, notifications, profile, settings and authentication.
- Shared typography, surfaces, gutters and responsive rules for recruitment, applications, search, goals, moderation and onboarding.
- Remove production demo fallbacks and false-success interactions in the redesigned screens.
- Preserve drafts on failed submissions, fix notification hydration, print CV paper only.
- Persist theme preferences globally.

## Verification
Commands:
1. npm run test:web (includes production build and public/SEO/responsive checks)
2. npm run test:ui (uses existing production build, mocked account APIs for deterministic browser checks)

Screenshots and UI report are in test-results/redesign. These fixtures are not production seed data. Real database, email and AI integration remain separate deployment gates from SDD 002.
