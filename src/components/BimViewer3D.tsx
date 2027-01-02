import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Download, Upload } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { getPipeSpec } from '../engines/catalog';
import { detectInterferences } from '../engines/interferenceEngine';
import { exportProjectToIfc, importProjectFromIfc } from '../engines/bimIfcEngine';
import { triggerFileDownload, validateImportFile } from '../engines/cadIoEngine';

const _upVec = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const BimViewer3D: React.FC = () => {
  const { project, activeFloorId, showAllFloorsIn3D, setShowAllFloorsIn3D, setSelected, importIfcModel, setToast } = useProjectStore();
  const mountRef = useRef<HTMLDivElement>(null);
  const [colorMode, setColorMode] = useState<'ROLE' | 'VELOCITY' | 'PRESSURE'>('ROLE');
  const [showWalls, setShowWalls] = useState(true);
  const [showBeams, setShowBeams] = useState(true);
  const [showClashes, setShowClashes] = useState(true);
  const [showHydrants, setShowHydrants] = useState(true);
  const [showRacks, setShowRacks] = useState(true);
  const [showPumpSkid, setShowPumpSkid] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<'ISO' | 'TOP' | 'FRONT' | 'PUMP'>('ISO');
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  const clashes = useMemo(() => detectInterferences(project), [project]);

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const targetCamRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  // Initialize Three.js renderer once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const isSoftwareGl = detectSoftwareGl();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1019);
    scene.fog = new THREE.Fog(0x0b1019, 45, 130);

    const w = mount.clientWidth || 800;
    const h = mount.clientHeight || 500;
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.2, 250);
    camera.position.set(30, 18, 28);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(w, h);
    mount.appendChild(renderer.domElement);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    // Procedural studio reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Balanced warm key + cool hemisphere + rim light
    const hemi = new THREE.HemisphereLight(0xbcd4f5, 0x1e293b, 0.75);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 1.5);
    key.position.set(28, 36, 22);
    if (!isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -28;
      key.shadow.camera.right = 28;
      key.shadow.camera.top = 28;
      key.shadow.camera.bottom = -28;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x60a5fa, 0.55);
    rim.position.set(-20, 14, -24);
    scene.add(rim);

    // Ground grid & base plate
    const grid = new THREE.GridHelper(64, 32, 0x334155, 0x1a2333);
    grid.position.set(12, -0.04, 7);
    scene.add(grid);

    const modelGroup = new THREE.Group();
    sceneGroupRef.current = modelGroup;
    scene.add(modelGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(12, 2.5, 7);
    controls.minDistance = 4;
    controls.maxDistance = 95;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();
    controlsRef.current = controls;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        // Smooth camera transition if active
        if (targetCamRef.current) {
          const alpha = isSoftwareGl ? 1 : 0.14;
          camera.position.lerp(targetCamRef.current.pos, alpha);
          controls.target.lerp(targetCamRef.current.target, alpha);
          if (camera.position.distanceTo(targetCamRef.current.pos) < 0.08) {
            targetCamRef.current = null;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      targetCamRef.current = null;
    });

    // Raycast selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(modelGroup.children, true);
      for (const h of hits) {
        const ud = h.object.userData;
        if (ud?.pickKind && ud?.pickId) {
          setSelected({ kind: ud.pickKind, id: ud.pickId });
          setHoveredLabel(ud.label ?? ud.pickId);
          return;
        }
      }
      setHoveredLabel(null);
    };
    renderer.domElement.addEventListener('click', onClick);

    const ro = new ResizeObserver(() => {
      const nw = mount.clientWidth;
      const nh = mount.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        requestRender();
      }
    });
    ro.observe(mount);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [setSelected]);

  // Apply camera presets
  useEffect(() => {
    const camPresets = {
      ISO: { pos: new THREE.Vector3(31, 17, 26), target: new THREE.Vector3(12, 2.5, 7) },
      TOP: { pos: new THREE.Vector3(12, 36, 7.01), target: new THREE.Vector3(12, 0, 7) },
      FRONT: { pos: new THREE.Vector3(12, 5.5, 34), target: new THREE.Vector3(12, 3, 7) },
      PUMP: { pos: new THREE.Vector3(-4.2, 3.8, 7.6), target: new THREE.Vector3(-0.3, 1.1, 1.2) },
    };
    targetCamRef.current = camPresets[cameraPreset];
    requestRenderRef.current();
  }, [cameraPreset]);

  // Rebuild 3D geometry cleanly when model or filters change
  useEffect(() => {
    const group = sceneGroupRef.current;
    if (!group) return;

    // Dispose old meshes
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
    }

    const activeFloors = showAllFloorsIn3D ? project.floors : project.floors.filter((f) => f.id === activeFloorId);
    const activeFloorIds = new Set(activeFloors.map((f) => f.id));
    const floorElevMap = new Map(project.floors.map((f) => [f.id, f.elevation]));

    // Reusable materials
    const slabMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88, metalness: 0.05 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8, metalness: 0.05, transparent: true, opacity: 0.28, depthWrite: false });
    const colMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.2 });
    const beamMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.55 });
    const clashMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.65, roughness: 0.3, transparent: true, opacity: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a34f, roughness: 0.25, metalness: 0.9 });
    const redMetalMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.7 });
    const pumpBodyMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.35, metalness: 0.65 });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.48, metalness: 0.2, transparent: true, opacity: 0.52 });

    // Note: CAD (x, y, z_up) maps to Three.js (x, z_up, y)
    // Dynamic per-floor slabs supporting different footprints (e.g., wide podium + narrow tower)
    // plus translucent sloped ceiling planes for SINGLE_SLOPE (1 água) and GABLE (2 águas) roofs.
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.4,
      metalness: 0.1,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const fl of activeFloors) {
      const fZones = project.zones.filter((z) => z.floorId === fl.id);
      const fArch = project.archElements.filter((a) => a.floorId === fl.id);
      const xs: number[] = [];
      const ys: number[] = [];
      fZones.forEach((z) => z.polygon.forEach((pt) => { xs.push(pt.x); ys.push(pt.y); }));
      fArch.forEach((a) => { xs.push(a.x1, a.x2); ys.push(a.y1, a.y2); });
      const minX = xs.length > 0 ? Math.min(...xs) - 0.3 : 0;
      const maxX = xs.length > 0 ? Math.max(...xs) + 0.3 : 24;
      const minY = ys.length > 0 ? Math.min(...ys) - 0.3 : 0;
      const maxY = ys.length > 0 ? Math.max(...ys) + 0.3 : 14;
      const w = Math.max(2, maxX - minX);
      const d = Math.max(2, maxY - minY);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;

      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), slabMat);
      slab.position.set(cx, fl.elevation - 0.07, cy);
      slab.receiveShadow = true;
      group.add(slab);

      const slopeDeg = fl.roofSlopeDeg ?? 0;
      const rType = fl.roofType ?? (slopeDeg > 0.1 ? 'SINGLE_SLOPE' : 'FLAT');
      if (rType !== 'FLAT' && slopeDeg > 0.1) {
        const theta = (Math.min(45, slopeDeg) * Math.PI) / 180;
        const axis = fl.roofRidgeAxis ?? 'X';
        const baseZ = fl.elevation + fl.ceilingHeight;
        if (rType === 'SINGLE_SLOPE') {
          const span = axis === 'X' ? d : w;
          const rise = span * Math.tan(theta);
          const slopeLen = Math.hypot(span, rise);
          const geo = axis === 'X'
            ? new THREE.PlaneGeometry(w, slopeLen)
            : new THREE.PlaneGeometry(slopeLen, d);
          const roof = new THREE.Mesh(geo, roofMat);
          roof.position.set(cx, baseZ + rise / 2, cy);
          if (axis === 'X') {
            roof.rotation.x = -Math.PI / 2 - theta;
          } else {
            roof.rotation.x = -Math.PI / 2;
            roof.rotation.y = theta;
          }
          group.add(roof);
        } else {
          // GABLE (2 águas)
          const halfSpan = (axis === 'X' ? d : w) / 2;
          const rise = halfSpan * Math.tan(theta);
          const slopeLen = Math.hypot(halfSpan, rise);
          for (const side of [-1, 1] as const) {
            const geo = axis === 'X'
              ? new THREE.PlaneGeometry(w, slopeLen)
              : new THREE.PlaneGeometry(slopeLen, d);
            const panel = new THREE.Mesh(geo, roofMat);
            if (axis === 'X') {
              panel.position.set(cx, baseZ + rise / 2, cy + side * (halfSpan / 2));
              panel.rotation.x = -Math.PI / 2 + side * theta;
            } else {
              panel.position.set(cx + side * (halfSpan / 2), baseZ + rise / 2, cy);
              panel.rotation.x = -Math.PI / 2;
              panel.rotation.y = -side * theta;
            }
            group.add(panel);
          }
        }
      }
    }

    // Arch elements
    for (const el of project.archElements) {
      if (!activeFloorIds.has(el.floorId)) continue;
      const baseZ = (floorElevMap.get(el.floorId) ?? 0) + el.elevationBase;
      if (el.type === 'WALL' && showWalls) {
        const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
        const geo = new THREE.BoxGeometry(len, el.height, Math.max(0.15, el.width));
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set((el.x1 + el.x2) / 2, baseZ + el.height / 2, (el.y1 + el.y2) / 2);
        mesh.rotation.y = -Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
        group.add(mesh);
      } else if (el.type === 'COLUMN') {
        const geo = new THREE.BoxGeometry(el.width, el.height, el.width);
        const mesh = new THREE.Mesh(geo, colMat);
        mesh.position.set(el.x1, baseZ + el.height / 2, el.y1);
        mesh.userData = { pickKind: 'ARCH', pickId: el.id, label: `${el.name} (Pilar)` };
        group.add(mesh);
      } else if (el.type === 'BEAM' && showBeams) {
        const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
        const beamGroup = new THREE.Group();
        // Composite I-beam silhouette (web + top & bottom flange)
        const web = new THREE.Mesh(new THREE.BoxGeometry(len, el.height, Math.max(0.08, el.width * 0.35)), beamMat);
        const flangeTop = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, el.width), beamMat);
        flangeTop.position.y = el.height / 2 - 0.025;
        const flangeBot = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, el.width), beamMat);
        flangeBot.position.y = -el.height / 2 + 0.025;
        beamGroup.add(web, flangeTop, flangeBot);
        beamGroup.position.set((el.x1 + el.x2) / 2, baseZ + el.height / 2, (el.y1 + el.y2) / 2);
        beamGroup.rotation.y = -Math.atan2(el.y2 - el.y1, el.x2 - el.x1);
        beamGroup.traverse((o) => { o.userData = { pickKind: 'ARCH', pickId: el.id, label: `${el.name} (Viga)` }; });
        group.add(beamGroup);
      }
    }

    // Pipes
    const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
    const hydro = project.hydraulicResultsValid ? project.hydraulicResults : null;

    for (const pipe of project.pipes) {
      if (!activeFloorIds.has(pipe.floorId)) continue;
      const isHydrant = pipe.networkKind === 'HYDRANT';
      if (isHydrant && !showHydrants) continue;
      const a = nodesById.get(pipe.startNodeId);
      const b = nodesById.get(pipe.endNodeId);
      if (!a || !b) continue;

      const pA = new THREE.Vector3(a.x, a.z, a.y);
      const pB = new THREE.Vector3(b.x, b.z, b.y);
      const dir = new THREE.Vector3().subVectors(pB, pA);
      const len = dir.length();
      if (len < 0.01) continue;

      const spec = getPipeSpec(pipe.material, pipe.nominalDiameterMm);
      const rad = Math.max(isHydrant ? 0.044 : 0.032, (spec.outerDiameterMm / 2000) * 1.45);
      const pRes = hydro?.pipeResults[pipe.id];

      // Hydrant pipes ALWAYS vivid crimson; sprinkler mains deep steel-blue, branches sky-blue
      let colHex = isHydrant
        ? 0xef4444
        : pipe.role === 'RISER' || pipe.role === 'MAIN' || pipe.role === 'CROSS_MAIN'
          ? 0x2563eb
          : 0x38bdf8;
      if (!isHydrant && colorMode === 'VELOCITY' && pRes) {
        colHex = pRes.velocityMs > project.metadata.maxVelocityMs ? 0xef4444 : pRes.velocityMs > 3.5 ? 0xf59e0b : 0x10b981;
      } else if (!isHydrant && colorMode === 'PRESSURE' && pRes) {
        const avgP = (pRes.pressureInBar + pRes.pressureOutBar) / 2;
        colHex = avgP < 0.7 ? 0xef4444 : avgP < 2.5 ? 0xf59e0b : 0x38bdf8;
      }

      const mat = new THREE.MeshStandardMaterial({
        color: colHex,
        roughness: isHydrant ? 0.25 : 0.28,
        metalness: isHydrant ? 0.65 : 0.72,
      });
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 12), mat);
      cyl.position.copy(pA).addScaledVector(dir, 0.5);
      cyl.quaternion.setFromUnitVectors(_upVec, dir.normalize());
      cyl.userData = {
        pickKind: 'PIPE',
        pickId: pipe.id,
        label: `${isHydrant ? '[HIDRANTE] ' : ''}${pipe.tag} · DN${pipe.nominalDiameterMm}${pRes ? ` · ${Math.abs(pRes.flowLmin).toFixed(0)} L/min` : ''}`,
      };
      group.add(cyl);

      // End coupling / flange collar accents on main pipes and hydrant lines
      if ((pipe.role !== 'BRANCH' || isHydrant) && len > 0.6) {
        const collarMat = isHydrant ? colMat : brassMat;
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.38, rad * 1.38, 0.08, 12), collarMat);
        collar.position.copy(pA).addScaledVector(dir, 0.12);
        collar.quaternion.copy(cyl.quaternion);
        group.add(collar);
      }
    }

    // Composite 3D Sprinklers (body + glass bulb + deflector plate)
    for (const spr of project.sprinklers) {
      if (!activeFloorIds.has(spr.floorId)) continue;
      const sg = new THREE.Group();
      const sign = spr.orientation === 'UPRIGHT' ? 1 : -1;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.18, 10), brassMat);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8), spr.activeInRemoteArea ? redMetalMat : brassMat);
      collar.position.y = sign * 0.06;
      const deflector = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 14), brassMat);
      deflector.position.y = sign * 0.14;
      sg.add(stem, collar, deflector);
      sg.position.set(spr.x, spr.elevation, spr.y);
      sg.traverse((o) => {
        o.userData = {
          pickKind: 'SPRINKLER',
          pickId: spr.id,
          label: `${spr.tag} · K${spr.kFactorMetric} ${spr.orientation}`,
        };
      });
      group.add(sg);
    }

    // Detailed Hydrant Cabinets (recessed red box + glass window + hose reel + Storz valve) & Recalque
    if (showHydrants) {
      const recalqueMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.35, transparent: true, opacity: 0.65 });
      const frameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.75 });
      const hoseMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75, metalness: 0.05 });

      for (const hy of project.hydrants ?? []) {
        if (!activeFloorIds.has(hy.floorId)) continue;
        if (hy.kind === 'RECALQUE') {
          const recGroup = new THREE.Group();
          const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.54), frameMat);
          basePlate.position.y = 0.025;
          const recBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.42), recalqueMat);
          recBox.position.y = 0.16;
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 12), brassMat);
          cap.position.y = 0.34;
          recGroup.add(basePlate, recBox, cap);
          recGroup.position.set(hy.x, hy.z, hy.y);
          recGroup.traverse((o) => {
            o.userData = { pickKind: 'EQUIPMENT', pickId: hy.id, label: `${hy.tag} — Hidrante de Recalque (HR)` };
          });
          group.add(recGroup);
        } else {
          const cabGroup = new THREE.Group();
          const w = hy.kind === 'DUPLO' ? 0.9 : 0.6;
          const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.26), redMetalMat);
          const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.95, 0.04), frameMat);
          trim.position.z = 0.12;
          const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.56, 0.03), glassMat);
          glass.position.set(0, 0.06, 0.14);
          // Internal hose reel silhouette
          const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 16), hoseMat);
          reel.rotation.x = Math.PI / 2;
          reel.position.set(-w * 0.12, -0.05, 0.04);
          // Storz angle valve
          const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 10), brassMat);
          valve.position.set(w * 0.22, 0.15, 0.05);
          // Wall riser drop stub
          const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.65, 10), redMetalMat);
          stub.position.set(w * 0.22, 0.72, 0);
          cabGroup.add(body, trim, glass, reel, valve, stub);
          cabGroup.position.set(hy.x, hy.z, hy.y);
          cabGroup.traverse((o) => {
            o.userData = { pickKind: 'EQUIPMENT', pickId: hy.id, label: `${hy.tag} — Abrigo Hidrante (${hy.kind}, NBR 13714)` };
          });
          group.add(cabGroup);
        }
      }
    }

    // Optional Composite Storage Racks (High-Piled Storage)
    if (showRacks && project.storageConfig?.enabled) {
      const sc = project.storageConfig;
      const uprightMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.65 });
      const orangeBeamMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.55 });
      const isPlastic = sc.commodityClass.startsWith('PLASTICO');
      const boxMat = new THREE.MeshStandardMaterial({
        color: isPlastic ? 0xeab308 : 0xb45309,
        roughness: 0.78,
        metalness: 0.04,
      });
      const rackWrapMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.25 });

      const targetFloor = activeFloors[0];
      if (targetFloor) {
        const fZones = project.zones.filter((z) => z.floorId === targetFloor.id);
        let minX = 4;
        let maxX = 20;
        let minY = 2;
        let maxY = 12;
        if (fZones.length > 0) {
          const xs: number[] = [];
          const ys: number[] = [];
          fZones.forEach((z) => z.polygon.forEach((pt) => { xs.push(pt.x); ys.push(pt.y); }));
          minX = Math.min(...xs) + 1.5;
          maxX = Math.max(...xs) - 1.5;
          minY = Math.min(...ys) + 1.5;
          maxY = Math.max(...ys) - 1.5;
        }
        const rackW = Math.min(2.8, Math.max(1.8, (maxX - minX) * 0.22));
        const rackD = Math.max(1.0, Math.min(1.6, sc.rackDepthM || 1.2));
        const aisleW = Math.max(1.8, sc.mainAisleWidthM || 2.4);
        const rackH = Math.max(2.0, Math.min(targetFloor.ceilingHeight - 0.6, sc.rackStructureHeightM || sc.maxStorageHeightM));
        const tiers = Math.max(2, Math.min(6, sc.tierCount || 3));
        const rowPitch = rackD + aisleW;
        const bayPitch = rackW + 0.2;
        const racksGroup = new THREE.Group();

        for (let ry = minY + rackD / 2; ry + rackD / 2 <= maxY; ry += rowPitch) {
          for (let rx = minX; rx + rackW <= maxX; rx += bayPitch) {
            const bay = new THREE.Group();
            // 4 steel uprights
            for (const dx of [0, rackW]) {
              for (const dy of [-rackD / 2, rackD / 2]) {
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, rackH, 0.08), uprightMat);
                post.position.set(dx, rackH / 2, dy);
                bay.add(post);
              }
            }
            // Horizontal orange beams + pallet loads per tier
            for (let t = 0; t < tiers; t++) {
              const tierY = ((t + 0.15) / tiers) * (rackH - 0.2);
              const boxH = Math.max(0.55, ((rackH - 0.4) / tiers) * 0.72);
              for (const dy of [-rackD / 2, rackD / 2]) {
                const beam = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.1, 0.06), orangeBeamMat);
                beam.position.set(rackW / 2, tierY, dy);
                bay.add(beam);
              }
              // Two pallets per bay
              for (let px = 0; px < 2; px++) {
                const cargo = new THREE.Mesh(
                  new THREE.BoxGeometry(rackW * 0.43, boxH, rackD * 0.84),
                  boxMat
                );
                cargo.position.set(rackW * (0.26 + px * 0.48), tierY + boxH / 2 + 0.06, 0);
                bay.add(cargo);
                if (sc.encapsulation !== 'NONE') {
                  const wrap = new THREE.Mesh(
                    new THREE.BoxGeometry(rackW * 0.445, boxH + 0.02, rackD * 0.86),
                    rackWrapMat
                  );
                  wrap.position.copy(cargo.position);
                  bay.add(wrap);
                }
              }
            }
            bay.position.set(rx, targetFloor.elevation, ry);
            bay.traverse((o) => {
              o.userData = {
                pickKind: 'ZONE',
                pickId: fZones[0]?.id ?? 'RACK',
                label: `Rack ${sc.commodityClass} · ${tiers} níveis · Topo ${sc.maxStorageHeightM.toFixed(1)} m`,
              };
            });
            racksGroup.add(bay);
          }
        }
        group.add(racksGroup);
      }
    }

    // Complete 11-Category NFPA 20 Fire Pump Room SKID + Reservoir on P0
    if (showPumpSkid && (activeFloorIds.has('FL-00') || activeFloors.some((f) => f.levelIndex === 0))) {
      const pr = project.pumpRoom;
      const isDieselBackup = (pr?.mainPump2Driver ?? 'DIESEL') === 'DIESEL';

      const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.8 });
      const steelLightMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 });
      const motorBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.65 });
      const dieselYellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.55 });
      const copperMat = new THREE.MeshStandardMaterial({ color: 0xc27849, roughness: 0.25, metalness: 0.9 });
      const whiteDialMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.05 });
      const greenCtrlMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.4, metalness: 0.4 });
      const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.05 });
      const safetyGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x14532d, emissiveIntensity: 0.6, roughness: 0.2 });

      const skidGroup = new THREE.Group();
      skidGroup.position.set(1.2, 0, 1.3);

      // [1] Steel Mounting Skid Base + Vibration Isolators
      const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 2.5), steelDarkMat);
      skidPlate.position.set(0, 0.14, 0);
      skidGroup.add(skidPlate);
      for (const ix of [-2.05, 0, 2.05]) {
        for (const iz of [-1.1, 1.1]) {
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.18), rubberMat);
          pad.position.set(ix, 0.035, iz);
          skidGroup.add(pad);
        }
      }

      // Helper to build an OS&Y gate valve with rising brass stem and red wheel
      const addOsyValve = (x: number, y: number, z: number, label: string) => {
        const vg = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.2), redMetalMat);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 8), brassMat);
        stem.position.y = 0.22;
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 16), redMetalMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.y = 0.25;
        vg.add(body, stem, wheel);
        vg.position.set(x, y, z);
        vg.traverse((o) => { o.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-VALVE', label }; });
        skidGroup.add(vg);
      };

      // Helper to add pressure gauge (dial + brass bezel + needle)
      const addGauge = (x: number, y: number, z: number, label: string) => {
        const gg = new THREE.Group();
        const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), brassMat);
        bezel.rotation.x = Math.PI / 2;
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.045, 16), whiteDialMat);
        dial.rotation.x = Math.PI / 2;
        const needle = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.045, 0.05), redMetalMat);
        needle.rotation.z = 0.5;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), brassMat);
        stem.position.y = -0.1;
        gg.add(bezel, dial, needle, stem);
        gg.position.set(x, y, z);
        gg.traverse((o) => { o.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-GAUGE', label }; });
        skidGroup.add(gg);
      };

      // [2] Main Fire Pump (Electric Motor + Red Volute + Flexible Coupling)
      const mainMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.68, 16), motorBlueMat);
      mainMotor.rotation.z = Math.PI / 2;
      mainMotor.position.set(-1.35, 0.56, 0.35);
      const mainCoupling = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 12), brassMat);
      mainCoupling.rotation.z = Math.PI / 2;
      mainCoupling.position.set(-0.9, 0.56, 0.35);
      const mainVolute = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.26, 18), redMetalMat);
      mainVolute.position.set(-0.62, 0.56, 0.35);
      const mainPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.55), steelDarkMat);
      mainPedestal.position.set(-1.02, 0.28, 0.35);
      skidGroup.add(mainPedestal, mainMotor, mainCoupling, mainVolute);
      [mainMotor, mainVolute].forEach((m) => {
        m.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-MAIN', label: 'Bomba Principal (Elétrica NFPA 20)' };
      });

      // [3] Standby / Backup Pump (Diesel Yellow Engine + Fuel Tank + 2 Batteries + Exhaust OR Electric)
      const bkpDriverMat = isDieselBackup ? dieselYellowMat : motorBlueMat;
      const bkpPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.58), steelDarkMat);
      bkpPedestal.position.set(0.62, 0.28, 0.35);
      const bkpEngine = new THREE.Mesh(
        isDieselBackup ? new THREE.BoxGeometry(0.76, 0.52, 0.46) : new THREE.CylinderGeometry(0.23, 0.23, 0.65, 16),
        bkpDriverMat
      );
      if (!isDieselBackup) bkpEngine.rotation.z = Math.PI / 2;
      bkpEngine.position.set(0.92, 0.58, 0.35);
      const bkpCoupling = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 12), brassMat);
      bkpCoupling.rotation.z = Math.PI / 2;
      bkpCoupling.position.set(0.45, 0.56, 0.35);
      const bkpVolute = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.26, 18), redMetalMat);
      bkpVolute.position.set(0.2, 0.56, 0.35);
      skidGroup.add(bkpPedestal, bkpEngine, bkpCoupling, bkpVolute);
      bkpEngine.userData = {
        pickKind: 'EQUIPMENT',
        pickId: 'CMI-BACKUP',
        label: isDieselBackup ? 'Bomba Reserva (Motor Diesel NFPA 20)' : 'Bomba Reserva (Elétrica / Gerador)',
      };

      if (isDieselBackup) {
        // Elevated Diesel Fuel Tank + Stand
        const fuelTank = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 16), redMetalMat);
        fuelTank.rotation.z = Math.PI / 2;
        fuelTank.position.set(1.52, 1.35, 0.85);
        fuelTank.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-FUEL', label: 'Tanque de Óleo Diesel (Autonomia 8h NFPA 20)' };
        const standL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.45), steelDarkMat);
        standL.position.set(1.22, 0.72, 0.85);
        const standR = standL.clone();
        standR.position.set(1.82, 0.72, 0.85);
        // 2x 12V Starting Batteries
        const bat1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.2), rubberMat);
        bat1.position.set(1.32, 0.34, 0.92);
        const bat2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.2), rubberMat);
        bat2.position.set(1.68, 0.34, 0.92);
        // Vertical Exhaust Silencer Pipe
        const exhPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.9, 10), steelLightMat);
        exhPipe.position.set(0.95, 1.75, 0.2);
        const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.52, 12), steelLightMat);
        muffler.position.set(0.95, 2.05, 0.2);
        skidGroup.add(fuelTank, standL, standR, bat1, bat2, exhPipe, muffler);
      }

      // [4] Jockey Pump (Vertical Multistage Stainless Pressure Maintenance)
      const jockeyBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 14), steelDarkMat);
      jockeyBase.position.set(1.82, 0.29, -0.15);
      const jockeyBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.72, 14), steelLightMat);
      jockeyBarrel.position.set(1.82, 0.72, -0.15);
      const jockeyMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.36, 14), pumpBodyMat);
      jockeyMotor.position.set(1.82, 1.24, -0.15);
      skidGroup.add(jockeyBase, jockeyBarrel, jockeyMotor);
      jockeyMotor.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-JOCKEY', label: 'Bomba Jockey (Manutenção de Pressão)' };

      // [5] Rear Steel Frame + 3 Separate Controllers (Main UL 218, Backup + ATS, Jockey)
      const framePostL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.15, 0.07), steelDarkMat);
      framePostL.position.set(-1.95, 1.22, -1.05);
      const framePostR = framePostL.clone();
      framePostR.position.set(1.95, 1.22, -1.05);
      const frameRail = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.07, 0.07), steelDarkMat);
      frameRail.position.set(0, 2.15, -1.05);
      const frameRailLow = frameRail.clone();
      frameRailLow.position.set(0, 1.05, -1.05);
      skidGroup.add(framePostL, framePostR, frameRail, frameRailLow);

      const ctrlMain = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 0.34), redMetalMat);
      ctrlMain.position.set(-1.15, 1.56, -0.92);
      ctrlMain.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-CTRL-MAIN', label: 'Painel Bomba Principal (UL 218 / NFPA 20)' };
      const ctrlBackup = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.34), motorBlueMat);
      ctrlBackup.position.set(0.1, 1.56, -0.92);
      ctrlBackup.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-CTRL-BKP', label: 'Painel Bomba Reserva + QTA / ATS' };
      const ctrlJockey = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.28), greenCtrlMat);
      ctrlJockey.position.set(1.32, 1.44, -0.92);
      ctrlJockey.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-CTRL-JOCKEY', label: 'Painel Bomba Jockey (Independente)' };
      skidGroup.add(ctrlMain, ctrlBackup, ctrlJockey);

      // Controller indicator LED bars
      for (const [cx, cy] of [[-1.15, 1.88], [0.1, 1.88], [1.32, 1.68]] as Array<[number, number]>) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.02), safetyGreenMat);
        led.position.set(cx, cy, -0.74);
        skidGroup.add(led);
      }

      // Suction & Discharge Manifolds
      const suctionManifold = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.6, 14), redMetalMat);
      suctionManifold.rotation.z = Math.PI / 2;
      suctionManifold.position.set(-0.35, 0.56, 0.92);
      const discManifold = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 3.7, 14), redMetalMat);
      discManifold.rotation.z = Math.PI / 2;
      discManifold.position.set(0.12, 1.15, -0.15);
      skidGroup.add(suctionManifold, discManifold);

      // Vertical risers connecting volutes to discharge manifold
      for (const vx of [-0.62, 0.2]) {
        const riserStub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.62, 12), redMetalMat);
        riserStub.position.set(vx, 0.86, 0.35);
        const crossStub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.55, 12), redMetalMat);
        crossStub.rotation.x = Math.PI / 2;
        crossStub.position.set(vx, 1.15, 0.1);
        skidGroup.add(riserStub, crossStub);
      }

      // [6] 3 Individual Copper Pressure Sensing Lines (from discharge manifold to each controller!)
      for (const sx of [-1.15, 0.1, 1.32]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx, 1.15, -0.15),
          new THREE.Vector3(sx, 1.15, -0.58),
          new THREE.Vector3(sx, 1.35, -0.58),
          new THREE.Vector3(sx, 1.35, -0.78),
        ]);
        const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.014, 6, false), copperMat);
        line.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-SENSING', label: 'Linha de Sensoriamento de Pressão Individual (Cobre)' };
        const checkValve = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 8), brassMat);
        checkValve.rotation.x = Math.PI / 2;
        checkValve.position.set(sx, 1.15, -0.38);
        skidGroup.add(line, checkValve);
      }

      // [7] Valves & Accessories (OS&Y, Check, Relief, Eccentric Reducer, Strainer)
      addOsyValve(-1.62, 0.56, 0.92, 'Válvula Gaveta OS&Y (Sucção)');
      addOsyValve(-0.62, 1.15, -0.15, 'Válvula Gaveta OS&Y (Recalque Principal)');
      addOsyValve(0.2, 1.15, -0.15, 'Válvula Gaveta OS&Y (Recalque Reserva)');
      const eccReducer = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.12, 0.28, 12), redMetalMat);
      eccReducer.rotation.z = Math.PI / 2;
      eccReducer.position.set(-1.1, 0.56, 0.92);
      const strainer = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10), steelDarkMat);
      strainer.rotation.x = Math.PI / 4;
      strainer.position.set(-1.95, 0.5, 0.92);
      strainer.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-STRAINER', label: 'Filtro Y / Crivo de Sucção' };
      const reliefValve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 10), brassMat);
      reliefValve.position.set(0.75, 1.28, -0.15);
      reliefValve.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-RELIEF', label: 'Válvula de Alívio de Pressão / Circulação' };
      skidGroup.add(eccReducer, strainer, reliefValve);

      // [8] Compound Suction & Discharge Pressure Gauges
      addGauge(-1.35, 0.82, 0.92, 'Manômetro Composto de Sucção');
      addGauge(-0.22, 1.38, -0.15, 'Manômetro de Recalque Principal');
      addGauge(1.82, 1.0, -0.15, 'Manômetro Linha Jockey');

      // [9] Test Header Manifold (3 Hose Valves) + Inline Flow Meter
      if (pr?.hasFlowMeter ?? true) {
        const flowMeter = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 14), motorBlueMat);
        flowMeter.rotation.z = Math.PI / 2;
        flowMeter.position.set(-1.45, 1.15, -0.15);
        flowMeter.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-FLOWMETER', label: 'Medidor de Vazão (Linha de Teste NFPA 20)' };
        skidGroup.add(flowMeter);
      }
      for (const tx of [-0.9, -0.55, -0.2]) {
        const hv = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 10), brassMat);
        hv.rotation.x = Math.PI / 2;
        hv.position.set(tx, 1.15, 0.05);
        hv.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-TEST', label: 'Cabeçote de Teste (3 Saídas 2.1/2")' };
        skidGroup.add(hv);
      }

      // [10] Safety Equipment (Emergency Light + CO2 Extinguisher + Sign Plate)
      const emLight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.1), safetyGreenMat);
      emLight.position.set(0, 2.28, -1.0);
      if (pr?.hasCo2Extinguisher ?? true) {
        const co2Cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.62, 12), redMetalMat);
        co2Cyl.position.set(-1.95, 0.54, 0.2);
        co2Cyl.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-CO2', label: 'Extintor CO₂ 6 kg (CMI)' };
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 10), rubberMat);
        horn.position.set(-1.95, 0.9, 0.24);
        horn.rotation.x = Math.PI / 3;
        skidGroup.add(co2Cyl, horn);
      }
      const signPlate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.03), redMetalMat);
      signPlate.position.set(-0.5, 2.28, -0.96);
      signPlate.userData = { pickKind: 'EQUIPMENT', pickId: 'CMI-SIGN', label: 'CASA DE BOMBAS NFPA 20 — SKID COMPLETO' };
      skidGroup.add(emLight, signPlate);

      group.add(skidGroup);

      // [11] Reservoir Water Tank + Flanged Suction Pipe into Skid
      const tankGroup = new THREE.Group();
      const tankBody = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 3.8), tankMat);
      tankBody.position.y = 1.3;
      const tankRim = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.14, 3.98), colMat);
      tankRim.position.y = 2.62;
      const suctionBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 1.8, 12), redMetalMat);
      suctionBridge.rotation.z = Math.PI / 2;
      suctionBridge.position.set(1.6, 0.56, 1.22);
      tankGroup.add(tankBody, tankRim, suctionBridge);
      tankGroup.position.set(-2.9, 0, 1.0);
      tankGroup.traverse((o) => {
        o.userData = { pickKind: 'EQUIPMENT', pickId: 'RTI', label: `RTI Reservatório (${project.reservoir.usableVolumeM3.toFixed(0)} m³)` };
      });
      group.add(tankGroup);
    }

    // Clash markers
    if (showClashes) {
      for (const cl of clashes) {
        if (!activeFloorIds.has(cl.floorId)) continue;
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(cl.severity === 'CRITICA' ? 0.36 : 0.22, 14, 14), clashMat);
        sphere.position.set(cl.location.x, cl.location.z, cl.location.y);
        sphere.userData = { label: `Interferência ${cl.severity}: ${cl.pipeTag} ↔ ${cl.elementName}` };
        group.add(sphere);
      }
    }

    requestRenderRef.current();
  }, [project, activeFloorId, showAllFloorsIn3D, colorMode, showWalls, showBeams, showClashes, showHydrants, showRacks, showPumpSkid, clashes]);

  return (
    <div className="relative w-full h-full bg-[#0B1019] overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />

      {webglLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B1019]/90 text-sm text-[#CBD5E1]">
          Contexto WebGL temporariamente indisponível. Recarregue a vista 3D.
        </div>
      )}

      {/* Minimal Top-Left Spec Strip */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-3 px-3 py-1.5 rounded bg-[#0F1623]/92 border border-[#1E293B] text-xs font-mono text-[#CBD5E1]">
        <span className="font-semibold text-white">BIM 3D</span>
        <span className="text-[#64748B]">·</span>
        <span>{project.pipes.length} tubagens</span>
        <span className="text-[#64748B]">·</span>
        <span>{project.sprinklers.length} sprinklers</span>
        <span className="text-[#64748B]">·</span>
        <span className={clashes.filter((c) => c.severity === 'CRITICA').length > 0 ? 'text-[#F87171]' : 'text-[#34D399]'}>
          {clashes.filter((c) => c.severity === 'CRITICA').length} colisões críticas
        </span>
      </div>

      {hoveredLabel && (
        <div className="pointer-events-none absolute top-3 right-3 px-3 py-1.5 rounded bg-[#0F1623]/92 border border-[#2563EB]/60 text-xs font-mono text-white">
          {hoveredLabel}
        </div>
      )}

      {/* Unified Collapsible Bottom Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 max-w-[94vw] flex flex-col items-center z-10">
        <button
          onClick={() => setDockOpen((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-t bg-[#0F1623]/95 border border-b-0 border-[#263142] text-[11px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockOpen ? 'Ocultar Controlos 3D' : 'Mostrar Controlos 3D'}
        </button>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#0F1623]/95 border border-[#263142] text-xs">
            {/* Camera presets */}
            <div className="flex items-center gap-1 pr-2 border-r border-[#1E293B]">
              {(['ISO', 'TOP', 'FRONT', 'PUMP'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setCameraPreset(p)}
                  className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${cameraPreset === p ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-white'}`}
                >
                  {p === 'ISO' ? 'Isométrica' : p === 'TOP' ? 'Planta' : p === 'FRONT' ? 'Alçado' : 'Casa Bombas'}
                </button>
              ))}
            </div>

            {/* Color mode */}
            <div className="flex items-center gap-1 pr-2 border-r border-[#1E293B]">
              {(['ROLE', 'VELOCITY', 'PRESSURE'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setColorMode(m)}
                  className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${colorMode === m ? 'bg-[#1E293B] text-[#38BDF8]' : 'text-[#94A3B8] hover:text-white'}`}
                >
                  {m === 'ROLE' ? 'Tipo' : m === 'VELOCITY' ? 'Velocidade' : 'Pressão'}
                </button>
              ))}
            </div>

            {/* Layer toggles */}
            <button onClick={() => setShowAllFloorsIn3D(!showAllFloorsIn3D)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showAllFloorsIn3D ? 'text-[#38BDF8]' : 'text-[#64748B]'}`}>
              {showAllFloorsIn3D ? 'Todos os Pisos' : 'Apenas Piso Ativo'}
            </button>
            <button onClick={() => setShowWalls(!showWalls)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showWalls ? 'text-[#E2E8F0]' : 'text-[#64748B]'}`}>
              Paredes
            </button>
            <button onClick={() => setShowBeams(!showBeams)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showBeams ? 'text-[#F59E0B]' : 'text-[#64748B]'}`}>
              Vigas
            </button>
            <button onClick={() => setShowClashes(!showClashes)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showClashes ? 'text-[#EF4444]' : 'text-[#64748B]'}`}>
              Colisões
            </button>
            <button onClick={() => setShowHydrants(!showHydrants)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showHydrants ? 'text-[#FCA5A5]' : 'text-[#64748B]'}`}>
              Hidrantes
            </button>
            <button onClick={() => setShowRacks(!showRacks)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showRacks ? 'text-[#FB923C]' : 'text-[#64748B]'}`}>
              Racks
            </button>
            <button onClick={() => setShowPumpSkid(!showPumpSkid)} className={`px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${showPumpSkid ? 'text-[#34D399]' : 'text-[#64748B]'}`}>
              CMI Skid
            </button>

            {/* IFC exports & import */}
            <div className="flex items-center gap-1 pl-2 border-l border-[#1E293B]">
              <button
                onClick={() => triggerFileDownload(`${project.metadata.code}_IFC4.ifc`, exportProjectToIfc(project, 'IFC4'))}
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-[#1E293B] text-white hover:bg-[#334155] whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3 h-3" /> IFC 4
              </button>
              <button
                onClick={() => triggerFileDownload(`${project.metadata.code}_IFC2x3.ifc`, exportProjectToIfc(project, 'IFC2X3'))}
                className="px-2 py-1 rounded text-[11px] bg-[#1E293B] text-[#CBD5E1] hover:text-white whitespace-nowrap cursor-pointer"
              >
                IFC 2x3
              </button>
              <label className="flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-[#064E3B]/70 border border-[#10B981]/50 text-[#A7F3D0] hover:bg-[#065F46] whitespace-nowrap cursor-pointer">
                <Upload className="w-3 h-3" /> Importar IFC
                <input
                  type="file"
                  accept=".ifc"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const text = String(reader.result ?? '');
                      const check = validateImportFile(text, 'IFC');
                      if (!check.valid) {
                        setToast({ text: check.error ?? 'Ficheiro IFC inválido.', tone: 'error' });
                        return;
                      }
                      const parsed = importProjectFromIfc(text);
                      importIfcModel(parsed);
                    };
                    reader.readAsText(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
