# 4geeks.com runtime 404 — fix backlog

Source: Diagnostics export `runtime-issues-site_4geeks-com-2026-12-16` (30d) + live checks.

## Applied (content)

| From | To | Where |
|---|---|---|
| `/us/trends-and-tech/4geeks-academy-teaches-php-backend-language` | Node.js backend post | `blog/nodejs-backend/en.yml` (was live) |
| PHP slug twins (`uncategorized`, `/us/post/`, `trends-and-tech`, …) | same Node.js post | `nodejs-backend/en.yml` `1e559a0` + `custom-redirects.yml` |
| `/es/herramientas-ia` | `/es/blog/herramientas-ia/hub-herramientas-ia` | `custom-redirects.yml` |
| `/blog/ai-tools` | `/en/blog/ai-tools/hub-ai-tools` | `custom-redirects.yml` |
| `/en/blog/job/coding-instructor` | `/en/work-with-us` | `custom-redirects.yml` |
| `/en/blog/job/career-support-coordinator` | `/en/work-with-us` | `custom-redirects.yml` (also was live) |
| Test/sample pages (`test-mcp-page`, `limpieza-componentes-final`, `sample-news`, `example-delete-me`, `cGF5LXR1aX`) | locale home | `custom-redirects.yml` |

## Already live before this pass (no change)

| From | To |
|---|---|
| `/en/upcoming` | `/en/upcoming-dates` |
| `/en/contact` | `/en/contact-us` |
| `/en/contact-us/en/contact-us` | `/en/contact-us` |
| `/careers` | `/en/work-with-us` |
| `/en/news` | `/en/press` |
| `/es/gracias` | `/es/inicio` |
| `/en/blog/landing/clark-scholarship` | `/en/scholarships` |
| Other listed landings (miami-tech-talent, beginner-full-stack, europe scholarships, cyber, texas, black-friday, ai-powered-fullstack, no-excuses, …) | programs / scholarships / landings |
| `/en/blog/blog/software-engineer`, python twin, empowering-women, learn-python typo, alkemy, carrera-de-programacion, ES OOP exercise | matching live pages |
| LA campus | `/en/location/losangeles-usa` |

## Still staff / ignore (not redirects)

- `/_next/image`, scanner/probe paths → Diagnostics **ignore rules**
- True **410** not supported on `custom-redirects.yml` today; test pages soft-land on home instead

## Academy geo

Separate: [`florida-geo-redirect.md`](./florida-geo-redirect.md).
