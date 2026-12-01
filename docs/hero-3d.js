// Hero 3D: a satellite orbiting the Earth (Three.js).
// Loaded as an ES module from the landing pages (importmap maps
// "three" to the jsDelivr build). Fully self-contained apart from
// three.js itself: the Earth texture is drawn procedurally on a
// canvas, so the scene works even if the texture CDN is down.
// If WebGL or the library fails, the wrapper simply stays hidden.
import * as THREE from 'three';

const wrap = document.getElementById('orbit-wrap');
const canvas = document.getElementById('orbit-canvas');
if (!wrap || !canvas) throw new Error('orbit canvas missing');

function makeEarthTexture() {
  // Equirectangular 1024x512, drawn with the 2D canvas API.
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');

  // Ocean: deep blue at the poles, brighter at the equator.
  const ocean = g.createLinearGradient(0, 0, 0, 512);
  ocean.addColorStop(0, '#123a6e');
  ocean.addColorStop(0.5, '#1f5fa8');
  ocean.addColorStop(1, '#123a6e');
  g.fillStyle = ocean;
  g.fillRect(0, 0, 1024, 512);

  // Continents: clusters of overlapping ellipses, placed roughly
  // where the real landmasses are (so it reads as Earth).
  const land = (cx, cy, rx, ry, color) => {
    g.fillStyle = color;
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
      const d = Math.random() * 0.55;
      const x = cx + Math.cos(a) * rx * d;
      const y = cy + Math.sin(a) * ry * d;
      g.beginPath();
      g.ellipse(x, y, rx * (0.28 + Math.random() * 0.3), ry * (0.28 + Math.random() * 0.3), Math.random() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  };
  // North + South America (left), Africa + Europe (center),
  // Asia (right), Australia (bottom-right).
  land(150, 150, 95, 85, '#3f8a4d');
  land(200, 330, 60, 75, '#4c8a3f');
  land(500, 200, 80, 95, '#7a8a3f');
  land(560, 330, 45, 40, '#3f8a4d');
  land(760, 160, 150, 90, '#6d8a3f');
  land(830, 360, 55, 35, '#8a6d3f');
  land(430, 120, 45, 30, '#5d7a3f');

  // Polar ice caps (soft edges).
  const ice = (y, h) => {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(240,248,255,0.95)');
    grad.addColorStop(1, 'rgba(240,248,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, y, 1024, h);
  };
  ice(0, 34);
  const iceS = g.createLinearGradient(0, 512, 0, 512 - 40);
  iceS.addColorStop(0, 'rgba(240,248,255,0.95)');
  iceS.addColorStop(1, 'rgba(240,248,255,0)');
  g.fillStyle = iceS;
  g.fillRect(0, 512 - 40, 1024, 40);

  // Cloud swirls: soft white arcs.
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    g.lineWidth = 4 + Math.random() * 10;
    g.beginPath();
    const x = Math.random() * 1024, y = 40 + Math.random() * 432;
    g.arc(x, y, 18 + Math.random() * 42, Math.random() * Math.PI, Math.random() * Math.PI + 1.5 + Math.random() * 2);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture() {
  // Radial ring: transparent center, blue halo, transparent edge.
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  grad.addColorStop(0, 'rgba(90,150,255,0)');
  grad.addColorStop(0.62, 'rgba(90,150,255,0.28)');
  grad.addColorStop(0.78, 'rgba(120,175,255,0.55)');
  grad.addColorStop(1, 'rgba(120,175,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let renderer, scene, camera, earth, spin, sat, satLight, stars, clock;
let running = false, visible = true;

try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (e) {
  // No WebGL: leave the wrapper hidden and stop.
  throw new Error('WebGL unavailable');
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

scene = new THREE.Scene();
camera = new THREE.PerspectiveCamera(42, 2, 0.1, 100);
camera.position.set(0, 0.7, 5.8); // far enough that the whole orbit fits vertically with margin
camera.lookAt(0, 0, 0);

// Lights: soft ambient + a sun from the upper right.
scene.add(new THREE.AmbientLight(0xffffff, 0.55));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(4, 2, 3);
scene.add(sun);

// Earth.
earth = new THREE.Mesh(
  new THREE.SphereGeometry(1, 48, 32),
  new THREE.MeshPhongMaterial({ map: makeEarthTexture(), shininess: 18, specular: new THREE.Color(0x335577) })
);
scene.add(earth);

// Atmosphere halo.
const glow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: makeGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
}));
glow.scale.set(3.1, 3.1, 1);
scene.add(glow);

// Stars.
{
  const n = 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = 8 + Math.random() * 9;
    const t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(p) * Math.cos(t);
    pos[i * 3 + 1] = r * Math.sin(p) * Math.sin(t);
    pos[i * 3 + 2] = r * Math.cos(p);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.9 }));
  scene.add(stars);
}

