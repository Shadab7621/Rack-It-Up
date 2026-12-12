import { useEffect, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { CHAIN } from "./chain";

const GAP = 2.3;
const GATE_EDGE = 3; // gate sits on the edge between role (3) and db (4)

function icon(kind: number): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d")!;
  g.strokeStyle = "#fff"; g.fillStyle = "#fff"; g.lineWidth = 7; g.lineCap = "round"; g.lineJoin = "round";
  const circ = (x: number, y: number, r: number, fill = false) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); fill ? g.fill() : g.stroke(); };
  if (kind === 0) { circ(64, 64, 40); g.beginPath(); g.ellipse(64, 64, 18, 40, 0, 0, Math.PI * 2); g.stroke(); g.moveTo(24, 64); g.lineTo(104, 64); g.stroke(); }
  if (kind === 1) { circ(28, 64, 9, true); circ(100, 30, 9, true); circ(100, 64, 9, true); circ(100, 98, 9, true); g.beginPath(); g.moveTo(37, 64); g.lineTo(91, 64); g.moveTo(34, 58); g.lineTo(92, 33); g.moveTo(34, 70); g.lineTo(92, 95); g.stroke(); }
  if (kind === 2) { [30, 74].forEach((y) => { g.beginPath(); g.roundRect(22, y, 84, 28, 8); g.stroke(); circ(40, y + 14, 4, true); }); }
  if (kind === 3) { circ(44, 84, 20); g.beginPath(); g.moveTo(58, 70); g.lineTo(100, 28); g.moveTo(84, 44); g.lineTo(96, 56); g.moveTo(72, 56); g.lineTo(82, 66); g.stroke(); }
  if (kind === 4) { g.beginPath(); g.ellipse(64, 34, 36, 14, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(28, 34); g.lineTo(28, 94); g.moveTo(100, 34); g.lineTo(100, 94); g.moveTo(28, 64); g.quadraticCurveTo(64, 90, 100, 64); g.moveTo(28, 94); g.quadraticCurveTo(64, 120, 100, 94); g.stroke(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

/** Calm isometric render of the attack path. One scrubbed value `progress` (0..1) drives everything. */
export function AttackPathScene({ progress }: { progress: MutableRefObject<number> }) {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.prepend(renderer.domElement);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%";

    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    cam.position.set(8, 6.2, 8);
    cam.lookAt(0, 0.2, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 1.55));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(4, 9, 2);
    scene.add(sun);

    const xs = CHAIN.map((_, i) => (i - 2) * GAP);
    const shapes: THREE.BufferGeometry[] = [
      new THREE.CylinderGeometry(0.62, 0.62, 0.3, 40),
      new RoundedBoxGeometry(1.5, 0.7, 1.1, 5, 0.12),
      new RoundedBoxGeometry(1.1, 1.0, 1.1, 5, 0.12),
      new RoundedBoxGeometry(0.8, 1.45, 0.8, 5, 0.12),
      new THREE.CylinderGeometry(0.62, 0.62, 1.1, 40),
    ];
    const heights = [0.3, 0.7, 1.0, 1.45, 1.1];
    const nodeMats = shapes.map(() => new THREE.MeshLambertMaterial());
    const nodes = shapes.map((g, i) => {
      const m = new THREE.Mesh(g, nodeMats[i]);
      m.position.set(xs[i], heights[i] / 2, 0);
      scene.add(m);
      return m;
    });

    const sprites = nodes.map((_, i) => {
      const m = new THREE.SpriteMaterial({ map: icon(i), transparent: true, depthTest: false });
      const sp = new THREE.Sprite(m);
      sp.scale.set(0.62, 0.62, 1);
      sp.renderOrder = 10;
      scene.add(sp);
      return sp;
    });

    const edgeMats = xs.slice(1).map(() => new THREE.MeshLambertMaterial());
    xs.slice(1).forEach((x, i) => {
      const len = x - xs[i] - 1.1;
      const e = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.1), edgeMats[i]);
      e.position.set((x + xs[i]) / 2, 0.16, 0);
      scene.add(e);
    });

    const floorMat = new THREE.MeshBasicMaterial();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    scene.add(floor);

    const gateMat = new THREE.MeshLambertMaterial();
    const gate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 1.15), gateMat);
    const gateX = (xs[GATE_EDGE] + xs[GATE_EDGE + 1]) / 2;
    scene.add(gate);

    const pulseMat = new THREE.MeshBasicMaterial();
    const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), pulseMat);
    scene.add(pulse);

    const c = { neutral: new THREE.Color(), bad: new THREE.Color(), good: new THREE.Color(), ink: new THREE.Color(), tmp: new THREE.Color() };
    let w = 0;
    let h = 0;

    const resize = () => {
      w = el.clientWidth;
      h = el.clientHeight;
      renderer.setSize(w, h, false);
      const s = 7.2;
      const aspect = w / Math.max(h, 1);
      cam.left = -s * aspect * 0.62;
      cam.right = s * aspect * 0.62;
      cam.top = s * 0.62;
      cam.bottom = -s * 0.62;
      cam.updateProjectionMatrix();
    };

    const draw = (t: number, time: number) => {
      c.neutral.set(css("--sunk")).lerp(new THREE.Color(css("--line")), 0.6);
      c.bad.set(css("--bad"));
      c.good.set(css("--good"));
      c.ink.set(css("--ink"));
      floorMat.color.set(css("--sunk"));

      const risk = 1; // the path is shown as dangerous from the first frame
      const fix = seg(t, 0.58, 0.82); // red -> green after the gate lands
      const pathColor = (i: number) => {
        if (i === 0) return c.tmp.copy(c.neutral);
        c.tmp.copy(c.neutral).lerp(c.bad, risk * 0.85);
        return c.tmp.lerp(c.good, fix);
      };
      nodeMats.forEach((m, i) => m.color.copy(pathColor(i)));
      edgeMats.forEach((m) => m.color.copy(c.neutral).lerp(c.bad, risk).lerp(c.good, fix));

      // attacker pulse travels internet -> database, then stops at the gate
      const idle = t < 0.1; // before the scroll starts, the attacker keeps probing on a loop
      const travel = seg(t, 0.1, 0.4);
      const stop = (gateX - xs[0]) / (xs[4] - xs[0]) - 0.05;
      const u = t < 0.4 ? travel : 1 + (stop - 1) * seg(t, 0.4, 0.55);
      const uu = idle ? (time * 0.28) % 1 : u;
      pulse.position.set(xs[0] + uu * (xs[4] - xs[0]), 0.16 + Math.sin(uu * Math.PI) * 0.08, 0);
      pulseMat.color.copy(c.bad);
      pulse.visible = idle || (t > 0.1 && t < 0.62);
      pulse.scale.setScalar(1 - seg(t, 0.55, 0.62) * 0.6);

      const drop = seg(t, 0.4, 0.58);
      gate.position.set(gateX + 0.2, 0.65 + (1 - drop) * 3.4, 0);
      gateMat.color.copy(c.ink);
      gate.visible = t > 0.38;

      nodes.forEach((n, i) => { n.position.y = heights[i] / 2 + Math.sin(time * 1.2 + i * 0.9) * 0.035 * (1 - seg(t, 0.3, 0.5)); });
      sprites.forEach((sp, i) => { sp.position.set(xs[i], heights[i] + 0.62 + Math.sin(time * 1.4 + i) * 0.05, 0); (sp.material as THREE.SpriteMaterial).color.copy(c.ink); });
      renderer.render(scene, cam);

      // labels follow their node on screen
      nodes.forEach((n, i) => {
        const lab = labels.current[i];
        if (!lab) return;
        const v = new THREE.Vector3(n.position.x, 0, 0.9).project(cam);
        lab.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, 6px)`;
      });
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let raf = 0;
    let cur = progress.current;
    const t0 = performance.now();
    const loop = () => {
      // ease toward the scroll value so the scene glides instead of stepping
      cur += (progress.current - cur) * 0.1;
      if (Math.abs(progress.current - cur) < 0.0004) cur = progress.current;
      draw(cur, (performance.now() - t0) / 1000);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [progress]);

  return (
    <div ref={host} className="relative h-full w-full" role="img" aria-label="Attack path from the internet to the database, cut by a gate and verified">
      {CHAIN.map((n, i) => (
        <div key={n.id} ref={(r) => { labels.current[i] = r; }} className="pointer-events-none absolute left-0 top-0 whitespace-nowrap text-center will-change-transform">
          <div className="text-[14px] font-medium text-ink">{n.label}</div>
        </div>
      ))}
    </div>
  );
}
