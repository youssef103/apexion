Full-colour provider logos rendered by `components/ui/provider-logo.tsx`.

Sources (all vendored unmodified apart from wrapping the icon body in an svg element):
- `@iconify-json/logos` (gilbarbara/logos, CC0-1.0): facebook, instagram, linkedin,
  tiktok, youtube, pinterest, threads (threads-icon), bluesky, x, whatsapp, telegram,
  messenger, google, gmail, google-calendar, google-drive, twilio, sendgrid,
  mailchimp, mailgun, resend, gbp (google-maps, an approximation: there is no
  Google Business Profile logo in the set).
- `@iconify-json/simple-icons` (CC0-1.0): yahoo, stripe, brevo (single-colour glyphs
  tinted with the brand colour).
- Outlook, Microsoft and Apple/iCloud calendars use the PNGs in `components/ui/assets`.

x, threads and resend are black and are inverted in dark mode; tiktok gets a white
plate in dark mode. All logos remain trademarks of their respective owners and are
used only to identify the service the user connects.

Added later: meta (meta-icon), customerio, elevenlabs, openai, gemini (google-gemini-icon),
wordpress from `@iconify-json/logos` (CC0-1.0); google-sheets, modal, loops from
`@iconify-json/simple-icons` (CC0-1.0, single-colour glyphs tinted with the brand colour;
loops is black and inverted in dark mode).
