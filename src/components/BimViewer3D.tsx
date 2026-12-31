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
      PUMP: { pos: new THREE.Vector3(-4.5, 4.5, 8.5), target: new THREE.Vector3(0.4, 1.4, 1.0) },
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
      const a = nodesById.get(pipe.startNodeId);
      const b = nodesById.get(pipe.endNodeId);
      if (!a || !b) continue;

      const pA = new THREE.Vector3(a.x, a.z, a.y);
      const pB = new THREE.Vector3(b.x, b.z, b.y);
      const dir = new THREE.Vector3().subVectors(pB, pA);
      const len = dir.length();
      if (len < 0.01) continue;

      const spec = getPipeSpec(pipe.material, pipe.nominalDiameterMm);
      const rad = Math.max(0.032, (spec.outerDiameterMm / 2000) * 1.45);
      const pRes = hydro?.pipeResults[pipe.id];

      let colHex = pipe.role === 'RISER' || pipe.role === 'MAIN' || pipe.role === 'CROSS_MAIN' ? 0xdc2626 : 0x38bdf8;
      if (colorMode === 'VELOCITY' && pRes) {
        colHex = pRes.velocityMs > project.metadata.maxVelocityMs ? 0xef4444 : pRes.velocityMs > 3.5 ? 0xf59e0b : 0x10b981;
      } else if (colorMode === 'PRESSURE' && pRes) {
        const avgP = (pRes.pressureInBar + pRes.pressureOutBar) / 2;
        colHex = avgP < 0.7 ? 0xef4444 : avgP < 2.5 ? 0xf59e0b : 0x38bdf8;
      }

      const mat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.28, metalness: 0.72 });
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 12), mat);
      cyl.position.copy(pA).addScaledVector(dir, 0.5);
      cyl.quaternion.setFromUnitVectors(_upVec, dir.normalize());
      cyl.userData = {
        pickKind: 'PIPE',
        pickId: pipe.id,
        label: `${pipe.tag} · DN${pipe.nominalDiameterMm}${pRes ? ` · ${Math.abs(pRes.flowLmin).toFixed(0)} L/min` : ''}`,
      };
      group.add(cyl);

      // End coupling collar accents on main pipes
      if (pipe.role !== 'BRANCH' && len > 0.6) {
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.32, rad * 1.32, 0.08, 12), brassMat);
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

    // Hydrants (Brazilian recessed wall cabinets 60x90x25 cm + ground recalque box)
    const recalqueMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 });
    for (const hy of project.hydrants ?? []) {
      if (!activeFloorIds.has(hy.floorId)) continue;
      if (hy.kind === 'RECALQUE') {
        const recBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.45), recalqueMat);
        recBox.position.set(hy.x, hy.z, hy.y);
        recBox.userData = { pickKind: 'EQUIPMENT', pickId: hy.id, label: `${hy.tag} — Hidrante de Recalque` };
        group.add(recBox);
      } else {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.25), redMetalMat);
        cab.position.set(hy.x, hy.z, hy.y);
        cab.userData = { pickKind: 'EQUIPMENT', pickId: hy.id, label: `${hy.tag} — Abrigo de Hidrante (${hy.kind})` };
        group.add(cab);
      }
    }

    // Composite Pump & Reservoir on P0
    if (activeFloorIds.has('FL-00') || activeFloors.some((f) => f.levelIndex === 0)) {
      const pumpGroup = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.25, 0.8), colMat);
      base.position.y = 0.125;
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 16), pumpBodyMat);
      motor.rotation.z = Math.PI / 2;
      motor.position.set(-0.28, 0.54, 0);
      const volute = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.32, 16), redMetalMat);
      volute.position.set(0.36, 0.54, 0);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.65, 12), redMetalMat);
      disc.position.set(0.36, 0.92, 0);
      pumpGroup.add(base, motor, volute, disc);
      pumpGroup.position.set(0.8, 0, 0.8);
      group.add(pumpGroup);

      // Reservoir tank
      const tankGroup = new THREE.Group();
      const tankBody = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 3.8), tankMat);
      tankBody.position.y = 1.2;
      const tankRim = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.12, 3.95), colMat);
      tankRim.position.y = 2.42;
      tankGroup.add(tankBody, tankRim);
      tankGroup.position.set(-2.3, 0, 1.0);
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
  }, [project, activeFloorId, showAllFloorsIn3D, colorMode, showWalls, showBeams, showClashes, clashes]);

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
