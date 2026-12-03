import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildRig, getBytes, getJSON, gunzip, INK, placeTags, Rig, useWidth } from "./common";
import { makeStage } from "./Rig3D";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// Widgets for the breath page (three cameras, dot boards, a cold garage). Data in public/hotair/breath,
// made from the capture package (github.com/manorajesh/hotair).

const B = "breath/";
const NAMES: Record<string, string> = { L: "Left", C: "Center", R: "Right" };

/* ---------- Dots: how a background-oriented schlieren sees air ---------- */

export function Dots() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const W = useWidth(wrap);
  const H = Math.round(W * 0.5);
  const [gain, setGain] = useState(40);
  const [diff, setDiff] = useState(false);
  const blob = useRef({ x: 0.42, y: 0.55 });
  const dots = useRef<number[][]>([]);
  const draw = useRef(() => {});

  useEffect(() => {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    dots.current = Array.from({ length: 2600 }, () => [rnd(), rnd(), 0.8 + rnd() * 0.8]);
  }, []);

  useEffect(() => {
    const c = cv.current;
    if (!c || !W) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = W * dpr;
    c.height = H * dpr;
    const ctx = c.getContext("2d")!;
    draw.current = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = diff ? "#101010" : "#e9e9e9";
      ctx.fillRect(0, 0, W, H);
      const { x: bx, y: by } = blob.current;
      const r = 0.12 * W;
      for (const [u, v, sz] of dots.current) {
        const px = u * W, py = v * H;
        // the warm blob acts like a weak lens: dots behind it move along the gradient of its (Gaussian) refractive dip
        const dx = px - bx * W, dy = py - by * H;
        const g = Math.exp(-(dx * dx + dy * dy) / (2 * r * r));
        const k = (0.05 * gain * g) / r;   // 0.05 px at gain 1
        const sx = dx * k, sy = dy * k;
        if (diff) {
          const m = Math.min(Math.hypot(sx, sy) / 3, 1);
          if (m < 0.02) continue;
          ctx.fillStyle = `rgba(255,138,61,${m})`;
          ctx.beginPath();
          ctx.arc(px, py, 2.2, 0, 7);
          ctx.fill();
        } else {
          ctx.fillStyle = "#151515";
          ctx.beginPath();
          ctx.arc(px + sx, py + sy, sz * Math.max(W / 900, 0.7), 0, 7);
          ctx.fill();
        }
      }
    };
    draw.current();
  }, [W, H, gain, diff]);

  const move = (e: React.PointerEvent) => {
    if (e.buttons !== 1 && e.pointerType === "mouse") return;
    const b = cv.current!.getBoundingClientRect();
    blob.current = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
    draw.current();
  };

  return (
    <>
      <div ref={wrap} className="ha-stage ha-stage-grab" style={{ height: H || 300 }} onPointerDown={move} onPointerMove={move}>
        <canvas ref={cv} />
        <span className="ha-corner" style={{ color: diff ? undefined : "#777" }}>{diff ? "shift" : "board"}</span>
      </div>
      <div className="ha-controls">
        <button className={`ha-pill${!diff ? " ha-pill-active" : ""}`} onClick={() => setDiff(false)}>Board</button>
        <button className={`ha-pill${diff ? " ha-pill-active" : ""}`} onClick={() => setDiff(true)}>Shift</button>
        <span className="ha-range-label">Exaggerate</span>
        <input className="ha-range" type="range" min={1} max={80} value={gain} onChange={(e) => setGain(+e.target.value)} />
        <span className="ha-readout"><b>×{gain}</b></span>
      </div>
    </>
  );
}

/* ---------- Rig: three cameras, their boards, the speaker's mark ---------- */

type BRig = Rig & { boards: Record<string, { center: number[]; normal: number[]; size: number[] }> };

function addBoards(g: THREE.Group, rig: BRig) {
  for (const b of Object.values(rig.boards)) {
    const n = new THREE.Vector3(...b.normal).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, n).normalize();
    const u2 = new THREE.Vector3().crossVectors(n, right).normalize();
    const geo = new THREE.PlaneGeometry(b.size[0], b.size[1]);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2b2b2b, side: THREE.DoubleSide }));
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, u2, n));
    m.position.set(...(b.center as [number, number, number]));
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.5 })));
    g.add(m);
  }
}

