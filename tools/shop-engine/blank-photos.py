#!/usr/bin/env python3
"""Blank product photos for the curated shop mockups (30 Nov 2026).

The founder rule is that every listing shows the product it is sold on, so a hoodie is never sold with a tee
picture. curated.py had one photographed blank (the black oversized tee). This asks the Worker's free-tier
Workers AI bridge (same one-time-nonce bridge as cloud-art.py) for plain, unprinted studio photos of the other
Qikink blanks we sell: hoodie, sweatshirt, classic tee, mug, framed poster, phone case, cap and tote.
A reviewer then picks one per product, copies it to shop/curated-src/_blank/<name>.png and records the print
area in shop/curated-src/blanks.json. Nothing is listed for sale here.
usage: blank-photos.py --out build/blanks [--only hoodie-back,mug] [--model lucid-origin] [--max 10]"""
import argparse, io, json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import importlib
cloud = importlib.import_module('cloud-art')  # bridge() and the quota pattern

STUDIO = ('Professional e-commerce studio product photograph, single product centred, straight-on view, soft even '
          'light, plain light-grey seamless background, sharp focus, realistic fabric or material texture. '
          'The product is completely blank and unprinted: no logo, no text, no graphic, no label, no tag visible, no person. ')
BLANKS = {
    'hoodie-back': 'Flat lay of a plain black cotton pullover hoodie, rear side facing the camera, hood lying flat at the top, sleeves at the sides, no pocket visible.',
    'hoodie-front': 'A plain black oversized cotton pullover hoodie seen from the FRONT, hood down, kangaroo pocket, drawstrings, laid flat and symmetrical.',
    'sweatshirt-back': 'A plain black crewneck sweatshirt seen from the BACK, laid flat and symmetrical, ribbed cuffs and hem.',
    'classic-tee-back': 'A plain black regular-fit crew-neck cotton T-shirt seen from the BACK, laid flat and symmetrical.',
    'mug': 'A plain glossy black ceramic 11 oz coffee mug, side view with the handle on the right, the large smooth blank side facing the camera.',
    'poster': 'A thin black wooden picture frame, portrait A3, hanging on a warm off-white wall, with a plain matte BLACK blank print inside, nothing drawn on it, front view, no perspective.',
    'phone-case': 'Rear view of a slim glossy black protective phone case on a smartphone, standing upright, square camera module at the top left corner, large smooth blank flat surface below it, no screen visible.',
    'cap': 'A plain black six-panel cotton baseball cap, front view, curved brim, large blank smooth front panel.',
    'tote': 'A plain black canvas tote bag, front view, flat, long handles above, large blank front.',
    # 3 Dec 2026, batch A from the Qikink catalogue (women's, scarves, bandanas, hats)
    'womens-tee': "A plain black women's fitted crew-neck cotton T-shirt seen from the FRONT, laid flat and symmetrical, short sleeves.",
    'crop-top': "A plain black women's short-sleeve cotton crop top seen from the FRONT, round neckline, cropped hem above the waist, laid flat and symmetrical.",
    'crop-tank': "A plain black women's sleeveless cropped tank top seen from the FRONT, scoop neckline, laid flat and symmetrical.",
    'baby-tee': "A plain black women's fitted baby tee with short sleeves seen from the FRONT, slightly cropped, laid flat and symmetrical.",
    'cropped-hoodie': "A plain black women's cropped pullover hoodie seen from the FRONT, hood down, drawstrings, no pocket, cropped hem, laid flat and symmetrical.",
    'scarf': 'A plain pure white square silky polyester scarf, about 55 cm, laid completely flat and square to the camera, seen from directly above, thin hemmed edges.',
    'stole': 'A long plain pure white polyester stole, laid completely flat and straight, vertical, seen from directly above, fills the frame top to bottom.',
    'bandana': 'A plain pure white square cotton bandana, laid completely flat and square to the camera, seen from directly above, thin hemmed edges.',
    'headband': 'A plain pure white stretch fabric headband, laid flat as a wide band, front view, seen from directly above.',
    'scrunchie': 'A plain pure white fabric hair scrunchie, top view, gathered ruffled ring shape.',
    'bucket-hat': 'A plain black cotton bucket hat, front view, slightly from above, blank smooth front panel.',
    'beanie': 'A plain white knitted beanie with a folded cuff, front view, blank smooth folded cuff at the front.',
    # 3 Dec 2026, batch B: kids, men, home, drinkware, stationery, pets
    'kids-tee': "A plain black children's short-sleeve cotton T-shirt seen from the FRONT, laid flat and symmetrical, kid size.",
    'kids-hoodie': "A plain black children's pullover hoodie seen from the FRONT, hood down, laid flat and symmetrical, kid size.",
    'polo': 'A plain black cotton polo T-shirt with collar and button placket seen from the FRONT, laid flat and symmetrical.',
    'full-sleeve-tee': 'A plain black long-sleeve crew-neck cotton T-shirt seen from the BACK, laid flat and symmetrical, sleeves straight at the sides.',
    'varsity': 'A plain black varsity jacket with black sleeves and ribbed collar, cuffs and hem, seen from the BACK, laid flat and symmetrical.',
    'womens-tank': "A plain black women's cotton tank top seen from the FRONT, laid flat and symmetrical.",
    'cushion': 'A plain pure white square cushion with a smooth cotton-feel cover, front view, slightly plump.',
    'canvas': 'A plain blank white stretched canvas print, portrait 8 x 12 inches, hanging on a warm off-white wall, front view, no perspective.',
    'white-mug': 'A plain glossy white ceramic 11 oz coffee mug, side view with the handle on the right, the large smooth blank side facing the camera.',
    'steel-bottle': 'A plain matte black stainless steel 750 ml water bottle standing upright, front view, smooth blank body, silver cap.',
    'notebook': 'A plain A5 notebook with a blank matte white cover, lying flat, seen from directly above.',
    # 7 Dec 2026, batch C (founder: carry Qikink's bottomwear, drinkware and the full kids range)
    'joggers': 'A pair of plain black cotton jogger pants with ribbed ankle cuffs and a drawstring waist, laid flat and symmetrical, FRONT view, both side pockets visible.',
    'sweatpants': 'A pair of plain black heavyweight straight-leg cotton sweatpants with an elastic drawstring waist, laid flat and symmetrical, FRONT view.',
    'terry-shorts': 'A pair of plain black cotton terry shorts with an elastic drawstring waist, laid flat and symmetrical, FRONT view.',
    'romper': 'A plain BLACK short-sleeve cotton baby bodysuit romper with snap buttons at the bottom, laid flat and symmetrical, FRONT view, infant size.',
    'girls-tee': "A plain black short-sleeve crew-neck children's cotton T-shirt with a slightly fitted girls cut, FRONT view, laid flat and symmetrical, kid size.",
    'acid-wash-tee-back': 'A black acid-wash vintage faded oversized cotton T-shirt with drop shoulders seen from the BACK, laid flat and symmetrical, mottled stone-washed texture.',
    'trucker-cap': 'A plain black trucker cap with a foam front panel and black mesh back, front view, curved brim, large blank smooth front panel.',
    'tumbler': 'A plain white 20 oz stainless steel insulated travel tumbler with a clear lid, standing upright, front view, smooth blank body.',
    'sipper': 'A plain white 750 ml aluminium sipper water bottle with a silver screw cap and carabiner loop, standing upright, front view, smooth blank body.',
    'enamel-mug': 'A plain white enamel camping mug with a thin dark-blue rim, side view with the handle on the right, the large smooth blank side facing the camera.',
    'dog-tee': 'A plain black small dog T-shirt laid flat, seen from directly above, back panel facing the camera, symmetrical.',
    'pet-bandana': 'A plain pure white triangular pet bandana laid flat, seen from directly above, point facing down.',
}
# 4 Dec 2026: fashion-editorial model photos (fictional adults, no real person) for the product gallery, banners
# and ads. Every garment is plain black and unprinted, and its printed side (the BACK of tees and hoodies, the
# FRONT of crop tops and totes) faces the camera flat and straight, so curated.py can place each design on it.
MODEL = ('High-end fashion editorial photograph for an Indian streetwear brand, cinematic colour grade, natural '
         'light, 35mm look, realistic skin and fabric texture, fictional adult models, tasteful and fully clothed. '
         'Every garment is completely plain and unprinted: no logo, no text, no graphic, no label. ')
