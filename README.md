# AdaptVR

A WebXR world that you change with a prompt. The world and the chat panel come from a small stylesheet in CSS syntax. The LLM ([llm7.io](https://llm7.io), no key) reads the stylesheet and writes new CSS. The world then morphs into the new world.

## Files

- `index.html`: page, VR and AR buttons
- `main.js`: world builder, CSS parser, chat panel, VR keyboard, controllers, LLM call
- `presets.js`: ready-made worlds (full stylesheets) and the preset buttons
- `three.module.js`, `three.core.js`: three.js r187, local copy (no CDN)
- `functions/api/chat.js`: Cloudflare Pages function, passes calls to llm7 with your token (Pages finds functions only in `functions/`)

## Deploy

Push to a repo on `master`. In repo settings, set GitHub Pages to deploy from the branch (root). WebXR needs https, which Pages gives.

To test on a computer: `python3 -m http.server`, then open `http://localhost:8000`.

## LLM and rate limits (HTTP 429)

The anonymous llm7 tier has a low rate limit. If you get "HTTP 429", get a free token at https://token.llm7.io. Then do one of these:

- **Cloudflare Pages (recommended).** Connect the repo to a Pages project. Build command: none. Output directory: `/`. In Settings > Variables and Secrets, add the secret `LLM7_TOKEN`. The page then sends calls to `/api/chat`, and the token stays on the server.
- **GitHub Pages.** Open the page one time with `?token=YOUR_TOKEN` at the end of the URL. The token goes into localStorage on that browser only, and the URL is cleaned. The token is not in the repo.

The page uses the proxy automatically on any https host that is not `github.io`, `localhost` or a LAN IP.

On a 429 or 5xx, the page tries again 3 times (after 3, 6 and 10 s, or after the time in `Retry-After`). The last try uses the `fast` model. The title bar shows the retry status.

## Controls

Quest:
- Trigger: push keys and preset buttons. Trigger on the title bar of the panel: drag the panel.
- Grip (squeeze) on the panel or keyboard: grab and move them. Grip at nothing: call the panel back in front of you.
- Left stick: walk. Right stick: snap turn (30°).

Desktop:
- Type on your keyboard, Enter sends. Click keys and preset buttons.
- Drag to look. Arrow keys walk and turn. Home calls the panel back.

## Preset buttons

platformer, 80s city, cyberpunk, winter, underwater, desert, jungle, moon, css (shows the current stylesheet on the panel), reset.

By default the buttons apply the ready-made world at once. Set `CHIPS_USE_LLM = true` in `main.js` to send the button prompt to the LLM instead. The ready-made world is the fallback if the LLM fails.

## Prompts

Examples: "make it night", "the 80s city but with snow", "add many floating crystals", "make the panel bigger with a pixel font", "a volcano island at sunset".

The LLM can start from a preset with `world { preset: winter; }` and then change some rules. A reply with 4 or more world rules is a new world: old layers are removed. A smaller reply changes only those rules.

## Stylesheet

See `SCHEMA` in `main.js` for all selectors and properties. In short:

- `sky`, `fog`, `light`, `ground` (flat, hills, mountains, dunes, island, crater), `water`, `particles`
- layers: `buildings`, `buildings-2`, `trees` to `trees-3` (round, pine, palm, cactus, mushroom, kelp, coral, rock), `decor` to `decor-3` (cube, sphere, coin, torus, ring, cone, pyramid, crystal, star, fish)
- interface: `panel`, `user`, `bot`, `keyboard`

The style is kept in localStorage, so a reload keeps the last world.
