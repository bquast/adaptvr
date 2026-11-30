// AdaptVR — a WebXR world that you change with a prompt.
// The world and the chat panel are drawn from a small stylesheet in CSS syntax.
// The LLM (llm7.io, no key) reads the stylesheet and writes new CSS.

import * as THREE from 'three';
import { PRESETS, WORLD_BASE, UI_DEFAULT, CHIPS } from './presets.js';

// ---------- config ----------
const LLM7 = 'https://api.llm7.io/v1/chat/completions';
// On Cloudflare Pages the call goes through functions/api/chat.js (it holds the token).
// On GitHub Pages and localhost the call goes straight to llm7.
const USE_PROXY = !/(^|\.)github\.io$|^localhost$|^127\.|^192\.168\./.test(location.hostname) && location.protocol === 'https:';
const API = USE_PROXY ? '/api/chat' : LLM7;
const MODELS = ['default', 'fast'];   // second one is the fallback after a 429
const TOKEN = (() => {               // free token from token.llm7.io: open the page once with ?token=XXX
    try {
        const t = new URLSearchParams(location.search).get('token');
        if (t) { localStorage.setItem('adaptvr-token', t); history.replaceState(null, '', location.pathname); }
        return localStorage.getItem('adaptvr-token') || '';
    } catch (e) { return ''; }
})();
const CHIPS_USE_LLM = false;      // true: preset buttons send their prompt to the LLM
const STORE = 'adaptvr-css-v1';
const PX_PER_M = 800;             // panel canvas resolution
const BAR_H = 64;                 // panel title bar, px
const KB_W = 1200, KB_H = 730, KB_M = 0.001, KB_TILT = -0.45;
const SPEED = 3;                  // m/s, thumbstick walk
const MORPH = 1.6;                // s, world transition

const UI_SELS = ['panel', 'user', 'bot', 'keyboard'];
const WORLD_SELS = ['sky', 'fog', 'light', 'ground', 'water', 'particles'];
const LAYER_RE = /^(buildings|trees|decor)(-[1-4])?$/;

// ---------- helpers ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const isOff = v => !v || /^(none|off|false|0)$/i.test(String(v).trim());
const str = (v, d) => v ? String(v).trim().replace(/^["']|["']$/g, '') : d;

function num(v, d, lo, hi) {
    const n = parseFloat(v);
    return isNaN(n) ? d : clamp(n, lo, hi);
}

// length with unit: mm, cm, m, km; unit is the default when none is given
function len(v, d, lo, hi, unit) {
    const m = /^\s*(-?[\d.]+)\s*(mm|cm|km|m)?/i.exec(v || '');
    if (!m) return d;
    const n = parseFloat(m[1]);
    if (isNaN(n)) return d;
    const u = (m[2] || unit || 'm').toLowerCase();
    const f = u === 'mm' ? 0.001 : u === 'cm' ? 0.01 : u === 'km' ? 1000 : 1;
    return clamp(n * f, lo, hi);
}

function col(v, d) {
    const c = new THREE.Color(d);
    if (v && !isOff(v)) c.setStyle(String(v).trim());
    return c;
}

function rng(seed) {
    return () => {
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
}

function noise(x, z) {
    return (Math.sin(x * 0.07) + Math.sin(z * 0.09 + 1.3) + Math.sin((x + z) * 0.05 + 2)
        + 0.5 * Math.sin(x * 0.21 - z * 0.17) + 0.3 * Math.sin(x * 0.43 + z * 0.37)) / 3.8;
}

// ---------- css ----------
function normSel(s) {
    s = s.trim().toLowerCase().replace(/^[^a-z]+|[^a-z0-9-]+$/g, '');
    return s.replace(/^(buildings|trees|decor)_?(\d)$/, '$1-$2');
}

function parseCss(text) {
    const out = {};
    const clean = String(text || '').replace(/\/\*[\s\S]*?\*\//g, '');
    const re = /([^{}]+)\{([^}]*)\}/g;
    let m;
    while ((m = re.exec(clean)) !== null) {
        const head = m[1].split('\n').pop();
        const sels = head.split(',').map(normSel).filter(Boolean);
        const decl = {};
        m[2].split(/;|\n/).forEach(d => {
            const i = d.search(/[:=]/);
            if (i < 0) return;
            const k = d.slice(0, i).trim().toLowerCase().replace(/^["']|["']$/g, '');
            const v = d.slice(i + 1).trim().replace(/\s*!important$/, '').replace(/,$/, '');
            if (k && v) decl[k] = v;
        });
        sels.forEach(s => { out[s] = Object.assign(out[s] || {}, decl); });
    }
    return out;
}

// { "sky": { "top": "#000" }, ... } -> css text
function jsonToCss(text) {
    try {
        const o = JSON.parse(text);
        if (!o || typeof o !== 'object') return '';
        return Object.keys(o).filter(k => o[k] && typeof o[k] === 'object')
            .map(k => k + ' { ' + Object.keys(o[k]).map(p => p + ': ' + o[k][p] + ';').join(' ') + ' }').join('\n');
    } catch (e) { return ''; }
}

function mergeCss(a, b) {
    const out = {};
    [a, b].forEach(s => Object.keys(s).forEach(k => { out[k] = Object.assign({}, out[k] || {}, s[k]); }));
    return out;
}

function cssText(s) {
    return Object.keys(s).map(sel => sel + ' {\n' + Object.keys(s[sel]).map(k => '  ' + k + ': ' + s[sel][k] + ';').join('\n') + '\n}').join('\n');
}

const isKnown = s => s === 'world' || UI_SELS.includes(s) || WORLD_SELS.includes(s) || LAYER_RE.test(s);
const isWorld = s => WORLD_SELS.includes(s) || LAYER_RE.test(s);
const pick = (s, f) => { const o = {}; Object.keys(s).filter(f).forEach(k => { o[k] = s[k]; }); return o; };
const presetKey = n => str(n, '').toLowerCase().replace(/[\s_]+/g, '-').replace(/^(the-)?(80s|eighties).*/, '80s-city');

// ---------- state ----------
let style = loadStyle();
let showCss = false;
let status = '';
let lastRaw = '';
let busy = false;
let buffer = '';
let shift = false;
let ar = false;
const messages = [{ role: 'bot', text: 'Hi. Pick a world on the buttons, or tell me what world you want. Squeeze the grip to move this panel. Squeeze at nothing to call it back.' }];

function loadStyle() {
    let s = parseCss(PRESETS.studio);
    try {
        const t = localStorage.getItem(STORE);
        if (t) s = mergeCss(parseCss(WORLD_BASE + UI_DEFAULT), parseCss(t));
    } catch (e) { /* no storage */ }
    return s;
}

function saveStyle() {
    try { localStorage.setItem(STORE, cssText(style)); } catch (e) { /* no storage */ }
}

const rule = sel => style[sel] || {};

// ---------- renderer, scene, rig ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const rig = new THREE.Group();
scene.add(rig);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.05, 1200);
camera.position.set(0, 1.6, 0);
rig.add(camera);

addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});

// ---------- base geometries (non-indexed, for merging) ----------
const G = {
    box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
    roof: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).toNonIndexed(),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 7).toNonIndexed(),
    cone: new THREE.ConeGeometry(0.5, 1, 7).toNonIndexed(),
    sph: new THREE.IcosahedronGeometry(0.5, 1),
    rock: new THREE.IcosahedronGeometry(0.5, 0)
};

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x, y, z, sx, sy, sz, rx, ry, rz) {
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ');
    return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}

// parts: [{ geo, m: Matrix4, c: Color, uv?: fn(u, v, nx, ny, nz) -> [u, v] }]
function merge(parts) {
    let n = 0;
    parts.forEach(p => { n += p.geo.attributes.position.count; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), cl = new Float32Array(n * 3);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3();
    let o = 0;
    parts.forEach(p => {
        const P = p.geo.attributes.position, N = p.geo.attributes.normal, U = p.geo.attributes.uv;
        nm.getNormalMatrix(p.m);
        for (let i = 0; i < P.count; i++, o++) {
            v.fromBufferAttribute(P, i).applyMatrix4(p.m);
            pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
            v.fromBufferAttribute(N, i);
            const lx = v.x, ly = v.y, lz = v.z;
            v.applyMatrix3(nm).normalize();
            nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z;
            let u = U ? U.getX(i) : 0, w = U ? U.getY(i) : 0;
            if (p.uv) [u, w] = p.uv(u, w, lx, ly, lz);
            uv[o * 2] = u; uv[o * 2 + 1] = w;
            cl[o * 3] = p.c.r; cl[o * 3 + 1] = p.c.g; cl[o * 3 + 2] = p.c.b;
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    return g;
}

const WHITE = new THREE.Color(1, 1, 1);
const withMatrix = (parts, W) => parts.map(p => Object.assign({}, p, { m: W.clone().multiply(p.m) }));

// ---------- textures ----------
function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
}

const gridTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
}, true);

const dotTex = canvasTex(32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
});