type Scan = { file: string; rotation_y: number; position: number[] };
type Look = "free" | "L" | "C" | "R";

/** Where each camera's image lands: its four corner rays cut with the plane of its own board. */
function footprint(c: Rig["cameras"][string], b: BRig["boards"][string]) {
  const p = new THREE.Vector3(...c.pos), r = new THREE.Vector3(...c.right), u = new THREE.Vector3(...c.up), f = new THREE.Vector3(...c.forward);
  const n = new THREE.Vector3(...b.normal), q = new THREE.Vector3(...b.center);
  return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, bb]) => {
    const d = f.clone().addScaledVector(r, (a * c.w) / 2 / c.f).addScaledVector(u, (bb * c.h) / 2 / c.f).normalize();
    const t = q.clone().sub(p).dot(n) / d.dot(n);
    return p.clone().addScaledVector(d, t);
  });
}

export function Rig3() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<Record<string, HTMLSpanElement | null>>({});
  const [rig, setRig] = useState<(BRig & { scan?: Scan }) | null>(null);
  const [labels, setLabels] = useState(false);
  const [views, setViews] = useState(true);
  const [garage, setGarage] = useState(true);
  const [look, setLook] = useState<Look>("free");
  const ui = useRef({ views: true, garage: true, look: "free" as Look, lookChanged: false });
  ui.current.views = views;
  ui.current.garage = garage;

  useEffect(() => {
    getJSON<BRig & { scan?: Scan }>(B + "rig.json").then(setRig).catch(() => {});
  }, []);

  useEffect(() => {
    if (!rig || !canvas.current || !wrap.current) return;
    let dead = false;
    const scene = new THREE.Scene();
    const g = buildRig(rig, { box: false, coneOpacity: 0.0, flame: 0.05 });
    addBoards(g, rig);
    scene.add(g);

    // each camera's real frame, placed where it lands on its board, with its view cone
    const viewG = new THREE.Group();
    const loader = new THREE.TextureLoader();
    const lines: number[] = [];
    for (const [k, c] of Object.entries(rig.cameras)) {
      const b = rig.boards[k];
      if (!b) continue;
      const fp = footprint(c, b);
      const p = c.pos;
      fp.forEach((q, i) => {
        const nq = fp[(i + 1) % 4];
        lines.push(p[0], p[1], p[2], q.x, q.y, q.z, q.x, q.y, q.z, nq.x, nq.y, nq.z);
      });
      // nudge the picture 1 cm off the board towards the camera so it doesn't fight the board's surface
      const off = new THREE.Vector3(...c.pos).sub(new THREE.Vector3(...b.center)).normalize().multiplyScalar(0.01);
      const geo = new THREE.BufferGeometry();
      const v = fp.map((q) => q.clone().add(off));
      geo.setAttribute("position", new THREE.Float32BufferAttribute([v[0], v[1], v[2], v[0], v[2], v[3]].flatMap((q) => [q.x, q.y, q.z]), 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
      const tex = loader.load(`/hotair/${B}view_${k}.jpg`);
      tex.colorSpace = THREE.SRGBColorSpace;
      viewG.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })));
    }
    const cone = new THREE.BufferGeometry();
    cone.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
    viewG.add(new THREE.LineSegments(cone, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.3 })));
    scene.add(viewG);

    // the garage, scanned the next day and aligned on the two side boards (good to ~10 cm)
    const scanG = new THREE.Group();
    if (rig.scan) {
      scanG.rotation.y = rig.scan.rotation_y;
      scanG.position.set(...(rig.scan.position as [number, number, number]));
      new GLTFLoader().load(`/hotair/${B}${rig.scan.file}`, (gl) => {
        if (dead) return;
        gl.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const old = m.material as THREE.MeshStandardMaterial;
          // unlit, a little brighter: the garage was dark
          m.material = new THREE.MeshBasicMaterial({ map: old.map, color: new THREE.Color(1.7, 1.7, 1.7) });
          old.dispose();
        });
        scanG.add(gl.scene);
      });
      scene.add(scanG);
    }

    const at = [
      ...Object.entries(rig.cameras).map(([k, c]) => ({ k, at: new THREE.Vector3(...c.pos) })),
      ...Object.entries(rig.boards).map(([k, b]) => ({ k: "b" + k, at: new THREE.Vector3(...b.center) })),
      { k: "speaker", at: new THREE.Vector3() },
    ];
    const center = new THREE.Vector3(0, 0, 1.8);
    const home = new THREE.Vector3(-4.5, 6.5, 9.5);
    let spin = true;
    const st = makeStage(canvas.current, wrap.current, (w, h) => {
      const u = ui.current;
      viewG.visible = u.views;
      scanG.visible = u.garage;
      if (u.lookChanged) {
        u.lookChanged = false;
        spin = false;
        st.controls.autoRotate = false;
        const c = u.look !== "free" ? rig.cameras[u.look] : null;
        if (c) {
          // stand in the camera: same place, direction and field of view
          const p = new THREE.Vector3(...c.pos), f = new THREE.Vector3(...c.forward);
          st.camera.fov = (2 * Math.atan(c.h / 2 / c.f) * 180) / Math.PI;
          st.camera.position.copy(p).addScaledVector(f, -0.001);
          st.controls.target.copy(p).addScaledVector(f, 3);
        } else {
          st.camera.fov = 32;
          st.camera.position.copy(home);
          st.controls.target.copy(center);
        }
        st.camera.updateProjectionMatrix();
      }
      if (spin) st.controls.target.copy(center);
      st.renderer.render(scene, st.camera);
      placeTags(at.map((p) => ({ el: tags.current[p.k], at: p.at })), st.camera, w, h);
    });
    st.camera.far = 80;
    st.camera.updateProjectionMatrix();
    st.controls.target.copy(center);
    st.camera.position.copy(home);
    st.controls.autoRotate = true;
    st.controls.autoRotateSpeed = 0.5;
    const stop = () => {
      spin = false;
      st.controls.autoRotate = false;
    };
    st.controls.addEventListener("start", stop);
    return () => {
      dead = true;
      st.controls.removeEventListener("start", stop);
      st.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.MeshBasicMaterial | undefined;
        mat?.map?.dispose?.();
        mat?.dispose?.();
      });
    };
  }, [rig]);

  const pick = (l: Look) => {
    setLook(l);
    ui.current.look = l;
    ui.current.lookChanged = true;
  };

  return (
    <>
      <div ref={wrap} className="ha-stage ha-stage-grab" style={{ height: "min(520px, 75vw)" }}>
        <canvas ref={canvas} />
        {rig &&
          [...Object.keys(rig.cameras), ...Object.keys(rig.boards).map((k) => "b" + k), "speaker"].map((k) => (
            <span key={k} ref={(el) => (tags.current[k] = el)} className={`ha-tag${k === "speaker" ? " ha-tag-warm" : ""}`}
              style={{ visibility: labels ? "visible" : "hidden" }}>
              {k === "speaker" ? "SPEAKER" : k[0] === "b" ? `${NAMES[k[1]].toUpperCase()} BOARD` : `${NAMES[k].toUpperCase()} · ${k === "C" ? "210" : "105"} MM`}
            </span>
          ))}
      </div>
      <div className="ha-controls">
        <span className="ha-range-label">Look from</span>
        {(["free", "L", "C", "R"] as Look[]).map((l) => (
          <button key={l} className={`ha-pill${look === l ? " ha-pill-active" : ""}`} onClick={() => pick(l)}>
            {l === "free" ? "Above" : NAMES[l]}
          </button>
        ))}
      </div>
      <div className="ha-controls">
        <button className={`ha-pill${views ? " ha-pill-active" : ""}`} onClick={() => setViews(!views)}>Camera views</button>
        <button className={`ha-pill${garage ? " ha-pill-active" : ""}`} onClick={() => setGarage(!garage)}>Garage</button>
        <button className={`ha-pill${labels ? " ha-pill-active" : ""}`} onClick={() => setLabels(!labels)}>Labels</button>
      </div>
    </>
  );
}

