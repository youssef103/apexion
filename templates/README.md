# Predefined templates

JSON files, read at runtime. Nothing here is imported by the apps, so none of it is bundled: add or edit a file and the next request sees it. Set `TEMPLATES_DIR` to read them from another folder (for example a mounted volume in production). When unset, the server looks for a `templates/` folder next to `apps/` and `packages/`.

| Area | Folder | What a file holds |
| --- | --- | --- |
| Email | `email/` | A block document (`document`), `subject` and `preheader` for the email builder |
| Workflow | `workflow/` | Ordered `steps` in the AI draft format; ids and edges are built on use |
| Marketing | `marketing/` | A snippet: `type` text or email, `subject`, `body` |
| Sites | `sites/{funnels,websites,forms,stores}/` | A full site `document` for that kind |

Every file has `id` (the file name without `.json`), `locale`, `name`, `description`, `category` and `tier` (`free` or `pro`).

## Languages

Each English template (`locale: "en"`) has an Arabic twin next to it named `<id>-ar.json` with `id: "<id>-ar"` and `locale: "ar"`, the same tier and category. The library shows the templates in the interface language and falls back to all of them when there are none. Arabic email files align text to the right and reverse the order of columns; Arabic funnels and websites set `global.lang` to `ar` so pages publish right to left. Values the system reads (deal statuses, frequencies, units, field types) stay in English. To add a language, add its twin files and extend the `locale` enum in `packages/shared/src/templates.ts`.

## Writing a template

- Use `~name` placeholders for ids (`"id": "~hero"`). Each use of a template gets fresh uuids, and equal placeholders stay equal (a form slide's `fieldIds` match its fields).
- Merge fields work in text: `{{contact.first_name | there}}`. Add a fallback after `|`.
- Links must be `https://`. Site buttons are `"https://example.com/x Label"`. Use `https://example.com/...` as a placeholder the owner replaces.
- No images or remote media: leave image and video blocks out (or with an empty `url`).
- Email bodies in marketing snippets and workflow emails may use only `p br strong em u ul ol li h2 h3 blockquote` and `<a href="https://...">`.

## Safety

Files are untrusted input. The loader only opens files it finds in a directory listing, rejects anything that is not a regular file or is over 200 KB, parses it with the same schemas the app uses for real data, and scans every string for scripts, event handlers, `javascript:` and plain `http://`. An invalid file is skipped and logged by name. `packages/shared/src/templates.test.ts` enforces all of this in CI and also checks that every workflow builds with no unfilled steps and every email renders without dead links.