// one tile = 8 m of facade, 4 x 4 windows
const WIN = (() => {
    const R = rng(7), lit = [];
    for (let i = 0; i < 16; i++) lit.push(R() < 0.6 ? 0.5 + R() * 0.5 : 0);
    const cells = f => (g, w, h) => {
        const s = w / 4;
        for (let i = 0; i < 16; i++) f(g, (i % 4) * s + s * 0.22, Math.floor(i / 4) * s + s * 0.25, s * 0.56, s * 0.5, lit[i]);
    };
    return {
        wall: canvasTex(256, 256, (g, w, h) => {
            g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
            cells((g, x, y, ww, hh) => { g.fillStyle = '#4a4a55'; g.fillRect(x, y, ww, hh); })(g, w, h);
        }, true),
        lit: canvasTex(256, 256, (g, w, h) => {
            g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
            cells((g, x, y, ww, hh, l) => { if (l) { g.fillStyle = 'rgba(255,255,255,' + l + ')'; g.fillRect(x, y, ww, hh); } })(g, w, h);
        }, true)
    };
})();

// ---------- sky ----------
const skyGroup = new THREE.Group();
scene.add(skyGroup);

const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 24),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
sky.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(sky.geometry.attributes.position.count * 3), 3));
sky.renderOrder = -10;
skyGroup.add(sky);

const sun = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, transparent: true }));
const halo = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, transparent: true, opacity: 0.25 }));
sun.renderOrder = halo.renderOrder = -9;
skyGroup.add(sun, halo);

let stars = null, clouds = null;

function paintSky(top, bottom) {
    const p = sky.geometry.attributes.position, c = sky.geometry.attributes.color, t = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const k = Math.pow(Math.max(0, p.getY(i) / 500), 0.55);
        t.copy(bottom).lerp(top, k);
        c.setXYZ(i, t.r, t.g, t.b);
    }
    c.needsUpdate = true;
}

function setStars(n) {
    if (stars && stars.userData.n === n) return;
    if (stars) { skyGroup.remove(stars); stars.geometry.dispose(); stars = null; }
    if (!n) return;
    const R = rng(11), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        const th = R() * Math.PI * 2, y = R() * 1.1 - 0.1, r = Math.sqrt(1 - y * y);
        a[i * 3] = Math.cos(th) * r * 420; a[i * 3 + 1] = y * 420; a[i * 3 + 2] = Math.sin(th) * r * 420;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, fog: false, depthWrite: false }));
    stars.renderOrder = -8;
    stars.userData.n = n;
    skyGroup.add(stars);
}

function setClouds(n, c) {
    if (clouds) { skyGroup.remove(clouds); clouds.geometry.dispose(); clouds.material.dispose(); clouds = null; }
    if (!n) return;
    const R = rng(23), parts = [];
    for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, d = 70 + R() * 200, y = 40 + R() * 50 + d * 0.1, s = 8 + R() * 14;
        const W = M(Math.sin(a) * d, y, -Math.cos(a) * d, 1, 1, 1, 0, a, 0);
        const lumps = [];
        for (let k = 0; k < 5; k++) {
            const ss = s * (0.6 + R() * 0.6);
            lumps.push({ geo: G.sph, m: M((k - 2) * s * 0.45, R() * s * 0.2, (R() - 0.5) * s * 0.4, ss, ss * 0.6, ss), c: WHITE });
        }
        withMatrix(lumps, W).forEach(p => parts.push(p));
    }
    clouds = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.45, roughness: 1, flatShading: true, fog: false }));
    skyGroup.add(clouds);
}

// ---------- ground & water ----------
const GROUND_SIZE = 400, GROUND_SEG = 160;
const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEG, GROUND_SEG).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
);
ground.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ground.geometry.attributes.position.count * 3), 3));
scene.add(ground);

const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.15, metalness: 0.3 }));
scene.add(water);

let groundFn = () => 0, oldGroundFn = () => 0, waterLevel = -Infinity;

function makeGroundFn(g) {
    const shape = str(g.shape, 'flat').toLowerCase();
    const H = num(g.height, 6, -20, 80);
    const R = len(g.radius, 60, 5, 180);
    const F = len(g.flat, 10, 0, 150);
    return (x, z) => {
        const r = Math.hypot(x, z), n = noise(x, z), s = smooth(F, F + 15, r);
        if (shape === 'hills') return H * (0.5 + 0.5 * n) * s;
        if (shape === 'mountains') return H * (0.55 + 0.45 * n) * smooth(R * 0.5, R * 1.3, r) + 0.3 * n * s;
        if (shape === 'dunes') return H * (0.5 + 0.5 * Math.sin(x * 0.08 + Math.sin(z * 0.05) * 2) * (0.7 + 0.3 * n)) * s;
        if (shape === 'island') {
            const e = smooth(R - 10, R + 12, r);
            return (1 - e) * H * (0.5 + 0.5 * n) * s + e * -6;
        }
        if (shape === 'crater') return H * smooth(R * 0.6, R, r) * (1 - smooth(R, R * 1.4, r)) + 0.2 * n * s;
        return 0;
    };
}

function groundTargets(g) {
    const p = ground.geometry.attributes.position;
    const H = Math.max(0.001, Math.abs(num(g.height, 6, -20, 80)));
    const lo = col(g.color, '#2b3542'), hi = col(g.top || g.color, '#2b3542'), sh = col(g.shore, '#d8c690');
    const ys = new Float32Array(p.count), cs = new Float32Array(p.count * 3), t = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), h = groundFn(x, z);
        ys[i] = h;
        t.copy(lo).lerp(hi, clamp(h / H, 0, 1));
        if (waterLevel > -Infinity) t.lerp(sh, 1 - smooth(waterLevel + 0.05, waterLevel + 0.4, h));
        t.multiplyScalar(0.9 + 0.1 * noise(x * 3.1, z * 2.7));
        cs[i * 3] = t.r; cs[i * 3 + 1] = t.g; cs[i * 3 + 2] = t.b;
    }
    return { ys, cs };
}

function setGrid(g) {
    const m = ground.material;
    if (isOff(g.grid)) {
        m.emissiveMap = null;
        m.emissive.setRGB(0, 0, 0);
    } else {
        const cell = len(g['grid-size'], 4, 0.5, 50);
        gridTex.repeat.set(GROUND_SIZE / cell, GROUND_SIZE / cell);
        m.emissiveMap = gridTex;
        m.emissive.copy(col(g.grid, '#4a5a70'));
    }
    m.needsUpdate = true;
}

// ---------- lights, fog ----------
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
const dir = new THREE.DirectionalLight(0xffffff, 1);
scene.add(hemi, dir, dir.target);
scene.fog = new THREE.FogExp2(0x7fa3cf, 0.012);

// ---------- particles ----------
let particles = null;
const P_BOX = [24, 10, 24];

function setParticles(p) {
    const n = num(p.count, 0, 0, 6000) | 0;
    if (!particles || particles.userData.n !== n) {
        if (particles) { scene.remove(particles); particles.geometry.dispose(); particles = null; }
        if (n) {
            const R = rng(5), a = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) {
                a[i * 3] = (R() - 0.5) * P_BOX[0]; a[i * 3 + 1] = R() * P_BOX[1]; a[i * 3 + 2] = (R() - 0.5) * P_BOX[2];
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.BufferAttribute(a, 3));
            particles = new THREE.Points(g, new THREE.PointsMaterial({ map: dotTex, transparent: true, depthWrite: false }));
            particles.userData.n = n;
            scene.add(particles);
        }
    }
    if (particles) {
        particles.material.color.copy(col(p.color, '#ffffff'));
        particles.material.size = len(p.size, 0.04, 0.005, 0.5, 'cm');
        particles.userData.speed = num(p.speed, 0.3, -12, 12);
    }
}

