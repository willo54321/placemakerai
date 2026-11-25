# Comparison table — evidence

Evidence for every competitor cell in `Compare.tsx`. Researched 2026-11-19 from live public
sources (and Wayback copies where noted). UK CAP Code (rules 3.33–3.44) requires comparative
claims to be verifiable — re-check a row here before changing its cell, and re-run the whole
check before relying on the table months later. Absence findings ("–") come from a thorough
search of public documentation, not a vendor statement; the table's footnote says so.

## Zencity (formerly Commonplace)

**Status:** commonplace.is 301-redirects to zencity.io/uk (live redirect seen 2026-11-19; Wayback
shows it still serving 2026-06-06, redirecting by 2026-08-17). Help centre article 246
"Commonplace x Zencity – Unified Platform" (updated 2026-10-30) confirms all Commonplace
customers move to the unified Zencity platform, "Summer 2026". G-Cloud 15 supplier: "Commonplace
(powered by Zencity)". Customer sites move to engage.zencity.io/{org}. Help centre:
help-centre.commonplace.is (still documents the Commonplace-era product; help.zencity.io returned
403 to us — Wayback copies used).

| Row | Cell | Evidence |
|---|---|---|
| Maps — pins, lines, areas | ✓ | help-centre.commonplace.is/en/articles/155 "Map as a question" (upd. 2026-10-28): "possible to invite respondents to draw a line or draw a polygon". G-Cloud 15 local-plan listing 606209734712467: "drop a pin, draw a polygon". (Article 202, upd. 2026-10-20, still says line/polygon "coming soon" for advanced maps — conflicting; we give them the ✓.) |
| Surveys and forms | ✓ | G-Cloud 15 listing 495463073587716: "Interactive surveys: skip logic, voice, image poll, pin-drop, ideas wall". zencity.io/uk/product/ask. |
| AI themes/sentiment linked to responses | ✓ | TrendsAI — articles 138, 207, 230: topic classification, sentiment, summaries with "key examples … with quotes", "See answers" filtered list. |
| Mailing lists / updates | ✓ | Article 95 (news to subscribers), 92 (group emails); zencity.io/uk/product/communicate ("email and text updates"). |
| Embedded in your own website | Partial | Hosted model: article 159 (`yourproject.commonplace.is`, custom domain on request), article 246 (one unified URL per organisation). Embed: article 34 (upd. 2026-11-12) "Commonplace Embed … works like an Iframe … map and proposal surveys"; no multilingual, thank-you page opens off-site. |
| Built-in guided map tours | – | Not found: full help-centre sitemap (158 articles), G-Cloud 15 listings, zencity.io/uk product pages, archived commonplace.is/platform pages. Nearest: navigation maps, "survey stories" (content steps in surveys), VU.CITY 3D. G-Cloud mentions map "stories" undefined — named in the footnote. |
| Stakeholder register / influence-interest / log | Partial | No register, matrix or per-stakeholder log found in any source above. Has respondent groups (article 92), invite-only "Commonplace Select" for a stakeholder list (article 69), respondent detail page of their comments, REST API to export to CRMs (article 246). Given Partial on that basis. |
| Shared threaded email inbox | – | Replies are to on-platform comments only (article 35: "only the author … is sent an email"). Resident questions → project contact or support@commonplace.is (help.commonplace.is/article/108). G-Cloud "inbox management" = social media (Zencity 360). |
| Log by copying in project address | – | Nothing found; nearest is CSV/XLSX import of offline contributions (article 7). |
| Private construction reports, photos, resolution | Partial | Blog "developer series #2 construction phase" (16/04/24, Wayback): Tottenham Hale heatmap set up "so residents could flag any construction issues". Photos via media question, "shown publicly, after … automated moderation" (article 157). No status/resolve workflow found. |
| Planning & engagement consultancy | Partial | G-Cloud 15: "Dedicated engagement expert helps you shape goals, content and outreach", "Engagement strategy defined and documented", research analysts' reports. Included in subscription; no standalone consultancy / Lot 3 listing found. |

