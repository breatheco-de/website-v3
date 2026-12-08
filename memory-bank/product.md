# Product context

PM-facing product truth for **Caxton** (the agentic CMS). Engineering detail lives in [engineering.md](engineering.md) and [CAXTON_ENGINEERING.md](../CAXTON_ENGINEERING.md).

**Beachhead persona:** `growth-led-site-owner` (see Audience below).

**Not site program personas.** The ids in this file describe buyers of *Caxton-the-CMS*. Do **not** reuse them on marketing-site `_product.yml` offers (Flex, AI Engineering, etc.). Caxton’s rule remains **1 persona → 1 product**: these personas belong only to this product.

---

## 1. What it is

Caxton is a **self-hosted, agentic CMS**: marketing sites live as YAML in Git you control; humans edit in place (visual / WYSIWYG on the live page); AI agents edit through MCP. Both paths share the same validation and land as commits. It runs as a lightweight Node stack on a modest VPS—no managed content database subscription. Integrations (GA4, GTM, Search Console, ads platforms, SEO research, and peers) are first-class context so staff and agents start informed instead of being briefed from scratch.

Ships as the `caxton-cms` npm package (`npx caxton-cms`), a full app checkout for contributors, and production entry via pinned CLI / release tree.

---

## 2. Why now

Site owners already use AI chat tools, but those tools do not own the site, the schema, or the marketing systems of record. WordPress still wins on “own the server / stay cheap / edit the page,” then loses on plugin risk, security surface, and agent-unfriendly content. Headless CMS wins on API purity and loses on price and “who edits without engineering.” Caxton exists to keep the WordPress-shaped economic deal and add an **operator AI** that writes through the same gates as humans—and already sees analytics, search, and ads where connected.

---

## 3. Value proposition

**Own the press. Talk to an AI that can actually run it. Never leave the page to change it. Don’t brief the stack—connect it.**

High-stakes conversations this product rehearses: “Can we ship this landing without waiting on eng?”, “Why is paid traffic not converting?”, “Fix the SEO title and the broken CTA,” “Stand up another client site without another SaaS bill.”

---

## 4. Who it’s for

| Layer | Who |
|--------|-----|
| **Company buyers** | Growth-led brands and small agencies that want sovereignty + AI ops on marketing sites |
| **Individual buyers/users** | Technical-enough owners who buy/run the box; marketers who live in the WYSIWYG |
| **Beachhead (priority)** | `growth-led-site-owner` |
| **Long-tail / vision** | Larger multi-brand orgs, deeper commerce, hosted control plane—after beachhead install + connected-truth story is sharp |

---

## 5. Jobs to be done

- **Company:** Run lead-gen (or client) sites cheaply, with humans and AI improving pages against real traffic and ads data—without WordPress entropy or headless sticker shock.
- **Owner / buyer:** One-click deploy on DigitalOcean Marketplace (private Packer snapshot first; Vendor Portal when proven), own the Droplet, connect GA4/GSC/Ads/Meta once, then ask an agent to do real work under review.
- **Marketing operator:** Change copy, sections, and SEO on the live page; trust that agent edits won’t bypass the same rules.

---

## 6. Product principles

- **Git is the content database** — portable, reviewable, no shadow CMS store for pages.
- **Dual write path** — UI and MCP share validation; agents are operators, not HTML paste.
- **In-context editing** — humans shouldn’t leave the site to change the site.
- **Connected truth over briefing docs** — integrations feed staff and agents.
- **Propose / approve where blast radius is high** — “AI can do anything” still means accountable go-live.
- **1 persona → 1 product** on sellable site offers; Caxton GTM personas stay in this memory-bank only.

---

## 7. Scope

**In:** Self-hosted marketing CMS; multi-site; visual staff edit; MCP agents; Git sync; VPS-friendly Node deploy; SEO/media/funnel/product audience for *sites running on Caxton*; integrations that ground analytics and ads context.

**Out (TBD):** Fully managed multi-tenant SaaS as the only path; enterprise RFP checklist as v1; turning Caxton into a generic app framework unrelated to marketing sites.

---

## 8. Success