function stepParticles(dt, t) {
    if (!particles) return;
    const a = particles.geometry.attributes.position.array, v = particles.userData.speed;
    for (let i = 0; i < a.length; i += 3) {
        a[i + 1] += v * dt;
        a[i] += Math.sin(t * 0.7 + i) * 0.08 * dt;
        if (a[i + 1] > P_BOX[1]) a[i + 1] -= P_BOX[1];
        if (a[i + 1] < 0) a[i + 1] += P_BOX[1];
    }
    particles.geometry.attributes.position.needsUpdate = true;
    particles.position.set(rig.position.x, rig.position.y, rig.position.z);
}

// ---------- layers: buildings, trees, decor ----------
const layers = new THREE.Group();
scene.add(layers);
let decorSets = [];

function clearLayers() {
    layers.children.slice().forEach(o => {
        layers.remove(o);
        o.traverse(c => {
            if (c.geometry) c.geometry.dispose();
            if (c.material) c.material.dispose();
        });
    });
    decorSets = [];
}

function buildBuildings(r, seed) {
    const n = num(r.count, 0, 0, 200) | 0;
    if (!n) return;
    const R = rng(seed);
    const c1 = col(r.color, '#cccccc'), c2 = col(r.color2 || r.color, '#999999');
    const hmin = len(r.min, 4, 1, 200), hmax = Math.max(hmin, len(r.max, 20, 1, 300));
    const wid = len(r.width, 8, 1, 60), r0 = len(r.radius, 15, 3, 250), sp = len(r.spread, 40, 0, 250);
    const pointed = /point|gable|peak|pitch/i.test(r.roof || '');
    const roofC = col(r['roof-color'], '#884433');
    const parts = [], placed = [];
    for (let i = 0; i < n; i++) {
        let x = 0, z = 0, a = 0, ok = false;
        for (let k = 0; k < 14 && !ok; k++) {
            a = R() * Math.PI * 2;
            const d = r0 + R() * sp;
            x = Math.sin(a) * d; z = -Math.cos(a) * d;
            ok = groundFn(x, z) > waterLevel + 0.3 && placed.every(p => Math.hypot(p[0] - x, p[1] - z) > (p[2] + wid) * 0.62);
        }
        if (!ok) continue;
        const w = wid * (0.7 + 0.6 * R()), d = wid * (0.7 + 0.6 * R()), h = lerp(hmin, hmax, Math.pow(R(), 1.6)) + 0.8;
        const y0 = groundFn(x, z) - 0.8;
        placed.push([x, z, Math.max(w, d)]);
        const W = M(x, y0, z, 1, 1, 1, 0, -a, 0);
        const facade = (u, v, nx, ny) => {
            if (Math.abs(ny) > 0.5) return [0.02, 0.02];
            return [u * (Math.abs(nx) > 0.5 ? d : w) / 8, v * h / 8];
        };
        const local = [{ geo: G.box, m: M(0, h / 2, 0, w, h, d), c: c1.clone().lerp(c2, R()), uv: facade }];
        if (pointed) {
            const rh = Math.min(w, d) * 0.55;
            local.push({ geo: G.roof, m: M(0, h + rh / 2, 0, w * 1.15, rh, d * 1.15), c: roofC, uv: () => [0.02, 0.02] });
        }
        withMatrix(local, W).forEach(p => parts.push(p));
    }
    if (!parts.length) return;
    const geo = merge(parts);
    const lit = !isOff(r.windows);
    const mat = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.8, map: lit ? WIN.wall : null,
        emissiveMap: lit ? WIN.lit : null, emissive: lit ? col(r.windows, '#ffe9a8') : new THREE.Color(0),
        emissiveIntensity: num(r.glow, 1, 0, 5)
    });
    layers.add(new THREE.Mesh(geo, mat));
    if (!isOff(r.edge)) layers.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: col(r.edge, '#00f0ff') })));
}

function treeParts(type, s, L, T, R) {
    const p = (geo, m, c) => ({ geo, m, c });
    if (type === 'pine') return [
        p(G.cyl, M(0, 0.5 * s, 0, 0.25 * s, s, 0.25 * s), T),
        p(G.cone, M(0, 1.6 * s, 0, 2.2 * s, 1.8 * s, 2.2 * s), L),
        p(G.cone, M(0, 2.5 * s, 0, 1.7 * s, 1.5 * s, 1.7 * s), L),
        p(G.cone, M(0, 3.3 * s, 0, 1.1 * s, 1.3 * s, 1.1 * s), L)
    ];
    if (type === 'palm') {
        const out = [], lean = (0.4 + R() * 0.8) * s, seg = s;
        let x = 0;
        for (let i = 0; i < 5; i++) {
            const nx = lean * Math.pow((i + 1) / 5, 2);
            out.push(p(G.cyl, M((x + nx) / 2, (i + 0.5) * seg, 0, 0.24 * s * (1 - i * 0.07), seg * 1.08, 0.24 * s * (1 - i * 0.07), 0, 0, -Math.atan2(nx - x, seg)), T));
            x = nx;
        }
        const top = 5 * seg;
        for (let k = 0; k < 7; k++) {
            const ry = k * Math.PI * 2 / 7 + R() * 0.4;
            out.push(p(G.box, M(x + Math.sin(ry) * 1.0 * s, top - 0.35 * s, Math.cos(ry) * 1.0 * s, 0.4 * s, 0.06 * s, 2.3 * s, 0.38, ry, 0), L));
        }
        out.push(p(G.sph, M(x + 0.15 * s, top - 0.2 * s, 0.1 * s, 0.3 * s, 0.3 * s, 0.3 * s), new THREE.Color(0x5a3a1a)));
        return out;
    }
    if (type === 'cactus') return [
        p(G.cyl, M(0, 1.3 * s, 0, 0.45 * s, 2.6 * s, 0.45 * s), L),
        p(G.box, M(0.4 * s, 1.2 * s, 0, 0.6 * s, 0.28 * s, 0.28 * s), L),
        p(G.cyl, M(0.7 * s, 1.65 * s, 0, 0.3 * s, 1.0 * s, 0.3 * s), L),
        p(G.box, M(-0.4 * s, 0.9 * s, 0, 0.6 * s, 0.28 * s, 0.28 * s), L),
        p(G.cyl, M(-0.7 * s, 1.25 * s, 0, 0.3 * s, 0.8 * s, 0.3 * s), L)
    ];
    if (type === 'mushroom') {
        const out = [p(G.cyl, M(0, 0.6 * s, 0, 0.5 * s, 1.2 * s, 0.5 * s), T), p(G.sph, M(0, 1.25 * s, 0, 2 * s, 1.1 * s, 2 * s), L)];
        for (let k = 0; k < 5; k++) {
            const a = k * 1.3 + R();
            out.push(p(G.sph, M(Math.sin(a) * 0.62 * s, 1.55 * s, Math.cos(a) * 0.62 * s, 0.35 * s, 0.2 * s, 0.35 * s), WHITE));
        }
        return out;
    }
    if (type === 'kelp') {
        const out = [], ph = R() * 6;
        for (let i = 0; i < 6; i++) {
            const x = Math.sin(i * 0.7 + ph) * 0.3 * s;
            out.push(p(G.cyl, M(x, (i + 0.5) * s, 0, 0.1 * s, s * 1.05, 0.1 * s), L));
            out.push(p(G.box, M(x + 0.15 * s, (i + 0.6) * s, 0, 0.05 * s, 0.7 * s, 0.3 * s, 0, i * 1.7, 0.5), L));
        }
        return out;
    }
    if (type === 'coral') {
        const out = [];
        for (let k = 0; k < 5; k++) {
            const c = L.clone().offsetHSL(R() * 0.16 - 0.08, 0, R() * 0.2 - 0.1);
            const x = (R() - 0.5) * 1.2 * s, z = (R() - 0.5) * 1.2 * s, h = (0.5 + R()) * s;
            out.push(R() < 0.5 ? p(G.cone, M(x, h / 2, z, 0.5 * s, h, 0.5 * s), c) : p(G.sph, M(x, h * 0.4, z, 0.8 * s, h * 0.8, 0.8 * s), c));
        }
        return out;
    }
    if (type === 'rock') return [p(G.rock, M(0, 0.15 * s, 0, 1.6 * s * (0.7 + 0.6 * R()), s * (0.5 + 0.5 * R()), 1.3 * s, R(), R() * 6, R()), L)];
    // round
    return [
        p(G.cyl, M(0, 0.8 * s, 0, 0.3 * s, 1.6 * s, 0.3 * s), T),
        p(G.sph, M(0, 2.2 * s, 0, 2.2 * s, 2 * s, 2.2 * s), L),
        p(G.sph, M(0.5 * s, 1.9 * s, 0.3 * s, 1.4 * s, 1.3 * s, 1.4 * s), L.clone().offsetHSL(0, 0, -0.04))
    ];
}

