# Chow Chow mobile design

Follow the ChatGPT mobile interaction style for the Studio and its iPhone web view. Use the Chow Chow colors and typefaces defined in `studio/patient-studio/theme.css` in both appearances.

- Let the conversation use the full screen with small safe-area-aware margins. Show replies directly on the canvas and place user messages in rounded bubbles.
- Keep the menu at the upper left and live conversation at the upper right. Put navigation, profile switching, settings, chat history and search in the hidden left drawer. Separate groups with space. Keep rows free of divider lines.
- Place thumbs up and thumbs down directly below each completed answer. Leave 8 px from the final text line box to the icons. Align the first icon with the reply text and space control centers 24 px apart. Align the resting composer and messages on the same side margins. Put reporting and secondary answer actions behind the adjacent three-dot menu.
- Show the icon-only bottom navigation directly below the floating composer whenever the text field is unfocused, including with an unfinished draft. Hide the bar while the text field has focus. After sending, dismiss the keyboard and show the tabs below the 46 px composer while the reply runs. Start with one compact row. While editing, give text the full width above the attachment, dictation and send controls. Let the field grow to about six lines and scroll internally after that. Keep the controls reachable and preserve drafts when opening the menu.
- Use rounded filled surfaces and whitespace for meal cards. On mobile Home, show the latest saved meal with one equally weighted row per food. In Journal, show the selected day’s entries newest first, grouped by time of day, with each meal’s foods in the same type size and weight. Group untimed entries separately. Display an occasion such as Lunch or Snack only when recorded for that meal. Keep time-of-day headings independent of meal occasions. Use the two-column tiles for the meal picker and multi-day collections. Give ingredient reviews, portion details and confirmation actions the full width. Allow long food names to wrap.
- Keep keyboard focus visible and icon controls labeled. Check changes in light and dark appearances at narrow phone widths, including a long draft, a meal with long names and the drawer open and closed.

The [Home and daily Journal reference](docs/design/mobile-meal-journal.png) shows the latest meal and the day grouped by time.

The [mobile journal reference](docs/design/mobile-journal.png) shows the drawer, meal review and meal tiles with sample data.

The [reply-in-progress reference](docs/design/mobile-composer.png) shows the floating composer, stop control and bottom tabs. The [reply actions reference](docs/design/reply-actions.png) shows the two rating buttons and the open reporting menu.

## Journal and Insights typography

Use the shared type roles in `studio/patient-studio/theme.css` for both appearances. At the default 16 px root size, page titles use 28 px Barlow Semi Condensed at weight 600. Section and finding headings use the same family at 20 px, weight 600. Use Atkinson Hyperlegible Next for entry names (17 px, 550), body copy (16 px), controls (15 px), and dates, group labels, and metadata (14 px). Use the rem tokens in CSS so the hierarchy follows the reader’s text size. Home and Journal share the entry-name role. Apply the same page title and section hierarchy to both Insights views.

The [Journal and Insights reference](docs/design/mobile-journal-insights.png) shows the implemented mobile screens with sample entries. Journal opens on the selected day. Keep dates and filters behind labeled controls and put secondary destinations in the mobile drawer. Insights has two views, For you and Trends. Link supported findings to their evidence period, and let the reader open the original journal day from a trend.