POSES = {
    'pose-tee-over-shoulder-m': 'A young Indian man seen from BEHIND on an old stone street in a Himalayan hill town, looking back over his shoulder at the camera with a confident half-smile, wearing a plain black oversized cotton T-shirt; the whole flat back of the T-shirt is straight-on, centred and clearly visible. Waist-up framing.',
    'pose-tee-over-shoulder-f': 'A young Indian woman seen from BEHIND at a mountain viewpoint at golden hour, glancing back over her shoulder with a soft smile, hair in a loose bun, wearing a plain black oversized cotton T-shirt; the whole flat back of the T-shirt is straight-on, centred and clearly visible. Waist-up framing.',
    'pose-hoodie-ridge-m': 'A young Indian man seen from BEHIND standing on a misty Himalayan ridge at sunrise, hands in pockets, wearing a plain black oversized pullover hoodie with the hood down; the whole flat back of the hoodie is straight-on, centred and clearly visible. Waist-up framing, epic mountains behind.',
    'pose-hoodie-cafe-f': 'A young Indian woman seen from BEHIND at a wooden mountain cafe counter, wearing a plain black oversized pullover hoodie with the hood down, warm fairy lights; the whole flat back of the hoodie is straight-on, centred and clearly visible. Waist-up framing.',
    'pose-couple-back': 'A young Indian couple seen from BEHIND standing side by side with arms around each other, looking at snow-capped Himalayan peaks at sunset, both wearing plain black oversized cotton T-shirts; both flat T-shirt backs are straight-on and clearly visible, equal size, side by side. Waist-up framing.',
    'pose-couple-hoodies': 'A young Indian couple seen from BEHIND sitting close together on a stone wall overlooking a misty valley, both wearing plain black oversized pullover hoodies with hoods down; both flat hoodie backs are straight-on and clearly visible, side by side. Waist-up framing.',
    'pose-squad-back': 'Three young Indian friends (two men and one woman) seen from BEHIND, arms over each other\'s shoulders, facing a Himalayan valley at golden hour, all wearing plain black oversized cotton T-shirts; all three flat T-shirt backs are straight-on and clearly visible, side by side, equal size. Waist-up framing.',
    'pose-crop-street-f': 'A young Indian woman facing the camera with a confident fashion pose, one hand in her hair, wearing a plain black short-sleeve crop top and wide-leg jeans on a colourful hill-town street; the flat front of the crop top is straight-on, centred and clearly visible. Three-quarter framing.',
    'pose-crop-mirror-f': 'A young Indian woman taking a mirror selfie with her phone covering part of her face, in a stylish wooden room with pine trees outside the window, wearing a plain black short-sleeve crop top; the flat front of the crop top is straight-on and clearly visible. Waist-up framing.',
    'pose-tote-f': 'A young Indian woman walking toward the camera on a market street, smiling, carrying a plain black canvas tote bag on her shoulder, the large flat front of the tote facing the camera, straight-on and clearly visible. Three-quarter framing.',
    'pose-cap-m': 'A young Indian man facing the camera with a cool, relaxed expression, leaning on a vintage scooter on a mountain road, wearing a plain black baseball cap, the large blank front panel of the cap clearly visible. Head-and-shoulders framing.',
    'pose-banner-duo': 'Wide fashion campaign shot: a young Indian man and woman seen from BEHIND walking side by side toward a dramatic Himalayan sunset, both wearing plain black oversized cotton T-shirts; both flat T-shirt backs are straight-on and clearly visible, on the right half of the frame, empty sky on the left half.',
}
BLANKS.update({k: MODEL + v for k, v in POSES.items()})
# 7 Dec 2026: square artwork for the kids' slogan designs (ai_hero in slogans.py adds the words with real fonts).
ART_END = (' Storybook-cinematic illustration, hyper-detailed, soft warm volumetric light, rich colour grade, subject centred in the '
           'upper two-thirds, deep pure black background fading out at every edge. A standalone illustration, not printed on any '
           'clothing. No text, no letters, no numbers, no logos, no watermark, no people.')