function buildTrees(r, seed) {
    const type = str(r.type, 'none').toLowerCase();
    const n = num(r.count, 0, 0, 400) | 0;
    if (isOff(type) || !n) return;
    const R = rng(seed);
    const L = col(r.color, '#2fa83a'), T = col(r.trunk, '#6a4a2a');
    const size = num(r.size, 1, 0.1, 10), r0 = len(r.radius, 6, 1, 250), sp = len(r.spread, 50, 0, 250);
    const wet = type === 'kelp' || type === 'coral';
    const parts = [];
    for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, d = r0 + R() * sp;
        const x = Math.sin(a) * d, z = -Math.cos(a) * d, y = groundFn(x, z);
        const s = size * (0.7 + 0.6 * R());
        const local = treeParts(type, s, L, T, R);
        if (!wet && y < waterLevel + 0.2) continue;
        withMatrix(local, M(x, y - 0.05, z, 1, 1, 1, 0, R() * Math.PI * 2, 0)).forEach(p => parts.push(p));
    }
    if (!parts.length) return;
    layers.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })));
}

const DECOR_GEO = {
    cube: () => new THREE.BoxGeometry(1, 1, 1),
    sphere: () => new THREE.IcosahedronGeometry(0.5, 2),
    coin: () => new THREE.CylinderGeometry(0.5, 0.5, 0.12, 28).rotateX(Math.PI / 2),
    torus: () => new THREE.TorusGeometry(0.4, 0.14, 12, 32),
    ring: () => new THREE.TorusGeometry(0.5, 0.05, 8, 48),
    cone: () => new THREE.ConeGeometry(0.5, 1, 16),
    pyramid: () => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
    crystal: () => new THREE.OctahedronGeometry(0.5).scale(1, 1.6, 1),
    star: () => new THREE.OctahedronGeometry(0.5, 0).scale(1, 1, 0.3),
    fish: () => merge([
        { geo: G.sph, m: M(0, 0, 0, 0.4, 0.55, 1), c: WHITE },
        { geo: G.cone, m: M(0, 0, -0.6, 0.5, 0.45, 0.12, Math.PI / 2, 0, 0), c: WHITE }
    ])
};

function buildDecor(r, seed) {
    const shape = str(r.shape, 'none').toLowerCase();
    const n = num(r.count, 0, 0, 300) | 0;
    if (!DECOR_GEO[shape] || !n) return;
    const R = rng(seed);
    const c = col(r.color, '#88aaff');
    const metal = shape === 'coin';
    const mat = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: num(r.glow, 0.3, 0, 5), roughness: metal ? 0.3 : 0.5, metalness: metal ? 0.6 : 0.1 });
    const mesh = new THREE.InstancedMesh(DECOR_GEO[shape](), mat, n);
    mesh.frustumCulled = false;
    const size = len(r.size, 0.5, 0.01, 100), r0 = len(r.radius, 6, 0, 400), sp = len(r.spread, 20, 0, 300);
    const h0 = len(r.height, 2, -50, 200), rise = len(r.rise, 2, 0, 200);
    const items = [];
    for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, d = r0 + R() * sp;
        const x = Math.sin(a) * d, z = -Math.cos(a) * d;
        items.push({ a, d, y: groundFn(x, z) + h0 + R() * rise, s: size * (0.7 + 0.6 * R()), ph: R() * 6.28 });
    }
    layers.add(mesh);
    decorSets.push({ mesh, items, shape, spin: num(r.spin, 0.3, -20, 20), bob: len(r.bob, 0.2, 0, 10), orbit: num(r.orbit, 0, -20, 20) });
}

const _m = new THREE.Matrix4();
function stepDecor(t, grow) {
    decorSets.forEach(ds => {
        ds.items.forEach((it, i) => {
            const a = it.a + (ds.orbit ? t * ds.orbit / Math.max(1, it.d) : 0);
            const x = Math.sin(a) * it.d, z = -Math.cos(a) * it.d, y = it.y + Math.sin(t * 1.3 + it.ph) * ds.bob;
            let rx = 0, ry = 0;
            if (ds.shape === 'fish') ry = Math.atan2(Math.cos(a), Math.sin(a)) + (ds.orbit < 0 ? Math.PI : 0);
            else if (ds.shape === 'coin' || ds.shape === 'star') ry = t * ds.spin + it.ph;
            else { rx = t * ds.spin * 0.7 + it.ph; ry = t * ds.spin + it.ph; }
            const s = it.s * grow;
            ds.mesh.setMatrixAt(i, M(x, y, z, s, s, s, rx, ry, 0));
        });
        ds.mesh.instanceMatrix.needsUpdate = true;
    });
}

// ---------- world build & morph ----------
let morph = null;   // { t, from, to, ys0, cs0, ys1, cs1 }

function snapshot() {
    return {
        top: sky.userData.top ? sky.userData.top.clone() : new THREE.Color(0x0b1d3a),
        bottom: sky.userData.bottom ? sky.userData.bottom.clone() : new THREE.Color(0x7fa3cf),
        fog: scene.fog.color.clone(), dens: scene.fog.density,
        hs: hemi.color.clone(), hg: hemi.groundColor.clone(), hi: hemi.intensity,
        dc: dir.color.clone(), di: dir.intensity
    };
}

function buildWorld(instant) {
    const s = rule('sky'), f = rule('fog'), l = rule('light'), g = rule('ground'), w = rule('water');

    // targets
    const to = {
        top: col(s.top, '#0b1d3a'), bottom: col(s.bottom, '#7fa3cf'),
        fog: col(f.color, '#7fa3cf'), dens: num(f.density, 0.012, 0, 0.2),
        hs: col(l.color, '#ffffff'), hg: col(g.color, '#2b3542'), hi: num(l.ambient, 1.2, 0, 6),
        dc: col(l.color, '#ffffff'), di: num(l.intensity, 1.6, 0, 8)
    };

    // sky things that switch at once
    setStars(num(s.stars, 0, 0, 6000) | 0);
    setClouds(num(s.clouds, 0, 0, 120) | 0, col(s['cloud-color'], '#ffffff'));
    const sunOn = !isOff(s.sun);
    const el = num(s['sun-height'], 40, -10, 90) * Math.PI / 180, az = -0.35;
    const sd = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const ss = num(s['sun-size'], 20, 2, 120);
    sun.visible = halo.visible = sunOn;
    sun.position.copy(sd).multiplyScalar(440); halo.position.copy(sun.position);
    sun.scale.setScalar(ss); halo.scale.setScalar(ss * 1.8);
    sun.lookAt(0, 0, 0); halo.lookAt(0, 0, 0);
    if (sunOn) { sun.material.color.copy(col(s.sun, '#fff3c4')); halo.material.color.copy(sun.material.color); }
    dir.position.copy(sd).multiplyScalar(100);

    // water, ground
    waterLevel = isOff(w.level) ? -Infinity : len(w.level, -0.5, -50, 50);
    water.visible = waterLevel > -Infinity && !ar;
    water.position.y = isFinite(waterLevel) ? waterLevel : -100;
    water.material.color.copy(col(w.color, '#2a6fa8'));
    water.material.opacity = num(w.opacity, 0.85, 0.1, 1);
    oldGroundFn = morph ? blendGround(morph.oldFn, groundFn, ease(Math.min(1, morph.t / MORPH))) : groundFn;
    groundFn = makeGroundFn(g);
    setGrid(g);
    const gt = groundTargets(g);
    const ga = ground.geometry.attributes;

    // layers
    clearLayers();
    Object.keys(style).filter(k => LAYER_RE.test(k)).sort().forEach(k => {
        const seed = hash(k + (style[k].seed || ''));
        if (k.startsWith('buildings')) buildBuildings(style[k], seed);
        else if (k.startsWith('trees')) buildTrees(style[k], seed);
        else buildDecor(style[k], seed);
    });

    setParticles(rule('particles'));

    if (instant) {
        applyLook(to, to, 1);
        for (let i = 0; i < gt.ys.length; i++) ga.position.setY(i, gt.ys[i]);
        ga.color.array.set(gt.cs);
        ga.position.needsUpdate = ga.color.needsUpdate = true;
        ground.geometry.computeVertexNormals();
        morph = null;
        layers.scale.y = 1;
        stepDecor(0, 1);
        oldGroundFn = groundFn;
    } else {
        const ys0 = new Float32Array(ga.position.count);
        for (let i = 0; i < ys0.length; i++) ys0[i] = ga.position.getY(i);
        morph = { t: 0, from: snapshot(), to, ys0, cs0: ga.color.array.slice(), ys1: gt.ys, cs1: gt.cs, oldFn: oldGroundFn };
    }
    setArMode();
}

