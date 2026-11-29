// Ready-made worlds. Each one is a full stylesheet: world + interface.
// The LLM can start from one with: world { preset: NAME; }

export const UI_DEFAULT = `
panel { title: AdaptVR; width: 1.1m; height: 0.7m; background: rgba(15, 20, 30, 0.88); color: #e8eef7; border-color: #5aa0ff; border-width: 4px; border-radius: 28px; font-family: sans-serif; font-size: 28px; }
user { background: #2f6fd6; color: #ffffff; border-radius: 18px; }
bot { background: #2a3140; color: #e8eef7; border-radius: 18px; }
keyboard { background: rgba(15, 20, 30, 0.9); key: #2a3140; color: #e8eef7; accent: #5aa0ff; }
`;

// Base for every world. A new world starts from this, so old trees or buildings do not stay.
export const WORLD_BASE = `
sky { top: #0b1d3a; bottom: #7fa3cf; stars: 0; clouds: 0; cloud-color: #ffffff; sun: none; sun-height: 40; sun-size: 20; }
fog { color: #7fa3cf; density: 0.012; }
light { color: #ffffff; intensity: 1.6; ambient: 1.2; }
ground { shape: flat; color: #2b3542; top: #2b3542; shore: #d8c690; height: 0; radius: 60m; flat: 10m; grid: #4a5a70; grid-size: 2m; }
water { level: none; color: #2a6fa8; opacity: 0.85; }
particles { count: 0; color: #ffffff; size: 4cm; speed: 0.3; }
`;