/* ---------- Wipe: the camera's frame against the air in it ---------- */

export function ImgWipe({ a, b, la, lb }: { a: string; b: string; la: string; lb: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0.5);
  const move = (e: React.PointerEvent) => {
    if (e.buttons !== 1 && e.pointerType === "mouse") return;
    const r = wrap.current!.getBoundingClientRect();
    setX(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1));
  };
  const img = { position: "absolute" as const, inset: 0, width: "100%", height: "100%", objectFit: "cover" as const };
  return (
    <div ref={wrap} className="ha-stage" style={{ aspectRatio: "16 / 9", cursor: "ew-resize" }} onPointerDown={move} onPointerMove={move}>
      <img src={"/hotair/" + B + a} alt={la} style={img} draggable={false} />
      <img src={"/hotair/" + B + b} alt={lb} style={{ ...img, clipPath: `inset(0 0 0 ${x * 100}%)` }} draggable={false} />
      <div style={{ position: "absolute", top: 0, bottom: 0, left: `${x * 100}%`, width: 1, background: "rgba(255,255,255,.7)" }} />
      <span className="ha-corner" style={{ background: "rgba(0,0,0,.5)", padding: "2px 6px", borderRadius: 3 }}>{la}</span>
      <span className="ha-corner" style={{ left: "auto", right: 12, background: "rgba(0,0,0,.5)", padding: "2px 6px", borderRadius: 3 }}>{lb}</span>
    </div>
  );
}