function blendGround(a, b, k) {
    return (x, z) => lerp(a(x, z), b(x, z), k);
}

function applyLook(a, b, k) {
    const c = new THREE.Color();
    const top = c.copy(a.top).lerp(b.top, k).clone(), bottom = c.copy(a.bottom).lerp(b.bottom, k).clone();
    sky.userData.top = top; sky.userData.bottom = bottom;
    paintSky(top, bottom);
    scene.fog.color.copy(a.fog).lerp(b.fog, k);
    scene.fog.density = lerp(a.dens, b.dens, k);
    hemi.color.copy(a.hs).lerp(b.hs, k);
    hemi.groundColor.copy(a.hg).lerp(b.hg, k);
    hemi.intensity = lerp(a.hi, b.hi, k);
    dir.color.copy(a.dc).lerp(b.dc, k);
    dir.intensity = lerp(a.di, b.di, k);
}

function stepMorph(dt) {
    if (!morph) return 1;
    morph.t += dt;
    const k = ease(Math.min(1, morph.t / MORPH));
    applyLook(morph.from, morph.to, k);
    const ga = ground.geometry.attributes, ca = ga.color.array;
    for (let i = 0; i < morph.ys1.length; i++) ga.position.setY(i, lerp(morph.ys0[i], morph.ys1[i], k));
    for (let i = 0; i < ca.length; i++) ca[i] = lerp(morph.cs0[i], morph.cs1[i], k);
    ga.position.needsUpdate = ga.color.needsUpdate = true;
    layers.scale.y = Math.max(0.001, k);
    if (morph.t >= MORPH) {
        ground.geometry.computeVertexNormals();
        oldGroundFn = groundFn;
        morph = null;
        return 1;
    }
    if (Math.floor(morph.t * 10) !== Math.floor((morph.t - dt) * 10)) ground.geometry.computeVertexNormals();
    return k;
}

function heightAt(x, z) {
    if (!morph) return groundFn(x, z);
    const k = ease(Math.min(1, morph.t / MORPH));
    return lerp(morph.oldFn(x, z), groundFn(x, z), k);
}

function setArMode() {
    skyGroup.visible = !ar;
    ground.visible = !ar;
    water.visible = !ar && waterLevel > -Infinity;
    scene.fog.density = ar ? 0 : scene.fog.density;
}

// ---------- HUD: chat panel + keyboard ----------
const hud = new THREE.Group();
hud.position.set(0, 1.2, -2.2);
scene.add(hud);

const panelCanvas = document.createElement('canvas');
const pctx = panelCanvas.getContext('2d');
let panelTex = null;
const panelMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, fog: false }));
hud.add(panelMesh);

const kbCanvas = document.createElement('canvas');
kbCanvas.width = KB_W; kbCanvas.height = KB_H;
const kctx = kbCanvas.getContext('2d');
const kbTex = new THREE.CanvasTexture(kbCanvas);
kbTex.colorSpace = THREE.SRGBColorSpace;
kbTex.anisotropy = 4;
const kbMesh = new THREE.Mesh(new THREE.PlaneGeometry(KB_W * KB_M, KB_H * KB_M), new THREE.MeshBasicMaterial({ map: kbTex, transparent: true, fog: false }));
kbMesh.rotation.x = KB_TILT;
const kbHalf = KB_H * KB_M / 2;
kbMesh.position.set(0, -0.05 - kbHalf * Math.cos(KB_TILT), kbHalf * Math.sin(-KB_TILT));
hud.add(kbMesh);

function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
}

function fill(g, v, d) { g.fillStyle = d; if (v) g.fillStyle = v; }
function stroke(g, v, d) { g.strokeStyle = d; if (v) g.strokeStyle = v; }

function wrap(g, text, maxW) {
    const lines = [];
    String(text).split('\n').forEach(par => {
        let line = '';
        par.split(/\s+/).forEach(word => {
            if (!word) return;
            while (g.measureText(word).width > maxW && word.length > 1) {
                let i = word.length - 1;
                while (i > 1 && g.measureText(word.slice(0, i)).width > maxW) i--;
                if (line) { lines.push(line); line = ''; }
                lines.push(word.slice(0, i));
                word = word.slice(i);
            }
            const t = line ? line + ' ' + word : word;
            if (line && g.measureText(t).width > maxW) { lines.push(line); line = word; } else line = t;
        });
        lines.push(line);
    });
    return lines;
}

function drawPanel() {
    const s = rule('panel');
    const w = len(s.width, 1.1, 0.4, 4), h = len(s.height, 0.7, 0.3, 3);
    const W = Math.min(2048, Math.round(w * PX_PER_M)), H = Math.min(2048, Math.round(h * PX_PER_M));
    if (panelCanvas.width !== W || panelCanvas.height !== H || !panelTex) {
        panelCanvas.width = W; panelCanvas.height = H;
        if (panelTex) panelTex.dispose();
        panelTex = new THREE.CanvasTexture(panelCanvas);
        panelTex.colorSpace = THREE.SRGBColorSpace;
        panelTex.anisotropy = 4;
        panelMesh.material.map = panelTex;
        panelMesh.material.needsUpdate = true;
    }
    panelMesh.scale.set(w, h, 1);
    panelMesh.position.y = h / 2;

    const g = pctx, fs = num(s['font-size'], 28, 12, 80), ff = s['font-family'] || 'sans-serif';
    const bw = num(s['border-width'], 4, 0, 40), rad = num(s['border-radius'], 28, 0, 400);
    g.clearRect(0, 0, W, H);
    g.save();
    rr(g, bw / 2, bw / 2, W - bw, H - bw, rad);
    fill(g, s.background, 'rgba(15,20,30,0.88)');
    g.fill();
    g.clip();

    // title bar
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 0, W, BAR_H);
    g.textBaseline = 'middle';
    fill(g, s.color, '#e8eef7');
    g.font = 'bold ' + Math.round(fs * 0.95) + 'px ' + ff;
    g.fillText(str(s.title, 'AdaptVR'), 26, BAR_H / 2);
    g.font = Math.round(fs * 0.7) + 'px ' + ff;
    g.globalAlpha = 0.7;
    const st = status || (busy ? 'thinking…' : 'llm7.io');
    g.fillText(st, W - 70 - g.measureText(st).width, BAR_H / 2);
    for (let i = 0; i < 6; i++) g.fillRect(W - 48 + (i % 2) * 12, BAR_H / 2 - 14 + Math.floor(i / 2) * 12, 5, 5);
    g.globalAlpha = 1;

    const pad = Math.round(fs * 0.6), bp = Math.round(fs * 0.45), lh = Math.round(fs * 1.28);
    g.textBaseline = 'top';
    if (showCss) {
        const lines = cssText(style).split('\n').concat(lastRaw ? ['', '/* last LLM reply: */'].concat(lastRaw.split('\n').slice(0, 60)) : []);
        const cfs = Math.max(11, Math.round(fs * 0.5)), clh = Math.round(cfs * 1.25);
        const per = Math.max(1, Math.floor((H - BAR_H - 2 * pad) / clh));
        const cols = Math.ceil(lines.length / per), cw = (W - 2 * pad) / cols;
        g.font = cfs + 'px "Courier New", monospace';
        fill(g, s.color, '#e8eef7');
        lines.forEach((l, i) => g.fillText(l, pad + Math.floor(i / per) * cw, BAR_H + pad + (i % per) * clh, cw - 8));
    } else {
        const maxW = (W - 2 * pad) * 0.8 - 2 * bp;
        const list = busy ? messages.concat([{ role: 'bot', text: '…' }]) : messages;
        let y = H - pad;
        for (let i = list.length - 1; i >= 0 && y > BAR_H; i--) {
            const m = list[i], sys = m.role === 'sys';
            const r = rule(sys ? 'bot' : m.role);
            const f = sys ? Math.round(fs * 0.75) : fs, l2 = sys ? Math.round(f * 1.25) : lh;
            g.font = (sys ? 'italic ' : '') + f + 'px ' + ff;
            const lines = wrap(g, m.text, maxW);
            const tw = Math.max(1, ...lines.map(l => g.measureText(l).width));
            const bwid = tw + 2 * bp, bh = lines.length * l2 + 2 * bp;
            y -= bh;
            const x = m.role === 'user' ? W - pad - bwid : sys ? (W - bwid) / 2 : pad;
            if (!sys) {
                rr(g, x, y, bwid, bh, num(r['border-radius'], 18, 0, 200));
                fill(g, r.background, m.role === 'user' ? '#2f6fd6' : '#2a3140');
                g.fill();
            }
            fill(g, sys ? s.color : r.color, '#e8eef7');
            if (sys) g.globalAlpha = 0.7;
            lines.forEach((l, k) => g.fillText(l, x + bp, y + bp + k * l2 + (l2 - f) / 2));
            g.globalAlpha = 1;
            y -= Math.round(fs * 0.4);
        }
    }
    g.restore();

    if (bw > 0) {
        rr(g, bw / 2, bw / 2, W - bw, H - bw, rad);
        g.lineWidth = bw;
        stroke(g, s['border-color'], '#5aa0ff');
        g.stroke();
    }
    panelTex.needsUpdate = true;
}

