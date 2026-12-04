// Chhattisgarh in 3D for the sign-in page: the 33 districts extruded from the
// district GeoJSON, rising one after another from Raipur outwards, with gold
// sparks drifting up from inside the state ("every child's learning, at a
// glance"). A slow tour lifts one district after another and names it;
// pointing at a district takes over from the tour.
//
// Cost control: pixel ratio capped, rendering pauses when the tab is hidden
// or the canvas is off-screen, a single static frame under reduced motion,
// and everything is disposed on unmount.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const COLORS = {
  top: new THREE.Color('#14897d'),
  topAlt: new THREE.Color('#0f6f68'),
  side: new THREE.Color('#0c5550'),
  edge: new THREE.Color('#7be0cf'),
  hover: new THREE.Color('#e3a93a'),
  spark: new THREE.Color('#f0c565'),
};

// GeoJSON names that need fixing for display
const NAME_FIX = {
  'janjgir - champa': 'Janjgir-Champa',
  korea: 'Koriya',
  kabirdham: 'Kabirdham',
  gaurela: 'Gaurela-Pendra-Marwahi',
  'manendragarh-chirmiri-bharatpur': 'Manendragarh-Chirmiri-Bharatpur',
  'mohla-manpur-ambagarh chowki': 'Mohla-Manpur-Ambagarh Chowki',
  'sarangarh-bilaigarh': 'Sarangarh-Bilaigarh',
};
const displayName = (p) => {
  const raw = String(p?.District_N || p?.name || '').trim();
  const fixed = NAME_FIX[raw.toLowerCase()];
  if (fixed) return fixed;
  return raw.toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
};

// lon/lat -> map plane units (about 10 units north to south)
const CENTER = [82.35, 20.95];
const K = 1.5;
const COS = Math.cos((21 * Math.PI) / 180);
const project = ([lon, lat]) => [(lon - CENTER[0]) * K * COS, (lat - CENTER[1]) * K];

// drop points closer than `min` to the last kept one (the file has ~120k)
function thin(ring, min = 0.018) {
  const out = [];
  for (const p of ring) {
    const q = project(p);
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) >= min) out.push(q);
  }
  return out.length >= 4 ? out : ring.map(project);
}

function pointInRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}

function sparkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,240,200,1)');
  grd.addColorStop(0.35, 'rgba(240,197,101,0.85)');
  grd.addColorStop(1, 'rgba(240,197,101,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(46,170,150,0.55)');
  grd.addColorStop(0.5, 'rgba(20,110,100,0.18)');
  grd.addColorStop(1, 'rgba(6,41,43,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Seconds each district stays up during the tour (slower while the person types)
const TOUR_STEP = 2;
const TOUR_STEP_TYPING = 4.5;
const RESUME_AFTER = 1.6;

export default function CgMap3D({ onHover, onReady, onError, paused = false }) {
  const hostRef = useRef(null);
  // latest props, read by the long-lived effect below
  const cb = useRef({ onHover, onReady, onError, paused });
  useEffect(() => { cb.current = { onHover, onReady, onError, paused }; });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let disposed = false;
    let raf = 0;
    let visible = true;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (e) {
      cb.current.onError?.(e);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    // name tag that follows the active district
    const label = document.createElement('div');
    label.className = 'sd-map-label';
    label.setAttribute('aria-hidden', 'true');
    host.appendChild(label);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(1.6, 13.5, 11.5);
    camera.lookAt(0.2, 0, 0.4);

    scene.add(new THREE.HemisphereLight(0xc9f7ee, 0x04201f, 1.1));
    const key = new THREE.DirectionalLight(0xffe2b0, 2.1);
    key.position.set(-6, 11, 7);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x5eead4, 1.1);
    rim.position.set(7, 5, -9);
    scene.add(rim);

    const world = new THREE.Group();
    scene.add(world);

    // soft pool of light under the state
    const glowTex = glowTexture();
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.02;
    world.add(glow);

    const districts = [];
    const disposables = [glow.geometry, glow.material, glowTex];
    let sparks = null;
    let start = 0;
    const RISE = 1.7; // seconds for the whole state to rise
    const HEIGHT = 0.42;

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the whole state in frame on narrower panels
      camera.fov = w / h < 0.9 ? 36 : 30;
      camera.updateProjectionMatrix();
      if (reduce || !raf) renderOnce();
    };

    const pointer = new THREE.Vector2(10, 10);
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    const raycaster = new THREE.Raycaster();
    let hovered = null; // under the pointer
    let touring = null; // current stop of the tour
    let active = null; // the one lifted and named: hovered first, else touring
    let tourOrder = [];
    let tourIdx = 0;
    let tourAt = 0;
    let resumeAt = 0;
    const anchor = new THREE.Vector3();

    function setActive(d) {
      if (d === active) return;
      active = d;
      if (d) label.textContent = d.name;
      label.classList.toggle('is-on', Boolean(d));
      cb.current.onHover?.(d ? d.name : null);
    }

    function placeLabel() {
      if (!active) return;
      anchor.set(active.label[0], HEIGHT + active.lift + 0.08, active.label[1]);
      world.localToWorld(anchor);
      anchor.project(camera);
      const x = (anchor.x * 0.5 + 0.5) * host.clientWidth;
      const y = (-anchor.y * 0.5 + 0.5) * host.clientHeight;
      label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }

    const onMove = (e) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      tilt.tx = pointer.x;
      tilt.ty = pointer.y;
      if (reduce) { pick(); renderOnce(); }
    };
    const onLeave = () => {
      pointer.set(10, 10);
      tilt.tx = 0;
      tilt.ty = 0;
      if (reduce) { pick(); renderOnce(); }
    };

    function pick() {
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(districts.map((d) => d.mesh), false)[0];
      const d = hit ? districts.find((x) => x.mesh === hit.object) : null;
      if (d !== hovered) {
        hovered = d;
        renderer.domElement.style.cursor = d ? 'pointer' : '';
      }
      if (reduce) setActive(hovered);
    }

    function renderOnce() {
      if (active) { active.lift = 0.32; active.mat.color.copy(COLORS.hover); }
      districts.forEach((d) => { if (d !== active) { d.lift = 0; d.mat.color.copy(d.base); } d.group.position.y = d.lift; });
      world.updateMatrixWorld();
      placeLabel();
      renderer.render(scene, camera);
    }

    // the tour: one district at a time; the pointer takes over, then it resumes
    function stepTour(t, since) {
      if (reduce || !tourOrder.length || since < RISE + 0.5) return;
      if (hovered) {
        resumeAt = t + RESUME_AFTER;
        touring = null;
      } else if (t >= resumeAt && t >= tourAt) {
        touring = tourOrder[tourIdx % tourOrder.length];
        tourIdx += 1;
        tourAt = t + (cb.current.paused ? TOUR_STEP_TYPING : TOUR_STEP);
      }
      setActive(hovered || touring);
    }

    const clock = new THREE.Clock();
    function frame() {
      raf = 0;
      if (disposed || !visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const since = t - start;

      pick();
      stepTour(t, since);

      // rise, Raipur first, the edges last
      for (const d of districts) {
        const p = Math.min(1, Math.max(0, (since - d.delay) / 0.7));
        const eased = 1 - (1 - p) ** 3;
        const lift = d === active ? 0.32 : 0;
        d.lift += (lift - d.lift) * Math.min(1, dt * 10);
        d.group.scale.y = Math.max(0.001, eased);
        d.group.position.y = d.lift;
        d.mat.color.lerp(d === active ? COLORS.hover : d.base, Math.min(1, dt * 9));
        d.edgeMat.opacity = eased * 0.55 + (d === active ? 0.45 : 0);
      }

      // gentle idle sway plus pointer tilt
      tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 2.5);
      tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 2.5);
      world.rotation.y = Math.sin(t * 0.12) * 0.07 + tilt.x * 0.14;
      world.rotation.x = tilt.y * -0.06;

      if (sparks) {
        const pos = sparks.geometry.attributes.position;
        const a = sparks.userData;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) + a.speed[i] * dt;
          if (y > a.top) y = HEIGHT;
          pos.setY(i, y);
        }
        pos.needsUpdate = true;
        sparks.material.opacity = Math.min(0.95, Math.max(0, (since - RISE * 0.6) / 1.2));
      }

      world.updateMatrixWorld();
      placeLabel();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    }
    const play = () => {
      if (!raf && !reduce && visible && !document.hidden && !disposed) {
        clock.getDelta();
        raf = requestAnimationFrame(frame);
      }
    };

    // a light copy of chhattisgarh_districts.json (~250 KB instead of 4.6 MB)
    fetch(`${import.meta.env.BASE_URL}cg_districts_lite.json`)
      .then((r) => r.json())
      .then((geo) => {
        if (disposed) return;
        const all = [];
        let raipur = [0, 0];
        geo.features.forEach((f, idx) => {
          const g = f.geometry;
          const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
          const shapes = [];
          const rings = [];
          for (const poly of polys) {
            const outer = thin(poly[0]);
            rings.push(outer);
            const shape = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
            for (const hole of poly.slice(1)) shape.holes.push(new THREE.Path(thin(hole).map(([x, y]) => new THREE.Vector2(x, y))));
            shapes.push(shape);
          }
          if (!shapes.length) return;
          const geom = new THREE.ExtrudeGeometry(shapes, {
            depth: HEIGHT, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.018, bevelSegments: 1, curveSegments: 1,
          });
          geom.rotateX(-Math.PI / 2); // shape plane -> ground, extrusion -> up
          geom.computeBoundingBox();
          const c = new THREE.Vector3();
          geom.boundingBox.getCenter(c);

          const base = COLORS.topAlt.clone().lerp(COLORS.top, ((idx * 37) % 11) / 10);
          const mat = new THREE.MeshStandardMaterial({ color: base.clone(), roughness: 0.62, metalness: 0.08 });
          const sideMat = new THREE.MeshStandardMaterial({ color: COLORS.side, roughness: 0.8, metalness: 0.05 });
          const mesh = new THREE.Mesh(geom, [mat, sideMat]);
          // district border on the top face only (EdgesGeometry also draws
          // every vertical seam of the side walls, which reads as stripes)
          const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.edge, transparent: true, opacity: 0 });
          const top = HEIGHT + 0.037;
          const group = new THREE.Group();
          group.add(mesh);
          for (const ring of rings) {
            const lg = new THREE.BufferGeometry().setFromPoints(ring.map(([x, y]) => new THREE.Vector3(x, top, -y)));
            group.add(new THREE.LineLoop(lg, edgeMat));
            disposables.push(lg);
          }
          group.scale.y = reduce ? 1 : 0.001;
          world.add(group);
          disposables.push(geom, mat, sideMat, edgeMat);

          // label anchor: area centroid of the largest ring (ring y is world -z)
          const big = rings.reduce((a, r) => (r.length > a.length ? r : a), rings[0]);
          let A = 0, lx = 0, ly = 0;
          for (let i = 0, j = big.length - 1; i < big.length; j = i++) {
            const cr = big[j][0] * big[i][1] - big[i][0] * big[j][1];
            A += cr; lx += (big[j][0] + big[i][0]) * cr; ly += (big[j][1] + big[i][1]) * cr;
          }
          const labelPt = A ? [lx / (3 * A), -(ly / (3 * A))] : [c.x, c.z];

          const name = displayName(f.properties);
          if (/raipur/i.test(name)) raipur = [c.x, c.z];
          all.push({ name, mesh, group, mat, edgeMat, base, lift: 0, center: [c.x, c.z], label: labelPt, rings });
        });

        // rise order: distance from Raipur, the capital
        const maxD = Math.max(...all.map((d) => Math.hypot(d.center[0] - raipur[0], d.center[1] - raipur[1])));
        for (const d of all) d.delay = (Math.hypot(d.center[0] - raipur[0], d.center[1] - raipur[1]) / maxD) * (RISE - 0.7);
        districts.push(...all);

        // tour order: Raipur, then a clockwise sweep around it starting north
        const angle = (d) => {
          const a = Math.atan2(d.center[0] - raipur[0], -(d.center[1] - raipur[1]));
          return a < 0 ? a + Math.PI * 2 : a;
        };
        const first = all.find((d) => d.center[0] === raipur[0] && d.center[1] === raipur[1]);
        tourOrder = [first, ...all.filter((d) => d !== first).sort((a, b) => angle(a) - angle(b))].filter(Boolean);

        // gold sparks, scattered inside the districts
        if (!reduce) {
          const box = new THREE.Box3();
          all.forEach((d) => box.expandByObject(d.mesh));
          const pts = [];
          const speed = [];
          let guard = 0;
          while (pts.length < 520 * 3 && guard++ < 20000) {
            const x = THREE.MathUtils.lerp(box.min.x, box.max.x, Math.random());
            const z = THREE.MathUtils.lerp(box.min.z, box.max.z, Math.random());
            // ring coords are (x, y) before the rotation; y became -z
            if (!all.some((d) => d.rings.some((r) => pointInRing(x, -z, r)))) continue;
            pts.push(x, HEIGHT + Math.random() * 2.2, z);
            speed.push(0.12 + Math.random() * 0.28);
          }
          const sg = new THREE.BufferGeometry();
          sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
          const sTex = sparkTexture();
          const sm = new THREE.PointsMaterial({
            size: 0.13, map: sTex, color: COLORS.spark, transparent: true, opacity: 0,
            depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
          });
          sparks = new THREE.Points(sg, sm);
          sparks.userData = { speed, top: HEIGHT + 2.4 };
          world.add(sparks);
          disposables.push(sg, sm, sTex);
        }

        resize();
        start = clock.getElapsedTime();
        cb.current.onReady?.();
        if (reduce) renderOnce();
        else play();
      })
      .catch((e) => cb.current.onError?.(e));

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) play();
    });
    io.observe(host);
    const onVis = () => { if (!document.hidden) play(); };
    document.addEventListener('visibilitychange', onVis);
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    resize();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      disposables.forEach((d) => d.dispose?.());
      renderer.dispose();
      renderer.domElement.remove();
      label.remove();
    };
  }, []);

  return <div ref={hostRef} className="sd-map3d" />;
}