/* ---------- Windows: the five moments that were reconstructed ---------- */

const WINDOWS = [
  { k: "hero1", what: "Quiet breathing", grid: false },
  { k: "hero2", what: "A phrase, loud peaks", grid: false },
  { k: "hero3", what: "A long phrase", grid: false },
  { k: "hero4", what: "Silent breathing", grid: true },
  { k: "hero5", what: "Loudest speech", grid: true },
];

export function Windows() {
  const [i, setI] = useState(0);
  const [grid, setGrid] = useState(false);
  const w = WINDOWS[i];
  const src = `/hotair/${B}${grid && w.grid ? "grid_" : "air_"}${w.k}.mp4`;
  return (
    <>
      <div className="ha-stage" style={{ aspectRatio: grid && w.grid ? "16 / 3" : "16 / 9" }}>
        <video key={src} src={src} autoPlay loop muted playsInline style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
        <span className="ha-corner" style={{ background: "rgba(0,0,0,.5)", padding: "2px 6px", borderRadius: 3 }}>
          {grid && w.grid ? "left · center · right" : "center"} · {w.what}
        </span>
      </div>
      <div className="ha-controls">
        {WINDOWS.map((x, j) => (
          <button key={x.k} className={`ha-pill${i === j ? " ha-pill-active" : ""}`} onClick={() => setI(j)}>
            {j + 1}
          </button>
        ))}
        <span style={{ width: 12 }} />
        <button className={`ha-pill${grid && w.grid ? " ha-pill-active" : ""}`} disabled={!w.grid} style={{ opacity: w.grid ? 1 : 0.35 }}
          onClick={() => setGrid(!grid)}>
          All three cameras
        </button>
      </div>
    </>
  );
}

/* ---------- Check: measured vs what the 3D field predicts ---------- */

type Fit = Record<string, Record<string, { corr: number; corr_strongest_1pct: number; slope_measured_on_predicted: number; residual_rms_sigma: number }>>;

