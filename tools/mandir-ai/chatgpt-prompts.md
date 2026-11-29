# Mandir Vision · ChatGPT backdrop prompts

ChatGPT image generation on the RoamWise Plus account is the free route to AI-quality backdrops: no
paid API. Each prompt goes with its **seed photo** (upload it to ChatGPT as the style reference). The
seeds are openly licensed; keep their credit (see `features/digital-bhakti/mandir/assets/CREDITS.md`).

**How to use**
1. In ChatGPT, attach the seed image, paste the prompt and ask for **1536×1024 (landscape)**.
2. Save the result, then run: `python3 tools/mandir-ai/ingest.py <style> <image.png> --note "what you made"`.
3. Commit the changed `assets/<style>/plate.webp`, `assets/plates.json` and `profiles.mjs`.

The backdrop wraps behind and around the visitor where the mandir is open (hill, Himalayan, Nagara).

**Rules for every prompt** (already written into each one): no people, no deity faces or idols, no text
or logos, not a copy of a specific real temple, eye-level view, nothing important in the bottom 15 %
(the 3-D floor covers it), soft even edges on the left and right (the image is mirrored to wrap).

---

## hill — Kumaon hill shrine (Hanuman)
Seed: [Roadside shrines along the way to Jageshwar](https://commons.wikimedia.org/wiki/File:Roadside_shrines_along_the_way_to_Jageshwar_(6133315755).jpg) (CC BY 2.0)

> Wide eye-level view across a quiet Kumaon hillside at early morning: tall deodar and chir pine forest,
> soft mist between the trunks, layered blue Himalayan ridges far behind, a few small dry-stacked slate
> stone shrines with saffron pennants half-hidden among the trees, warm low sunlight with gentle god-rays.
> Painterly-photoreal, rich but natural colour, 1536×1024 landscape. Use the attached photo only as a style
> and material reference. No people, no deity faces or idols, no text, not a copy of any specific temple.
> Keep the bottom 15% simple ground and the far left and right edges calm so the image can wrap.

## himalayan — Himalayan stone Shiva temple court
Seed: [Jageshwar temples](https://commons.wikimedia.org/wiki/File:Jageshwar_temples..JPG) (CC BY-SA 3.0)

> Eye-level view from inside an open stone mandapa toward a courtyard of ancient grey-and-ochre
> Kathyuri-style stone shikharas of different heights, surrounded by towering deodar trees, light snow on
> the ground and on the stone ledges, clear dawn sky turning pink and gold, faint diya glow at some shrine
> doorways. Painterly-photoreal, cinematic, 1536×1024 landscape. Use the attached photo only as a style and
> material reference. No people, no deity faces or idols, no text, not a copy of Jageshwar or any temple.
> Keep the bottom 15% simple paving and the left and right edges calm so the image can wrap.

## nagara — Nagara sandstone shikhara rising behind the sanctum
Seed: [Kalki Temple Shikhara 2016](https://commons.wikimedia.org/wiki/File:Kalki_Temple_Shikhara_2016.jpg) (CC BY-SA 4.0)

> A single tall, finely carved pink-sandstone Nagara-style curvilinear shikhara with an amalaka and a
> golden kalash finial, centred, seen from a temple courtyard at sandhya: warm orange sunset light on the
> carvings, deep blue sky with a few soft clouds, a saffron flag on the finial. Painterly-photoreal,
> majestic, 1536×1024 landscape. Use the attached photo only as a style and material reference. No people,
> no deity faces or idols, no text, not a copy of any specific temple. Keep the bottom 15% plain
> sandstone wall and the left and right edges open sky so the image can wrap.

## Festival variants
Add one line to any prompt above: *"Diwali night: rows of small clay diyas on every ledge, warm glow,
deep indigo sky"* or *"Navratri: marigold torans and red chunari cloth on the shrine doorways"*, and
ingest with `--note diwali`. The in-app Utsav switch already adds 3-D diyas, torans and rangoli on top.
