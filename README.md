# ICARUS

**The boy who flew too close.**

An interactive, scroll-driven retelling of the Greek myth of Icarus and Daedalus, drawn in pencil on parchment. You scroll through the story from the tower on Crete to the island named after the boy who fell.

> Somewhere between the earth and the heavens, freedom became a tragedy.

## The story

| Chapter | What happens |
| --- | --- |
| **Prologue** | The boy in flight. A living sun and clouds react to the cursor, and the wings start to shed feathers as you get close to the sun. |
| **The Myth** | A storyboard you read sideways: the father, the son, the king who held them prisoner on Crete. |
| **The Warning** | Daedalus tells his son to fly the middle way, not too low and not too high. |
| **The Ascent** | Icarus climbs. The air shimmers with heat as he nears the sun. |
| **The Fall** | The wax gives way. "And the sea answered" rises from behind the mountains. |
| **Icaria** | Daedalus circles the water and finds only feathers. Gulls wheel overhead and the island is named for his son. |
| **The Ending** | *Not every flight is meant to end in the sky.* The sea runs on under the ending and the footer. |

## Things to try

- **Bring the cursor to the sun** in the opening scene. It flares, its rays lean toward you and feathers tear loose from the nearer wing. Click the sun for a burst.
- **Move through the clouds** to part them. They close again slowly behind you.
- **Touch the sea.** Moving the cursor or clicking sends rings across the water in perspective, and the floating feathers bob as they pass.
- **Scare the gulls** over Icaria by getting close, or click to startle all of them.
- **Turn the sound on** at the start for a score that follows the story.

## Built with

- Plain **HTML, CSS and JavaScript**, with no framework and no build step
- **[GSAP 3.13](https://gsap.com/)** with ScrollTrigger and SplitText for the pinned chapters and the text reveals
- **[Lenis](https://lenis.darkroom.engineering/)** for smooth scrolling
- **WebGL** shaders, written by hand:
  - the engraved sea, with perspective, cursor ripples, glints and calm water behind text
  - the hero sun and the soft clouds that part under the cursor
- **Canvas 2D** for the shedding feathers, the gulls and the pencil trail behind the cursor
- **Web Audio** for the score, generated live in the browser
- Typefaces **Cormorant Garamond** and **DM Sans**

All the imagery is original pencil artwork. It was split into layers (paper, sun, clouds, figures, single feathers) by `tools/split-artwork.py`, so each piece can move on its own.

## Running it locally

The site is static, but it needs to be served over HTTP (not opened as a `file://` page) so the canvases can read the artwork.

```bash
cd icarus
python -m http.server 5531
```

Then open <http://localhost:5531>.

Any static server will do, for example `npx serve .`.

## Project structure

```
icarus/
├── index.html            the whole story, chapter by chapter
├── css/style.css         palette, type, layout and every chapter's styles
├── js/
│   ├── main.js           boot: loader, smooth scroll, cursor, wires everything up
│   ├── animations.js     the GSAP timelines for each chapter
│   ├── sea.js            the WebGL sea, its ripples and everything that floats on it
│   ├── hero-sky.js       the WebGL sun and clouds in the opening scene
│   ├── hero-shed.js      feathers working loose from the wings near the sun
│   ├── gulls.js          the gulls circling over Icaria
│   ├── flight.js         a hold-to-fly scene, currently not on the page
│   └── sound.js          the generated score and sound cues
├── assets/
│   ├── layers/           the artwork split into layers
│   ├── feathers/         every loose feather as its own sprite
│   ├── source/           the original artwork
│   └── pieces.json       where each feather sits in its drawing
└── tools/
    └── split-artwork.py  splits the source artwork into layers and sprites
```

## Accessibility

- **Reduced motion:** with `prefers-reduced-motion` set, the story is laid out still. Every scene stays visible and the sea becomes a quiet drawing.
- All story text is real, selectable HTML. The decorative layers are hidden from screen readers.
- The site works with touch, mouse and keyboard, and the layout is built separately for phones rather than just shrunk.

## Browser support

Current Chrome, Edge, Firefox and Safari. If WebGL isn't available, the sea falls back to a 2D canvas drawing and the hero keeps its drawn sun and clouds.