export function Check() {
  const [v, setV] = useState("measured");
  const [fit, setFit] = useState<Fit | null>(null);
  useEffect(() => {
    getJSON<Fit>(B + "fit.json").then(setFit).catch(() => {});
  }, []);
  return (
    <>
      <div className="ha-stage" style={{ aspectRatio: "675 / 762", maxWidth: 520, margin: "0 auto", background: "#f5f5f5" }}>
        {["measured", "predicted", "residual"].map((k) => (
          <img key={k} src={`/hotair/${B}check_${k}.jpg`} alt={k}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: v === k ? 1 : 0, transition: "opacity .25s" }} />
        ))}
      </div>
      <div className="ha-controls">
        {["measured", "predicted", "residual"].map((k) => (
          <button key={k} className={`ha-pill${v === k ? " ha-pill-active" : ""}`} onClick={() => setV(k)}>{k}</button>
        ))}
      </div>
      {fit && (
        <table className="ha-table">
          <thead>
            <tr><th>Window</th><th>Match L · C · R</th><th>Strongest 1%</th></tr>
          </thead>
          <tbody>
            {Object.entries(fit).map(([w, m]) => (
              <tr key={w}>
                <td>{w.replace("hero", "")}</td>
                <td>{["L", "C", "R"].map((c) => m[c]?.corr.toFixed(2)).join(" · ")}</td>
                <td>{["L", "C", "R"].map((c) => m[c]?.corr_strongest_1pct.toFixed(2)).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/* ---------- Volume: the 3D breath, with the speaker and a haze threshold ---------- */

type Vol = {
  window: string; nx: number; ny: number; nz: number; frames: number; fps: number; vox_mm: number;
  min: number[]; max: number[]; kelvin_per_step: number; t?: number[];
};
type VolIndex = { windows: { k: string; label: string }[]; origin: number[] };
type VMode = "density" | "structure" | "bos view";
const VMODES: VMode[] = ["density", "structure", "bos view"];

const VVERT = `
  out vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// Volumes are stored in the capture's frame (camera C: x right, y down, z forward, metres). The page uses y up with the
// speaker at the origin, so rays are turned into the capture frame before marching: c = (x, -y, -z) + origin.
// Density: the warm air itself. Structure: where temperature changes fastest (the edges of jets and puffs).
// BOS view: the projected temperature along each line of sight; a second pass takes its vertical derivative, which is
// what a BOS camera at this angle would measure (the up/down dot shift), to first order.
const VFRAG = `
  precision highp float;
  precision highp sampler3D;
  in vec3 vWorld;
  layout(location = 0) out vec4 outColor;
  uniform sampler3D uT, uP;
  uniform vec3 uMin, uMax, uO, uTexel;
  uniform float uStep, uThr, uTop, uGain, uPerson, uKs, uGrad;
  uniform int uMode;
  const int MAX_STEPS = 900;
  vec3 fire(float x) {
    x = clamp(x, 0.0, 1.0);
    return vec3(clamp(1.5 * x + 0.22, 0.0, 1.0), clamp(1.7 * x - 0.35, 0.0, 1.0), clamp(2.4 * x - 1.4, 0.0, 1.0) * 0.9 + 0.06);
  }
  float K(vec3 u) { return texture(uT, u).r * 255.0 * uKs; }
  void main() {
    vec3 roP = cameraPosition, rdP = normalize(vWorld - cameraPosition);
    vec3 ro = vec3(roP.x, -roP.y, -roP.z) + uO, rd = vec3(rdP.x, -rdP.y, -rdP.z);
    vec3 inv = 1.0 / rd;
    vec3 t0 = (uMin - ro) * inv, t1 = (uMax - ro) * inv;
    vec3 tn = min(t0, t1), tf = max(t0, t1);
    float a = max(max(max(tn.x, tn.y), tn.z), 0.0);
    float b = min(min(tf.x, tf.y), tf.z);
    if (a >= b) discard;
    int n = clamp(int(ceil((b - a) / uStep)), 1, MAX_STEPS);
    float dt = (b - a) / float(n);
    float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 col = vec3(0.0);
    float T = 1.0, Pj = 0.0, hitP = 0.0;
    vec3 ex = vec3(uTexel.x, 0.0, 0.0), ey = vec3(0.0, uTexel.y, 0.0), ez = vec3(0.0, 0.0, uTexel.z);
    for (int i = 0; i < MAX_STEPS; i++) {
      if (i >= n) break;
      vec3 p = ro + rd * (a + (float(i) + j) * dt);
      vec3 u = (p - uMin) / (uMax - uMin);
      if (uPerson > 0.5 && texture(uP, u).r > 0.5) {
        if (uMode == 2) { hitP = 1.0; break; }
        vec3 g = vec3(texture(uP, u + ex).r - texture(uP, u - ex).r, texture(uP, u + ey).r - texture(uP, u - ey).r,
                      texture(uP, u + ez).r - texture(uP, u - ez).r);
        vec3 nrm = -normalize(g + 1e-5);
        float l = 0.3 + 0.7 * abs(dot(nrm, -rd));
        col += T * vec3(0.40, 0.40, 0.42) * l;
        T = 0.0;
        break;
      }
      float k = K(u);
      if (uMode == 2) { Pj += max(k - uThr, 0.0) * dt; continue; }
      if (k <= uThr) continue;
      float x, al;
      if (uMode == 0) {
        x = (k - uThr) / max(uTop - uThr, 0.1);
        al = 1.0 - exp(-clamp(x, 0.0, 1.5) * uGain * dt);
      } else {
        vec3 g = vec3(K(u + ex) - K(u - ex), K(u + ey) - K(u - ey), K(u + ez) - K(u - ez));
        x = clamp(length(g) * uGrad, 0.0, 1.0);
        al = 1.0 - exp(-x * x * uGain * 1.6 * dt);
      }
      col += T * al * fire(x);
      T *= 1.0 - al;
      if (T < 0.01) break;
    }
    if (uMode == 2) outColor = vec4(Pj, hitP, 0.0, 1.0);
    else outColor = vec4(col, 1.0 - T);
  }`;

const BOS_FRAG = `
  precision highp float;
  in vec2 vUv;
  layout(location = 0) out vec4 outColor;
  uniform sampler2D uP;
  uniform vec2 uTexel;
  uniform float uK;
  void main() {
    vec4 c = texture(uP, vUv);
    if (c.g > 0.5) { outColor = vec4(vec3(0.0), 1.0); return; }
    float d = texture(uP, vUv + vec2(0.0, uTexel.y)).r - texture(uP, vUv - vec2(0.0, uTexel.y)).r;
    outColor = vec4(vec3(clamp(0.5 + uK * d, 0.0, 1.0)), 1.0);
  }`;

export function Volume() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState<VolIndex | null | false>(null);
  const [win, setWin] = useState(0);
  const [meta, setMeta] = useState<Vol | null>(null);
  const [frame, setFrame] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [thr, setThr] = useState(1.0);
  const [mode, setMode] = useState<VMode>("density");
  const [person, setPerson] = useState(true);
  const [cams, setCams] = useState(false);
  const ui = useRef({ frame: 0, playing: true, thr: 1.0, person: true, cams: false, mode: 0, scrub: -1 });
  ui.current.playing = playing;
  ui.current.thr = thr;
  ui.current.person = person;
  ui.current.cams = cams;
  ui.current.mode = VMODES.indexOf(mode);

  useEffect(() => {
    getJSON<VolIndex>(B + "vol/index.json").then(setIndex).catch(() => setIndex(false));
  }, []);

  useEffect(() => {
    if (!index || !canvas.current || !wrap.current) return;
    const key = index.windows[win].k;
    let dead = false;
    let dispose = () => {};
    (async () => {
      const [m, rig] = await Promise.all([getJSON<Vol>(`${B}vol/${key}/vol.json`), getJSON<BRig>(B + "rig.json")]);
      if (dead) return;
      setMeta(m);
      const N = m.nx * m.ny * m.nz;
      const packed: (Uint8Array | null)[] = new Array(m.frames).fill(null);
      let next = 0, ready = 0;
      const worker = async () => {
        while (!dead && next < m.frames) {
          const i = next++;
          packed[i] = await getBytes(`${B}vol/${key}/${String(i).padStart(3, "0")}.gz`);
          while (ready < m.frames && packed[ready]) ready++;
          if (!dead) setLoaded(ready / m.frames);
        }
      };
      const fetching = Promise.all(Array.from({ length: 6 }, worker));
      while (!dead && !packed[0]) await new Promise((r) => setTimeout(r, 50));
      if (dead) return;

      const tData = new Uint8Array(N), pData = new Uint8Array(N);
      const split = (raw: Uint8Array) => {
        for (let i = 0; i < N; i++) {
          const v = raw[i];
          if (v === 255) { pData[i] = 255; tData[i] = 0; } else { pData[i] = 0; tData[i] = v; }
        }
      };
      const mk = (d: Uint8Array) => {
        const t = new THREE.Data3DTexture(d, m.nx, m.ny, m.nz);
        t.format = THREE.RedFormat;
        t.type = THREE.UnsignedByteType;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.unpackAlignment = 1;
        t.needsUpdate = true;
        return t;
      };
      split(await gunzip(packed[0]!));
      const texT = mk(tData), texP = mk(pData);
      const O = new THREE.Vector3(...index.origin);
      const c0 = new THREE.Vector3(...m.min).sub(O), c1 = new THREE.Vector3(...m.max).sub(O);
      const lo = new THREE.Vector3(c0.x, -c1.y, -c1.z), hi = new THREE.Vector3(c1.x, -c0.y, -c0.z);
      const size = hi.clone().sub(lo), mid = hi.clone().add(lo).multiplyScalar(0.5);
      const vox = m.vox_mm / 1000;
      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VVERT,
        fragmentShader: VFRAG,
        uniforms: {
          uT: { value: texT }, uP: { value: texP }, uMin: { value: new THREE.Vector3(...m.min) }, uMax: { value: new THREE.Vector3(...m.max) },
          uO: { value: O }, uTexel: { value: new THREE.Vector3(1 / m.nx, 1 / m.ny, 1 / m.nz) }, uStep: { value: 0.5 * vox },
          uThr: { value: 1 }, uTop: { value: 6 }, uGain: { value: 70 }, uPerson: { value: 1 }, uKs: { value: m.kelvin_per_step },
          uGrad: { value: 0.35 }, uMode: { value: 0 },
        },
        side: THREE.BackSide,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      });
      const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
      const box = new THREE.Mesh(geo, mat);
      box.position.copy(mid);
      box.renderOrder = 1;
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.12 }));
      outline.position.copy(mid);
      const scene = new THREE.Scene();
      const rigG = buildRig(rig, { coneOpacity: 0.1, flame: 0.001 });
      addBoards(rigG, rig);
      scene.add(rigG, outline, box);

      // BOS view: projected temperature into a float target, then its vertical derivative on screen
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true });
      const quadMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: `out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: BOS_FRAG,
        uniforms: { uP: { value: rt.texture }, uTexel: { value: new THREE.Vector2() }, uK: { value: 1 } },
        depthTest: false,
      });
      const quadScene = new THREE.Scene();
      quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat));
      const quadCam = new THREE.Camera();
      const volScene = new THREE.Scene();
      const volBox = new THREE.Mesh(geo, mat);
      volBox.position.copy(mid);
      volScene.add(volBox);

      let shown = 0, clock = 0, last = performance.now(), busy = false;
      const show = async (i: number) => {
        if (busy || !packed[i]) return;
        busy = true;
        const d = await gunzip(packed[i]!);
        busy = false;
        if (dead) return;
        split(d);
        texT.needsUpdate = true;
        texP.needsUpdate = true;
        shown = i;
        setFrame(i);
      };
      const st = makeStage(canvas.current!, wrap.current!, (w, h) => {
        const now = performance.now();
        const u = ui.current;
        if (u.scrub >= 0) {
          clock = u.scrub;
          u.scrub = -1;
        } else if (u.playing) clock += ((now - last) / 1000) * m.fps;
        last = now;
        const want = Math.floor(clock) % Math.max(ready, 1);
        if (want !== shown) show(want);
        mat.uniforms.uThr.value = u.thr;
        mat.uniforms.uPerson.value = u.person ? 1 : 0;
        mat.uniforms.uMode.value = u.mode;
        rigG.visible = u.cams && u.mode !== 2;
        const r = st.renderer;
        if (u.mode !== 2) {
          r.setRenderTarget(null);
          r.render(scene, st.camera);
          return;
        }
        const pr = r.getPixelRatio();
        const W = Math.round(w * pr), H = Math.round(h * pr);
        if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
        r.setRenderTarget(rt);
        r.setClearColor(0x000000, 1);
        r.clear();
        r.render(volScene, st.camera);
        r.setRenderTarget(null);
        r.setClearColor(0x0b0b0b, 1);
        const dist = st.camera.position.distanceTo(st.controls.target);
        const pxWorld = (2 * dist * Math.tan((st.camera.fov * Math.PI) / 360)) / H;
        const stepPx = Math.max(1, (1.5 * vox) / pxWorld);
        quadMat.uniforms.uTexel.value.set(stepPx / W, stepPx / H);
        quadMat.uniforms.uK.value = 0.06 / (stepPx * pxWorld);
        r.render(quadScene, quadCam);
      });
      st.camera.near = 0.01;
      st.camera.far = 60;
      st.camera.fov = 30;
      st.camera.updateProjectionMatrix();
      const aim = new THREE.Vector3(mid.x, lo.y + 0.38 * size.y, mid.z);
      st.controls.target.copy(aim);
      st.camera.position.copy(aim).add(new THREE.Vector3(0.75, 0.25, 1.55));
      st.controls.minDistance = 0.2;
      st.controls.maxDistance = 8;
      dispose = () => {
        st.dispose();
        rt.dispose();
        texT.dispose();
        texP.dispose();
        mat.dispose();
        quadMat.dispose();
        geo.dispose();
      };
      await fetching;
    })().catch(() => {});
    return () => {
      dead = true;
      dispose();
    };
  }, [index, win]);

  if (index === false) return <OrbitFallback />;
  const t = meta?.t?.[frame];
  return (
    <>
      <div ref={wrap} className="ha-stage ha-stage-grab" style={{ height: "min(600px, 90vw)" }}>
        <canvas ref={canvas} />
        {loaded < 1 && (
          <div className="ha-loading" style={{ inset: "auto 0 14px 0", position: "absolute" }}>
            <span><i style={{ width: `${loaded * 100}%` }} /></span>
          </div>
        )}
      </div>
      <div className="ha-controls">
        {VMODES.map((k) => (
          <button key={k} className={`ha-pill${mode === k ? " ha-pill-active" : ""}`} onClick={() => setMode(k)}>{k}</button>
        ))}
        <button className={`ha-pill${person ? " ha-pill-active" : ""}`} onClick={() => setPerson(!person)}>Speaker</button>
        <button className={`ha-pill${cams ? " ha-pill-active" : ""}`} disabled={mode === "bos view"} onClick={() => setCams(!cams)}>Cameras</button>
      </div>
      <div className="ha-controls">
        <button className="ha-pill ha-play" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>
          <svg viewBox="0 0 14 14" aria-hidden="true">
            {playing ? <path d="M3 1.5h3v11H3zM8 1.5h3v11H8z" /> : <path d="M3 1.5v11l9.5-5.5z" />}
          </svg>
        </button>
        <input className="ha-range" type="range" min={0} max={(meta?.frames ?? 1) - 1} step={1} value={frame} aria-label="Time"
          onChange={(e) => { setPlaying(false); ui.current.scrub = +e.target.value; }} />
        <span className="ha-readout">
          {loaded < 1 ? <>loading {Math.round(loaded * 100)}%</> : <><b>{t !== undefined && meta?.t ? (t - meta.t[0]).toFixed(2) : "0.00"}</b> / 6.0 s</>}
        </span>
      </div>
      <div className="ha-controls">
        <span className="ha-range-label">Hide air below</span>
        <input className="ha-range" type="range" min={0.3} max={5} step={0.05} value={thr} aria-label="Haze threshold" onChange={(e) => setThr(+e.target.value)} />
        <span className="ha-readout"><b>{thr.toFixed(2)} K</b></span>
      </div>
      {index && index.windows.length > 1 && (
        <div className="ha-controls">
          {index.windows.map((w, j) => (
            <button key={w.k} className={`ha-pill${win === j ? " ha-pill-active" : ""}`}
              onClick={() => { setLoaded(0); setFrame(0); setWin(j); }}>{w.label}</button>
          ))}
        </div>
      )}
    </>
  );
}

function OrbitFallback() {
  const [i, setI] = useState(0);
  const src = `/hotair/${B}orbit_${WINDOWS[i].k}.mp4`;
  return (
    <>
      <div className="ha-stage" style={{ aspectRatio: "16 / 9" }}>
        <video key={src} src={src} autoPlay loop muted playsInline style={{ display: "block", width: "100%", height: "100%" }} />
      </div>
      <div className="ha-controls">
        {WINDOWS.map((x, j) => (
          <button key={x.k} className={`ha-pill${i === j ? " ha-pill-active" : ""}`} onClick={() => setI(j)}>{j + 1}</button>
        ))}
      </div>
    </>
  );
}
