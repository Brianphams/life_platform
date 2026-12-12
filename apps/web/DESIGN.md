# TalentFlow interface specification, 21 October 2026

## Source and direction
- Primary reference: user-provided stitch_talentflow portal, network, CV builder, saved jobs screenshots.
- Secondary reference: LinkedIn navigation information architecture (https://www.linkedin.com/help/linkedin/answer/a525089).
- Existing React/Next architecture and native CSS retained. No PHP introduced.
- Product style: light cool neutral canvas, indigo accent, white surfaces. Be Vietnam Pro is self-hosted. Phosphor icons are used for new navigation and network components.
- Design variance 4, motion 2, density 5. No ornamental motion; reduced-motion support remains.

## Shared foundation
72px desktop header; searchable navigation for feed, network, jobs, messages, notifications. Keyboard-operable tools menu, current route indication, Escape and outside-click dismissal. Mobile uses a fixed bottom bar with safe-area spacing. Primary content max-width 1240px; 24px desktop / 16px mobile gutters. Surface radius 12px, input/button radius 8px. Text colors #17213a / #596579, accent #4f46e5. Real destination links replace placeholder legal/pricing links.

## Screen families
- Home, jobs, job/company detail: reference hero and job cards, shared search, readable content widths.
- Network: invitation list and two-column people grid, right contextual guidance, real API counts and empty states.
- Feed: three-column professional feed, composer, recent/popular ordering, contextual discovery links.
- Messages: conversation list and thread, stacked mobile layout; failed sends restore the draft.
- CV: editing and paper preview, sticky desktop preview, stacked mobile, explicit sample loading, completeness without unsupported ATS promises.
- Saved jobs / notifications: tabs, real collections, honest failed mutations and empty states.
- Profile / authentication / settings: shared forms, profile cover treatment, desktop settings navigation, active sections.
- Applications / recruiter / goals / onboarding / moderation / search: common surfaces, headings, fields, responsive gutters and spacing.

## Acceptance criteria
- Desktop and mobile pages do not horizontally overflow.
- Header and menu links point to existing routes; keyboard focus is visible.
- No Google Fonts stylesheet request, self-hosted fonts with swap behavior.
- Empty API data must not become fabricated posts, conversations, connections, saved jobs or notifications.
- Mutation failures display an error and do not announce success; message and post drafts remain available.
- Preview test data belongs in tests, not production fallback branches.
- Existing public SEO, forms, print flow and API contracts remain usable.

## Scope of validation
See tests/typescript/web-smoke.mjs and tests/typescript/ui-redesign.mjs. Browser fixtures verify interface behavior and error recovery; they do not replace end-to-end verification against a real database or mail/AI services.