export const PRESETS = {
studio: WORLD_BASE + UI_DEFAULT,

platformer: `
sky { top: #3d8bff; bottom: #c4e6ff; stars: 0; clouds: 28; cloud-color: #ffffff; sun: #fff6b0; sun-height: 55; sun-size: 18; }
fog { color: #c4e6ff; density: 0.004; }
light { color: #fffbe8; intensity: 2.4; ambient: 1.5; }
ground { shape: hills; color: #4fc23a; top: #9be35a; shore: #e8d27a; height: 9; radius: 60m; flat: 10m; grid: none; }
water { level: none; }
trees { type: mushroom; count: 40; color: #e8392b; trunk: #f6f0dc; size: 1.1; radius: 9m; spread: 50m; }
trees-2 { type: round; count: 60; color: #2fa83a; trunk: #8a5a2b; size: 1.5; radius: 14m; spread: 70m; }
decor { shape: cube; count: 36; color: #c8642a; glow: 0.1; spin: 0; bob: 0; radius: 5m; spread: 25m; height: 3m; rise: 3m; size: 1m; }
decor-2 { shape: coin; count: 60; color: #ffd21a; glow: 0.5; spin: 2.5; bob: 0.2; radius: 4m; spread: 25m; height: 1.5m; rise: 5m; size: 0.6m; }
particles { count: 0; }
panel { title: Level 1; background: rgba(40, 90, 200, 0.92); color: #ffffff; border-color: #ffd21a; border-width: 8px; border-radius: 10px; font-family: "Arial Black", Impact, sans-serif; font-size: 28px; }
user { background: #e8392b; color: #ffffff; border-radius: 6px; }
bot { background: #2fa83a; color: #ffffff; border-radius: 6px; }
keyboard { background: rgba(40, 90, 200, 0.92); key: #c8642a; color: #ffffff; accent: #ffd21a; }
`,

'80s-city': `
sky { top: #22093f; bottom: #ff7aa8; stars: 300; clouds: 12; cloud-color: #ff9ec8; sun: #ffb347; sun-height: 6; sun-size: 60; }
fog { color: #ff8fb4; density: 0.006; }
light { color: #ffd2c0; intensity: 1.6; ambient: 2; }
ground { shape: island; color: #3a3346; top: #463e55; shore: #f0d6a8; height: 1; radius: 75m; flat: 75m; grid: #ff2fd0; grid-size: 6m; }
water { level: -0.5; color: #19b5c8; opacity: 0.85; }
buildings { count: 70; color: #f7c6d9; color2: #9fe8e0; min: 4m; max: 28m; width: 8m; radius: 18m; spread: 50m; roof: flat; windows: #ffe9a8; glow: 1.2; edge: #00f0ff; }
trees { type: palm; count: 100; color: #1fa35a; trunk: #8a6a4a; size: 1.4; radius: 7m; spread: 75m; }
particles { count: 0; }
panel { title: Neon Beach 1986; background: rgba(34, 9, 63, 0.88); color: #ffe6f4; border-color: #ff2fd0; border-width: 6px; border-radius: 30px; font-family: "Trebuchet MS", sans-serif; font-size: 28px; }
user { background: #ff2fd0; color: #ffffff; border-radius: 22px; }
bot { background: #0e8a9a; color: #ffffff; border-radius: 22px; }
keyboard { background: rgba(34, 9, 63, 0.88); key: #4a1f6e; color: #ffe6f4; accent: #00f0ff; }
`,

cyberpunk: `
sky { top: #05010f; bottom: #2b0f4a; stars: 0; clouds: 0; sun: none; }
fog { color: #1d0b38; density: 0.02; }
light { color: #8a7cff; intensity: 0.7; ambient: 0.7; }
ground { shape: flat; color: #101018; top: #101018; grid: #00e5ff; grid-size: 3m; }
water { level: none; }
buildings { count: 120; color: #1a1a26; color2: #2c2c40; min: 15m; max: 80m; width: 9m; radius: 12m; spread: 60m; roof: flat; windows: #ff3fd8; glow: 2; edge: #00e5ff; }
decor { shape: ring; count: 20; color: #00ffd0; glow: 2; spin: 1; bob: 0.3; radius: 6m; spread: 30m; height: 4m; rise: 10m; size: 2m; }
particles { count: 3000; color: #9fb8ff; size: 2cm; speed: -7; }
panel { title: NETRUN//CHAT; background: rgba(5, 1, 15, 0.85); color: #00ffd0; border-color: #ff3fd8; border-width: 3px; border-radius: 0px; font-family: "Courier New", monospace; font-size: 28px; }
user { background: #ff3fd8; color: #05010f; border-radius: 0px; }
bot { background: #0b2a33; color: #00ffd0; border-radius: 0px; }
keyboard { background: rgba(5, 1, 15, 0.85); key: #1a1a26; color: #00ffd0; accent: #ff3fd8; }
`,

winter: `
sky { top: #2b3d66; bottom: #c9d6ea; stars: 60; clouds: 30; cloud-color: #e8eef7; sun: #ffd9a8; sun-height: 8; sun-size: 25; }
fog { color: #c9d6ea; density: 0.012; }
light { color: #ffe2c4; intensity: 1.4; ambient: 1.4; }
ground { shape: mountains; color: #e4ebf4; top: #ffffff; height: 40; radius: 90m; flat: 10m; grid: none; }
water { level: none; }
buildings { count: 22; color: #8a5a3a; color2: #b07a4a; min: 3m; max: 5m; width: 5m; radius: 12m; spread: 30m; roof: pointed; roof-color: #f4f8ff; windows: #ffb84a; glow: 1.3; edge: none; }
trees { type: pine; count: 140; color: #1f4a35; trunk: #4a3324; size: 1.6; radius: 8m; spread: 70m; }
particles { count: 3000; color: #ffffff; size: 5cm; speed: -1; }
panel { title: Snow Village; background: rgba(250, 252, 255, 0.9); color: #23324d; border-color: #c0392b; border-width: 6px; border-radius: 24px; font-family: Georgia, serif; font-size: 28px; }
user { background: #c0392b; color: #ffffff; border-radius: 18px; }
bot { background: #dfe7f2; color: #23324d; border-radius: 18px; }
keyboard { background: rgba(250, 252, 255, 0.9); key: #dfe7f2; color: #23324d; accent: #c0392b; }
`,

underwater: `
sky { top: #02324a; bottom: #0a6a8a; stars: 0; clouds: 0; sun: #bff4ff; sun-height: 80; sun-size: 30; }
fog { color: #0a5a78; density: 0.04; }
light { color: #9fe8ff; intensity: 1.2; ambient: 1.5; }
ground { shape: dunes; color: #c9b27a; top: #e0cc96; height: 2; flat: 6m; grid: none; }
water { level: none; }
trees { type: kelp; count: 120; color: #2f8a3a; size: 1.3; radius: 6m; spread: 40m; }
trees-2 { type: coral; count: 80; color: #ff6f61; size: 1; radius: 4m; spread: 30m; }
decor { shape: fish; count: 60; color: #ffb21a; glow: 0.3; spin: 0; bob: 0.3; orbit: 1.5; radius: 5m; spread: 25m; height: 1.5m; rise: 6m; size: 0.5m; }
particles { count: 800; color: #dff8ff; size: 3cm; speed: 0.6; }
panel { title: Coral Cove; background: rgba(2, 50, 74, 0.8); color: #dff8ff; border-color: #5ff0e0; border-width: 4px; border-radius: 40px; font-family: Verdana, sans-serif; font-size: 26px; }
user { background: #ff6f61; color: #ffffff; border-radius: 30px; }
bot { background: #0e7a8a; color: #ffffff; border-radius: 30px; }
keyboard { background: rgba(2, 50, 74, 0.8); key: #0e5a6a; color: #dff8ff; accent: #5ff0e0; }
`,

desert: `
sky { top: #3a7bd5; bottom: #f3d9a4; stars: 0; clouds: 4; cloud-color: #ffffff; sun: #fff2c0; sun-height: 60; sun-size: 22; }
fog { color: #f0d8a8; density: 0.006; }
light { color: #fff0d0; intensity: 2.6; ambient: 1.2; }
ground { shape: dunes; color: #d9a45a; top: #f0c27a; height: 8; flat: 8m; grid: none; }
water { level: none; }
trees { type: cactus; count: 60; color: #4a8a3a; size: 1.3; radius: 6m; spread: 60m; }
trees-2 { type: rock; count: 40; color: #a8683a; size: 2; radius: 10m; spread: 70m; }
particles { count: 500; color: #f5deb0; size: 2cm; speed: 0.1; }
panel { title: Mirage; background: rgba(120, 70, 30, 0.85); color: #fff3dc; border-color: #f0c27a; border-width: 5px; border-radius: 16px; font-family: Papyrus, fantasy, serif; font-size: 28px; }
user { background: #d9772b; color: #ffffff; border-radius: 12px; }
bot { background: #8a5a2b; color: #fff3dc; border-radius: 12px; }
keyboard { background: rgba(120, 70, 30, 0.85); key: #8a5a2b; color: #fff3dc; accent: #f0c27a; }
`,

jungle: `
sky { top: #4f8f6a; bottom: #cfe8c8; stars: 0; clouds: 0; sun: #fff7d0; sun-height: 60; sun-size: 18; }
fog { color: #9ccfa0; density: 0.03; }
light { color: #fff4d0; intensity: 1.6; ambient: 1.4; }
ground { shape: hills; color: #3a5f2a; top: #4a7a32; height: 5; flat: 6m; grid: none; }
water { level: none; }
trees { type: palm; count: 80; color: #2f7a2a; trunk: #6a4a2a; size: 1.6; radius: 5m; spread: 50m; }
trees-2 { type: round; count: 150; color: #1f5a22; trunk: #5a3a1f; size: 2.2; radius: 8m; spread: 60m; }
decor { shape: sphere; count: 150; color: #d8ff5a; glow: 3; spin: 0; bob: 0.4; orbit: 0.3; radius: 2m; spread: 25m; height: 0.5m; rise: 3m; size: 0.05m; }
particles { count: 0; }
panel { title: Deep Jungle; background: rgba(20, 50, 25, 0.88); color: #eaffd8; border-color: #d8ff5a; border-width: 5px; border-radius: 20px; font-family: sans-serif; font-size: 28px; }
user { background: #d97a2b; color: #ffffff; border-radius: 16px; }
bot { background: #2f6a2a; color: #eaffd8; border-radius: 16px; }
keyboard { background: rgba(20, 50, 25, 0.88); key: #2f4a25; color: #eaffd8; accent: #d8ff5a; }
`,

moon: `
sky { top: #000000; bottom: #05070d; stars: 4000; clouds: 0; sun: #ffffff; sun-height: 25; sun-size: 10; }
fog { color: #000000; density: 0; }
light { color: #ffffff; intensity: 2.5; ambient: 0.4; }
ground { shape: hills; color: #7a7a7a; top: #b0b0b0; height: 3; flat: 8m; grid: none; }
water { level: none; }
buildings { count: 6; color: #e0e4ea; color2: #c0c8d4; min: 2m; max: 4m; width: 6m; radius: 14m; spread: 10m; roof: flat; windows: #7fd0ff; glow: 1.5; edge: none; }
trees { type: rock; count: 80; color: #9a9a9a; size: 2; radius: 6m; spread: 80m; }
decor { shape: sphere; count: 1; color: #3a7bd5; glow: 0.5; spin: 0.02; radius: 250m; spread: 0m; height: 90m; rise: 0m; size: 60m; }
particles { count: 0; }
panel { title: Base One; background: rgba(230, 234, 240, 0.9); color: #111820; border-color: #ff7a1a; border-width: 4px; border-radius: 8px; font-family: Helvetica, Arial, sans-serif; font-size: 28px; }
user { background: #ff7a1a; color: #ffffff; border-radius: 6px; }
bot { background: #c8d0dc; color: #111820; border-radius: 6px; }
keyboard { background: rgba(230, 234, 240, 0.9); key: #c8d0dc; color: #111820; accent: #ff7a1a; }
`
};

// Buttons on the keyboard panel: [label, preset key, prompt for the LLM]
export const CHIPS = [
    ['platformer', 'platformer', 'Make a bright cartoon platformer world: green hills, mushrooms, floating blocks and spinning gold coins.'],
    ['80s city', '80s-city', 'Make an 80s neon beach city at sunset: pastel buildings with neon edges, palm trees, ocean.'],
    ['cyberpunk', 'cyberpunk', 'Make a rainy cyberpunk city at night: dark towers, pink windows, cyan neon.'],
    ['winter', 'winter', 'Make a winter village: snowy mountains, pine trees, small cabins with warm windows, falling snow.'],
    ['underwater', 'underwater', 'Make it underwater: sandy sea floor, kelp, coral, fish swimming around, bubbles.'],
    ['desert', 'desert', 'Make a hot desert: sand dunes, cactus, rocks, a strong sun.'],
    ['jungle', 'jungle', 'Make a misty jungle: dense trees, palms, fireflies.'],
    ['moon', 'moon', 'Make a moon base: grey ground, rocks, many stars, a blue planet in the sky.'],
    ['css', null, null],
    ['reset', 'studio', null]
];