**Their strengths (not in the table — know them before a sales call):** scale ("reached 26% of
the UK population … over 15 million responses", article 246); sentiment heatmaps, GIS layers,
masterplan overlays, VU.CITY 3D; translation into 19 languages incl. Welsh; WCAG 2.2 AA, ISO
27001, B Corp; representative surveys, social/news listening (Listen), PlanApps.

## Go Vocal (formerly CitizenLab)

Sources: govocal.com and support.govocal.com fetched live 2026-11-19; G-Cloud 15 listing
876502081494544 (documents 30 Jan 2026 — the G-Cloud 14 "CRM: User management & mailing"
listings now 404); public source github.com/CitizenLabDotCo/citizenlab at commit `2bcee54`
(master, 2026-11-19) — "GH" below.

| Row | Cell | Evidence |
|---|---|---|
| Maps — pins, lines, areas | ✓ | govocal.com/platform-features/mapping: "Dropping pins", "Drawing polygons", "Drawing lines". support 527600 (2026-10-09). GH `back/app/models/custom_field.rb` L85-88 `point line polygon`. |
| Surveys and forms | ✓ | govocal.com/platform-features/surveys. |
| AI themes/sentiment linked to responses | ✓ | support 527580 (2026-08-10): summaries of ideas/comments/surveys; sentiment "positive or negative"; "Summaries include clickable references to original inputs". |
| Mailing lists / updates | ✓ | govocal.com/engage "Send email campaigns"; G-Cloud 15 "targeted mailing" (registered users only). |
| Embedded in your own website | – | Hosted destination: support 527651 (2026-04-15) "hosted at a URL like yourname.govocal.com" or a custom domain; G-Cloud 15 "White label platform". Only outbound embed is a widget that "displays ideas or projects" and links to the platform — support 527645 (2026-07-03); GH `front/app/containers/Admin/tools/messages.ts` L41 "attract people to this platform". No documented embed of the map or survey itself. Named in the footnote. |
| Built-in guided map tours | – | Not on toolbox/mapping/plans pages; no tour/storymap/flyTo code in GH beyond a help link to Esri StoryMap. Map config = single centre/zoom + layers (GH `custom_maps/.../map_config.rb`). A client could iframe a third-party story map, hence "built-in" in the row. |
| Stakeholder register / influence-interest / log | Partial | G-Cloud 15 categorised "Customer relationship management": "user management, communications, and targeted mailing". support 527589 (2026-08-04): manual/smart groups of registered users. No notes, non-user contacts, organisations or influence fields (GH user model). Do NOT claim "no CRM". |
| Shared threaded email inbox | – | support 527651: reply-to emails "are directed to Go Vocal, but we do not monitor or respond to them". GH `back/config/application.rb` L11 `# require "action_mailbox/engine"` — no inbound mail; email webhooks are delivery status only. |
| Log by copying in project address | – | As above — no inbound email processing. |
| Private construction reports, photos, resolution | Partial | Issue reporting ("Mängelmelder"): case study govocal.com/case-studies/neckarsulm-issue-reporter-community-engagement (2026): geotagged photo, routing, one-click status, "Reports remain publicly visible". Generic civic issues, not construction-specific. Do NOT claim they lack issue reporting. |
| Planning & engagement consultancy | Partial | govocal.com/plans: "1 advisory and 1 strategic session per year" (Standard), more on higher tiers; govocal.com/government-success: Government Success Manager, practitioner community. No standalone consultancy service found. |

**Their strengths (not in the table):** 16+ participation methods (participatory budgeting,
voting, proposals, assemblies); FormSync paper digitisation; Esri/ArcGIS, Power BI, API, SSO;
translation into 27 languages; WCAG 2.2 AA, ISO 27001; hundreds of governments in 20+ countries
(UK: Cambridge, NHS England, Southwark, Newham, Wigan, Wokingham). Their repo is source-available
under a commercial licence (not open source); a separate AGPL edition exists.
