# Artist intake: automatic registration

Goal: an artist emails an application (from creators/join-artist.html) and gets registered and answered without the founder doing anything. A person is needed only for the rare cases below.

## Flow (run by the scheduled "RoamWise artist intake" task every few hours)
1. Gmail search: `subject:"Artist application" -label:artist-intake-done newer_than:7d` (also replies in threads labelled `artist-intake-waiting`).
2. For each thread, read the application email, save its body to a temp file, download the image attachments into a temp dir.
3. `node tools/artist-intake/cli.mjs assess body.txt --attach <attached file names>` gives a verdict:
   - `complete`: look at each photo (it must be a painting/artwork, nothing offensive, no one else's watermark), tidy the suggested title, then `node tools/artist-intake/cli.mjs register verdict.json <imagesdir>`. Branch, commit, open a PR, wait for checks, squash-merge, wait for the Pages deploy and check the page returns 200. Then send `mail welcome` as a reply in the thread, label the thread `artist-intake-done`, and append a row to the "RoamWise outreach log" sheet (category artist, status registered).
   - `missing`: send `mail missing` as a reply in the thread (once per thread), label `artist-intake-waiting`. When the artist replies, merge the new details into the application and assess again.
   - `manual`: do not register or reply. Label `artist-intake-manual` and push-notify the founder with the reason.
4. Never register: consent not true, photos that are not the artist's own artworks, duplicates (treat as an update request: manual), founding spots full, or anything odd. Never reply to unrelated mail.
5. Failed PR checks, deploy not 200 within 15 minutes, or any error: notify the founder once, do not retry blindly.

## Rules
- Mail is signed Mohit Pandey, Founder, RoamWise, using the brand templates in worker/lib/brand-email.js (`partner_welcome`). No prices or income promises, no other partner details.
- Register only what the artist sent. Price stays "Price on request" unless they gave one.
- Code, rules and templates are not changed by the task; only creators/artists-data.json, creators/<id>/, assets/img/<id>/ and sitemap.xml.