Qualitative for now: beachhead owner gets a live site, in-page edits, at least one agent path, and at least one connected source of truth (e.g. Search Console or GA4) without writing a briefing doc. Package page and README speak this persona first—not five equal audiences. **Install path:** DigitalOcean Marketplace 1-Click (Packer image under `packaging/digitalocean/`; private snapshot test before Vendor Portal; Deploy link `?action=deploy`). **Engine updates on beachhead Droplets:** steward confirms **Update Caxton** in Settings → Server (prebuilt GitHub Release, atomic swap)—never silent auto-update; content stays in Git and is not the update channel. Metrics stubs: time-to-first-publish, % installs with an integration connected, agent sessions that land a valid proposal/commit.

---

## Audience (Caxton standard)

Same field shape as site `_product.yml` offer + personas ([`shared/productAudience.ts`](../shared/productAudience.ts)). Complete depth. No `short_key` (site tracking only).

```yaml
offer:
  one_liner: >-
    The agentic CMS you run on your own server—edit on the page, talk to AI that
    already knows your marketing stack, keep content in Git.
  who_its_for: >-
    Growth-led site owners, marketing operators, and small agencies who want
    WordPress-level ownership and cost with AI that can operate the site under
    the same rules as humans.
  who_its_not_for: >-
    Teams that only want a fully managed SaaS with no server; pure headless API
    consumers with no in-page editor; enterprises buying via long RFP before any
    install; builders who only want generated HTML and will never connect
    analytics or ads.
  outcomes:
    - Live marketing site on a modest VPS you control
    - Staff change pages in place without leaving the site
    - Agents propose or apply changes through the same validation as the UI
    - Analytics, search, and ads context available without re-briefing the AI
    - Content stays portable in Git
  differentiators:
    - Dual write path—admin UI and MCP share schemas, gates, and Git commits
    - YAML-in-Git source of truth; app SQLite is not the page store
    - In-context staff editing on the public site
    - Capability-gated MCP so agents are first-class operators
    - Built for connecting GA4, GTM, Search Console, ads, and SEO research as runtime context
    - Lightweight single-Node (+ Sidequest worker) deploy vs plugin-heavy CMS or expensive headless

personas:
  - id: growth-led-site-owner
    label: Growth-led site owner
    role: Economic buyer and operator of a lead-gen marketing site
    industry_or_context: >-
      SMB or lean brand where traffic, leads, and paid/organic acquisition matter;
      comfortable owning a small VPS or hiring light help to run one
    demographics: >-
      Often founder, head of growth, or technical cofounder adjacent to marketing;
      small team; budget-sensitive on SaaS sprawl
    buying_behavior: >-
      Tries npx / one-click style install; connects analytics and ads early;
      judges success by “can I and an AI improve the site this week without eng tickets”
    decision_criteria:
      - Own the server and the content (no lock-in tax)
      - Low monthly run cost vs WordPress-managed or headless CMS
      - AI can act on the real site with guardrails
      - Humans can edit on the page
      - Integrations reduce briefing, not add plugin roulette
    avatar:
      fears:
        - Paying more every year for a CMS that still needs a human integration layer
        - An AI that invents copy or metrics because it cannot see GA4 or Search Console
        - WordPress-style breakage, plugins, and security theater on a small team
        - Shipping landings only as fast as engineering tickets allow
      internal_dialogue: >-
        I want WordPress economics and ownership, but I want to talk to an AI that
        already knows my funnel and can change the site without me becoming the CMS.
      objections:
        - If install is still “be a Node engineer,” this isn’t really one-click (DO Marketplace + first-admin must stay the happy path)
        - I already have ChatGPT—why do I need another AI surface?
        - Git and YAML sound like something my marketer will refuse
        - Connecting Ads and GA4 will turn into another quarter-long project
      aspirational_identity: >-
        The owner whose site and AI share the same sources of truth—and who ships
        improvements without begging for sprint space
      jobs_to_be_done:
        - Stand up or migrate a marketing site I own
        - Connect analytics and ads once so agents start informed
        - Ask AI to improve SEO, pages, and campaigns under review
        - Keep monthly cost predictable on a small VPS

  - id: marketing-operator
    label: Marketing operator
    role: Day-to-day editor of pages, SEO fields, and campaigns on the live site
    industry_or_context: >-
      In-house marketing or content on a growth site; lives in the browser on the
      actual pages, not in the repo
    demographics: >-
      Content marketer, SEO specialist, or growth marketer; may not write TypeScript;
      cares about publish confidence and clear “what changes if I confirm”
    buying_behavior: >-
      Rarely chooses the CMS alone; adopts or rejects based on whether editing stays
      on-page and whether agent suggestions feel safe and explainable
    decision_criteria:
      - Edit without leaving the page
      - Plain-English confirmations for risky changes
      - Agents don’t silently overwrite live without a path they understand
      - SEO and content tools match how they already work
    avatar:
      fears:
        - Being forced back into GitHub PRs for every headline tweak
        - An agent publishing wrong claims or breaking layout while they get blamed
        - Admin UIs that feel like a second website detached from the real one
        - Losing draft work when someone else (or an agent) publishes
      internal_dialogue: >-
        Let me fix this section where visitors see it—and if the AI helps, I need
        to understand what goes live before I say yes.
      objections:
        - “Schema” and “MCP” sound like eng tools, not my job
        - Propose/approve will slow me down versus just editing WordPress
        - If the checklist of setup never ends, I’ll ignore the AI features
        - Design systems constrain me more than a page builder
      aspirational_identity: >-
        The marketer who ships on the real page with AI as a coworker—and never
        waits on a ticket for a copy change
      jobs_to_be_done:
        - Update copy, sections, and SEO on the live experience
        - Review agent proposals without decoding the whole platform
        - Keep brand and claims accurate when AI drafts
        - Move fast without surprise overwrites

  - id: agency-marketing-lead
    label: Agency marketing lead
    role: Technical or growth lead running marketing sites for multiple clients
    industry_or_context: >-
      Small agency or freelance studio; repeatable site ops across clients;
      margins hurt by SaaS per seat and one-off WordPress maintenance
    demographics: >-
      Agency founder, delivery lead, or senior contractor; mixes light engineering
      with client marketing outcomes; sells retainers or project + care plans
    buying_behavior: >-
      Evaluates multi-site and ops cost per client; wants one mental model and AI
      leverage they can resell as capability—not another brittle plugin stack per account
    decision_criteria:
      - Multi-site without multiplying CMS bills
      - Same edit + agent story for every client
      - Cheap VPS (or similar) economics that protect margin
      - Clear separation of client content and credentials
      - Onboarding a client site without reinventing integrations each time
    avatar:
      fears:
        - Per-client SaaS and plugin maintenance eating retainer margin
        - Inconsistent stacks so juniors cannot safely operate sites
        - AI that cannot see client Search Console or ads and invents recommendations
        - A platform that locks client content where they cannot export cleanly
      internal_dialogue: >-
        I need one lightweight stack I can stamp per client—humans edit on the page,
        AI does the grunt work, and we still own the repos.
      objections:
        - Multi-site always means enterprise pricing in disguise
        - Clients will demand WordPress because that’s what they know
        - Teaching the team Caxton is slower than staying on a familiar CMS
        - Integrations won’t be client-ready enough for paid media retainers
      aspirational_identity: >-
        The agency lead whose delivery machine is cheap, agent-assisted, and
        portable—so growth work scales without ops debt
      jobs_to_be_done:
        - Spin up or migrate client marketing sites on one platform
        - Standardize edit + agent workflows across the roster
        - Connect each client’s analytics/ads without a custom snowflake
        - Protect margin with owned infrastructure and Git-backed content
```

---

## Further reading

| Doc | Audience |
|-----|----------|
| [engineering.md](engineering.md) | Short eng stub |
| [CAXTON_ENGINEERING.md](../CAXTON_ENGINEERING.md) | Full engineering thesis |
| [README.md](../README.md) | Public overview |
| [`shared/productAudience.ts`](../shared/productAudience.ts) | Site offer/persona schema this Audience mirrors |