// keyboard layout
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const SHIFTED = { 1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')', ',': '-', '.': '?', "'": '"' };
const KEYS = (() => {
    const keys = [], x0 = 10, gap = 10;
    const per = Math.ceil(CHIPS.length / 2), cw = (KB_W - 2 * x0 - (per - 1) * gap) / per;
    CHIPS.forEach((c, i) => keys.push({ id: 'chip:' + i, label: c[0], x: x0 + (i % per) * (cw + gap), y: 10 + Math.floor(i / per) * 68, w: cw, h: 60, kind: 'chip' }));
    keys.push({ id: 'input', x: x0, y: 150, w: KB_W - 2 * x0, h: 74, kind: 'input' });
    const rows = [
        [...'1234567890'].map(c => [c, 1]),
        [...'qwertyuiop'].map(c => [c, 1]),
        [...'asdfghjkl\''].map(c => [c, 1]),
        [['shift', 1]].concat([...'zxcvbnm,.'].map(c => [c, 1])),
        SR ? [['mic', 1.5], ['space', 3.5], ['del', 1.5], ['clear', 1.5], ['send', 2]]
           : [['space', 5], ['del', 1.5], ['clear', 1.5], ['send', 2]]
    ];
    const u = (KB_W - 2 * x0 - 9 * gap) / 10;
    rows.forEach((row, r) => {
        let x = x0;
        const y = 234 + r * 98;
        row.forEach(([k, n]) => {
            const w = n * u + (n - 1) * gap;
            keys.push({ id: k, label: k, x, y, w, h: 88, kind: 'key' });
            x += w + gap;
        });
    });
    return keys;
})();

let hovered = new Set(), hoverSig = '', listening = false;

function drawKeyboard() {
    const s = rule('keyboard'), g = kctx;
    const ff = rule('panel')['font-family'] || 'sans-serif';
    g.clearRect(0, 0, KB_W, KB_H);
    rr(g, 0, 0, KB_W, KB_H, 24);
    fill(g, s.background, 'rgba(15,20,30,0.9)');
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    KEYS.forEach(k => {
        if (k.kind === 'input') {
            rr(g, k.x, k.y, k.w, k.h, 14);
            g.fillStyle = 'rgba(0,0,0,0.35)'; g.fill();
            g.lineWidth = 3; stroke(g, s.accent, '#5aa0ff'); g.stroke();
            g.textAlign = 'left';
            g.font = '34px ' + ff;
            fill(g, s.color, '#e8eef7');
            let t = buffer;
            const maxW = k.w - 40;
            while (t && g.measureText(t + '|').width > maxW) t = t.slice(1);
            if (!buffer) { g.globalAlpha = 0.45; g.fillText(listening ? 'listening…' : 'Type what world you want…', k.x + 20, k.y + k.h / 2); g.globalAlpha = 1; }
            else g.fillText(t + '|', k.x + 20, k.y + k.h / 2);
            g.textAlign = 'center';
            return;
        }
        const chip = k.kind === 'chip';
        const on = (k.id === 'shift' && shift) || k.id === 'send' || (k.id === 'mic' && listening) || (k.id === 'chip:' + CHIPS.findIndex(c => c[0] === 'css') && showCss);
        rr(g, k.x, k.y, k.w, k.h, chip ? 30 : 12);
        if (on) fill(g, s.accent, '#5aa0ff'); else fill(g, s.key, '#2a3140');
        g.fill();
        if (chip) { g.lineWidth = 2; stroke(g, s.accent, '#5aa0ff'); g.stroke(); }
        if (hovered.has(k.id)) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fill(); }
        fill(g, s.color, '#e8eef7');
        let label = k.label;
        if (k.kind === 'key' && label.length === 1) label = shift ? (SHIFTED[label] || label.toUpperCase()) : label;
        g.font = (chip ? 'bold 26px ' : label.length > 1 ? '28px ' : 'bold 38px ') + ff;
        g.fillText(label, k.x + k.w / 2, k.y + k.h / 2 + 1, k.w - 10);
    });
    kbTex.needsUpdate = true;
}

function hitInfo(hit) {
    if (!hit || !hit.uv) return null;
    if (hit.object === kbMesh) {
        const px = hit.uv.x * KB_W, py = (1 - hit.uv.y) * KB_H;
        const k = KEYS.find(k => k.kind !== 'input' && px >= k.x && px <= k.x + k.w && py >= k.y && py <= k.y + k.h);
        return { part: 'kb', key: k ? k.id : null };
    }
    if (hit.object === panelMesh) return { part: 'panel', bar: (1 - hit.uv.y) * panelCanvas.height < BAR_H };
    return null;
}

// ---------- input actions ----------
function note(text) {
    const prev = messages[messages.length - 1];
    if (prev && prev.role === 'sys' && /^(World:|Reset)/.test(prev.text) && /^(World:|Reset)/.test(text)) messages.pop();
    messages.push({ role: 'sys', text });
    drawPanel();
}

function usePreset(key, label) {
    if (!PRESETS[key]) return;
    style = parseCss(PRESETS[key]);
    saveStyle();
    buildWorld(false);
    drawPanel();
    drawKeyboard();
    note(key === 'studio' ? 'Reset to the empty studio.' : 'World: ' + label);
}

function press(id) {
    if (id.startsWith('chip:')) {
        const [label, key, prompt] = CHIPS[+id.slice(5)];
        if (label === 'css') { showCss = !showCss; drawPanel(); drawKeyboard(); return; }
        if (CHIPS_USE_LLM && prompt) send(prompt, key);
        else usePreset(key, label);
        return;
    }
    if (id === 'shift') shift = !shift;
    else if (id === 'del') buffer = buffer.slice(0, -1);
    else if (id === 'clear') buffer = '';
    else if (id === 'space') buffer += ' ';
    else if (id === 'send') { const t = buffer; buffer = ''; send(t); }
    else if (id === 'mic') listen();
    else { buffer += shift ? (SHIFTED[id] || id.toUpperCase()) : id; shift = false; }
    drawKeyboard();
}