ART = {
    'art-chhota-pahadi': 'An adorable fluffy baby Himalayan monal chick wearing a tiny knitted woollen cap, sitting on a snowy rhododendron branch with red flowers, snow peaks glowing behind.',
    'art-aama-favourite': 'An adorable baby mountain goat kid with a small brass bell on a red thread, standing in a Himalayan meadow of yellow and pink wildflowers at golden hour, an old stone village house far behind.',
    'art-little-explorer': 'A small child-sized canvas backpack, toy binoculars, a paper map and a tiny pair of hiking boots arranged on a grassy Himalayan ridge at sunrise, snow peaks and a sea of clouds behind.',
    'art-bas-2-km-aur': 'A cute bright-red toy jeep with luggage on its roof driving up a winding mountain road with many hairpin bends through pine forest, seen from above, misty Himalayan hills, playful miniature look.',
    'art-ghar-ka-superstar': 'An adorable snow leopard cub wearing star-shaped sunglasses, sitting proudly on a little red carpet under a warm golden spotlight, soft glitter in the air, playful film-premiere mood.',
    'art-phool-dei': 'A small woven bamboo basket overflowing with red rhododendron and yellow spring flowers placed on an old stone doorstep decorated with white-on-red traditional aipan patterns, a carved wooden Kumaoni door behind, soft spring morning light.',
}
# 7 Dec 2026: wedding and honeymoon range (same pipeline as the kids' range)
ART.update({
    'art-shaadi-pahadon-mein': 'A festive mountain wedding mandap of marigold garlands and red cloth on a Himalayan meadow at golden hour, brass lamps glowing, snow peaks behind, flower petals in the air.',
    'art-pichhaura-bride': 'A traditional Kumaoni rang-wali pichhaura veil in saffron yellow with red dots and gold border, draped and flowing in the wind beside a brass kalash with mango leaves and marigolds, soft morning light, mountains behind.',
    'art-team-bride': 'A joyful arrangement of red and gold wedding bangles, mehndi cones, marigold flowers and a pair of embroidered juttis on a carved wooden floor, sparkling fairy lights, celebratory mood.',
    'art-team-groom': 'A cream wedding safa turban with a jewelled kalgi brooch resting beside a decorated ceremonial sword handle and a garland of marigolds on carved dark wood, warm lamp light, regal mood.',
    'art-honeymoon-mode': 'Two steaming cups of chai on a wooden balcony rail with a cosy blanket and two pairs of woollen slippers, a misty Himalayan valley at sunrise beyond, romantic and peaceful.',
    'art-just-married': 'A vintage scooter decorated with marigold garlands and trailing ribbons, two helmets on the seat, parked on a winding Himalayan road at sunset with snow peaks ahead, joyful road-trip mood.',
})
# 7 Dec 2026: Atelier-only artworks. These are never used on a shop product (tests/shop-atelier.test.mjs enforces it).
ART.update({
    'art-atelier-buransh-first-light': 'A single branch of deep red rhododendron buransh blossoms in extreme close-up, dew drops on the petals, first golden light of dawn, a soft out-of-focus snow peak far behind, fine-art oil painting, museum quality, rich impasto texture.',
    'art-atelier-ghughutiya-morning': 'A slate-roofed Kumaoni stone house courtyard at winter sunrise, garlands of golden fried sweets hanging from a carved wooden window, three black crows in flight against a pink sky and snow peaks, fine-art oil painting, museum quality.',
    'art-atelier-chai-above-clouds': 'A lone brass kettle and a steaming glass of chai on a stone wall above a sea of clouds, layered blue Himalayan ridges fading into the distance at sunrise, fine-art oil painting, museum quality, calm and vast.',
    'art-atelier-founders-box': 'An open handcrafted walnut wood chest with white aipan folk patterns painted on a deep red lid, warm light glowing from inside, on a workbench in an old hill-town workshop, brass tools around, fine-art still life oil painting.',
    'art-atelier-jhoda': 'Seen from above at night, a wide circle of folk dancers in red and saffron shawls holding hands around a bonfire in a mountain village square, long shadows, sparks rising, fine-art oil painting, museum quality.',
    'art-atelier-lala-bazaar': 'A narrow old Himalayan hill-town bazaar lane at night after rain, carved wooden shopfronts and balconies, a single brass oil lamp glowing, wet flagstones reflecting gold light, empty and quiet, fine-art oil painting, museum quality.',
    'art-atelier-long-way-home': 'A shepherd with a wooden staff and a large mountain dog walking a high grass ridge at golden hour, seen from far behind, endless Himalayan ranges and drifting cloud below, fine-art oil painting, museum quality, epic scale.',
    'art-atelier-alpenglow': 'Five jagged Himalayan snow peaks glowing pink and gold in alpenglow above a dark valley, a thin crescent moon, mirror-still alpine lake in the foreground, fine-art oil painting, museum quality, serene.',
    'art-atelier-kumaon-patron': 'A grand panoramic view of a Kumaon valley: terraced fields, a winding turquoise river, a stone temple cluster with a tall shikhara, pine forests and a wall of snow peaks under a dramatic sky, fine-art oil painting in the manner of a nineteenth-century landscape master, museum quality.',
    'art-atelier-himalaya': 'The highest Himalayan summit at night under the full arc of the Milky Way, starlight on the snow, a faint line of dawn on the horizon, prayer flags in the near corner, fine-art oil painting, museum quality, sublime and immense.',
})
BLANKS.update({k: v + ART_END for k, v in ART.items()})
SIZES_POSES = {'pose-couple-back': (1280, 1024), 'pose-couple-hoodies': (1280, 1024), 'pose-squad-back': (1280, 1024), 'pose-banner-duo': (1280, 768)}
SIZES = {'white-mug': (1280, 1024), 'cushion': (1024, 1024), 'pet-bandana': (1024, 1024), 'mug': (1280, 1024), 'cap': (1280, 1024), 'scarf': (1024, 1024), 'bandana': (1024, 1024), 'headband': (1280, 1024), 'scrunchie': (1024, 1024), 'bucket-hat': (1280, 1024), 'beanie': (1024, 1024)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='build/blanks')
    ap.add_argument('--only')
    ap.add_argument('--model', default='lucid-origin')
    ap.add_argument('--max', type=int, default=10)
    ap.add_argument('--seed', type=int, default=0, help='another take of the same prompts')
    a = ap.parse_args()
    from PIL import Image
    keys = a.only.split(',') if a.only else list(BLANKS)
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    report, used, stop = [], 0, None
    for k in keys:
        if k not in BLANKS or used >= a.max or stop:
            continue
        cloud.W, cloud.H = (1024, 1024) if k.startswith('art-') else SIZES_POSES.get(k) or SIZES.get(k, (1024, 1280))
        raw, model, err = cloud.bridge(BLANKS[k] if k.startswith(('pose-', 'art-')) else STUDIO + BLANKS[k], 4100 + len(k) + 97 * a.seed, a.model, [])
        used += 1
        if err:
            report.append({'key': k, 'error': err})
            print(k, 'FAILED', err, file=sys.stderr)
            if cloud.QUOTA.search(err):
                stop = 'quota: ' + err[:120]
            continue
        Image.open(io.BytesIO(raw)).convert('RGB').save(out / f'{k}.png', optimize=True)
        report.append({'key': k, 'model': model, 'file': f'{k}.png'})
        print(k, 'ok', model)
    (out / 'report.json').write_text(json.dumps({'images': used, 'stopped': stop, 'results': report}, indent=1))
    print('images used:', used, stop or '')


if __name__ == '__main__':
    main()
