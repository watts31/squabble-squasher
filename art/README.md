# Squabble Squasher art log

## Avatars (free set of 12) — made 2026-12-18
Leonardo settings: Phoenix 1.0, Style Dynamic, Fast, Small (896x896), 1:1, 1 image, Prompt Enhance OFF, Contrast Medium. 10 tokens each.
Cutouts: background flood fill + GrabCut, navy #0e1320 outline, saved as img/av/<name>.webp (320px).
Originals: Downloads/squasher-avatars-free-12.png (all 12 in one sheet, 4x3, 896px each).

Template:
Close-up avatar portrait of a cute cartoon {character}, the whole head {and hat/top} fully visible with empty space above it, face large and filling most of the frame, only the top of the shoulders showing at the bottom, glossy 3D cartoon style, chunky shiny shapes, big expressive eyes, {expression}, centered, facing the viewer, plain light gray background, soft studio lighting, mobile game profile icon

Negative:
cropped head, cut off hat, hat touching the top edge, head touching the edge, full body, legs, feet, hands, arms, text, letters, words, watermark, multiple characters, busy background, realistic photo, human
(potato also: hair, human ears, human nose)

Exact prompts for each character: avatar_prompts_round3.json. Tomato and banana came from round 2 (same template, no negative prompt):
- tomato: "...tomato character dressed as a courtroom juror with a white collar and a little striped necktie, the whole head and leafy stem..., cheeky smile..."
- banana: "...banana character wearing a traditional white British judge's wig with neat rolled curls on the sides, ... only the top of the shoulders in a black robe..., goofy grin..."
- potato (final): "...lumpy brown russet potato character with a few tiny sprouts and freckle spots, a smooth bald round potato head with no hair and no ears, dressed as the defendant with a loosened necktie..."

## Eggplant swap (2026-12-18)
Bailiff replaced with Eggplant Law Student (user pick). Prompt:
"Close-up avatar portrait of a cute cartoon eggplant character, the entire head is one glossy deep purple eggplant with purple skin everywhere including the whole face, a green leafy calyx cap on top, dressed as a juror in a mustard cardigan over a collared shirt with round glasses, ...(template)..., wide toothy grin and one raised eyebrow, full of personality, ..."
Negative adds: human face, skin-colored face, peach skin, human ears, human nose, police, uniform.
Original: Downloads/squasher-avatar-eggplant-lawstudent.jpg

## Bailiff Bob (bot) avatar (2026-12-18)
"Close-up avatar portrait of a cute cartoon little robot character dressed as a courtroom bailiff, rounded slate-blue metal robot head with a friendly glowing screen face showing big cartoon eyes and a smile, small antenna on top, navy bailiff cap with a gold badge, ...(template)..., cheerful and eager to help, ..."
Original: Downloads/squasher-avatar-bob.jpg. Cutout script: avcut.py (flood mode). Clerk Carla uses avocado, Juror Jim uses tomato.

## Objection! (replaces Quick Draw look) — 2026-12-18
Pointing hand: Remix of the RPS hand generation (Phoenix 1.0, Illustration style, Medium 1024, fist as Style Reference, 4 images = 22 tokens). Prompt = the RPS hand prompt with the pose swapped to: "making a dramatic accusing point, only the index finger extended straight up, middle, ring and pinky fingers curled tightly into the palm, thumb tucked over the curled fingers". Negative adds: peace sign, two fingers, open hand. Picked image #2 (index finger on the side; centered-finger versions can read as a rude gesture). Original: Downloads/squasher-hand-point.jpg -> img/hand-point.webp (426px tall, like the other hands).
Burst: avatar settings, 10 tokens. "A single big blank comic book explosion speech burst shape, jagged spiky starburst outline with sharp points, bright sunny yellow center blending to orange and red at the spiky edges, thick dark navy outline around the whole shape, glossy 3D cartoon style, chunky and shiny like a mobile game sticker, completely empty in the middle with no text, centered, filling most of the frame, isolated on a plain solid light gray background". Text is drawn in code. Original: Downloads/squasher-burst.jpg -> img/burst.webp.

## Smoke puff (replaces the ring) — 2026-12-18
Avatar settings, 10 tokens (a first try came out as shiny bubbles; this second prompt is the keeper):
"A classic cartoon poof of dust smoke, like the cloud when a cartoon character vanishes, one irregular lumpy cloud with soft rounded billows of different sizes, gentle swirl lines inside, a few small puffs breaking off the edges, solid and filled in the middle, soft matte white and light gray shading with a hint of lavender, smooth not shiny, clean mobile game art style, thick dark navy outline around the whole cloud, centered, filling most of the frame, isolated on a plain solid bright green background"
Negative: ring, donut, hole in the middle, hollow center, spiral, text, letters, faces, eyes, characters, sparkles, stars, fire, explosion, multiple clouds, shadow, ground, realistic photo
Green-screen background keyed out in code. Original: Downloads/squasher-puff-cloud.jpg -> img/puff.webp

## High Card cards — 2026-12-18
Card back: avatar settings at 2:3, 10 tokens. "A single playing card seen straight on from the back, upright rectangle with rounded corners filling most of the frame, deep navy blue with an ornate shiny gold border, a golden judge's gavel crossed over scales of justice emblem in the center, small gold corner flourishes, glossy 3D cartoon mobile game style, chunky and clean, thick dark navy outline around the card, perfectly flat and centered, isolated on a plain solid bright green background". Negative: text, letters, numbers, words, people, faces, hands, multiple cards, tilted, perspective, angled, fanned cards, table, background scenery, realistic photo.
Card face: built in code from the back (cream center inside the same gold frame), because the generated face came out at an angle (10 tokens, unused).
Original: Downloads/squasher-card-back.jpg -> img/card-back.webp, img/card-face.webp

## Card suit emblems (2026-12-18)
Phoenix 1.0, Illustration style (111dc692…), Fast, Small, 1:1, Medium contrast, prompt enhance off. 10 tokens each, 40 total.
Negative: text, letters, numbers, playing card, card border, frame, multiple symbols, two symbols, background scenery, ground, shadow, realistic photo
Prompt (with {suit}/{description} swapped): "A single cartoon {suit} playing card suit symbol, one {description}, glossy 3D cartoon style like a mobile game icon, chunky shiny shape with a thin shiny gold rim and a soft white highlight, thick dark navy outline, straight front view, centered, filling most of the frame, isolated on a plain solid bright green background"
- heart: bright cherry red heart shape
- diamond: bright cherry red diamond rhombus shape with four points
- spade: glossy deep charcoal black spade shape with a short flared stem
- club: glossy deep charcoal black club shape with three round lobes and a short flared stem
Green keyed out → img/suit-*.webp (256px). Face cards use avatars (J pepper, Q strawberry, K banana), Ace uses ev-scales.