function listen() {
    if (!SR || listening) return;
    const r = new SR();
    r.lang = 'en-US';
    r.interimResults = false;
    r.onresult = e => { buffer += (buffer ? ' ' : '') + e.results[0][0].transcript; drawKeyboard(); };
    r.onerror = e => note('Mic: ' + e.error);
    r.onend = () => { listening = false; drawKeyboard(); };
    listening = true;
    try { r.start(); } catch (e) { listening = false; }
}

addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.startsWith('Arrow')) { held[e.key] = true; e.preventDefault(); return; }
    if (e.key === 'Enter') { e.preventDefault(); press('send'); }
    else if (e.key === 'Backspace') { e.preventDefault(); press('del'); }
    else if (e.key === 'Escape') press('clear');
    else if (e.key === 'Home') summon();
    else if (e.key.length === 1) { e.preventDefault(); buffer += e.key; drawKeyboard(); }
});
addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) held[e.key] = false; });
const held = {};

// ---------- LLM ----------
const SCHEMA = `sky { top: color; bottom: color; stars: 0-5000; clouds: 0-100; cloud-color: color; sun: color | none; sun-height: -10 to 90 (degrees); sun-size: 2-120; }
fog { color: color; density: 0-0.2 (0.005 clear, 0.03 misty); }
light { color: color; intensity: 0-8 (sun light); ambient: 0-6; }
ground { shape: flat | hills | mountains | dunes | island | crater; color: color (low ground); top: color (high ground); shore: color (near water); height: m; radius: m (island or mountain ring size); flat: m (flat area around the player); grid: color | none; grid-size: m; }
water { level: m | none; color: color; opacity: 0.1-1; }
buildings, buildings-2 { count: 0-200; color: color; color2: color; min: m; max: m (height); width: m; radius: m (start distance); spread: m; roof: flat | pointed; roof-color: color; windows: color | none; glow: 0-5; edge: color | none (neon outline); }
trees, trees-2, trees-3 { type: none | round | pine | palm | cactus | mushroom | kelp | coral | rock; count: 0-400; color: color (leaves or body); trunk: color; size: 0.1-10; radius: m; spread: m; }
decor, decor-2, decor-3 { shape: none | cube | sphere | coin | torus | ring | cone | pyramid | crystal | star | fish; count: 0-300; color: color; glow: 0-5; spin: speed; bob: m; orbit: speed (things move around the player); radius: m; spread: m; height: m (above ground); rise: m (random extra height); size: m; }
particles { count: 0-6000; color: color; size: cm; speed: m/s (negative falls like rain or snow, positive rises like bubbles); }
panel { title: text; width: 0.4m-4m; height: 0.3m-3m; background: color; color: color; border-color: color; border-width: px; border-radius: px; font-family: font list; font-size: 12px-80px; }
user { background: color; color: color; border-radius: px; }   (the user's chat bubbles)
bot { background: color; color: color; border-radius: px; }    (your chat bubbles)
keyboard { background: color; key: color; color: color; accent: color; }
world { preset: ${Object.keys(PRESETS).join(' | ')}; }   (start from a ready-made world)`;

function systemPrompt() {
    return [
        'You are the world builder inside a VR world. The user stands at the centre. The whole world and the chat panel come from a small stylesheet in CSS syntax. You change the world by writing CSS.',
        '',
        'Rules:',
        '- Answer in 1 or 2 short sentences, then give one ```css block.',
        '- For a new world, write ALL world rules (sky, fog, light, ground, water, the layers you want, particles) and also restyle panel, user, bot and keyboard to fit the theme. Old layers that you do not write are removed.',
        '- You can start from a ready-made world with: world { preset: NAME; } and then add only the rules that change.',
        '- For a small change ("more trees", "make it night"), write only the rules and properties that change.',
        '- Use only the selectors and properties below. The world is made of simple shapes only, no characters or logos.',
        '- Keep chat text readable: text colour must contrast with the panel and bubble backgrounds. The fog colour should match the sky bottom colour.',
        '- If the user only asks a question, answer it and do not add CSS.',
        '',
        'Selectors and properties:',
        SCHEMA,
        '',
        'Current stylesheet:',
        '```css',
        cssText(style),
        '```'
    ].join('\n');
}

function splitReply(text) {
    text = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const blocks = [];
    const say = text.replace(/```[a-z]*\s*([\s\S]*?)```/gi, (m, b) => { blocks.push(jsonToCss(b.trim()) || b); return ''; }).trim();
    const css = blocks.join('\n');
    if (css && Object.keys(parseCss(css)).some(isKnown)) return { say, css };
    const j = text.match(/\{[\s\S]*\}/);
    const fromJson = j ? jsonToCss(j[0]) : '';
    if (fromJson) return { say: text.replace(j[0], '').trim(), css: fromJson };
    if (Object.keys(parseCss(text)).some(isKnown)) return { say: text.replace(/[^{}\n]*\{[^}]*\}/g, '').trim(), css: text };
    return { say: say || text, css: '' };
}

// merge LLM css into the style; returns changed selectors
function absorb(css) {
    const add = parseCss(css);
    const known = Object.keys(add).filter(isKnown);
    if (!known.length) return [];
    let base = style;
    const key = add.world && presetKey(add.world.preset);
    if (key && PRESETS[key]) base = parseCss(PRESETS[key]);
    else if (known.filter(isWorld).length >= 4) base = mergeCss(parseCss(WORLD_BASE), pick(style, s => UI_SELS.includes(s)));
    style = mergeCss(base, pick(add, s => s !== 'world' && isKnown(s)));
    return known;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function postLlm(model, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (!USE_PROXY) headers.Authorization = 'Bearer ' + (TOKEN || 'unused');
    const res = await fetch(API, { method: 'POST', headers, body: JSON.stringify(Object.assign({ model }, body)) });
    if (!res.ok) {
        const e = new Error('HTTP ' + res.status);
        e.status = res.status;
        e.wait = num(res.headers.get('Retry-After'), 0, 0, 60);
        throw e;
    }
    const j = await res.json();
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
}

// retry on 429 and 5xx: 3 tries, then 1 try with the fallback model
const HINT = '\n\n(Answer in 1 or 2 sentences, then one ```css block with the rules that change the world. Use only the selectors from the system prompt.)';

async function callLlm(extra) {
    const hist = messages.filter(m => m.role !== 'sys').slice(-8)
        .map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
    if (hist.length && hist[hist.length - 1].role === 'user') hist[hist.length - 1].content += HINT;
    (extra || []).forEach(m => hist.push(m));
    const body = { temperature: 0.8, messages: [{ role: 'system', content: systemPrompt() }].concat(hist) };
    const plan = [[MODELS[0], 0], [MODELS[0], 3], [MODELS[0], 6], [MODELS[1] || MODELS[0], 10]];
    let last = null;
    for (let i = 0; i < plan.length; i++) {
        const [model, delay] = plan[i];
        const wait = Math.max(delay, last && last.wait || 0);
        if (i > 0) {
            status = 'llm7 busy (' + last.message + '), retry ' + i + ' in ' + wait + ' s';
            drawPanel();
            await sleep(wait * 1000);
        }
        try {
            const out = await postLlm(model, body);
            status = '';
            return out;
        } catch (e) {
            last = e;
            if (e.status && e.status !== 429 && e.status < 500) break;
        }
    }
    status = '';
    if (last && last.status === 429) throw new Error('HTTP 429, llm7 rate limit. ' + (TOKEN || USE_PROXY ? 'Wait a minute.' : 'Add a free token, see README.'));
    throw last;
}

async function send(text, fallbackPreset) {
    text = String(text || '').trim();
    if (!text || busy) return;
    messages.push({ role: 'user', text });
    busy = true;
    drawPanel();
    try {
        const raw = await callLlm();
        lastRaw = raw;
        let { say, css } = splitReply(raw);
        let changed = css ? absorb(css) : [];
        if (!changed.length && !/\?\s*$/.test(text)) {
            status = 'asking for css…';
            drawPanel();
            const raw2 = await callLlm([{ role: 'assistant', content: raw }, { role: 'user', content: 'Now give only the ```css block for that world. Use only the selectors and properties from the system prompt.' }]);
            lastRaw = raw + '\n----\n' + raw2;
            css = splitReply(raw2).css;
            changed = css ? absorb(css) : [];
            status = '';
        }
        messages.push({ role: 'bot', text: say || (changed.length ? 'Done.' : '(no answer)') });
        if (!changed.length && !/\?\s*$/.test(text)) messages.push({ role: 'sys', text: 'No usable CSS in the reply. Tap css to see the raw reply.' });
        if (changed.length) {
            saveStyle();
            buildWorld(false);
            drawKeyboard();
            messages.push({ role: 'sys', text: 'changed: ' + changed.join(', ') });
        } else if (fallbackPreset) {
            busy = false;
            usePreset(fallbackPreset, fallbackPreset);
        }
    } catch (e) {
        messages.push({ role: 'sys', text: 'LLM error: ' + e.message });
        if (fallbackPreset) { busy = false; usePreset(fallbackPreset, fallbackPreset); }
    }
    busy = false;
    drawPanel();
}

// ---------- XR controllers ----------
const raycaster = new THREE.Raycaster();
const tmpMat = new THREE.Matrix4();
const targets = [panelMesh, kbMesh];
let grab = null;   // { c, how }

function rayFrom(c) {
    c.updateMatrixWorld();
    tmpMat.identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpMat);
    return raycaster.intersectObjects(targets, false)[0] || null;
}

