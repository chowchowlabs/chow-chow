# Chow Chow design system

Apply these rules to every new or revised user-facing screen and component, including Studio on desktop and mobile, the iPhone web view, native app surfaces, sign-in, dialogs, and empty states. Start with the existing component that does the same job. Carry its reading order, control behavior, and spacing into the new screen. Use the mobile references below for navigation and interaction.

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

The sizes above assume a 16 px root. Use the rem tokens in web styles and scalable text styles with Dynamic Type for native iPhone UI. Give the same information the same role across screens. A food name, for example, uses the entry role on both Home and Journal.

When a design needs a new reusable role, add it to the shared theme and document its purpose here in the same change. Before completing a UI change, check the rendered screen alongside an existing screen in light and dark appearances, at a narrow phone width and with enlarged text. Verify text wraps, controls stay reachable, and keyboard focus is visible. Refresh the relevant reference under `docs/design/` when an established layout changes.

## Mobile interaction and layout

Follow the ChatGPT mobile interaction style for Studio and its iPhone web view.

- Let the conversation use the full screen with small safe-area-aware margins. Show replies directly on the canvas and place user messages in rounded bubbles.
- Keep the menu at the upper left and live conversation at the upper right. Put navigation, profile switching, settings, chat history and search in the hidden left drawer. Separate groups with space. Keep rows free of divider lines.
- Place thumbs up and thumbs down directly below each completed answer. Leave 8 px from the final text line box to the icons. Align the first icon with the reply text and space control centers 24 px apart. Align the resting composer and messages on the same side margins. Put reporting and secondary answer actions behind the adjacent three-dot menu.
- Show the icon-only bottom navigation directly below the floating composer whenever the text field is unfocused, including with an unfinished draft. Hide the bar while the text field has focus. After sending, dismiss the keyboard and show the tabs below the 46 px composer while the reply runs. Start with one compact row. While editing, give text the full width above the attachment, dictation and send controls. Let the field grow to about six lines and scroll internally after that. Keep the controls reachable and preserve drafts when opening the menu.
- Use rounded filled surfaces and whitespace for meal cards. On mobile Home, show the latest saved meal with one equally weighted row per food. In Journal, show the selected day’s entries newest first, grouped by time of day, with each meal’s foods in the same type size and weight. Group untimed entries separately. Display an occasion such as Lunch or Snack only when recorded for that meal. Keep time-of-day headings independent of meal occasions. Use the two-column tiles for the meal picker and multi-day collections. Give ingredient reviews, portion details and confirmation actions the full width. Allow long food names to wrap.
- Keep keyboard focus visible and icon controls labeled. Check changes in light and dark appearances at narrow phone widths, including a long draft, a meal with long names and the drawer open and closed.

The [Home and daily Journal reference](docs/design/mobile-meal-journal.png) shows the latest meal and the day grouped by time.

The [mobile journal reference](docs/design/mobile-journal.png) shows the drawer, meal review and meal tiles with sample data.

The [reply-in-progress reference](docs/design/mobile-composer.png) shows the floating composer, stop control and bottom tabs. The [reply actions reference](docs/design/reply-actions.png) shows the two rating buttons and the open reporting menu.

## Journal and Insights

The [Journal and Insights reference](docs/design/mobile-journal-insights.png) shows the implemented mobile screens with sample entries. Journal opens on the selected day. Keep dates and filters behind labeled controls and put secondary destinations in the mobile drawer. Insights has two views, For you and Trends. Link supported findings to their evidence period, and let the reader open the original journal day from a trend.

## Date selection, switches and detail views

- Expand date selection directly below the date label, in the page’s reading column. The disclosure moves the entries or chart down. Keep the selected period visible while collapsed. Use the same panel on Journal, Trends and Meal composition.
- Show seven generous day buttons with weekday, day number and an indicator for logged entries. Give each day a full spoken date, selected state and a touch target of at least 44 × 44 px. At large text sizes let the strip scroll horizontally. Keep period navigation, the calendar and custom ranges accessible inside the picker. Selecting a date returns focus to its label.
- Use the shared `view-switch` for a choice between views. Insights, Library sections and results, chart views, and date periods use the same filled selection and text role. Keep labels visible at larger text sizes. Put secondary filters immediately below their trigger.
- Use the same chart header, close button, segmented control and reading roles in Journal and Library. Keep food and recipe names in the entry role, metadata muted, and method results on one rounded surface.
- The [shared Studio components](studio/patient-studio/components.css) define these patterns. The public site and Studio consume the same theme tokens. The [public landing page](docs/design/public-landing.jpg) uses the responsive `--text-display` and `--text-display-section` roles for its editorial headlines. Match the native adaptive colors in the iPhone asset catalog to those tokens and use Dynamic Type for native text.

The [mobile selection and chart reference](docs/design/mobile-selection.png) shows the date picker, Library and inflammation chart.
