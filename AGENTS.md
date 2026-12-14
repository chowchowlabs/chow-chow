# Chow Chow mobile design

Follow the ChatGPT mobile interaction style for the Studio and its iPhone web view. Use the Chow Chow colors and typefaces defined in `studio/patient-studio/theme.css` in both appearances.

- Let the conversation use the full screen with small safe-area-aware margins. Show replies directly on the canvas and place user messages in rounded bubbles.
- Keep the menu at the upper left and live conversation at the upper right. Put navigation, profile switching, settings, chat history and search in the hidden left drawer. Separate groups with space. Keep rows free of divider lines.
- Place thumbs up and thumbs down directly below each completed answer. Leave 8 px from the final text line box to the icons. Align the first icon with the reply text and space control centers 24 px apart. Align the resting composer and messages on the same side margins. Put reporting and secondary answer actions behind the adjacent three-dot menu.
- Float the composer above the bottom safe area or keyboard. Start with one compact row. While editing, give text the full width above the attachment, dictation and send controls. Let the field grow to about six lines and scroll internally after that. Keep the controls reachable and preserve drafts when opening the menu.
- Use rounded filled surfaces and whitespace for meal cards. Show collections of short meal summaries in two columns, with the title first and a small food or drink icon. Give ingredient reviews, portion details and confirmation actions the full width. Allow long food names to wrap.
- Keep keyboard focus visible and icon controls labeled. Check changes in light and dark appearances at narrow phone widths, including a long draft, a meal with long names and the drawer open and closed.

The [mobile journal reference](docs/design/mobile-journal.png) shows the drawer, meal review and meal tiles with sample data.

The [reply actions reference](docs/design/reply-actions.png) shows the two rating buttons and the open reporting menu.
