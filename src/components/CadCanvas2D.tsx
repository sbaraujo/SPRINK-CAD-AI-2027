import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Maximize2,
  MousePointer2,
  Hand,
  Grid3x3,
  Magnet,
  Compass,
  Trash2,
  Square,
  Minus,
  Columns3,
  Crosshair,
  GitBranch,
  Ruler,
  Type,
  Download,
  Pentagon,
  Scan,
  Layers,
  Flame,
  Sparkles,
  Scissors,
  Box,
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { applyOrthoConstraint, dist2D, pointInPolygon, snapToGrid } from '../engines/geometry';
import { exportFloorToDxf, exportFloorToSvg, triggerFileDownload } from '../engines/cadIoEngine';
import { countNonOrthogonalPipes } from '../engines/pipeRouting';
import { CadIsometricView, CadSectionView } from './CadProjectionViews';
import type { CadTool, NetworkTopologyType, Point2D, SprinklerOrientation } from '../types/projectModel';

const TOOLS: Array<{ id: CadTool; label: string; icon: React.ComponentType<{ className?: string }>; shortcut?: string }> = [
  { id: 'SELECT', label: 'Selecionar', icon: MousePointer2, shortcut: 'V' },
  { id: 'PAN', label: 'Pan', icon: Hand, shortcut: 'H' },
  { id: 'WALL', label: 'Parede', icon: Minus },
  { id: 'BEAM', label: 'Viga', icon: Minus },
  { id: 'COLUMN', label: 'Pilar', icon: Columns3 },
  { id: 'ZONE', label: 'Zona Ret.', icon: Square },
  { id: 'ZONE_POLY', label: 'Zona Polig.', icon: Pentagon },
  { id: 'REMOTE_AREA', label: 'Área Remota', icon: Scan },
  { id: 'SPRINKLER', label: 'Sprinkler', icon: Crosshair },
  { id: 'HYDRANT', label: 'Hidrante', icon: Flame },
  { id: 'PIPE', label: 'Tubagem', icon: GitBranch },
  { id: 'DIMENSION', label: 'Cota', icon: Ruler },
  { id: 'TEXT', label: 'Texto', icon: Type },
  { id: 'DELETE', label: 'Apagar', icon: Trash2 },
];

