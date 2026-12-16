# Chow Chow website

This repository publishes the static site in `website/` through GitHub Pages. Keep the meals, journal and cross-contact examples usable without an account or backend. Keep the application and its runtime configuration out of the website.

## Shared styles and typography

[The shared theme](website/assets/theme-tokens.css) defines the web color palette, font families, and type sizes. Use its semantic tokens for text, backgrounds, surfaces, actions, and focus indicators in both appearances. Use the shared type role for each element.

| Role | Size token | Default size | Typeface |
| --- | --- | --- | --- |
| Page title | `--text-title` | 28 px | Barlow Semi Condensed, 600 |
| Day number in a date picker | `--text-date-number` | 24 px | Barlow Semi Condensed, 600 |
| Section or finding heading | `--text-section` | 20 px | Barlow Semi Condensed, 600 |
| Entry or food name | `--text-entry` | 17 px | Atkinson Hyperlegible Next, 550 |
| Body copy | `--text-body` | 16 px | Atkinson Hyperlegible Next |
| Control label | `--text-control` | 15 px | Atkinson Hyperlegible Next |
| Date, group label, or metadata | `--text-meta` | 14 px | Atkinson Hyperlegible Next |

The sizes above assume a 16 px root. Use the rem tokens in web styles. Give the same information the same role across screens. Use the responsive `--text-display` and `--text-display-section` roles for the landing page headlines.

When a design needs a new reusable role, add it to the shared theme and document its purpose here in the same change. Before completing a UI change, check the rendered screen alongside an existing screen in light and dark appearances, at a narrow phone width and with enlarged text. Verify text wraps, controls stay reachable, and keyboard focus is visible. Refresh the [landing page reference](docs/design/public-landing.jpg) when an established layout changes.
