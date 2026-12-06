/* ---------- background: realistic Earth, 3D airliners taking off through clouds ---------- */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';

const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
const weak = cores <= 4 || mem <= 4 || innerWidth < 700;
const A = 'assets/';
let EMB = null; try { EMB = JSON.parse(document.getElementById('tlx-assets').textContent); } catch (e) {}
const src = f => (EMB && EMB[f]) || A + f;
const cv = document.getElementById('bg');
let R;
try {
  R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: weak ? 'low-power' : 'high-performance' });
} catch (e) { R = null; }
if (R) start();

function start() {
  R.setPixelRatio(Math.min(devicePixelRatio || 1, weak ? 1.5 : 2));
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  R.setClearColor(0x000000, 0);

  const t0 = performance.now();
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 100);
  const SUN = new THREE.Vector3(-0.8, 0.38, 0.46).normalize();   /* sun upper-left: night side with city lights on the right */
  const D2R = Math.PI / 180, Y = new THREE.Vector3(0, 1, 0);

  /* ---- earth groups: tilt (fixed) > spin (rotates) ---- */
  const tiltG = new THREE.Group(); tiltG.rotation.set(0.32, 0, -0.22); scene.add(tiltG);
  const spinG = new THREE.Group(); tiltG.add(spinG);

  const tl = new THREE.TextureLoader();
  /* sharp maps (8K day, 4K night and clouds) where the GPU can hold them; light 2K maps on weak devices.
     Each map goes to the GPU as soon as it decodes, so nothing is uploaded later in the middle of the intro. */
  const big = !weak && R.capabilities.maxTextureSize >= 8192;
  let texGot = 0;
  window.__tlxTexReady = false;
  const tex = (f, srgb) => { const t = tl.load(src(f), tt => { R.initTexture(tt); if (++texGot === 5) window.__tlxTexReady = true; },
      undefined, () => { if (++texGot === 5) window.__tlxTexReady = true; });
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = weak ? 2 : R.capabilities.getMaxAnisotropy(); return t; };
  const U = {
    dayT: { value: tex(big ? 'earth-day-8k.jpg' : 'earth-day.jpg', true) }, nightT: { value: tex(big ? 'earth-night-4k.jpg' : 'earth-night.jpg', true) },
    cloudT: { value: tex(big ? 'earth-clouds-4k.jpg' : 'earth-clouds.jpg', false) }, maskT: { value: tex('earth-mask.jpg', false) },
    sunDir: { value: SUN }, cloudShift: { value: 0 }, cloudK: { value: 1 },
    /* sharp China patch (cut from the 8K map, 2x upscaled) for the route close-up, on every device */
    patchT: { value: tex('earth-china.jpg', true) }, patchR: { value: new THREE.Vector4(6462 / 8192, 1 - 1661 / 4096, 638 / 8192, 660 / 4096) },
    holes: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }   /* xyz airport dir, w how open */
  };
  U.cloudT.value.wrapS = THREE.RepeatWrapping;
  const earthMat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vL;
      void main(){ vUv=uv; vL=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D dayT,nightT,cloudT,maskT,patchT; uniform vec4 patchR; uniform vec3 sunDir; uniform float cloudShift,cloudK; uniform vec4 holes[8];
      varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vL;
      vec2 uvOf(vec3 p){ return vec2(fract(atan(p.z,-p.x)/6.2831853), 1.-acos(clamp(p.y,-1.,1.))/3.1415927); }
      void main(){
        /* clouds over an airport part: the existing cloud layer stretches outward and thins, then closes back */
        vec3 L=normalize(vL), Lc=L; float infl=0., thin=0.;
        for(int i=0;i<8;i++){ vec4 h=holes[i]; if(h.w<=0.001) continue;
          float dd=distance(L,h.xyz), Rh=.03+.03*h.w;
          float w=1.-smoothstep(0.,Rh*2.2,dd); w*=w;
          Lc-=(L-h.xyz)*w*h.w*.3; infl+=w*h.w;
          thin=max(thin,h.w*.6*(1.-smoothstep(Rh*.2,Rh,dd))); }
        vec2 cuv=infl>0.0005?uvOf(normalize(Lc)):vUv;
        vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
        float d=dot(N,sunDir);
        float day=smoothstep(-0.14,0.34,d);                       /* soft terminator */
        vec3 dayC=texture2D(dayT,vUv).rgb;
        vec2 pu=(vUv-patchR.xy)/patchR.zw, pe=min(pu,1.-pu);
        dayC=mix(dayC,texture2D(patchT,clamp(pu,0.,1.)).rgb,smoothstep(0.,.08,min(pe.x,pe.y)));
        float cl=smoothstep(0.08,0.85,texture2D(cloudT,vec2(cuv.x+cloudShift,cuv.y)).r)*(1.-thin*.9)*cloudK;
        vec3 col=dayC*(0.012+day*(0.32+0.95*max(d,0.)));
        col=mix(col,vec3(0.96,0.98,1.)*(0.006+day*(0.26+0.78*max(d,0.))),cl*0.9);
        float nightK=1.-smoothstep(-0.32,0.06,d);
        col+=texture2D(nightT,vUv).rgb*vec3(1.,.8,.55)*2.1*nightK*(1.-cl*0.85);
        float fr=pow(1.-max(dot(N,V),0.),2.6);
        col+=vec3(.32,.62,1.)*fr*0.38*smoothstep(-0.25,0.55,d);    /* thin blue atmosphere on the limb */
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, weak ? 64 : 112, weak ? 40 : 72), earthMat);
  spinG.add(earth);

  /* ---- light for the planes ---- */
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.6); sun.position.copy(SUN).multiplyScalar(10); scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x0b1d17, 0.9));   /* matte planes: soft fill instead of reflections */

  /* ---- cities: lat/lon -> local direction matching the sphere UVs ---- */
  const ll = (lat, lon) => { const p = (lon + 180) * D2R, t = lat * D2R;
    return new THREE.Vector3(-Math.cos(p) * Math.cos(t), Math.sin(t), Math.sin(p) * Math.cos(t)); };
  __CITIES__
  const CITY = CITIES.map(c => ll(c[0], c[1]));
  /* for every airport: the others 8-40 degrees away (routes are drawn from these, so few tries are wasted) */
  const NB = CITY.map(a => CITY.reduce((r, b, j) => { const g = Math.acos(Math.min(1, a.dot(b))) * 180 / Math.PI; if (g >= 8 && g <= 40) r.push(j); return r; }, []));

  /* ---- spin, camera and the intro choreography ----
     after the logo: Earth small in the centre > zooms in, spins fast > backs off, slows >
     speeds up a little > slides down into its place spinning fast > slows to the idle spin */
  const SPIN = 0.05;
  const moscow = ll(55.75, 37.62), ROT0 = -Math.atan2(moscow.x, moscow.z) - 0.3;   /* Europe/Russia facing us at the end */
  const TOTAL = 7.8, SETTLE = 5.8;
  /* spin speed keys, rad/s: approach > ~1 s of fast spin > smooth slow-down > a bit faster while sliding down >
     short spin-up on arrival > smooth slow-down to the idle spin */
  const SPK = [[0, .15], [1.6, .25], [2.1, .85], [3.0, .85], [4.2, .2], [5.0, .45], [5.8, .55], [6.2, .6], [7.8, SPIN]];
  const herm = (K, t) => {                     /* cubic Hermite through keys, Catmull-Rom tangents, flat ends */
    const n = K.length; if (t <= K[0][0]) return K[0].slice(1); if (t >= K[n - 1][0]) return K[n - 1].slice(1);
    let i = 0; while (t > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], h = b[0] - a[0], x = (t - a[0]) / h, x2 = x * x, x3 = x2 * x;
    const tg = (j, c) => (j === 0 || j === n - 1) ? 0 : (K[j + 1][c] - K[j - 1][c]) / (K[j + 1][0] - K[j - 1][0]);
    const out = []; for (let c = 1; c < a.length; c++)
      out.push((2 * x3 - 3 * x2 + 1) * a[c] + (x3 - 2 * x2 + x) * h * tg(i, c) + (-2 * x3 + 3 * x2) * b[c] + (x3 - x2) * h * tg(i + 1, c));
    return out; };
  const keyAt = (K, t) => Math.max(herm(K, t)[0], 0);
  const CUM = [0]; for (let i = 1; i <= TOTAL * 100; i++) CUM.push(CUM[i - 1] + keyAt(SPK, (i - .5) / 100) / 100);
  const I = t => { const x = Math.min(Math.max(t, 0), TOTAL) * 100, i = Math.floor(x); return CUM[Math.min(i, CUM.length - 1)] + (x - i) * keyAt(SPK, t) / 100; };
  let introT = null, settled = false;
  const tNow = () => (performance.now() - t0) / 1000;
  const rotAt = T => { if (introT === null) return ROT0 - CUM[CUM.length - 1];
    const t = T - introT; return t >= TOTAL ? ROT0 + SPIN * (t - TOTAL) : ROT0 - (CUM[CUM.length - 1] - I(t)); };
  const worldAt = (v, T) => v.clone().applyAxisAngle(Y, rotAt(T)).applyEuler(tiltG.rotation);
  /* VW: page width without the scrollbar. The canvas is styled to the page width, so drawing it at innerWidth
     squeezes it sideways and the city dots (DOM) sit ~10 px off the route. Read on resize only */
  let W = 0, H = 0, VW = innerWidth, onVW = () => {};
  function heroPlace() { if (W / H > 1.1) return [W * .73, H * .6, Math.min(H * .5, W * .34)];
    return [W * .5, H * .98, Math.min(W * .82, H * .48)]; }
  function placeAt(t) {                       /* [cx, cy, rad] for intro time t */
    const C = [W / 2, H / 2], Rc = Math.min(W, H) / 2, hp = heroPlace();
    const K = [[0, C[0], C[1], Rc * .1], [2.0, C[0], C[1], Rc * .84], [3.8, C[0], C[1], Rc * .8], [5.8, hp[0], hp[1], hp[2]]];
    return t >= 5.8 ? hp : herm(K, Math.max(t, 0));
  }
  const slerp = (a, b, t) => { const d = Math.acos(Math.min(1, a.dot(b))); if (d < 1e-4) return a.clone();
    const s = Math.sin(d); return a.clone().multiplyScalar(Math.sin((1 - t) * d) / s).addScaledVector(b, Math.sin(t * d) / s); };
  const ramp = x => { x = Math.min(Math.max(x, 0), 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  const sm = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };

  /* ---- block 2 «Как это работает»: scroll story on the same globe ----
     g: 0 hero, 1 section pinned (step 1), 2 step 2, 3 step 3, 4 end. gs = g through a critically damped
     spring, so wheel ticks never show as steps. s = gs - 1 is the story time.
     s 0..1   plane flies Moscow > Beijing, the globe turns under it (focus follows the plane)
     s 1..1.4 camera dives onto China; s 1.25..1.95 the high-speed train runs Beijing > Shanghai, then a plane flies on to Guangzhou; the line draws behind
     s 2..2.4 camera backs off a little, labels get their day counts */
  let gs = 0, gv = 0, ovPx = 0, heroK = 1, camOff = false;
  const BEIJING = ll(39.9, 116.4);
  const ROUTE = [[39.9, 116.4, 'Пекин', '4 дня', 'L'], [31.23, 121.47, 'Шанхай', '4 дня', 'R'], [23.13, 113.26, 'Гуанчжоу', '2 дня', 'L']];
  const RV = ROUTE.map(c => ll(c[0], c[1]));
  const CEN = RV.reduce((a, v) => a.add(v), new THREE.Vector3()).normalize();
  const SPAN = 0.30;                                         /* route size, rad */
  const focal = () => (H / 2) / Math.tan(cam.fov * D2R / 2);
  const dOfRad = rad => 1 / Math.sin(Math.atan(rad / (H / 2) * Math.tan(cam.fov * D2R / 2)));
  const narrowV = () => W / H <= 1.1;
  function storyPlace(s) {                     /* [cx, cy, log(d - 1)]: zoom is blended in log space, so it feels even */
    const m = narrowV();
    const cx = m ? W * .5 : W * .68, cy = m ? H * .28 : H * .52;
    const R1 = m ? Math.min(W * .42, H * .22) : Math.min(H * .42, W * .3);
    const P2 = m ? W * .5 : Math.min(W * .3, H * .5);
    const L1 = Math.log(dOfRad(R1) - 1), L2 = Math.log(focal() * SPAN / P2), L3 = L2 + Math.log(1 / .8);
    const u = Math.min(Math.max(s, 0), 1);
    return [cx, cy, L1 + 4 * u * u * (1 - u) * (1 - u) + (L2 - L1) * sm((s - 1) / .4) + (L3 - L2) * sm((s - 2) / .4)];
  }
  function frameCam(T) {
    W = VW; H = innerHeight;
    let [cx, cy, rad] = placeAt(introT === null ? 0 : T - introT);
    let L = Math.log(dOfRad(rad) - 1);
    if (gs > 0) { const k = sm(gs), q = storyPlace(gs - 1);
      cx += (q[0] - cx) * k; cy += (q[1] - cy) * k; L += (q[2] - L) * k; }
    cy -= ovPx;                                /* past the section the globe leaves with the page */
    const d = 1 + Math.exp(L);
    cam.position.set(0, 0, d); cam.lookAt(0, 0, 0);
    cam.aspect = W / H; cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H); cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    camOff = cy + focal() / Math.sqrt(d * d - 1) < -8;   /* whole disc above the screen */
  }
  /* globe orientation: hero tilt + spin, blended to "focus point faces us, north up". The spin keeps running
     under it (spinG), the tilt group cancels it, so the story view stands still */
  const qTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(.32, 0, -.22)), qA = new THREE.Quaternion(),
    qB = new THREE.Quaternion(), qR = new THREE.Quaternion(), mB = new THREE.Matrix4(), NORTH = new THREE.Vector3(0, 1, 0);
  const focusAt = s => s <= 0 ? moscow : s < 1 ? slerp(moscow, BEIJING, sm(s)) : s < 1.35 ? slerp(BEIJING, CEN, sm((s - 1) / .35)) : CEN;
  function orient(T) {
    if (gs <= 0) { tiltG.rotation.set(.32, 0, -.22); return; }
    const rot = rotAt(T), F = focusAt(gs - 1);
    const up = NORTH.clone().addScaledVector(F, -F.y).normalize(), right = new THREE.Vector3().crossVectors(up, F);
    qB.setFromRotationMatrix(mB.makeBasis(right, up, F)).invert();
    qA.copy(qTilt).multiply(qR.setFromAxisAngle(Y, rot)).slerp(qB, sm(gs));
    tiltG.quaternion.copy(qA).multiply(qR.setFromAxisAngle(Y, -rot));
  }
  const startIntro = () => { if (introT === null) introT = tNow(); };
  let needFrame = false;
  const skipIntro = () => { introT = tNow() - TOTAL; needFrame = true; frameCam(tNow()); };
  if (window.tlxIntroSkip) skipIntro(); else if (window.tlxIntroOut) startIntro();
  addEventListener('tlx-intro-out', startIntro);
  addEventListener('tlx-intro-skip', skipIntro);
  function resize() { VW = document.documentElement.clientWidth || innerWidth; R.setSize(VW, innerHeight, false); frameCam(tNow()); onVW(); }
  resize(); addEventListener('resize', resize);
  /* the scrollbar can come or go without a window resize (page length changes) */
  if (window.ResizeObserver) new ResizeObserver(() => { if ((document.documentElement.clientWidth || innerWidth) !== VW) resize(); }).observe(document.documentElement);

  /* ---- planes ---- */
  const NAMES = weak ? ['travelux', 'sky', 'lime'] : ['travelux', 'lime', 'sky', 'navy', 'lime', 'sky'];   /* one holder per flight at the same time; a livery may repeat */
  const MAPS = {};
  const LEN = { travelux: 37.6, lime: 40.5, sky: 34.5, navy: 38.8 };
  const pool = [];
  const sPlane = new THREE.Group(); sPlane.matrixAutoUpdate = false; sPlane.visible = false; spinG.add(sPlane);
  /* soft shadow on the ground under the story plane: it slides away and gets lighter while the plane climbs,
     so the climb reads from the top view. A plain dark blob, no light effects */
  const sShad = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,8,6,1)'); gr.addColorStop(.45, 'rgba(0,8,6,.55)'); gr.addColorStop(1, 'rgba(0,8,6,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 1; m.frustumCulled = false; spinG.add(m); return m; })();
  const loader = new GLTFLoader();
  /* geometry as GLB decoded in memory and the livery as a plain image: no fetch()/blob: URLs,
     which the artifact viewer blocks */
  const b64buf = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  NAMES.forEach(n => {
    const geo = `plane-${n}-geo.glb`;
    const map = MAPS[n] || (MAPS[n] = (() => { const m = tl.load(src(`plane-${n}-tex.jpg`)); m.flipY = false; m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = R.capabilities.getMaxAnisotropy(); return m; })());
    const mat = new THREE.MeshLambertMaterial({ map, transparent: true });   /* matte: no highlights, no glints */
    const done = g => {
      const inner = g.scene; inner.position.x = LEN[n] / 2;          /* pivot at the middle of the fuselage */
      inner.traverse(o => { if (o.isMesh) o.material = mat; });
      const holder = new THREE.Group(); holder.add(inner); holder.visible = false; holder.userData = { busy: false, len: LEN[n], mat };
      holder.matrixAutoUpdate = false; spinG.add(holder); pool.push(holder);
      if (n === 'travelux' && !sPlane.children.length) {                 /* own copy for the story flight, never taken by the hero flights */
        const sIn = inner.clone(), sMat = new THREE.MeshLambertMaterial({ map, transparent: true });
        sIn.traverse(o => { if (o.isMesh) o.material = sMat; });
        sPlane.add(sIn); sPlane.userData.mat = sMat;
      }
    };
    const fail = e => console.error('plane', n, e);
    if (EMB && EMB[geo]) loader.parse(b64buf(EMB[geo]), '', done, fail); else loader.load(A + geo, done, undefined, fail);
  });

  /* ---- cloud layer opens over the airport (shader holes): widens, then closes back ---- */
  const holes = [];
  function addHole(v, t0, t1) { holes.push({ v, t0, t1 }); }
  function updHoles(T) {
    for (let i = holes.length - 1; i >= 0; i--) if (T > holes[i].t1 + 2) holes.splice(i, 1);
    const arr = U.holes.value;
    for (let i = 0; i < 8; i++) {
      const h = holes[Math.max(0, holes.length - 8) + i]; if (!h) { arr[i].w = 0; continue; }
      const k = ramp((T - h.t0) / 1.6) * (1 - ramp((T - h.t1) / 2));
      arr[i].set(h.v.x, h.v.y, h.v.z, k);
    }
  }

  /* ---- flights: short and medium routes, clear of the text and the card ---- */
  const flights = []; let nextSpawn = 0;
  const maxFlights = weak ? 3 : 6;
  const camDir = () => cam.position.clone().normalize();
  const v3 = new THREE.Vector3();
  function screen(v, T) { v3.copy(worldAt(v, T)).project(cam); return { x: (v3.x * .5 + .5) * W, y: (-v3.y * .5 + .5) * H }; }
  /* rects of the card and the text, read once per spawn (not hundreds of layout reads in one frame) */
  let RC = [];
  const readRects = () => { const narrow = W < 700;     /* on phones the text column covers the globe: guard headline, lead, card */
    RC = ['.card', 'h1', '.lead', narrow ? null : '.cta', narrow ? null : '.facts'].map(s => { const e = s && document.querySelector(s);
      return e ? { r: e.getBoundingClientRect(), card: s === '.card' } : null; }).filter(q => q && q.r.width); };
  function blocked(p, textOnly) {
    const pad = W < 700 ? 14 : 36;
    for (const { r, card } of RC) { if (textOnly && card) continue;
      if (p.x > r.left - pad && p.x < r.right + pad && p.y > r.top - pad && p.y < r.bottom + pad) return true; }
    return p.x < 20 || p.x > W - 20 || p.y < 90 || p.y > H - 20;
  }
  /* airports vary: among the routes that fit, take the one farthest from recently used airports
     (older uses count less), and never share an airport region with a plane in the air */
  const recent = [], NEAR = Math.cos(6 * D2R);
  const fresh = (v, T) => { let m = 99; for (const r of recent) m = Math.min(m, Math.acos(Math.min(1, r.v.dot(v))) / D2R + (T - r.T) * .12); return m; };
  function spawn(T) {
    for (let i = recent.length - 1; i >= 0; i--) if (T - recent[i].T > 150) recent.splice(i, 1);
    const holder = pool.find(h => !h.userData.busy); if (!holder) return;
    readRects();
    const cd = camDir(); let best = null;
    for (let tries = 0; tries < 300; tries++) {
      const ia = Math.random() * CITY.length | 0, nb = NB[ia]; if (!nb.length) continue;
      const a = CITY[ia], b = CITY[nb[Math.random() * nb.length | 0]];
      const ang = Math.acos(Math.min(1, a.dot(b))) / D2R;
      if (ang < 8 || ang > 40) continue;
      if (flights.some(f => [f.a, f.b].some(v => v.dot(a) > NEAR || v.dot(b) > NEAR))) continue;
      const score = Math.min(fresh(a, T), fresh(b, T));
      if (best && score <= best.score) continue;
      const dur = 10 + ang * .15;
      if (worldAt(a, T).dot(cd) < .32 || worldAt(b, T + dur).dot(cd) < .32 || worldAt(slerp(a, b, .5), T + dur / 2).dot(cd) < .3) continue;
      /* airports clear of text and card; the route itself never crosses the text */
      if (blocked(screen(a, T)) || blocked(screen(b, T + dur))) continue;
      let bad = false;
      for (let i = 1; i < 10 && !bad; i++) { const u = i / 10; bad = blocked(screen(slerp(a, b, u), T + dur * u), true); }
      if (bad) continue;
      best = { a, b, ang, dur, score };
    }
    if (!best) return;
    const { a, b, ang, dur } = best;
    holder.userData.busy = true; holder.visible = true;
    flights.push({ a, b, start: T, dur, H: .035 + ang / 38 * .035, landed: false, holder });
    recent.push({ v: a, T }, { v: b, T });
    addHole(a, T - .5, T + 1.6);
  }
  const m4 = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), gt = new THREE.Vector3();
  function placePlane(f, T) {
    const t = Math.min(Math.max((T - f.start) / f.dur, 0), 1);
    /* one smooth arc above the clouds; fades in at take-off and fades out at landing, never dips into the planet */
    const alt = u => f.H * Math.sin(Math.PI * u);
    const u0 = Math.max(t - .004, 0), u1 = Math.min(t + .004, 1);
    const p = slerp(f.a, f.b, t).multiplyScalar(1 + .012 + alt(t));
    by.copy(p).normalize();
    gt.subVectors(slerp(f.a, f.b, u1), slerp(f.a, f.b, u0)); const gl = gt.length() || 1e-6;
    gt.addScaledVector(by, -gt.dot(by)).normalize();
    const climb = Math.tan(Math.atan((alt(u1) - alt(u0)) / gl) * .55);
    bx.copy(gt).addScaledVector(by, climb).normalize();
    bz.crossVectors(bx, by).normalize(); by.crossVectors(bz, bx).normalize();
    const vis = ramp(Math.min(t, 1 - t) / .16) * heroK;
    f.holder.userData.mat.opacity = vis; f.holder.visible = vis > .002;
    const len = .2 * (.55 + .45 * Math.sin(Math.PI * t)) * (.7 + .3 * vis);
    const sc = len / f.holder.userData.len;
    m4.makeBasis(bx, by, bz).scale(v3.set(sc, sc, sc)).setPosition(p);
    f.holder.matrix.copy(m4); f.holder.matrixWorldNeedsUpdate = true;
  }


  /* ---- story objects: our plane, its trail Moscow > Beijing, the route line, city labels (DOM) ---- */
  const LM = [];
  const mkLine = (pts, color, width, op) => { const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity: op,
      depthWrite: false, toneMapped: false }); LM.push(m);
    const g = new LineGeometry(); g.setPositions(pts.flatMap(v => [v.x, v.y, v.z]));
    const l = new Line2(g, m); l.frustumCulled = false; l.visible = false; l.renderOrder = 2; spinG.add(l); return l; };
  const lres = () => LM.forEach(m => m.resolution.set(VW, innerHeight)); onVW = lres;
  /* Moscow > Beijing: one great circle with a smooth altitude bump; the trail line sits exactly on the plane's path */
  const ALT1 = .045, NG = 240;
  const gc = u => slerp(moscow, BEIJING, u).multiplyScalar(1.012 + ALT1 * Math.sin(Math.PI * u));
  const trailL = mkLine(Array.from({ length: NG + 1 }, (_, i) => gc(i / NG)), 0x9FC7BA, 1.6, .6);
  /* the route: centripetal Catmull-Rom through the cities (C1, no cusps) in a local lon/lat plane, 160 samples a leg */
  const NL = 160, RP = [], LEGS = [];
  { const c = Math.cos(31 * D2R), P = ROUTE.map(r => [r[1] * c, r[0]]), n = P.length;
    const Q = [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], ...P, [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]]];
    const kn = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-4;
    for (let i = 0; i < n - 1; i++) {
      const p0 = Q[i], p1 = Q[i + 1], p2 = Q[i + 2], p3 = Q[i + 3];
      const t0 = 0, t1 = kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3);
      const leg = { i0: Math.max(RP.length - 1, 0) };
      for (let j = i ? 1 : 0; j <= NL; j++) {
        const t = t1 + (t2 - t1) * j / NL;
        const L = (a, b, ta, tb) => [((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta), ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta)];
        const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
        const C = L(L(A1, A2, t0, t2), L(A2, A3, t1, t3), t1, t2);
        RP.push(ll(C[1], C[0] / c));
      }
      leg.i1 = RP.length - 1; LEGS.push(leg);
    }
  }
  const ARC = [0]; for (let i = 1; i < RP.length; i++) ARC.push(ARC[i - 1] + RP[i].distanceTo(RP[i - 1]));
  /* leg time grows with the square root of its length: long legs a bit longer, short ones still readable */
  const RS0 = 1.25, RS1 = 1.95, LW = LEGS.map(l => Math.sqrt(ARC[l.i1] - ARC[l.i0])), LWs = LW.reduce((a, b) => a + b);
  { let acc = RS0; LEGS.forEach((l, i) => { l.s0 = acc; acc += (RS1 - RS0) * LW[i] / LWs; l.s1 = acc; }); }
  const ARR = [1, ...LEGS.map(l => l.s1)];                   /* story time the plane reaches each city */
  const routePts = RP.map(v => v.clone().multiplyScalar(1.002));
  const casL = mkLine(routePts, 0x051A15, 7, .5), routeL = mkLine(routePts, 0x1FD9A6, 3, 1);
  lres(); addEventListener('resize', lres);
  const idxAt = a => { let lo = 0, hi = ARC.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ARC[m] < a) lo = m; else hi = m; }
    return lo + Math.min(Math.max((a - ARC[lo]) / ((ARC[hi] - ARC[lo]) || 1), 0), 1); };
  const rpAt = x => { const i = Math.min(Math.floor(x), RP.length - 2), f = x - i; return RP[i].clone().lerp(RP[i + 1], f); };
  /* heading: secant over a fixed arc window (+-TW), precomputed once; the wide window rounds the bends */
  const TW = .012, aEnd = ARC[ARC.length - 1];
  const TAN = RP.map((_, i) => rpAt(idxAt(Math.min(ARC[i] + TW, aEnd))).sub(rpAt(idxAt(Math.max(ARC[i] - TW, 0)))).normalize());
  const tanAt = x => { const i = Math.min(Math.floor(x), RP.length - 2); return TAN[i].clone().lerp(TAN[i + 1], x - i); };
  const arrDir = gc(1).sub(gc(.998)).normalize(), depDir = tanAt(0);
  let rIdx = 0, pB = 0, pD = 0, pK = 0;
  /* who is on screen: plane and train weights, train centre position on the track (arc) */
  let wPl = 1, wTr = 0, trA = 0;
  /* climb bump of a leg: 0 at both cities with zero slope and zero curvature (C2), 1 in the middle.
     pB height 0..1, pD its slope (+ climbing, - descending), pK how strong (long haul climbs more) */
  const bump = v => 64 * v * v * v * (1 - v) * (1 - v) * (1 - v), bumpD = v => 192 * v * v * (1 - v) * (1 - v) * (1 - 2 * v);
  /* plane pose for story time s: position P and forward Fw (local coords), returns opacity */
  function planeAt(s, P, Fw) {
    /* who is shown: the plane lands in Beijing and the train takes over, the train stops in Shanghai and a plane takes over */
    const l0 = LEGS[0], f0 = sm((s - 1.12) / .06), f1 = sm((s - (l0.s1 - .02)) / .05);
    wTr = f0 * (1 - f1); wPl = (1 - sm((s - 1.15) / .06)) + f1;
    { const v0 = Math.min(Math.max((s - l0.s0) / (l0.s1 - l0.s0), 0), 1); trA = ARC[l0.i0] + (ARC[l0.i1] - ARC[l0.i0]) * ramp(v0); }
    if (s <= 1) { const u = ramp(s); P.copy(gc(u)); Fw.copy(gc(Math.min(u + .002, 1))).sub(gc(Math.max(u - .002, 0)));
      const v = Math.min(Math.max(s, 0), 1); pB = bump(v); pD = bumpD(v); pK = 1.25;
      rIdx = 0; return sm((s + .3) / .25); }
    if (s < RS0) { const h = sm((s - 1) / (RS0 - 1)); P.copy(BEIJING).multiplyScalar(1.012 - .006 * h); Fw.copy(slerp(arrDir, depDir, h)); rIdx = 0; pB = pD = 0; return 1; }
    const l = LEGS.find(q => s < q.s1) || LEGS[LEGS.length - 1];
    const v = Math.min((s - l.s0) / (l.s1 - l.s0), 1), x = idxAt(ARC[l.i0] + (ARC[l.i1] - ARC[l.i0]) * ramp(v));
    pB = bump(v); pD = bumpD(v); pK = Math.min(1, (l.s1 - l.s0) / .2);   /* short hops climb less */
    if (l === l0) { pB = pD = 0; }                                      /* the train stays on the ground */
    rIdx = x; P.copy(rpAt(x)).normalize().multiplyScalar(1.006 + .005 * pB); Fw.copy(tanAt(x));
    return 1 - sm((s - 2) / .25);
  }
  /* city dots and labels: DOM, placed with transform only, from the same projection as the globe */
  const geoEl = document.getElementById('geo');
  const PTS = [{ v: moscow, name: 'Москва', side: 'R', show: s => sm((s + .32) / .22) * (1 - sm((s - .12) / .2)) },
    ...ROUTE.map((r, i) => ({ v: RV[i], name: r[2], days: r[3], side: r[4], show: s => sm((s - ARR[i] + (i ? .03 : .14)) / (i ? .06 : .12)) }))];
  if (geoEl) PTS.forEach(p => { const e = document.createElement('div'); e.className = 'pt ' + p.side;
    e.innerHTML = `<i class="dot"></i><span class="lbl"><b>${p.name}</b>${p.days ? `<span class="d"><span>&nbsp;·&nbsp;${p.days}</span></span>` : ''}</span>`;
    e.style.opacity = '0'; geoEl.appendChild(e); p.el = e; p.op = 0; });
  let daysOn = false;
  const sDir = new THREE.Vector3(), sShadP = new THREE.Vector3(), qInv = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
  const pw = new THREE.Vector3(), sP = new THREE.Vector3(), sF = new THREE.Vector3(), bxs = new THREE.Vector3(), bys = new THREE.Vector3(), bzs = new THREE.Vector3();

  /* ---- high-speed train for the Beijing > Shanghai leg: 6 cars that follow the track, built here (no model file).
     Streamlined bullet nose, white body, emerald roof line. Seen from above, so the roof carries the livery ---- */
  const TR_N = 6, TR_GAP = 1;                                /* cars, gap between them (px on screen, desktop) */
  const TR_LEN = [24, 15.4, 15.4, 15.4, 15.4, 24], TR_PX = TR_LEN.reduce((x, y) => x + y) + (TR_N - 1) * TR_GAP;
  const TR_OFF = (() => { const o = []; let x = TR_PX / 2; TR_LEN.forEach(l => { o.push(x - l / 2); x -= l + TR_GAP; }); return o; })();
  const trMats = (() => {
    const mk = head => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
      x.fillStyle = '#EDF5F2'; x.fillRect(0, 0, 128, 128);                          /* body */
      const band = (a, b, col, u0 = 0, u1 = 128) => { x.fillStyle = col; x.fillRect(u0, a / 2 / Math.PI * 128, u1 - u0, (b - a) / 2 / Math.PI * 128); };
      const P = Math.PI;                                                              /* v = angle round the section: 0 right side, P/2 roof */
      band(.10 * P, .26 * P, '#12342D'); band(.74 * P, .90 * P, '#12342D');           /* windows */
      band(-.10 * P, .03 * P, '#1FD9A6'); band(.97 * P, 1.10 * P, '#1FD9A6');         /* side stripe */
      band(1.10 * P, 1.90 * P, '#26332F');                                            /* underside */
      band(.46 * P, .54 * P, '#1FD9A6');                                              /* roof line */
      if (head) band(.12 * P, .88 * P, '#12342D', 0, 26);                             /* windscreen */
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
      return new THREE.MeshLambertMaterial({ map: t, transparent: true }); };
    return { head: mk(true), mid: mk(false) }; })();
  const carGeo = (len, nose) => {                           /* lofted rounded section, nose along +X, bottom flat on y = 0 */
    const NS = 48, NR = 40, W = 8.6, Ht = 5.4, nl = nose ? len * .62 : 0, pos = [], uv = [], idx = [];
    for (let i = 0; i <= NS; i++) { const u = i / NS, xl = len / 2 - u * len;
      const a = nose && u * len < nl ? u * len / nl : 1, p = nose ? .05 + .95 * Math.sqrt(Math.max(1 - (1 - a) * (1 - a), 0)) : 1;
      const pw = Math.pow(p, 1.12), ph = Math.pow(p, .6);
      for (let j = 0; j <= NR; j++) { const th = 2 * Math.PI * j / NR, c = Math.cos(th), sn = Math.sin(th);
        pos.push(xl, Ht * ph * (1 + Math.sign(sn) * Math.pow(Math.abs(sn), .45)) / 2, W / 2 * pw * Math.sign(c) * Math.pow(Math.abs(c), .45));
        uv.push(u, j / NR); } }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const cap = i => { const c = pos.length / 3; pos.push(len / 2 - i / NS * len, Ht * .5 * (nose && i === 0 ? .2 : 1), 0); uv.push(i / NS, .25);
      for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j; idx.push(c, a, a + 1); } };
    cap(0); cap(NS);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g; };
  const trGeo = { head: carGeo(TR_LEN[0], true), mid: carGeo(TR_LEN[1], false) };
  const trCars = TR_LEN.map((l, k) => { const m = new THREE.Mesh(k === 0 || k === TR_N - 1 ? trGeo.head : trGeo.mid, k === 0 || k === TR_N - 1 ? trMats.head : trMats.mid);
    m.matrixAutoUpdate = false; m.visible = false; m.frustumCulled = false; spinG.add(m); return m; });
  /* a point on the track by arc length (before the start it runs straight back along the first tangent) */
  const pathAt = (a, P, T) => { if (a <= 0) { P.copy(RP[0]).addScaledVector(TAN[0], a).normalize(); T.copy(TAN[0]); }
    else { const x = idxAt(Math.min(a, aEnd)); P.copy(rpAt(x)).normalize(); T.copy(tanAt(x)); } };
  const tP = new THREE.Vector3(), tT = new THREE.Vector3(), tX = new THREE.Vector3(), tZ = new THREE.Vector3(), tS = new THREE.Vector3();
  function trainPlace(Ac, wpp) {
    const sc = (narrowV() ? .62 : 1) * wpp;
    for (let k = 0; k < TR_N; k++) {
      pathAt(Ac + TR_OFF[k] * sc, tP, tT);
      tX.copy(tT).addScaledVector(tP, -tT.dot(tP)).normalize(); if (k === TR_N - 1) tX.negate();
      tZ.crossVectors(tX, tP).normalize();
      trCars[k].matrix.makeBasis(tX, tP, tZ).scale(tS.set(sc, sc, sc)).setPosition(tP.x * 1.003, tP.y * 1.003, tP.z * 1.003);
      trCars[k].matrixWorldNeedsUpdate = true; } }
  function storyUpdate() {
    const s = gs - 1, on = gs > .02;
    U.cloudK.value = 1 - .75 * sm((s - .9) / .5);
    tiltG.updateMatrixWorld(true);
    /* plane: constant size on screen (about 54 px, 40 on phones) whatever the zoom */
    const vis = on ? planeAt(s, sP, sF) : 0;
    const vP = vis * wPl, vT = vis * wTr;
    sPlane.visible = vP > .002 && sPlane.children.length > 0;
    sShad.visible = sPlane.visible;
    if (sPlane.visible) {
      sPlane.userData.mat.opacity = vP;
      /* up = radial, forward = along the path; nose up while climbing, down while descending (max ~13 deg) */
      bys.copy(sP).normalize(); bxs.copy(sF).addScaledVector(bys, -sF.dot(bys)).normalize(); bzs.crossVectors(bxs, bys).normalize();
      const fx = bxs.x, fy = bxs.y, fz = bxs.z, pa = .06 * pK * pD;
      bxs.multiplyScalar(Math.cos(pa)).addScaledVector(bys, Math.sin(pa)); bys.crossVectors(bzs, bxs);
      const dist = cam.position.z - pw.copy(sP).applyMatrix4(spinG.matrixWorld).z, wpp = dist / focal();
      const base = (narrowV() ? 40 : 54), lift = pK * pB;
      const sc = base * (1 + .34 * lift) * wpp / LEN.travelux;     /* closer to the camera while it climbs */
      sPlane.matrix.makeBasis(bxs, bys, bzs).scale(pw.set(sc, sc, sc)).setPosition(sP); sPlane.matrixWorldNeedsUpdate = true;
      /* shadow: on the ground, pushed down-right on screen as the plane climbs, bigger and lighter */
      const up = v3.copy(sP).normalize();
      sDir.set(.62, -.78, 0).applyQuaternion(qInv.copy(spinG.getWorldQuaternion(qTmp)).invert());
      sDir.addScaledVector(up, -sDir.dot(up));
      const off = base * .6 * lift * wpp, ss = base * (.82 + .3 * lift) * wpp;
      sShadP.copy(up).multiplyScalar(1.0015).addScaledVector(sDir, off);
      bxs.set(fx, fy, fz);
      sShad.matrix.makeBasis(bxs, up, bzs).scale(pw.set(ss, 1, ss * .86)).setPosition(sShadP); sShad.matrixWorldNeedsUpdate = true;
      sShad.material.opacity = vP * (.6 - .22 * Math.min(lift, 1));
    }
    const trOn = vT > .002; trCars.forEach(m => { m.visible = trOn; });
    if (trOn) { trMats.head.opacity = trMats.mid.opacity = vT;
      pathAt(trA, tP, tT); pw.copy(tP).applyMatrix4(spinG.matrixWorld);
      trainPlace(trA, (cam.position.z - pw.z) / focal()); }
    const tOp = on ? .6 * (1 - sm((s - 1.05) / .3)) : 0, tN = Math.floor(ramp(s) * NG);
    trailL.visible = tOp > .002 && tN > 0; trailL.material.opacity = tOp; trailL.geometry.instanceCount = tN;
    const rN = !on || s <= RS0 ? 0 : s >= RS1 ? RP.length - 1 : Math.floor(rIdx);
    routeL.visible = casL.visible = rN > 0; routeL.geometry.instanceCount = casL.geometry.instanceCount = rN;
    if (!geoEl) return;
    const dn = on && s >= 1.98; if (dn !== daysOn) { daysOn = dn; geoEl.classList.toggle('days', dn); }
    for (const p of PTS) {
      let o = on ? p.show(s) : 0;
      if (o > .001) {
        pw.copy(p.v).multiplyScalar(1.002).applyMatrix4(spinG.matrixWorld);
        const vx = cam.position.x - pw.x, vy = cam.position.y - pw.y, vz = cam.position.z - pw.z;
        const facing = (pw.x * vx + pw.y * vy + pw.z * vz) / (pw.length() * Math.hypot(vx, vy, vz));
        o *= sm((facing - .05) / .15);
        pw.project(cam);
        p.el.style.transform = `translate3d(${((pw.x * .5 + .5) * W).toFixed(1)}px,${((-pw.y * .5 + .5) * H).toFixed(1)}px,0)`;
      } else o = 0;
      if (Math.abs(o - p.op) > .004 || (o === 0 && p.op !== 0)) { p.el.style.opacity = o.toFixed(3); p.op = o; }
    }
  }
  /* critically damped spring (SmoothDamp): follows the scroll without steps or overshoot */
  function spring(tgt, dt) {
    const w = 9, x = w * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x), ch = gs - tgt, tmp = (gv + w * ch) * dt;
    gv = (gv - w * tmp) * ex; gs = tgt + (ch + tmp) * ex;
    if (Math.abs(gs - tgt) < 1e-4 && Math.abs(gv) < 1e-3) { gs = tgt; gv = 0; }
  }
  window.__tlxStory = { planeAt: (s) => { const P = new THREE.Vector3(), F = new THREE.Vector3(); const o = planeAt(s, P, F); return [P.x, P.y, P.z, F.x, F.y, F.z, o, pB, pD, pK, wPl, wTr, trA]; },
    storyPlace, focusAt, LEGS, ARR, sShad, sPlane };

  /* ---- 3D intro: our emerald airliner enters from the middle of the right edge, large and side on (livery visible),
     dives to the bottom, does one loop, shrinks to logo size while the letters fade in,
     and draws the swoosh of the logo with its tail ---- */
  (function intro3D() {
    const api = window.tlxIntroAPI, ic = document.getElementById('introGL');
    if (!api || !ic || window.tlxIntroSkip) return;
    let r2; try { r2 = new THREE.WebGLRenderer({ canvas: ic, antialias: true, alpha: true }); } catch (e) { return; }
    window.tlxIntro3D = true;
    r2.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r2.setClearColor(0, 0);
    r2.outputColorSpace = THREE.SRGBColorSpace; r2.toneMapping = THREE.ACESFilmicToneMapping; r2.toneMappingExposure = 1.1;
    const s2 = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xffffff, 3.2); key.position.set(-.3, .8, .9); s2.add(key);
    s2.add(new THREE.HemisphereLight(0xe8fff8, 0x06261e, 1.3));   /* matte plane, soft fill, no reflections */
    const FOV = 30, cam2 = new THREE.PerspectiveCamera(FOV, 1, 1, 40000);
    let W2, H2, D;
    const fit = () => { W2 = innerWidth; H2 = innerHeight; r2.setSize(W2, H2, false);
      D = (H2 / 2) / Math.tan(FOV * D2R / 2); cam2.aspect = W2 / H2; cam2.position.set(0, 0, D); cam2.lookAt(0, 0, 0); cam2.updateProjectionMatrix(); };
    fit();
    /* screen point (px from centre, y up) at depth z -> world point that projects onto it */
    const fs = (sx, sy, z) => new THREE.Vector3(sx * (D - z) / D, sy * (D - z) / D, z);
    const trail = document.getElementById('trail'), svg = document.getElementById('introSvg'), TL = api.len;
    const toScr = l => { const q = trail.getPointAtLength(Math.min(Math.max(l, 0), TL)).matrixTransform(trail.getScreenCTM());
      return [q.x - W2 / 2, H2 / 2 - q.y]; };
    const unit = svg.getBoundingClientRect().width / 1000;                             /* px per logo unit */
    const PL = 88 * unit;                                                              /* plane length on the logo, px */
    const map = tl.load(src('plane-travelux-tex.jpg')); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = r2.capabilities.getMaxAnisotropy();
    const holder = new THREE.Group(); holder.matrixAutoUpdate = false; holder.visible = false; s2.add(holder);
    const done = g => { const inner = g.scene; inner.position.x = LEN.travelux / 2;
      inner.traverse(o => { if (o.isMesh) o.material = new THREE.MeshLambertMaterial({ map }); });
      holder.add(inner); };
    const geo = 'plane-travelux-geo.glb';
    if (EMB && EMB[geo]) loader.parse(b64buf(EMB[geo]), '', done); else loader.load(A + geo, done);

    /* The path is built in screen pixels (y up) from exact curves, with no polyline anywhere:
       entry - a quintic curve from the top right; at its end position, heading AND curvature equal the loop's;
       loop  - an exact circle in the middle of the screen, one full clockwise turn;
       exit  - a quintic curve from the loop into the start of the swoosh, again matching heading and curvature.
       Position and heading come straight from the formulas; dense arc-length tables only map distance to the
       curve parameter. So the nose turns at a continuous rate and the speed has no steps: no micro jerks. */
    const W = W2, H = H2, mob = W < 700;
    const B = mob ? W * .95 : Math.min(W * .6, H * .95);                          /* plane length on entry, px */
    const r = mob ? Math.min(H * .26, W * .38) : Math.min(H * .32, W * .24);      /* loop radius */
    const C = [0, -H * .02];                                                      /* loop centre */
    /* The loop is an oval, not a circle: a banked aircraft turns tighter at the two ends and flatter along the sides.
       Curvature depends on the heading already turned (psi): k = k0 (1 - EPS cos 2(psi - PS0)). Because k repeats every
       half turn, the second half of the loop is the first half turned round, so the loop closes exactly. Built once as a
       unit table (psi step .001), then scaled: coordinates scale with 1 / k0. EPS < 0 gives an upright oval for phones. */
    const EPS = mob ? -.3 : .42, PS0 = mob ? 0 : .3, TAU = Math.PI * 2, DPS = .001, NPS = Math.ceil((TAU + Math.PI / 6) / DPS) + 2;
    const kU = ps => 1 - EPS * Math.cos(2 * (ps - PS0));
    const LXu = new Float64Array(NPS), LYu = new Float64Array(NPS), LSu = new Float64Array(NPS);
    for (let i = 1; i < NPS; i++) { const pm = (i - .5) * DPS, ds = DPS / kU(pm), h = Math.PI - pm;
      LXu[i] = LXu[i - 1] + Math.cos(h) * ds; LYu[i] = LYu[i - 1] + Math.sin(h) * ds; LSu[i] = LSu[i - 1] + ds; }
    const nF = Math.round(TAU / DPS);
    let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (let i = 0; i <= nF; i++) { bx0 = Math.min(bx0, LXu[i]); bx1 = Math.max(bx1, LXu[i]); by0 = Math.min(by0, LYu[i]); by1 = Math.max(by1, LYu[i]); }
    const sc1 = mob ? 1.7 * r / (bx1 - bx0) : 1.7 * r / (by1 - by0);              /* 1 / k0: loop size */
    const LB = [C[0] - (bx0 + bx1) / 2 * sc1, C[1] - (by0 + by1) / 2 * sc1];     /* where the loop starts (its bottom) */
    const kb = kU(0) / sc1;                                                       /* curvature at the start of the loop */
    const loopLen = LSu[nF] * sc1;
    const loopPt = ps => { const x = ps / DPS, i = Math.min(Math.floor(x), NPS - 2), f = x - i;
      const g = a => a[i] + (a[i + 1] - a[i]) * f;
      return { x: LB[0] + g(LXu) * sc1, y: LB[1] + g(LYu) * sc1, s: g(LSu) * sc1, k: kU(ps) / sc1 }; };
    const Ls = mob ? Math.min(W * .72, r * 1.6) : r * 1.6;                        /* plane length in the loop */
    /* the logo path in screen px, sampled once: no layout reads per frame */
    const NT = 1500, TAB = [];
    for (let i = 0; i <= NT; i++) TAB.push(toScr(TL * i / NT));
    const scr = l => { const x = Math.min(Math.max(l / TL, 0), 1) * NT, i = Math.min(Math.floor(x), NT - 1), f = x - i;
      return [TAB[i][0] + (TAB[i + 1][0] - TAB[i][0]) * f, TAB[i][1] + (TAB[i + 1][1] - TAB[i][1]) * f]; };
    /* swoosh heading per sample (central difference): the plane's nose on the logo comes from this table, and the
       flight path ends on exactly this heading, so there is no flick where the path hands over to the swoosh */
    const HT = []; for (let i = 0; i <= NT; i++) { const a = TAB[Math.max(i - 6, 0)], b = TAB[Math.min(i + 6, NT)]; HT.push(Math.atan2(b[1] - a[1], b[0] - a[0])); }
    const headAt = l => { const x = Math.min(Math.max(l / TL, 0), 1) * NT, i = Math.min(Math.floor(x), NT - 1), f = x - i; return HT[i] + (HT[i + 1] - HT[i]) * f; };
    const s0 = TAB[0], hS = Math.round(NT * .03), sA = TAB[hS];
    const sdl = Math.hypot(sA[0] - s0[0], sA[1] - s0[1]), sd = [Math.cos(HT[0]), Math.sin(HT[0])];
    const kS = (HT[hS] - HT[0]) / sdl;                                                  /* swoosh start curvature */
    /* The whole flight is one sampled table (step 0.5 px) of position and heading, built by integrating a
       curvature that changes smoothly: heading turns at a continuous rate, one way only (clockwise), no kinks.
       entry - straight dive from beyond the top right corner, then the turn tightens smoothly into the loop;
       loop  - exact circle in the middle of the screen, a full turn and a bit more;
       exit  - leaves the circle where the smoothest hook into the swoosh starts (found numerically) and eases
               its curvature to that of the swoosh, ending exactly on the logo's first point and direction. */
    const kCW = -kS, sm = x => x * x * (3 - 2 * x), bump = x => 30 * x * x * (1 - x) * (1 - x);
    const SX = [], PX = [], PY = [], PH = [];
    const push = (s, x, y, h) => { SX.push(s); PX.push(x); PY.push(y); PH.push(h); };
    /* integrate from (x, y, h) over length L with curvature kf(fraction); returns the end state */
    const integ = (x, y, h, L, kf, n, rec) => { const ds = L / n, s0x = rec ? SX[SX.length - 1] : 0;
      for (let i = 0; i < n; i++) { const h1 = h - kf((i + .5) / n) * ds, hm = (h + h1) / 2;
        x += Math.cos(hm) * ds; y += Math.sin(hm) * ds; h = h1; if (rec) push(s0x + (i + 1) * ds, x, y, h); }
      return [x, y, h]; };
    /* entry: run the tightening turn backwards from the loop bottom; pick its length so the straight dive
       before it comes in from the middle of the right edge */
    const K = [W * .5, H * .04];                             /* where the dive crosses the screen edge */
    const backTurn = Lc => { const [x, y, h] = integ(LB[0], LB[1], 0, Lc, f => -sm(1 - f) * kb, 200, false); return [x, y, h]; };
    const miss = Lc => { const [x, y, h] = backTurn(Lc); let e = Math.atan2(K[1] - y, K[0] - x) - h; return Math.atan2(Math.sin(e), Math.cos(e)); };
    let Lc = r * 1.8;
    { let lo = r * .4, hi = r * 4.5, flo = miss(lo);
      if (flo * miss(hi) < 0) { for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2, fm = miss(mid); if (fm * flo > 0) { lo = mid; flo = fm; } else hi = mid; } Lc = (lo + hi) / 2; } }
    const [qx, qy, qh] = backTurn(Lc), hIn = qh + Math.PI;                     /* heading of the dive */
    const Ls0 = Math.hypot(K[0] - qx, K[1] - qy) + B * .65;                     /* straight part, starts off screen */
    const E0 = [qx - Math.cos(hIn) * Ls0, qy - Math.sin(hIn) * Ls0];
    push(0, E0[0], E0[1], hIn);
    { const LA0 = Ls0 + Lc, end = integ(E0[0], E0[1], hIn, LA0, f => f * LA0 < Ls0 ? 0 : sm((f * LA0 - Ls0) / Lc) * kb, Math.ceil(LA0 * 2), true);
      /* spread the tiny integration error so the entry lands exactly on the loop bottom */
      const ex = LB[0] - end[0], ey = LB[1] - end[1], n = SX.length;
      for (let i = 0; i < n; i++) { const w = sm(i / (n - 1)); PX[i] += ex * w; PY[i] += ey * w; } }
    const LA = SX[SX.length - 1];
    /* exit: the swoosh starts low left, right next to the circle, heading up right. The gentlest way in that
       found numerically: leave the loop bottom heading left, dip a little, then hook up into the swoosh.
       Curvature = loop's -> swoosh's (smoothstep) + a bump (sets the total turn) + a tilt (sets the shape);
       search the departure point, the length and the tilt for the smallest peak curvature, then refine. */
    const hSw = Math.atan2(sd[1], sd[0]), D2 = TAU, anti = x => bump(x) * (1 - 2 * x) * 2.5;
    const mkX = (phi, Lx, b) => { const q = loopPt(D2 + phi), hd = Math.PI - phi, dH = ((hd - hSw) % D2 + D2) % D2;
      const a = dH / Lx - (q.k + kCW) / 2;
      return { phi, Lx, b, a, dx: q.x, dy: q.y, hd,
        kf: f => (1 - sm(f)) * q.k + kCW * sm(f) + a * bump(f) + b * anti(f) }; };
    const evX = (phi, Lx, b) => { if (phi < 0 || phi > 30 * D2R || Lx < 60 || Lx > 900) return null;
      const c = mkX(phi, Lx, b); let km = 0; for (let i = 0; i <= 24; i++) km = Math.max(km, Math.abs(c.kf(i / 24)));
      const [ex, ey] = integ(c.dx, c.dy, c.hd, Lx, c.kf, 80, false); c.err = Math.hypot(ex - s0[0], ey - s0[1]);
      c.kmax = km; c.score = km + 1e-5 * Lx + Math.max(0, c.err - 2) * .002; return c; };
    let best = null;
    for (let pd = 0; pd <= 30; pd += 2) for (let Lx = 60; Lx <= 900; Lx += 20) for (let b = -.03; b <= .0301; b += .002) {
      const c = evX(pd * D2R, Lx, b); if (c && (!best || c.score < best.score)) best = c; }
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;   /* same result on every load */
    for (let it = 0; it < 6000; it++) { const s = 1 - it / 6000;
      const c = evX(best.phi + rnd() * .1 * s, best.Lx + rnd() * 60 * s, best.b + rnd() * .004 * s); if (c && c.score < best.score) best = c; }
    { const pe = D2 + best.phi, ne = Math.floor(pe / DPS);
      for (let i = 1; i <= ne; i += 2) push(LA + LSu[i] * sc1, LB[0] + LXu[i] * sc1, LB[1] + LYu[i] * sc1, Math.PI - i * DPS);   /* the oval */
      const q = loopPt(pe); push(LA + q.s, q.x, q.y, Math.PI - pe); }
    const LBd = SX[SX.length - 1], i0 = SX.length;
    { const b = best, kf = b.kf;
      const end = integ(PX[i0 - 1], PY[i0 - 1], PH[i0 - 1], b.Lx, kf, Math.ceil(b.Lx * 2), true);
      const ex = s0[0] - end[0], ey = s0[1] - end[1], n = SX.length - i0;
      for (let i = 0; i < n; i++) { const w = sm((i + 1) / n); PX[i0 + i] += ex * w; PY[i0 + i] += ey * w; } }
    const LT = SX[SX.length - 1];
    window.__tlxExit = { phi: best.phi / D2R, Lx: best.Lx, err: best.err, kmax: best.kmax, r, Lc, LA };
    const ptAt = d => { if (d <= 0) return [E0[0] + Math.cos(hIn) * d, E0[1] + Math.sin(hIn) * d, Math.cos(hIn), Math.sin(hIn)];
      d = Math.min(d, LT); let lo = 0, hi = SX.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (SX[mid] < d) lo = mid; else hi = mid; }
      const f = (d - SX[lo]) / ((SX[hi] - SX[lo]) || 1), h = PH[lo] + (PH[hi] - PH[lo]) * f;
      return [PX[lo] + (PX[hi] - PX[lo]) * f, PY[lo] + (PY[hi] - PY[lo]) * f, Math.cos(h), Math.sin(h)]; };
    /* swoosh length on screen and speeds (px/s): slow entry, steady loop, gentle slow-down into the logo */
    const SLpx = (() => { let q = 0; for (let i = 1; i <= NT; i++) q += Math.hypot(TAB[i][0] - TAB[i - 1][0], TAB[i][1] - TAB[i - 1][1]); return q; })();
    const SWD = 2.0, v0 = mob ? 310 : 460, vL = loopLen / 2.8, vS = SLpx * .9 / SWD;
    /* speed changes with smoothstep (no step in acceleration either); the mean speed of each blend is the midpoint */
    const tA = 2 * LA / (v0 + vL), tB = tA + (LBd - LA) / vL, SW0 = tB + (LT - LBd) / (vS + .3 * (vL - vS)), SW1 = SW0 + SWD, EXIT = SW1 + .6;
    const Sx = x => x * x * x - x * x * x * x / 2;                                   /* integral of smoothstep */
    const distAt = t => t <= 0 ? v0 * t : t < tA ? v0 * t + (vL - v0) * tA * Sx(t / tA) : t < tB ? LA + vL * (t - tA)
      : (() => { const T = SW0 - tB, x = Math.min(t - tB, T) / T, y = Math.min(x / .6, 1);
          return LBd + T * (vS * x + (vL - vS) * (x < .6 ? .6 * (y - Sx(y)) : .3)); })();   /* slows to swoosh speed in the first 60%: the hook is slow */
    const sizeAt = d => d < LA ? B + (Ls - B) * THREE.MathUtils.smootherstep(d, 0, LA) : d < LBd ? Ls
      : Ls + (PL - Ls) * THREE.MathUtils.smootherstep(d, LBd, LT);
    const fwd = new THREE.Vector3(), upv = new THREE.Vector3(), side = new THREE.Vector3(), m = new THREE.Matrix4(), sv = new THREE.Vector3();
    const Z = new THREE.Vector3(0, 0, 1);
    const SC = PL / LEN.travelux;
    function pose(pos, f, u, scaleMul) {
      fwd.copy(f).normalize(); upv.copy(u).addScaledVector(fwd, -u.dot(fwd)).normalize();
      side.crossVectors(fwd, upv).normalize(); upv.crossVectors(side, fwd);
      m.makeBasis(fwd, upv, side).scale(sv.setScalar(SC * scaleMul)).setPosition(pos);
      holder.matrix.copy(m); holder.matrixWorldNeedsUpdate = true;
    }
    /* side on to the camera the whole time: "up" lies in the screen plane, perpendicular to the flight */
    const inPlaneUp = f => new THREE.Vector3(f.y, -f.x, 0).normalize().addScaledVector(Z, .18);   /* a little of the top shows: wings read */
    /* swoosh: arc length along the logo path, starting at the speed the plane arrives with */
    const m0 = vS * SWD / SLpx, m1 = 1.3;
    const sweep = x => (x * x * x - 2 * x * x + x) * m0 + (-2 * x * x * x + 3 * x * x) + (x * x * x - x * x) * m1;
    const ZFAR = -1100;
    let st = null, boot = null, lettersOn = false, wordOn = false;
    window.__tlxIntroT = () => st === null ? -1 : (performance.now() - st) / 1000;
    window.__tlxIntroPath = { ptAt, distAt, sizeAt, tA, tB, SW0, SW1, EXIT, LA, LBd, LT, r, Ls, B, pose: t => { place(t); return holder.matrix.elements.slice(); } };
    addEventListener('resize', fit);
    const finish = () => { if (!wordOn) { wordOn = true; api.word(); setTimeout(api.out, 1900); } };
    const pxU = SLpx / TL, endDir = [Math.cos(HT[NT]), Math.sin(HT[NT])];
    const fv = new THREE.Vector3(), pv = new THREE.Vector3();
    function place(t) {           /* sets the plane's pose for time t; returns the trail fraction (-1: no trail yet) */
      if (t < SW0) {
        const d = distAt(t), p = ptAt(d);
        fv.set(p[2], p[3], 0);
        const b = THREE.MathUtils.smootherstep(t, tB + .1, SW0);   /* rolls once, slowly, into the top view for the logo */
        pose(pv.set(p[0], p[1], 0), fv, inPlaneUp(fv).multiplyScalar(1 - b).addScaledVector(Z, b), sizeAt(d) / PL);
        return -1;
      }
      /* along the swoosh, flying away (smaller, trail behind the tail), then straight on past the logo's end into
         the distance. One formula for distance, depth, size and heading across the logo's end: no step in speed */
      const x = (t - SW0) / SWD, e = x <= 1 ? sweep(x) : 1 + m1 * (x - 1), l = e * TL;
      const u = Math.max(0, (t - SW1) / (EXIT - SW1)), z = ZFAR * e * e - 3400 * u * u * u, k = D / (D - z);
      const a = l <= TL ? scr(l) : [TAB[NT][0] + endDir[0] * (l - TL) * pxU, TAB[NT][1] + endDir[1] * (l - TL) * pxU];
      const h = headAt(l);
      pose(fs(a[0], a[1], z), fv.set(Math.cos(h), Math.sin(h), 0), Z, Math.max(1 - sm(Math.min(u, 1)), .01));
      return Math.max(0, l - 44 * k) / TL;
    }
    function tick(now) {
      if (window.tlxIntroSkip) { r2.dispose(); ic.style.display = 'none'; return; }
      /* start the flight only once the Earth maps sit on the GPU (max 2.5 s), so no upload stalls a frame mid-flight */
      if (st === null) { if (boot === null) boot = now;
        if (!(window.__tlxTexReady && holder.children.length) && now - boot < 2500) { requestAnimationFrame(tick); return; }
        st = now; }
      const t = window.__tlxIntroFix ?? (now - st) / 1000;      /* __tlxIntroFix: freeze a frame for checks */
      holder.visible = holder.children.length > 0;
      if (!lettersOn && t > tB - .2) { lettersOn = true; api.letters(); }
      if (t < EXIT) { const f = place(t); if (f >= 0) api.trail(f); if (t >= SW1) finish();
      } else { api.trail(1); finish(); r2.dispose(); ic.style.display = 'none'; return; }
      r2.render(s2, cam2);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })();

  /* ---- loop ---- */
  const fpsCap = weak ? 30 : 60; let last = 0, run = true;
  function frame(now) {
    const T = (now - t0) / 1000;
    const it = introT === null ? -1 : T - introT;
    /* scroll progress through block 2 (offsets come from the page script, read on resize only) */
    const hw = window.tlxHow; let g = 0;
    if (hw && hw.h) { const y = scrollY, st = Math.max(hw.h - innerHeight, 1);
      g = window.tlxG ? window.tlxG(y) : Math.min(Math.max(y / Math.max(hw.top, 1), 0), 1) + Math.min(Math.max((y - hw.top) / st, 0), 1) * 3;
      ovPx = Math.max(0, y - hw.top - st); } else ovPx = 0;
    const was = gs; spring(g, Math.min(Math.max((now - lastF) / 1000, 0), .05)); lastF = now;
    heroK = 1 - sm(gs / .4);
    if (it < 6.0 || needFrame || gs > 0 || was > 0) { frameCam(T); needFrame = false; }
    if (!settled && it >= SETTLE) { settled = true; dispatchEvent(new Event('tlx-earth-settled')); }
    spinG.rotation.y = rotAt(T);
    orient(T); storyUpdate();
    U.cloudShift.value = -T * .0007;          /* clouds drift slowly eastward with the spin */
    if (it >= TOTAL - .5 && gs < .01 && T > nextSpawn && flights.length < maxFlights && pool.length) { spawn(T); nextSpawn = T + .35 + Math.random() * .6; }
    for (const f of flights) {
      const t = (T - f.start) / f.dur;
      if (!f.landed && T > f.start + f.dur - 2.6) { f.landed = true; addHole(f.b, T, f.start + f.dur + .2); }
      placePlane(f, T);
    }
    for (let i = flights.length - 1; i >= 0; i--) if (T > flights[i].start + flights[i].dur) {
      flights[i].holder.visible = false; flights[i].holder.userData.busy = false; flights.splice(i, 1); }
    updHoles(T);
    /* the opaque intro covers the Earth: draw it only until its maps are on the GPU (shaders compiled), then wait.
       Warm-up also draws every globe plane, tiny and hidden inside the planet, so their shader and livery are on
       the GPU before the first take-off: no stall when the Earth slows to its idle spin */
    if (camOff && warm >= 3) { if (!cleared) { R.clear(); cleared = true; } }   /* globe scrolled away with the page */
    else if (introT !== null || warm < 3) {
      const pre = warm < 3, wl = [trailL, casL, routeL]; cleared = false;
      if (pre) { for (const h of [...pool, sPlane, sShad]) if (!h.userData.busy && !h.visible) { h.visible = h.userData.w = true; h.matrix.makeScale(1e-3, 1e-3, 1e-3); h.matrixWorldNeedsUpdate = true; }
        for (const l of wl) if (!l.visible) { l.visible = l.userData.w = true; l.userData.op = l.material.opacity; l.userData.ic = l.geometry.instanceCount;
          l.material.opacity = 0; l.geometry.instanceCount = 1; } }
      R.render(scene, cam);
      if (pre) { for (const h of [...pool, sPlane, sShad]) if (h.userData.w) h.visible = h.userData.w = false;
        for (const l of wl) if (l.userData.w) { l.visible = l.userData.w = false; l.material.opacity = l.userData.op; l.geometry.instanceCount = l.userData.ic; }
        if (window.__tlxTexReady && ((pool.length === NAMES.length && pool.every(h => h.userData.mat.map.image) && sPlane.children.length) || T > 8)) warm++; }
    }
  }
  let warm = 0, lastF = 0, cleared = false;
  document.addEventListener('visibilitychange', () => { run = !document.hidden; if (run) requestAnimationFrame(loop); });
  /* strong devices draw every display frame (75/120/144 Hz stay even); weak ones are capped at 30 fps */
  function loop(now) { if (!run) return; if (!weak || now - last >= 1000 / fpsCap - 1) { last = now; frame(now); } requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
  window.__tlxScene = { flights, holes, pool, screen: (v, T) => screen(v, T), tNow };
}