export const CadCanvas2D: React.FC = () => {
  const {
    project,
    activeFloorId,
    overlayFloorId,
    activeTool,
    selected,
    gridVisible,
    snapEnabled,
    orthoEnabled,
    osnapEnabled,
    gridStepM,
    setOverlayFloorId,
    setActiveTool,
    setSelected,
    toggleGrid,
    toggleSnap,
    toggleOrtho,
    toggleOsnap,
    addArchElement,
    addZone,
    updateZonePolygon,
    addSprinkler,
    addHydrant,
    moveSprinkler,
    addPipeBetweenPoints,
    addAnnotation,
    deleteSelected,
    setFloorUnderlay,
    setFloorRemoteArea,
    scaleFloorArchElements,
    enforceOrthogonal90,
    autoRouteCompleteNetwork,
    setToast,
  } = useProjectStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const underlayImgRef = useRef<HTMLImageElement | null>(null);

  const [viewMode, setViewMode] = useState<'PLAN' | 'SECTION' | 'ISO'>('PLAN');
  const [view, setView] = useState({ cx: 12, cy: 7, scale: 34 }); // px per meter
  const [cursorWorld, setCursorWorld] = useState<Point2D>({ x: 0, y: 0 });
  const [draftStart, setDraftStart] = useState<Point2D | null>(null);
  const [polyDraft, setPolyDraft] = useState<Point2D[]>([]);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ sx: number; sy: number; cx: number; cy: number } | null>(null);
  const draggingSpkRef = useRef<string | null>(null);
  const draggingZoneRef = useRef<{
    zoneId: string;
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';
    startWorld: Point2D;
    origBounds: { minX: number; maxX: number; minY: number; maxY: number };
  } | null>(null);
  const rectDragStartedRef = useRef(false);
  const [calibrationDialog, setCalibrationDialog] = useState<{
    mode: 'UNDERLAY' | 'VECTOR';
    distPx: number;
    measuredMeters: number;
    realDistM: string;
  } | null>(null);
  const [autoNetModal, setAutoNetModal] = useState<{
    ceilingHeightM: string;
    installationDropM: string;
    orientation: SprinklerOrientation;
    kFactor: number;
    sprinklerTopology: NetworkTopologyType;
    hydrantTopology: NetworkTopologyType;
  } | null>(null);

  const activeFloor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];
  const overlayFloor = overlayFloorId && overlayFloorId !== activeFloorId
    ? project.floors.find((f) => f.id === overlayFloorId) ?? null
    : null;
  const layerMap = new Map(project.layers.map((l) => [l.id, l]));
  const isVisible = (id: string) => layerMap.get(id as never)?.visible !== false;

  // Load underlay image when present
  useEffect(() => {
    const u = activeFloor?.underlay;
    if (!u?.dataUrl) {
      underlayImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      underlayImgRef.current = img;
    };
    img.src = u.dataUrl;
  }, [activeFloor?.underlay?.dataUrl]);

  const zoomExtents = useCallback(() => {
    const cont = containerRef.current;
    if (!cont) return;
    const xs: number[] = [];
    const ys: number[] = [];
    project.archElements.filter((e) => e.floorId === activeFloorId).forEach((e) => { xs.push(e.x1, e.x2); ys.push(e.y1, e.y2); });
    project.zones.filter((z) => z.floorId === activeFloorId).forEach((z) => z.polygon.forEach((p) => { xs.push(p.x); ys.push(p.y); }));
    project.sprinklers.filter((s) => s.floorId === activeFloorId).forEach((s) => { xs.push(s.x); ys.push(s.y); });
    if (xs.length === 0) {
      setView({ cx: 12, cy: 7, scale: 34 });
      return;
    }
    const minX = Math.min(...xs) - 2.5;
    const maxX = Math.max(...xs) + 2.5;
    const minY = Math.min(...ys) - 2.5;
    const maxY = Math.max(...ys) + 2.5;
    const sx = cont.clientWidth / Math.max(1, maxX - minX);
    const sy = cont.clientHeight / Math.max(1, maxY - minY);
    setView({
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      scale: Math.max(6, Math.min(120, Math.min(sx, sy) * 0.88)),
    });
  }, [project.archElements, project.zones, project.sprinklers, activeFloorId]);

  useEffect(() => {
    zoomExtents();
  }, [activeFloorId]);

  const worldToScreen = useCallback(
    (wx: number, wy: number, w: number, h: number) => ({
      x: w / 2 + (wx - view.cx) * view.scale,
      y: h / 2 - (wy - view.cy) * view.scale,
    }),
    [view]
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number, w: number, h: number): Point2D => ({
      x: view.cx + (sx - w / 2) / view.scale,
      y: view.cy - (sy - h / 2) / view.scale,
    }),
    [view]
  );

  const applySnaps = useCallback(
    (raw: Point2D, anchor?: Point2D | null): Point2D => {
      let pt = { ...raw };
      // OSNAP to nodes, sprinklers, wall endpoints
      if (osnapEnabled) {
        const tol = 10 / view.scale;
        let bestD = tol;
        const test = (tx: number, ty: number) => {
          const d = Math.hypot(tx - raw.x, ty - raw.y);
          if (d < bestD) {
            bestD = d;
            pt = { x: tx, y: ty };
          }
        };
        project.nodes.filter((n) => n.floorId === activeFloorId).forEach((n) => test(n.x, n.y));
        project.sprinklers.filter((s) => s.floorId === activeFloorId).forEach((s) => test(s.x, s.y));
        project.archElements.filter((a) => a.floorId === activeFloorId).forEach((a) => {
          test(a.x1, a.y1);
          test(a.x2, a.y2);
        });
        if (bestD < tol) return pt;
      }
      if (snapEnabled) pt = snapToGrid(pt, gridStepM);
      if (orthoEnabled && anchor) pt = applyOrthoConstraint(anchor, pt);
      return pt;
    },
    [osnapEnabled, snapEnabled, orthoEnabled, gridStepM, view.scale, project.nodes, project.sprinklers, project.archElements, activeFloorId]
  );

  // Main render
  useEffect(() => {
    const canvas = canvasRef.current;
    const cont = containerRef.current;
    if (!canvas || !cont) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cont.clientWidth;
    const h = cont.clientHeight;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#090D14';
    ctx.fillRect(0, 0, w, h);

    // 1. Grid
    if (gridVisible) {
      const majorStep = view.scale < 14 ? 5 : view.scale < 28 ? 2 : 1;
      const minX = Math.floor(view.cx - w / (2 * view.scale)) - 1;
      const maxX = Math.ceil(view.cx + w / (2 * view.scale)) + 1;
      const minY = Math.floor(view.cy - h / (2 * view.scale)) - 1;
      const maxY = Math.ceil(view.cy + h / (2 * view.scale)) + 1;

      ctx.lineWidth = 1;
      for (let gx = minX; gx <= maxX; gx++) {
        const sx = worldToScreen(gx, 0, w, h).x;
        ctx.strokeStyle = gx % majorStep === 0 ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.04)';
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.stroke();
      }
      for (let gy = minY; gy <= maxY; gy++) {
        const sy = worldToScreen(0, gy, w, h).y;
        ctx.strokeStyle = gy % majorStep === 0 ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.04)';
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
        ctx.stroke();
      }

      // Origin axes
      const origin = worldToScreen(0, 0, w, h);
      ctx.strokeStyle = 'rgba(239,68,68,0.4)';
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(origin.x + 28, origin.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(16,185,129,0.4)';
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(origin.x, origin.y - 28);
      ctx.stroke();
    }

    // 2. Underlay blueprint
    const underlay = activeFloor?.underlay;
    if (underlay && underlayImgRef.current && isVisible('UNDERLAY')) {
      ctx.save();
      ctx.globalAlpha = underlay.opacity;
      const topLeft = worldToScreen(underlay.offsetX, underlay.offsetY + underlay.heightPx * underlay.scaleMetersPerPx, w, h);
      const drawW = underlay.widthPx * underlay.scaleMetersPerPx * view.scale;
      const drawH = underlay.heightPx * underlay.scaleMetersPerPx * view.scale;
      ctx.translate(topLeft.x + drawW / 2, topLeft.y + drawH / 2);
      ctx.rotate((-underlay.rotationDeg * Math.PI) / 180);
      ctx.drawImage(underlayImgRef.current, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    // 2b. Multi-level overlay (reference floor behind active floor)
    if (overlayFloor) {
      const dz = activeFloor.elevation - overlayFloor.elevation;
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.setLineDash([7, 5]);
      for (const oz of project.zones.filter((zo) => zo.floorId === overlayFloor.id)) {
        if (oz.polygon.length < 3) continue;
        ctx.beginPath();
        oz.polygon.forEach((pt, idx) => {
          const sp = worldToScreen(pt.x, pt.y, w, h);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(168,85,247,0.08)';
        ctx.fill();
        ctx.strokeStyle = '#C084FC';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.setLineDash([4, 4]);
      for (const oel of project.archElements.filter((a) => a.floorId === overlayFloor.id)) {
        if (oel.type === 'COLUMN') {
          const sp = worldToScreen(oel.x1, oel.y1, w, h);
          const sPx = Math.max(4, oel.width * view.scale);
          ctx.fillStyle = '#A855F7';
          ctx.fillRect(sp.x - sPx / 2, sp.y - sPx / 2, sPx, sPx);
        } else {
          const oa = worldToScreen(oel.x1, oel.y1, w, h);
          const ob = worldToScreen(oel.x2, oel.y2, w, h);
          ctx.beginPath();
          ctx.moveTo(oa.x, oa.y);
          ctx.lineTo(ob.x, ob.y);
          ctx.strokeStyle = '#A855F7';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 0.85;
      ctx.setLineDash([]);
      ctx.fillStyle = '#D8B4FE';
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      const firstZ = project.zones.find((zo) => zo.floorId === overlayFloor.id);
      if (firstZ && firstZ.polygon.length > 0) {
        const anchorPt = firstZ.polygon[0];
        const sp = worldToScreen(anchorPt.x, anchorPt.y, w, h);
        ctx.fillText(`SOBREPOSIÇÃO: ${overlayFloor.code} (Δz=${dz >= 0 ? '+' : ''}${dz.toFixed(2)} m)`, sp.x + 6, sp.y - 6);
      }
      ctx.restore();
    }

    // 3. Compartment Zones
    if (isVisible('ZONES')) {
      for (const z of project.zones.filter((zo) => zo.floorId === activeFloorId)) {
        if (z.polygon.length < 3) continue;
        const isSel = selected?.kind === 'ZONE' && selected.id === z.id;
        ctx.beginPath();
        z.polygon.forEach((pt, idx) => {
          const sp = worldToScreen(pt.x, pt.y, w, h);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fillStyle = isSel ? 'rgba(37,99,235,0.16)' : 'rgba(37,99,235,0.06)';
        ctx.fill();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = isSel ? '#60A5FA' : 'rgba(56,189,248,0.4)';
        ctx.lineWidth = isSel ? 2 : 1.2;
        ctx.stroke();
        ctx.setLineDash([]);

        const c = z.polygon.reduce((acc, p) => ({ x: acc.x + p.x / z.polygon.length, y: acc.y + p.y / z.polygon.length }), { x: 0, y: 0 });
        const cp = worldToScreen(c.x, c.y, w, h);
        const isZoneSel = selected?.kind === 'ZONE' && selected.id === z.id;
        ctx.fillStyle = isZoneSel ? '#FFFFFF' : 'rgba(148,163,184,0.65)';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        const xsZ = z.polygon.map((p) => p.x);
        const ysZ = z.polygon.map((p) => p.y);
        const minXZ = Math.min(...xsZ);
        const maxXZ = Math.max(...xsZ);
        const minYZ = Math.min(...ysZ);
        const maxYZ = Math.max(...ysZ);
        ctx.fillText(`${z.name} · ${(maxXZ - minXZ).toFixed(1)}×${(maxYZ - minYZ).toFixed(1)}m (${z.areaM2.toFixed(0)} m²)`, cp.x, cp.y + 4);

        // 8 Interactive Drag-to-Expand Resize Handles when zone is selected
        if (isZoneSel) {
          const midX = (minXZ + maxXZ) / 2;
          const midY = (minYZ + maxYZ) / 2;
          const handles: Array<{ x: number; y: number }> = [
            { x: minXZ, y: maxYZ },
            { x: midX, y: maxYZ },
            { x: maxXZ, y: maxYZ },
            { x: maxXZ, y: midY },
            { x: maxXZ, y: minYZ },
            { x: midX, y: minYZ },
            { x: minXZ, y: minYZ },
            { x: minXZ, y: midY },
          ];
          const bMin = worldToScreen(minXZ, maxYZ, w, h);
          const bMax = worldToScreen(maxXZ, minYZ, w, h);
          ctx.save();
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(bMin.x, bMin.y, bMax.x - bMin.x, bMax.y - bMin.y);
          ctx.setLineDash([]);
          handles.forEach((hp) => {
            const sp = worldToScreen(hp.x, hp.y, w, h);
            ctx.fillStyle = '#0B0F17';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 2;
            ctx.fillRect(sp.x - 5, sp.y - 5, 10, 10);
            ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);
          });
          ctx.restore();
        }
      }
    }

    // 3b. Remote Calculation Area polygon
    if (activeFloor?.remoteAreaPolygon && activeFloor.remoteAreaPolygon.length >= 3) {
      const rp = activeFloor.remoteAreaPolygon;
      ctx.save();
      ctx.beginPath();
      rp.forEach((pt, idx) => {
        const sp = worldToScreen(pt.x, pt.y, w, h);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(245,158,11,0.10)';
      ctx.fill();
      ctx.setLineDash([8, 4]);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      let area2 = 0;
      for (let i = 0; i < rp.length; i++) {
        const j = (i + 1) % rp.length;
        area2 += rp[i].x * rp[j].y - rp[j].x * rp[i].y;
      }
      const remArea = Math.abs(area2) / 2;
      const topPt = rp.reduce((best, p) => (p.y > best.y ? p : best), rp[0]);
      const tp = worldToScreen(topPt.x, topPt.y, w, h);
      ctx.fillStyle = '#090D14';
      const remLabel = `ÁREA REMOTA: ${remArea.toFixed(1)} m²`;
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(remLabel).width;
      ctx.fillRect(tp.x - 4, tp.y - 16, tw + 8, 13);
      ctx.fillStyle = '#FCD34D';
      ctx.textAlign = 'left';
      ctx.fillText(remLabel, tp.x, tp.y - 6);
      ctx.restore();
    }

    // 4. Architectural Elements
    for (const el of project.archElements.filter((a) => a.floorId === activeFloorId)) {
      if (!isVisible(el.layerId)) continue;
      const isSel = selected?.kind === 'ARCH' && selected.id === el.id;
      if (el.type === 'COLUMN') {
        const sp = worldToScreen(el.x1, el.y1, w, h);
        const sPx = Math.max(6, el.width * view.scale);
        ctx.fillStyle = isSel ? '#60A5FA' : '#475569';
        ctx.fillRect(sp.x - sPx / 2, sp.y - sPx / 2, sPx, sPx);
        ctx.strokeStyle = isSel ? '#FFFFFF' : '#94A3B8';
        ctx.lineWidth = 1;
        ctx.strokeRect(sp.x - sPx / 2, sp.y - sPx / 2, sPx, sPx);
      } else {
        const a = worldToScreen(el.x1, el.y1, w, h);
        const b = worldToScreen(el.x2, el.y2, w, h);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        if (el.type === 'BEAM') {
          ctx.setLineDash([8, 5]);
          ctx.strokeStyle = isSel ? '#FDE68A' : '#F59E0B';
          ctx.lineWidth = Math.max(2, el.width * view.scale * 0.65);
        } else if (el.type === 'DOOR') {
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = isSel ? '#FFFFFF' : '#CBD5E1';
          ctx.lineWidth = 3;
        } else {
          ctx.setLineDash([]);
          ctx.strokeStyle = isSel ? '#FFFFFF' : '#94A3B8';
          ctx.lineWidth = Math.max(2.5, el.width * view.scale);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 5. Pipes
    const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
    const hydro = project.hydraulicResultsValid ? project.hydraulicResults : null;

    for (const pipe of project.pipes.filter((p) => p.floorId === activeFloorId)) {
      const layerKey = pipe.role === 'BRANCH' ? 'PIPES_BRANCH' : 'PIPES_MAIN';
      if (!isVisible(layerKey)) continue;
      const aNode = nodesById.get(pipe.startNodeId);
      const bNode = nodesById.get(pipe.endNodeId);
      if (!aNode || !bNode) continue;
      const a = worldToScreen(aNode.x, aNode.y, w, h);
      const b = worldToScreen(bNode.x, bNode.y, w, h);
      const isSel = selected?.kind === 'PIPE' && selected.id === pipe.id;
      const pRes = hydro?.pipeResults[pipe.id];

      const isHydrant = pipe.networkKind === 'HYDRANT';
      let stroke = isHydrant ? '#EF4444' : pipe.role === 'BRANCH' ? '#0EA5E9' : '#38BDF8';
      if (!isHydrant && pRes?.status === 'HIGH_VELOCITY') stroke = '#F59E0B';
      if (!isHydrant && pRes?.status === 'EXCESSIVE_LOSS') stroke = '#EF4444';
      if (isSel) stroke = '#FFFFFF';

      ctx.beginPath();
      if (isHydrant && pipe.role === 'BRANCH') ctx.setLineDash([7, 3]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = isSel ? 6 : Math.max(isHydrant ? 2.8 : 2, pipe.nominalDiameterMm / 24);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]);

      if (view.scale >= 22 && Math.hypot(b.x - a.x, b.y - a.y) > 42) {
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        ctx.fillStyle = '#090D14';
        const prefix = isHydrant ? 'H-' : '';
        const label =
          !isHydrant && pRes && Math.abs(pRes.flowLmin) > 1
            ? `DN${pipe.nominalDiameterMm} · ${Math.abs(pRes.flowLmin).toFixed(0)}`
            : `${prefix}DN${pipe.nominalDiameterMm}`;
        ctx.font = '500 10px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(label).width;
        ctx.fillRect(mx - tw / 2 - 3, my - 13, tw + 6, 12);
        ctx.fillStyle = isSel ? '#FFFFFF' : isHydrant ? '#FCA5A5' : '#BAE6FD';
        ctx.textAlign = 'center';
        ctx.fillText(label, mx, my - 4);
      }
    }

    // 6. Equipment
    if (isVisible('EQUIPMENT')) {
      for (const eq of project.equipment.filter((e) => e.floorId === activeFloorId)) {
        const sp = worldToScreen(eq.x, eq.y, w, h);
        ctx.fillStyle = eq.type === 'PUMP' ? '#10B981' : eq.type === 'RESERVOIR' ? '#2563EB' : '#F59E0B';
        ctx.strokeStyle = '#E6ECF4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(sp.x - 9, sp.y - 9, 18, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 9px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(eq.tag, sp.x, sp.y + 20);
      }
    }

    // 7. Sprinklers
    if (isVisible('SPRINKLERS')) {
      for (const spr of project.sprinklers.filter((s) => s.floorId === activeFloorId)) {
        const sp = worldToScreen(spr.x, spr.y, w, h);
        const isSel = selected?.kind === 'SPRINKLER' && selected.id === spr.id;
        const nObj = project.nodes.find((n) => n.sprinklerId === spr.id);
        const nRes = nObj && hydro ? hydro.nodeResults[nObj.id] : undefined;

        // Subtle coverage ring for selected sprinkler
        if (isSel) {
          const rPx = Math.sqrt(spr.coverageAreaM2 / Math.PI) * view.scale;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(239,68,68,0.08)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(239,68,68,0.45)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        const r = Math.max(5, Math.min(9, view.scale * 0.2));
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
        ctx.fillStyle = spr.activeInRemoteArea ? '#EF4444' : '#334155';
        ctx.fill();
        ctx.strokeStyle = isSel ? '#FFFFFF' : nRes?.status === 'LOW_PRESSURE' ? '#F59E0B' : '#FCA5A5';
        ctx.lineWidth = isSel ? 2.5 : 1.5;
        ctx.stroke();

        // Crosshairs inside sprinkler
        ctx.beginPath();
        ctx.moveTo(sp.x - r * 0.7, sp.y);
        ctx.lineTo(sp.x + r * 0.7, sp.y);
        ctx.moveTo(sp.x, sp.y - r * 0.7);
        ctx.lineTo(sp.x, sp.y + r * 0.7);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (view.scale >= 20) {
          ctx.fillStyle = isSel ? '#FFFFFF' : '#E2E8F0';
          ctx.font = '500 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'left';
          const tagTxt = nRes && spr.activeInRemoteArea ? `${spr.tag} (${nRes.pressureBar.toFixed(1)}b)` : spr.tag;
          ctx.fillText(tagTxt, sp.x + r + 3, sp.y + 3);
        }
      }
    }

    // 7b. Hydrants (NBR 13434-2 symbol + 30 m coverage ring when tool active)
    if (isVisible('HYDRANTS')) {
      for (const hy of (project.hydrants ?? []).filter((hItem) => hItem.floorId === activeFloorId)) {
        const sp = worldToScreen(hy.x, hy.y, w, h);
        const isRecalque = hy.kind === 'RECALQUE';

        if (!isRecalque && activeTool === 'HYDRANT') {
          const rCov = 30 * view.scale;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rCov, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(239,68,68,0.035)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(239,68,68,0.28)';
          ctx.setLineDash([6, 6]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        const sz = Math.max(8, Math.min(13, view.scale * 0.34));
        ctx.fillStyle = isRecalque ? '#F59E0B' : '#DC2626';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(sp.x - sz, sp.y - sz, sz * 2, sz * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sz * 0.55, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 8px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(isRecalque ? 'HR' : 'H', sp.x, sp.y + 2.8);

        if (view.scale >= 14) {
          ctx.fillStyle = isRecalque ? '#FCD34D' : '#FCA5A5';
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(hy.tag, sp.x + sz + 4, sp.y + 3.5);
        }
      }
    }

    // 8. Annotations & Dimensions
    for (const ann of project.annotations.filter((a) => a.floorId === activeFloorId)) {
      if (ann.type === 'TEXT' && isVisible('ANNOTATIONS')) {
        const sp = worldToScreen(ann.x1, ann.y1, w, h);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ann.text ?? '', sp.x, sp.y);
      } else if (ann.type === 'DIMENSION' && ann.x2 !== undefined && ann.y2 !== undefined && isVisible('DIMENSIONS')) {
        const a = worldToScreen(ann.x1, ann.y1, w, h);
        const b = worldToScreen(ann.x2, ann.y2, w, h);
        ctx.strokeStyle = '#A78BFA';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const d = Math.hypot(ann.x2 - ann.x1, ann.y2 - ann.y1);
        ctx.fillStyle = '#C4B5FD';
        ctx.font = '500 10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${d.toFixed(2)} m`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 4);
      }
    }

    // 9. Draft rubber-band (strict 90° L-shaped preview for PIPE tool)
    if (draftStart) {
      const a = worldToScreen(draftStart.x, draftStart.y, w, h);
      const b = worldToScreen(cursorWorld.x, cursorWorld.y, w, h);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = activeTool === 'CALIBRATE' ? '#10B981' : activeTool === 'REMOTE_AREA' ? '#F59E0B' : '#38BDF8';
      ctx.lineWidth = 2;
      if (activeTool === 'ZONE' || activeTool === 'REMOTE_AREA') {
        ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        const dx = Math.abs(cursorWorld.x - draftStart.x);
        const dy = Math.abs(cursorWorld.y - draftStart.y);
        ctx.fillStyle = activeTool === 'REMOTE_AREA' ? '#FCD34D' : '#FFFFFF';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillText(`${dx.toFixed(1)} × ${dy.toFixed(1)} m (${(dx * dy).toFixed(1)} m²)`, (a.x + b.x) / 2 + 8, (a.y + b.y) / 2 - 8);
      } else if (activeTool === 'PIPE' && Math.abs(cursorWorld.x - draftStart.x) > 0.02 && Math.abs(cursorWorld.y - draftStart.y) > 0.02) {
        const corner = worldToScreen(cursorWorld.x, draftStart.y, w, h);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(corner.x, corner.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(corner.x, corner.y, 4, 0, Math.PI * 2);
        ctx.fill();
        const total = Math.abs(cursorWorld.x - draftStart.x) + Math.abs(cursorWorld.y - draftStart.y);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillText(`90° · ${total.toFixed(2)} m`, corner.x + 8, corner.y - 8);
      } else {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const dist = dist2D(draftStart, cursorWorld);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillText(`${dist.toFixed(2)} m`, (a.x + b.x) / 2 + 8, (a.y + b.y) / 2 - 8);
      }
      ctx.restore();
    }

    // 9b. Polygonal zone draft preview
    if (polyDraft.length > 0) {
      ctx.save();
      ctx.beginPath();
      polyDraft.forEach((pt, idx) => {
        const sp = worldToScreen(pt.x, pt.y, w, h);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      const cur = worldToScreen(cursorWorld.x, cursorWorld.y, w, h);
      ctx.lineTo(cur.x, cur.y);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      polyDraft.forEach((pt, idx) => {
        const sp = worldToScreen(pt.x, pt.y, w, h);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, idx === 0 ? 6 : 4, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? '#10B981' : '#38BDF8';
        ctx.fill();
      });
      ctx.fillStyle = '#BAE6FD';
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillText(`${polyDraft.length} vért. (Enter ou clique no ponto inicial verde p/ fechar)`, cur.x + 10, cur.y - 8);
      ctx.restore();
    }

    // 10. Snap crosshair marker
    const curSp = worldToScreen(cursorWorld.x, cursorWorld.y, w, h);
    ctx.strokeStyle = 'rgba(56,189,248,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(curSp.x - 8, curSp.y);
    ctx.lineTo(curSp.x + 8, curSp.y);
    ctx.moveTo(curSp.x, curSp.y - 8);
    ctx.lineTo(curSp.x, curSp.y + 8);
    ctx.stroke();
  }, [
    project,
    activeFloorId,
    overlayFloorId,
    overlayFloor,
    activeFloor?.remoteAreaPolygon,
    activeFloor?.elevation,
    view,
    gridVisible,
    selected,
    draftStart,
    polyDraft,
    cursorWorld,
    activeTool,
    worldToScreen,
    activeFloor?.underlay,
  ]);

  const hitTest = (wp: Point2D) => {
    const tol = 11 / view.scale;
    // Sprinklers first
    for (const s of project.sprinklers.filter((sp) => sp.floorId === activeFloorId)) {
      if (Math.hypot(s.x - wp.x, s.y - wp.y) <= tol) return { kind: 'SPRINKLER' as const, id: s.id };
    }
    // Pipes
    const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
    for (const p of project.pipes.filter((pi) => pi.floorId === activeFloorId)) {
      const a = nodesById.get(p.startNodeId);
      const b = nodesById.get(p.endNodeId);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((wp.x - a.x) * dx + (wp.y - a.y) * dy) / lenSq));
      if (Math.hypot(wp.x - (a.x + t * dx), wp.y - (a.y + t * dy)) <= tol) {
        return { kind: 'PIPE' as const, id: p.id };
      }
    }
    // Columns & walls/beams
    for (const el of project.archElements.filter((a) => a.floorId === activeFloorId)) {
      if (el.type === 'COLUMN') {
        if (Math.hypot(el.x1 - wp.x, el.y1 - wp.y) <= Math.max(tol, el.width)) return { kind: 'ARCH' as const, id: el.id };
      } else {
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const lenSq = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((wp.x - el.x1) * dx + (wp.y - el.y1) * dy) / lenSq));
        if (Math.hypot(wp.x - (el.x1 + t * dx), wp.y - (el.y1 + t * dy)) <= tol) {
          return { kind: 'ARCH' as const, id: el.id };
        }
      }
    }
    return null;
  };

  const getPointerWorld = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return screenToWorld(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || activeTool === 'PAN') {
      setIsPanning(true);
      panStartRef.current = { sx: e.clientX, sy: e.clientY, cx: view.cx, cy: view.cy };
      return;
    }
    const raw = getPointerWorld(e);
    const wp = applySnaps(raw, draftStart);

    if (activeTool === 'SELECT') {
      // Check resize handles on currently selected zone first
      if (selected?.kind === 'ZONE') {
        const sz = project.zones.find((z) => z.id === selected.id && z.floorId === activeFloorId);
        if (sz && sz.polygon.length >= 3) {
          const xsZ = sz.polygon.map((p) => p.x);
          const ysZ = sz.polygon.map((p) => p.y);
          const origBounds = {
            minX: Math.min(...xsZ),
            maxX: Math.max(...xsZ),
            minY: Math.min(...ysZ),
            maxY: Math.max(...ysZ),
          };
          const midX = (origBounds.minX + origBounds.maxX) / 2;
          const midY = (origBounds.minY + origBounds.maxY) / 2;
          const handleTol = 12 / view.scale;
          const handleList: Array<{ id: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'; x: number; y: number }> = [
            { id: 'nw', x: origBounds.minX, y: origBounds.maxY },
            { id: 'n', x: midX, y: origBounds.maxY },
            { id: 'ne', x: origBounds.maxX, y: origBounds.maxY },
            { id: 'e', x: origBounds.maxX, y: midY },
            { id: 'se', x: origBounds.maxX, y: origBounds.minY },
            { id: 's', x: midX, y: origBounds.minY },
            { id: 'sw', x: origBounds.minX, y: origBounds.minY },
            { id: 'w', x: origBounds.minX, y: midY },
          ];
          const hitHandle = handleList.find((h) => Math.hypot(raw.x - h.x, raw.y - h.y) <= handleTol);
          if (hitHandle) {
            draggingZoneRef.current = { zoneId: sz.id, handle: hitHandle.id, startWorld: wp, origBounds };
            return;
          }
          if (pointInPolygon(raw, sz.polygon)) {
            draggingZoneRef.current = { zoneId: sz.id, handle: 'move', startWorld: wp, origBounds };
            return;
          }
        }
      }

      const hit = hitTest(raw);
      if (hit) {
        setSelected(hit);
        if (hit.kind === 'SPRINKLER') draggingSpkRef.current = hit.id;
        return;
      }
      // Allow clicking inside any zone to select it and show resize handles
      const hitZone = project.zones.find((z) => z.floorId === activeFloorId && pointInPolygon(raw, z.polygon));
      if (hitZone) {
        setSelected({ kind: 'ZONE', id: hitZone.id });
        const xsZ = hitZone.polygon.map((p) => p.x);
        const ysZ = hitZone.polygon.map((p) => p.y);
        draggingZoneRef.current = {
          zoneId: hitZone.id,
          handle: 'move',
          startWorld: wp,
          origBounds: {
            minX: Math.min(...xsZ),
            maxX: Math.max(...xsZ),
            minY: Math.min(...ysZ),
            maxY: Math.max(...ysZ),
          },
        };
        return;
      }
      setSelected(null);
      return;
    }
    if (activeTool === 'DELETE') {
      const hit = hitTest(raw);
      if (hit) {
        setSelected(hit);
        setTimeout(() => deleteSelected(), 0);
      }
      return;
    }
    if (activeTool === 'SPRINKLER') {
      addSprinkler(wp.x, wp.y, activeFloorId, 'PENDENT', 80);
      return;
    }
    if (activeTool === 'HYDRANT') {
      addHydrant(wp.x, wp.y, activeFloorId, 'SIMPLES');
      return;
    }
    if (activeTool === 'COLUMN') {
      addArchElement({
        floorId: activeFloorId,
        type: 'COLUMN',
        layerId: 'STRUCT_COLUMNS',
        name: `Pilar ${project.archElements.filter((a) => a.type === 'COLUMN').length + 1}`,
        x1: wp.x,
        y1: wp.y,
        x2: wp.x,
        y2: wp.y,
        width: 0.45,
        height: activeFloor.height,
        elevationBase: 0,
        validationState: 'CONFIRMED',
        origin: 'MANUAL',
      });
      return;
    }
    if (activeTool === 'TEXT') {
      addAnnotation({
        floorId: activeFloorId,
        layerId: 'ANNOTATIONS',
        type: 'TEXT',
        x1: wp.x,
        y1: wp.y,
        text: 'NOTA TÉCNICA',
      });
      setActiveTool('SELECT');
      return;
    }

    if (activeTool === 'ZONE_POLY') {
      if (polyDraft.length >= 3) {
        const first = polyDraft[0];
        if (Math.hypot(wp.x - first.x, wp.y - first.y) <= 14 / view.scale) {
          addZone({
            floorId: activeFloorId,
            name: `Zona Polig. ${project.zones.length + 1}`,
            hazardClass: 'OH2',
            polygon: polyDraft,
            designDensityMmMin: 8.1,
            designAreaM2: 139,
            hoseAllowanceLmin: 950,
            durationMin: 60,
            color: '#2563EB',
            validationState: 'CONFIRMED',
            origin: 'MANUAL',
          });
          setPolyDraft([]);
          setActiveTool('SELECT');
          setToast({ text: 'Zona poligonal criada com sucesso.', tone: 'success' });
          return;
        }
      }
      setPolyDraft((prev) => [...prev, wp]);
      return;
    }

    // Drag-and-drop OR two-click drawing tools
    if (!draftStart) {
      setDraftStart(wp);
      if (activeTool === 'ZONE' || activeTool === 'REMOTE_AREA') {
        rectDragStartedRef.current = true;
      }
      return;
    }
    if (activeTool === 'WALL') {
      addArchElement({
        floorId: activeFloorId,
        type: 'WALL',
        layerId: 'ARCH_WALLS',
        name: `Parede ${project.archElements.filter((a) => a.type === 'WALL').length + 1}`,
        x1: draftStart.x,
        y1: draftStart.y,
        x2: wp.x,
        y2: wp.y,
        width: 0.25,
        height: activeFloor.height,
        elevationBase: 0,
        validationState: 'CONFIRMED',
        origin: 'MANUAL',
      });
    } else if (activeTool === 'BEAM') {
      addArchElement({
        floorId: activeFloorId,
        type: 'BEAM',
        layerId: 'STRUCT_BEAMS',
        name: `Viga ${project.archElements.filter((a) => a.type === 'BEAM').length + 1}`,
        x1: draftStart.x,
        y1: draftStart.y,
        x2: wp.x,
        y2: wp.y,
        width: 0.3,
        height: 0.5,
        elevationBase: Math.max(2.4, activeFloor.ceilingHeight - 0.45),
        validationState: 'CONFIRMED',
        origin: 'MANUAL',
      });
    } else if (activeTool === 'PIPE') {
      addPipeBetweenPoints(draftStart.x, draftStart.y, wp.x, wp.y, activeFloorId, 50, 'STEEL_SCH40');
    } else if (activeTool === 'DIMENSION') {
      addAnnotation({
        floorId: activeFloorId,
        layerId: 'DIMENSIONS',
        type: 'DIMENSION',
        x1: draftStart.x,
        y1: draftStart.y,
        x2: wp.x,
        y2: wp.y,
      });
    } else if (activeTool === 'ZONE') {
      const minX = Math.min(draftStart.x, wp.x);
      const maxX = Math.max(draftStart.x, wp.x);
      const minY = Math.min(draftStart.y, wp.y);
      const maxY = Math.max(draftStart.y, wp.y);
      if (maxX - minX > 1 && maxY - minY > 1) {
        addZone({
          floorId: activeFloorId,
          name: `Zona ${project.zones.length + 1}`,
          hazardClass: 'OH2',
          polygon: [
            { x: minX, y: minY },
            { x: maxX, y: minY },
            { x: maxX, y: maxY },
            { x: minX, y: maxY },
          ],
          designDensityMmMin: 8.1,
          designAreaM2: 139,
          hoseAllowanceLmin: 950,
          durationMin: 60,
          color: '#2563EB',
          validationState: 'CONFIRMED',
          origin: 'MANUAL',
        });
      }
      setActiveTool('SELECT');
    } else if (activeTool === 'REMOTE_AREA') {
      const minX = Math.min(draftStart.x, wp.x);
      const maxX = Math.max(draftStart.x, wp.x);
      const minY = Math.min(draftStart.y, wp.y);
      const maxY = Math.max(draftStart.y, wp.y);
      if (maxX - minX > 1 && maxY - minY > 1) {
        setFloorRemoteArea(activeFloorId, [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ]);
      }
      setActiveTool('SELECT');
    } else if (activeTool === 'CALIBRATE') {
      const distMeters = dist2D(draftStart, wp);
      if (distMeters > 1e-4) {
        if (activeFloor?.underlay) {
          const distPx = distMeters / Math.max(1e-6, activeFloor.underlay.scaleMetersPerPx);
          setCalibrationDialog({
            mode: 'UNDERLAY',
            distPx,
            measuredMeters: distMeters,
            realDistM: distMeters.toFixed(2),
          });
        } else if (project.archElements.some((a) => a.floorId === activeFloorId)) {
          setCalibrationDialog({
            mode: 'VECTOR',
            distPx: 0,
            measuredMeters: distMeters,
            realDistM: distMeters.toFixed(2),
          });
        } else {
          setToast({ text: 'Importe uma planta (DXF ou imagem) antes de calibrar a escala.', tone: 'warning' });
        }
      }
      setActiveTool('SELECT');
    }
    setDraftStart(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const panStart = panStartRef.current;
    if (isPanning && panStart) {
      const dx = (e.clientX - panStart.sx) / view.scale;
      const dy = (e.clientY - panStart.sy) / view.scale;
      const nextCx = panStart.cx - dx;
      const nextCy = panStart.cy + dy;
      setView((v) => ({ ...v, cx: nextCx, cy: nextCy }));
      return;
    }
    const raw = getPointerWorld(e);
    const snapped = applySnaps(raw, draftStart);
    setCursorWorld(snapped);
    if (draggingZoneRef.current) {
      const dz = draggingZoneRef.current;
      let { minX, maxX, minY, maxY } = dz.origBounds;
      if (dz.handle === 'move') {
        const dx = snapped.x - dz.startWorld.x;
        const dy = snapped.y - dz.startWorld.y;
        minX += dx;
        maxX += dx;
        minY += dy;
        maxY += dy;
      } else {
        if (dz.handle.includes('w')) minX = Math.min(maxX - 1.0, snapped.x);
        if (dz.handle.includes('e')) maxX = Math.max(minX + 1.0, snapped.x);
        if (dz.handle.includes('s')) minY = Math.min(maxY - 1.0, snapped.y);
        if (dz.handle.includes('n')) maxY = Math.max(minY + 1.0, snapped.y);
      }
      updateZonePolygon(dz.zoneId, [
        { x: Number(minX.toFixed(2)), y: Number(minY.toFixed(2)) },
        { x: Number(maxX.toFixed(2)), y: Number(minY.toFixed(2)) },
        { x: Number(maxX.toFixed(2)), y: Number(maxY.toFixed(2)) },
        { x: Number(minX.toFixed(2)), y: Number(maxY.toFixed(2)) },
      ]);
      return;
    }
    if (draggingSpkRef.current) {
      moveSprinkler(draggingSpkRef.current, snapped.x, snapped.y);
    }
  };

  const handlePointerUp = () => {
    const draggedSpk = draggingSpkRef.current;
    setIsPanning(false);
    panStartRef.current = null;
    draggingSpkRef.current = null;
    draggingZoneRef.current = null;

    // Complete drag-and-drop rectangle creation for ZONE / REMOTE_AREA if dragged > 0.5 m
    if (rectDragStartedRef.current && draftStart && (activeTool === 'ZONE' || activeTool === 'REMOTE_AREA')) {
      const dx = Math.abs(cursorWorld.x - draftStart.x);
      const dy = Math.abs(cursorWorld.y - draftStart.y);
      rectDragStartedRef.current = false;
      if (dx >= 0.8 && dy >= 0.8) {
        const minX = Math.min(draftStart.x, cursorWorld.x);
        const maxX = Math.max(draftStart.x, cursorWorld.x);
        const minY = Math.min(draftStart.y, cursorWorld.y);
        const maxY = Math.max(draftStart.y, cursorWorld.y);
        const rectPoly = [
          { x: Number(minX.toFixed(2)), y: Number(minY.toFixed(2)) },
          { x: Number(maxX.toFixed(2)), y: Number(minY.toFixed(2)) },
          { x: Number(maxX.toFixed(2)), y: Number(maxY.toFixed(2)) },
          { x: Number(minX.toFixed(2)), y: Number(maxY.toFixed(2)) },
        ];
        if (activeTool === 'ZONE') {
          addZone({
            floorId: activeFloorId,
            name: `Zona ${project.zones.length + 1}`,
            hazardClass: 'OH2',
            polygon: rectPoly,
            designDensityMmMin: 8.1,
            designAreaM2: 139,
            hoseAllowanceLmin: 950,
            durationMin: 60,
            color: '#2563EB',
            validationState: 'CONFIRMED',
            origin: 'MANUAL',
          });
          setToast({ text: `Zona retangular ${dx.toFixed(1)}×${dy.toFixed(1)} m criada (arraste os cantos para expandir).`, tone: 'success' });
        } else {
          setFloorRemoteArea(activeFloorId, rectPoly);
        }
        setDraftStart(null);
        setActiveTool('SELECT');
      }
    }

    if (draggedSpk) {
      enforceOrthogonal90(activeFloorId, true);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setView((v) => ({ ...v, scale: Math.max(5, Math.min(180, v.scale * factor)) }));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        setDraftStart(null);
        setPolyDraft([]);
        setActiveTool('SELECT');
      } else if (e.key === 'Enter' && activeTool === 'ZONE_POLY' && polyDraft.length >= 3) {
        addZone({
          floorId: activeFloorId,
          name: `Zona Polig. ${project.zones.length + 1}`,
          hazardClass: 'OH2',
          polygon: polyDraft,
          designDensityMmMin: 8.1,
          designAreaM2: 139,
          hoseAllowanceLmin: 950,
          durationMin: 60,
          color: '#2563EB',
          validationState: 'CONFIRMED',
          origin: 'MANUAL',
        });
        setPolyDraft([]);
        setActiveTool('SELECT');
        setToast({ text: 'Zona poligonal fechada e criada.', tone: 'success' });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected();
      } else if (e.key.toLowerCase() === 'f') {
        zoomExtents();
      } else if (e.key.toLowerCase() === 'v') {
        setActiveTool('SELECT');
      } else if (e.key.toLowerCase() === 'h') {
        setActiveTool('PAN');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelected, setActiveTool, zoomExtents, activeTool, polyDraft, addZone, activeFloorId, project.zones.length, setToast]);

  const applyCalibration = () => {
    if (!calibrationDialog) return;
    const real = parseFloat(calibrationDialog.realDistM);
    if (!Number.isFinite(real) || real <= 0) return;

    if (calibrationDialog.mode === 'UNDERLAY' && activeFloor?.underlay) {
      const newScale = real / Math.max(1, calibrationDialog.distPx);
      setFloorUnderlay(activeFloorId, {
        ...activeFloor.underlay,
        scaleMetersPerPx: newScale,
        calibrated: true,
        calibrationNote: `Calibrado por distância conhecida (${real.toFixed(2)} m).`,
      });
      setToast({ text: `Planta calibrada (${real.toFixed(2)} m · ${newScale.toFixed(4)} m/px).`, tone: 'success' });
    } else if (calibrationDialog.mode === 'VECTOR') {
      const factor = real / Math.max(1e-6, calibrationDialog.measuredMeters);
      scaleFloorArchElements(activeFloorId, factor, true);
      window.setTimeout(() => zoomExtents(), 50);
    }
    setCalibrationDialog(null);
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#090D14]">
      {/* CAD Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#0F1623] border-b border-[#1E293B] overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          {/* 2D / Corte / Isométrico Switcher */}
          <div className="flex items-center bg-[#090D14] border border-[#1E293B] rounded p-0.5 mr-1.5">
            {([
              { id: 'PLAN', label: '2D Planta', icon: Square },
              { id: 'SECTION', label: 'Corte', icon: Scissors },
              { id: 'ISO', label: 'Isométrico', icon: Box },
            ] as const).map((vm) => {
              const VIcon = vm.icon;
              return (
                <button
                  key={vm.id}
                  onClick={() => setViewMode(vm.id)}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    viewMode === vm.id ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <VIcon className="w-3 h-3" /> {vm.label}
                </button>
              );
            })}
          </div>
          {viewMode === 'PLAN' && TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setDraftStart(null);
                  setPolyDraft([]);
                  setActiveTool(t.id);
                }}
                title={`${t.label}${t.shortcut ? ` (${t.shortcut})` : ''}`}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#1E293B]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">{t.label}</span>
              </button>
            );
          })}
          <button
            onClick={() =>
              setAutoNetModal({
                ceilingHeightM: String(activeFloor?.ceilingHeight ?? 4.0),
                installationDropM: String(activeFloor?.installationDropM ?? 0.3),
                orientation: 'UPRIGHT',
                kFactor: 115,
                sprinklerTopology: project.metadata.topologyType ?? 'GRID',
                hydrantTopology: project.hydrantConfig?.topology ?? 'LOOP',
              })
            }
            className="ml-1 flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#059669] hover:bg-[#10B981] text-[11px] font-semibold text-[#052E16] whitespace-nowrap cursor-pointer"
            title="Solicitar altura do teto/instalação e traçar toda a rede de Sprinklers + Hidrantes em 90°"
          >
            <Sparkles className="w-3 h-3" /> Rede Completa
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={toggleGrid}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap cursor-pointer ${gridVisible ? 'bg-[#1E293B] text-[#38BDF8]' : 'text-[#64748B] hover:text-white'}`}
            title="Alternar Grelha"
          >
            <Grid3x3 className="w-3 h-3" /> GRID
          </button>
          <button
            onClick={toggleSnap}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap cursor-pointer ${snapEnabled ? 'bg-[#1E293B] text-[#38BDF8]' : 'text-[#64748B] hover:text-white'}`}
            title="Snap à Grelha"
          >
            <Magnet className="w-3 h-3" /> SNAP
          </button>
          <button
            onClick={toggleOsnap}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap cursor-pointer ${osnapEnabled ? 'bg-[#1E293B] text-[#10B981]' : 'text-[#64748B] hover:text-white'}`}
            title="Object Snap (nós/sprinklers/extremidades)"
          >
            OSNAP
          </button>
          <button
            onClick={toggleOrtho}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap cursor-pointer ${orthoEnabled ? 'bg-[#1E293B] text-[#F59E0B]' : 'text-[#64748B] hover:text-white'}`}
            title="Modo Ortogonal"
          >
            <Compass className="w-3 h-3" /> ORTHO
          </button>
          {(() => {
            const nonOrtho = countNonOrthogonalPipes(project.nodes, project.pipes, activeFloorId).count;
            return (
              <button
                onClick={() => enforceOrthogonal90(activeFloorId, false)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap cursor-pointer ${
                  nonOrtho > 0 ? 'bg-[#7F1D1D]/60 text-[#FCA5A5] hover:bg-[#991B1B]' : 'bg-[#064E3B]/40 text-[#6EE7B7] hover:bg-[#065F46]/60'
                }`}
                title="Verificar e corrigir todas as tubagens para ângulos retos de 90°"
              >
                {nonOrtho > 0 ? `Corrigir 90° (${nonOrtho})` : '90° OK'}
              </button>
            );
          })()}
          <button
            onClick={zoomExtents}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#CBD5E1] hover:bg-[#1E293B] whitespace-nowrap cursor-pointer"
            title="Enquadrar Desenho (F)"
          >
            <Maximize2 className="w-3 h-3" /> Extents
          </button>
          <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0B0F17] border border-[#1E293B]" title="Sobrepor outro pavimento como referência (diferença de cotas Δz)">
            <Layers className="w-3 h-3 text-[#C084FC]" />
            <select
              value={overlayFloorId ?? ''}
              onChange={(e) => setOverlayFloorId(e.target.value || null)}
              className="bg-transparent text-[10px] font-mono text-[#CBD5E1] outline-none cursor-pointer"
            >
              <option value="" className="bg-[#0B0F17]">Sobrep.: Off</option>
              {project.floors.filter((f) => f.id !== activeFloorId).map((f) => (
                <option key={f.id} value={f.id} className="bg-[#0B0F17]">
                  {f.code} ({(f.elevation - activeFloor.elevation) >= 0 ? '+' : ''}{(f.elevation - activeFloor.elevation).toFixed(1)}m)
                </option>
              ))}
            </select>
          </div>
          <div className="w-px h-4 bg-[#1E293B]" />
          <button
            onClick={() => {
              const dxf = exportFloorToDxf(project, activeFloorId);
              triggerFileDownload(`${project.metadata.code}_${activeFloor.code}.dxf`, dxf);
              setToast({ text: `Planta ${activeFloor.code} exportada em DXF (100% ortogonal 90°).`, tone: 'success' });
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1E293B] text-[11px] font-medium text-[#38BDF8] hover:bg-[#263142] whitespace-nowrap cursor-pointer"
            title="Exportar planta DXF CAD com tubagens em 90°"
          >
            <Download className="w-3 h-3" /> Exportar DXF
          </button>
          <button
            onClick={() => triggerFileDownload(`${project.metadata.code}_${activeFloor.code}.svg`, exportFloorToSvg(project, activeFloorId), 'image/svg+xml')}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#CBD5E1] hover:bg-[#1E293B] whitespace-nowrap cursor-pointer"
            title="Exportar planta SVG"
          >
            SVG
          </button>
        </div>
      </div>

      {/* Viewport: 2D Planta, Corte (Elevação) ou Isométrico */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        {viewMode === 'SECTION' ? (
          <CadSectionView project={project} activeFloorId={activeFloorId} />
        ) : viewMode === 'ISO' ? (
          <CadIsometricView project={project} activeFloorId={activeFloorId} />
        ) : (
          <canvas
            ref={canvasRef}
            className={`block w-full h-full ${activeTool === 'PAN' ? 'cursor-grab' : activeTool === 'SELECT' ? 'cursor-default' : 'cursor-crosshair'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onWheel={handleWheel}
          />
        )}

        {/* Quick Coordinate & Context Readout (2D Plan only) */}
        {viewMode === 'PLAN' && (
          <div className="pointer-events-none absolute bottom-2.5 left-3 flex flex-wrap items-center gap-3 px-2.5 py-1 rounded bg-[#0F1623]/90 border border-[#1E293B] text-[11px] font-mono tabular-nums text-[#94A3B8]">
            <span>X: <strong className="text-[#E6ECF4]">{cursorWorld.x.toFixed(2)} m</strong></span>
            <span>Y: <strong className="text-[#E6ECF4]">{cursorWorld.y.toFixed(2)} m</strong></span>
            <span>Teto: <strong className="text-white">{activeFloor?.ceilingHeight.toFixed(2)} m</strong></span>
            <span>Δh: <strong className="text-[#38BDF8]">{(activeFloor?.installationDropM ?? 0.3).toFixed(2)} m</strong></span>
            <span>{activeFloor?.code} (z={activeFloor?.elevation.toFixed(1)} m)</span>
            {overlayFloor && (
              <span className="text-[#C084FC]">
                Sobrep.: {overlayFloor.code} (Δz={(activeFloor.elevation - overlayFloor.elevation).toFixed(1)} m)
              </span>
            )}
            {activeTool === 'ZONE' && <span className="text-[#38BDF8]">Arraste e solte para criar o retângulo</span>}
            {activeTool === 'SELECT' && selected?.kind === 'ZONE' && <span className="text-[#34D399]">Arraste as alças azuis para expandir ou mover</span>}
            {activeTool === 'CALIBRATE' && <span className="text-[#10B981]">Clique 2 pontos de distância conhecida na planta</span>}
            {activeTool === 'ZONE_POLY' && <span className="text-[#38BDF8]">Clique os vértices; feche com Enter ou ponto verde</span>}
            {activeTool === 'REMOTE_AREA' && <span className="text-[#FCD34D]">Arraste e solte para definir a área remota</span>}
            {activeTool === 'HYDRANT' && <span className="text-[#FCA5A5]">Clique para inserir abrigo de hidrante (anel 30 m NBR 13714)</span>}
          </div>
        )}

        {/* Complete Network Auto-Route Modal (requests ceiling height & Δh drop) */}
        {autoNetModal && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/65 z-30 p-4">
            <div className="w-full max-w-md rounded-lg bg-[#111824] border border-[#263142] p-5 space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-semibold text-white">Traçado Automático Completo (Sprinklers + Hidrantes)</h3>
                <p className="text-[#94A3B8] mt-0.5">
                  Informe a altura do teto e a diferença entre o teto e a instalação da rede. Tudo será traçado em ângulos retos (90°).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[#CBD5E1] font-medium">Altura do Teto (m)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="2.2"
                    max="30"
                    value={autoNetModal.ceilingHeightM}
                    onChange={(e) => setAutoNetModal({ ...autoNetModal, ceilingHeightM: e.target.value })}
                    className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#CBD5E1] font-medium">Diferença Teto − Inst. (Δh m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="3.0"
                    value={autoNetModal.installationDropM}
                    onChange={(e) => setAutoNetModal({ ...autoNetModal, installationDropM: e.target.value })}
                    className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#263142] font-mono text-white"
                  />
                </label>
              </div>
              <div className="px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] font-mono text-[#38BDF8] flex items-center justify-between">
                <span>Altura resultante da instalação / defletor:</span>
                <strong>
                  {Math.max(
                    1.8,
                    (parseFloat(autoNetModal.ceilingHeightM) || 4) - (parseFloat(autoNetModal.installationDropM) || 0.3),
                  ).toFixed(2)}{' '}
                  m
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[#CBD5E1]">Sprinkler / K</span>
                  <select
                    value={`${autoNetModal.orientation}|${autoNetModal.kFactor}`}
                    onChange={(e) => {
                      const [o, k] = e.target.value.split('|');
                      setAutoNetModal({ ...autoNetModal, orientation: o as SprinklerOrientation, kFactor: Number(k) });
                    }}
                    className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
                  >
                    <option value="UPRIGHT|115">Upright K115</option>
                    <option value="PENDENT|80">Pendente K80 (QR)</option>
                    <option value="PENDENT|115">Pendente K115</option>
                    <option value="ESFR|240">ESFR K240 (K16.8)</option>
                    <option value="SIDEWALL|80">Sidewall K80</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#CBD5E1]">Topologia SPK</span>
                  <select
                    value={autoNetModal.sprinklerTopology}
                    onChange={(e) => setAutoNetModal({ ...autoNetModal, sprinklerTopology: e.target.value as NetworkTopologyType })}
                    className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
                  >
                    <option value="GRID">Malha (Grid)</option>
                    <option value="LOOP">Anel (Loop)</option>
                    <option value="TREE">Árvore (Tree)</option>
                  </select>
                </label>
                <label className="space-y-1 col-span-2">
                  <span className="text-[#CBD5E1]">Topologia Hidrantes (NBR 13714)</span>
                  <select
                    value={autoNetModal.hydrantTopology}
                    onChange={(e) => setAutoNetModal({ ...autoNetModal, hydrantTopology: e.target.value as NetworkTopologyType })}
                    className="w-full px-2 py-1.5 rounded bg-[#0B0F17] border border-[#263142] text-white"
                  >
                    <option value="LOOP">Anel / Loop (Recomendado)</option>
                    <option value="GRID">Malha / Grid (Alto risco)</option>
                    <option value="TREE">Árvore / Dead-End</option>
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setAutoNetModal(null)}
                  className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => {
                    autoRouteCompleteNetwork(activeFloorId, {
                      ceilingHeightM: Math.max(2.2, parseFloat(autoNetModal.ceilingHeightM) || 4),
                      installationDropM: Math.max(0.05, parseFloat(autoNetModal.installationDropM) || 0.3),
                      orientation: autoNetModal.orientation,
                      kMetric: autoNetModal.kFactor,
                      sprinklerTopology: autoNetModal.sprinklerTopology,
                      hydrantTopology: autoNetModal.hydrantTopology,
                    });
                    setAutoNetModal(null);
                  }}
                  className="px-4 py-1.5 text-xs font-semibold rounded bg-[#059669] text-[#052E16] hover:bg-[#10B981] cursor-pointer"
                >
                  Gerar Toda a Rede (90°)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Calibration Modal */}
        {calibrationDialog && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-20">
            <div className="w-80 rounded-lg bg-[#111824] border border-[#263142] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">Calibrar Escala da Planta</h3>
              <p className="text-xs text-[#94A3B8]">
                Indique a distância real (em metros) entre os dois pontos selecionados na imagem base.
              </p>
              <input
                type="number"
                step="0.01"
                value={calibrationDialog.realDistM}
                onChange={(e) => setCalibrationDialog({ ...calibrationDialog, realDistM: e.target.value })}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#263142] text-sm font-mono text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setCalibrationDialog(null)}
                  className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={applyCalibration}
                  className="px-3 py-1.5 text-xs font-medium rounded bg-[#2563EB] text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  Aplicar Escala
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