function pulse(c) {
    const s = c.userData.source;
    const h = s && s.gamepad && s.gamepad.hapticActuators && s.gamepad.hapticActuators[0];
    if (h && h.pulse) h.pulse(0.35, 25);
}

function summon() {
    const p = new THREE.Vector3(), d = new THREE.Vector3();
    camera.getWorldPosition(p);
    camera.getWorldDirection(d);
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
    d.normalize();
    hud.position.copy(p).addScaledVector(d, 2.2);
    hud.position.y = p.y - 0.4;
    hud.lookAt(p.x, hud.position.y, p.z);
}

function onSelect(c) {
    if (grab) return;
    const info = hitInfo(rayFrom(c));
    if (!info) return;
    pulse(c);
    if (info.part === 'panel' && info.bar) { grab = { c, how: 'select' }; c.attach(hud); }
    else if (info.part === 'kb' && info.key) press(info.key);
}

function onSqueeze(c) {
    if (grab) return;
    if (rayFrom(c)) { grab = { c, how: 'squeeze' }; c.attach(hud); pulse(c); }
    else summon();
}

function release(c, how) {
    if (grab && grab.c === c && grab.how === how) { scene.attach(hud); grab = null; }
}

function makeController(i) {
    const c = renderer.xr.getController(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    line.scale.z = 5;
    c.add(line);
    c.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.1).translate(0, 0, 0.05), new THREE.MeshStandardMaterial({ color: 0x333a44 })));
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    dot.visible = false;
    scene.add(dot);
    c.userData = { line, dot, source: null, turned: false };
    c.addEventListener('connected', e => { c.userData.source = e.data; });
    c.addEventListener('disconnected', () => { c.userData.source = null; dot.visible = false; });
    c.addEventListener('selectstart', () => onSelect(c));
    c.addEventListener('selectend', () => release(c, 'select'));
    c.addEventListener('squeezestart', () => onSqueeze(c));
    c.addEventListener('squeezeend', () => release(c, 'squeeze'));
    rig.add(c);
    return c;
}
const controllers = [makeController(0), makeController(1)];

function updateHover() {
    const set = new Set();
    controllers.forEach(c => {
        const d = c.userData;
        if (!d.source || !renderer.xr.isPresenting) { d.dot.visible = false; return; }
        const h = rayFrom(c), info = hitInfo(h);
        d.line.scale.z = h ? h.distance : 5;
        d.dot.visible = !!h;
        if (h) d.dot.position.copy(h.point);
        if (info && info.key) set.add(info.key);
    });
    if (mouseKey) set.add(mouseKey);
    const sig = [...set].sort().join(',');
    if (sig !== hoverSig) { hoverSig = sig; hovered = set; drawKeyboard(); }
}

// ---------- locomotion ----------
const UP = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(), right = new THREE.Vector3(), cp = new THREE.Vector3();

function walk(dx, dz) {
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) return;
    fwd.normalize();
    right.crossVectors(fwd, UP);
    rig.position.addScaledVector(fwd, dz).addScaledVector(right, dx);
}

function turn(a) {
    camera.getWorldPosition(cp);
    rig.position.sub(cp).applyAxisAngle(UP, a).add(cp);
    rig.rotation.y += a;
}

function locomote(dt) {
    controllers.forEach(c => {
        const s = c.userData.source;
        if (!s || !s.gamepad) return;
        const ax = s.gamepad.axes, x = ax[2] || 0, y = ax[3] || 0;
        if (s.handedness === 'left') {
            if (Math.abs(x) + Math.abs(y) > 0.15) walk(x * SPEED * dt, -y * SPEED * dt);
        } else if (s.handedness === 'right') {
            if (Math.abs(x) > 0.6 && !c.userData.turned) { turn(x > 0 ? -Math.PI / 6 : Math.PI / 6); c.userData.turned = true; }
            else if (Math.abs(x) < 0.3) c.userData.turned = false;
        }
    });
}

// ---------- desktop mouse ----------
let yaw = 0, pitch = -0.08, drag = null, mouseKey = null;
const ndc = new THREE.Vector2();
const dom = renderer.domElement;

function mouseHit(e) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(targets, false)[0] || null;
}

dom.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false }; });
dom.addEventListener('pointermove', e => {
    if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        if (drag.moved) {
            yaw -= dx * 0.004;
            pitch = clamp(pitch - dy * 0.004, -1.4, 1.4);
            drag.x = e.clientX; drag.y = e.clientY;
        }
    }
    const info = hitInfo(mouseHit(e));
    mouseKey = info && info.key || null;
    dom.style.cursor = mouseKey ? 'pointer' : 'grab';
});
dom.addEventListener('pointerup', e => {
    if (drag && !drag.moved) {
        const info = hitInfo(mouseHit(e));
        if (info && info.key) press(info.key);
    }
    drag = null;
});

// ---------- XR buttons ----------
function xrButton(id, mode) {
    const el = document.getElementById(id);
    if (!navigator.xr) return;
    navigator.xr.isSessionSupported(mode).then(ok => {
        if (!ok) return;
        el.hidden = false;
        el.onclick = async () => {
            if (renderer.xr.isPresenting) { renderer.xr.getSession().end(); return; }
            try {
                const s = await navigator.xr.requestSession(mode, { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
                ar = mode === 'immersive-ar';
                s.addEventListener('end', () => {
                    ar = false;
                    camera.position.set(0, 1.6, 0);
                    buildWorld(true);
                });
                await renderer.xr.setSession(s);
                rig.position.set(0, heightAt(0, 0), 0);
                rig.rotation.set(0, 0, 0);
                hud.position.set(0, 1.2, -2.2);
                hud.rotation.set(0, 0, 0);
                buildWorld(true);
            } catch (e) { note('XR: ' + e.message); }
        };
    }).catch(() => {});
}
xrButton('vr', 'immersive-vr');
xrButton('ar', 'immersive-ar');

// ---------- loop ----------
let last = performance.now(), t = 0;
renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (renderer.xr.isPresenting) locomote(dt);
    else {
        if (held.ArrowLeft) yaw += 1.6 * dt;
        if (held.ArrowRight) yaw -= 1.6 * dt;
        camera.rotation.set(pitch, yaw, 0, 'YXZ');
        const mv = (held.ArrowUp ? 1 : 0) - (held.ArrowDown ? 1 : 0);
        if (mv) walk(0, mv * SPEED * dt);
    }
    rig.position.y = ar ? 0 : Math.max(heightAt(rig.position.x, rig.position.z), isFinite(waterLevel) ? waterLevel - 10 : -50);
    skyGroup.position.set(rig.position.x, 0, rig.position.z);
    if (clouds) clouds.rotation.y += dt * 0.004;
    if (water.visible) water.position.y = waterLevel + Math.sin(t * 0.8) * 0.03;
    const grow = stepMorph(dt);
    if (ar) scene.fog.density = 0;
    stepParticles(dt, t);
    stepDecor(t, grow);
    updateHover();
    renderer.render(scene, camera);
});

// ---------- start ----------
buildWorld(true);
drawPanel();
drawKeyboard();
window.adaptvr = { press, send, usePreset, absorb, buildWorld: () => buildWorld(true), drawPanel, get style() { return style; } };