// Orbit: a tilted group holding the ring + the satellite.
// tilt (fixed) -> spin (rotates around the orbit) -> ring + satellite.
// The tilt is kept shallow so the satellite stays clear of the Earth
// and the glow at the top of its orbit instead of dipping behind them.
const tilt = new THREE.Group();
tilt.rotation.set(0.28, 0.12, 0);
scene.add(tilt);
spin = new THREE.Group();
tilt.add(spin);

const ORBIT_R = 1.7;
{
  const pts = [];
  for (let i = 0; i <= 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * ORBIT_R, Math.sin(a) * ORBIT_R, 0));
  }
  const ring = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.35 })
  );
  spin.add(ring);
}

// Satellite: silver body, two solar panels, a dish facing Earth,
// and a small red blinking light.
sat = new THREE.Group();
{
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.12, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xd8d8dc, metalness: 0.8, roughness: 0.35 })
  );
  sat.add(body);
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x1a2a6b, metalness: 0.6, roughness: 0.4, emissive: 0x0a1230 });
  const panelGeo = new THREE.BoxGeometry(0.3, 0.015, 0.18);
  const p1 = new THREE.Mesh(panelGeo, panelMat); p1.position.x = 0.24; sat.add(p1);
  const p2 = new THREE.Mesh(panelGeo, panelMat); p2.position.x = -0.24; sat.add(p2);
  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.09, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf0f0f0, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide })
  );
  dish.rotation.x = Math.PI / 2; // cone axis along +Z (toward Earth)
  dish.position.z = 0.1;
  sat.add(dish);
  satLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 1 })
  );
  satLight.position.set(0, 0.08, 0);
  sat.add(satLight);
  sat.position.set(ORBIT_R, 0, 0);
}
spin.add(sat);

// Sizing.
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
resize();
new ResizeObserver(resize).observe(wrap);

clock = new THREE.Clock();
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function frame() {
  if (!running) return;
  requestAnimationFrame(frame);
  const t = clock.getElapsedTime();
  earth.rotation.y += 0.0016;
  spin.rotation.z += 0.004;
  stars.rotation.y += 0.0002;
  sat.lookAt(0, 0, 0); // dish keeps facing Earth
  const blink = 0.35 + 0.65 * Math.abs(Math.sin(t * 3));
  satLight.material.opacity = blink;
  satLight.scale.setScalar(0.8 + 0.6 * blink);
  renderer.render(scene, camera);
}

function start() {
  if (running) return;
  running = true;
  clock.start();
  requestAnimationFrame(frame);
}
function stop() {
  running = false;
  clock.stop();
}

// Animate only while the hero is on screen and the tab is visible.
new IntersectionObserver((entries) => {
  visible = entries[0].isIntersecting;
  if (visible && !document.hidden) start(); else stop();
}, { threshold: 0.05 }).observe(wrap);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && visible) start(); else stop();
});

// Show the scene; with reduced motion render one static frame.
wrap.classList.add('on');
if (reduced) {
  earth.rotation.y = 0.6;
  spin.rotation.z = 0.9;
  sat.lookAt(0, 0, 0);
  renderer.render(scene, camera);
} else {
  start();
}
