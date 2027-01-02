import React, { useEffect, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type { SygmaProjectModel } from '../types/projectModel';

interface ProjectionProps {
  project: SygmaProjectModel;
  activeFloorId: string;
}

// ============================================================================
// CORTE / ELEVAÇÃO VERTICAL (X-Z or Y-Z)
// ============================================================================

export const CadSectionView: React.FC<ProjectionProps> = ({ project, activeFloorId }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [axis, setAxis] = useState<'XZ' | 'YZ'>('XZ');

  const floor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];

  useEffect(() => {
    const cont = containerRef.current;
    const canvas = canvasRef.current;
    if (!cont || !canvas || !floor) return;

    const dpr = window.devicePixelRatio || 1;
    const w = cont.clientWidth || 800;
    const h = cont.clientHeight || 500;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#090D14';
    ctx.fillRect(0, 0, w, h);

    // Determine horizontal extents
    const xs: number[] = [0, 20];
    project.zones.filter((z) => z.floorId === activeFloorId).forEach((z) =>
      z.polygon.forEach((p) => xs.push(axis === 'XZ' ? p.x : p.y))
    );
    project.archElements.filter((a) => a.floorId === activeFloorId).forEach((a) => {
      xs.push(axis === 'XZ' ? a.x1 : a.y1, axis === 'XZ' ? a.x2 : a.y2);
    });
    project.sprinklers.filter((s) => s.floorId === activeFloorId).forEach((s) => xs.push(axis === 'XZ' ? s.x : s.y));
    (project.hydrants ?? []).filter((hy) => hy.floorId === activeFloorId).forEach((hy) => xs.push(axis === 'XZ' ? hy.x : hy.y));

    const minU = Math.min(...xs) - 2.0;
    const maxU = Math.max(...xs) + 3.0;

    const storage = project.storageConfig;
    const ceilingH = floor.ceilingHeight;
    const dropM = floor.installationDropM ?? 0.3;
    const installH = Math.max(1.8, ceilingH - dropM);
    const slopeDeg = floor.roofSlopeDeg ?? 0;
    const roofRise =
      (floor.roofType ?? 'FLAT') !== 'FLAT' && slopeDeg > 0.1
        ? ((maxU - minU - 5) / ((floor.roofType ?? 'FLAT') === 'GABLE' ? 2 : 1)) * Math.tan((Math.min(45, slopeDeg) * Math.PI) / 180)
        : 0;
    const minZ = floor.elevation - 0.8;
    const maxZ = floor.elevation + ceilingH + roofRise + 1.4;

    const padL = 74;
    const padR = 130;
    const padT = 46;
    const padB = 52;
    const sx = (w - padL - padR) / Math.max(1, maxU - minU);
    const sz = (h - padT - padB) / Math.max(1, maxZ - minZ);
    const scale = Math.max(10, Math.min(sx, sz));
    const offsetX = padL + ((w - padL - padR) - (maxU - minU) * scale) / 2;
    const offsetY = padT + ((h - padT - padB) - (maxZ - minZ) * scale) / 2;

    const toS = (u: number, z: number) => ({
      x: offsetX + (u - minU) * scale,
      y: offsetY + (maxZ - z) * scale,
    });

    // Elevation grid
    ctx.strokeStyle = '#141C2B';
    ctx.lineWidth = 1;
    for (let z = Math.floor(minZ); z <= Math.ceil(maxZ); z += 1) {
      const p1 = toS(minU, z);
      const p2 = toS(maxU, z);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${z.toFixed(1)} m`, p1.x - 8, p1.y + 3);
    }

    // Floor Slab
    const slabL = toS(minU + 1.0, floor.elevation);
    const slabR = toS(maxU - 1.5, floor.elevation);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(slabL.x, slabL.y, slabR.x - slabL.x, Math.max(8, 0.25 * scale));
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(slabL.x, slabL.y, slabR.x - slabL.x, Math.max(8, 0.25 * scale));

    // Ceiling / Roof outline
    const rType = floor.roofType ?? 'FLAT';
    const cY = floor.elevation + ceilingH;
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (rType === 'GABLE' && roofRise > 0.05) {
      const midU = (minU + 1.0 + maxU - 1.5) / 2;
      const pL = toS(minU + 1.0, cY);
      const pPeak = toS(midU, cY + roofRise);
      const pR = toS(maxU - 1.5, cY);
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pPeak.x, pPeak.y);
      ctx.lineTo(pR.x, pR.y);
    } else if (rType === 'SINGLE_SLOPE' && roofRise > 0.05) {
      const pL = toS(minU + 1.0, cY);
      const pR = toS(maxU - 1.5, cY + roofRise);
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pR.x, pR.y);
    } else {
      const pL = toS(minU + 1.0, cY);
      const pR = toS(maxU - 1.5, cY);
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pR.x, pR.y);
    }
    ctx.stroke();

    // Dashed ceiling height reference & installation height reference
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(148,163,184,0.45)';
    ctx.lineWidth = 1;
    const cRefL = toS(minU + 1, cY);
    const cRefR = toS(maxU - 1.5, cY);
    ctx.beginPath();
    ctx.moveTo(cRefL.x, cRefL.y);
    ctx.lineTo(cRefR.x, cRefR.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56,189,248,0.55)';
    const iRefL = toS(minU + 1, floor.elevation + installH);
    const iRefR = toS(maxU - 1.5, floor.elevation + installH);
    ctx.beginPath();
    ctx.moveTo(iRefL.x, iRefL.y);
    ctx.lineTo(iRefR.x, iRefR.y);
    ctx.stroke();
    ctx.restore();

    // Storage Racks silhouette (if enabled)
    if (storage?.enabled) {
      const rackCount = Math.max(1, Math.min(4, Math.floor((maxU - minU - 5) / 4.2)));
      const rackH = Math.min(ceilingH - 0.3, storage.maxStorageHeightM);
      const rackW = axis === 'XZ' ? Math.min(2.6, storage.rackDepthM) : Math.min(6, storage.rackWidthM * 0.45);
      for (let r = 0; r < rackCount; r++) {
        const u0 = minU + 2.4 + r * (rackW + Math.max(1.8, storage.mainAisleWidthM * 0.75));
        const pBL = toS(u0, floor.elevation);
        const pTR = toS(u0 + rackW, floor.elevation + rackH);
        ctx.fillStyle = 'rgba(245,158,11,0.16)';
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.4;
        ctx.fillRect(pBL.x, pTR.y, pTR.x - pBL.x, pBL.y - pTR.y);
        ctx.strokeRect(pBL.x, pTR.y, pTR.x - pBL.x, pBL.y - pTR.y);

        // Shelves/tiers
        const tiers = Math.max(1, Math.min(8, storage.tierCount));
        for (let t = 1; t < tiers; t++) {
          const tz = floor.elevation + (rackH * t) / tiers;
          const pT1 = toS(u0, tz);
          const pT2 = toS(u0 + rackW, tz);
          ctx.beginPath();
          ctx.moveTo(pT1.x, pT1.y);
          ctx.lineTo(pT2.x, pT2.y);
          ctx.strokeStyle = 'rgba(245,158,11,0.6)';
          ctx.stroke();
        }
      }

      // Clearance dimension arrow between top of storage and sprinkler deflector
      const clearU = minU + 2.4 + 0.5;
      const pTopRack = toS(clearU, floor.elevation + rackH);
      const pDefl = toS(clearU, floor.elevation + installH);
      const clr = installH - rackH;
      const clrOk = clr >= (storage.protectionSystem === 'ESFR' ? 0.9 : 0.45);
      ctx.strokeStyle = clrOk ? '#34D399' : '#EF4444';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(pTopRack.x, pTopRack.y);
      ctx.lineTo(pDefl.x, pDefl.y);
      ctx.stroke();
      ctx.fillStyle = clrOk ? '#6EE7B7' : '#FCA5A5';
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`Clearance: ${clr.toFixed(2)} m`, pTopRack.x + 6, (pTopRack.y + pDefl.y) / 2 + 3);
    }

    // Beams in section
    for (const el of project.archElements.filter((a) => a.floorId === activeFloorId && a.type === 'BEAM')) {
      const u1 = axis === 'XZ' ? el.x1 : el.y1;
      const u2 = axis === 'XZ' ? el.x2 : el.y2;
      const p1 = toS(Math.min(u1, u2), floor.elevation + el.elevationBase + el.height);
      const p2 = toS(Math.max(u1, u2), floor.elevation + el.elevationBase);
      ctx.fillStyle = 'rgba(217,119,6,0.35)';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1;
      ctx.fillRect(p1.x, p1.y, Math.max(6, p2.x - p1.x), Math.max(4, p2.y - p1.y));
      ctx.strokeRect(p1.x, p1.y, Math.max(6, p2.x - p1.x), Math.max(4, p2.y - p1.y));
    }

    // Pipes (Sprinkler blue vs Hydrant crimson)
    const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
    for (const pipe of project.pipes.filter((p) => p.floorId === activeFloorId)) {
      const a = nodesById.get(pipe.startNodeId);
      const b = nodesById.get(pipe.endNodeId);
      if (!a || !b) continue;
      const pA = toS(axis === 'XZ' ? a.x : a.y, a.z);
      const pB = toS(axis === 'XZ' ? b.x : b.y, b.z);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = pipe.networkKind === 'HYDRANT' ? '#EF4444' : pipe.role === 'BRANCH' ? '#0EA5E9' : '#38BDF8';
      ctx.lineWidth = pipe.networkKind === 'HYDRANT' ? 3.2 : Math.max(1.8, pipe.nominalDiameterMm / 28);
      ctx.stroke();
    }

    // Sprinklers in section
    for (const spr of project.sprinklers.filter((s) => s.floorId === activeFloorId)) {
      const sp = toS(axis === 'XZ' ? spr.x : spr.y, spr.elevation);
      ctx.fillStyle = spr.activeInRemoteArea ? '#EF4444' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Hydrant cabinets in section (0.6m wide × 0.9m high centered at z=1.2m)
    for (const hy of (project.hydrants ?? []).filter((hi) => hi.floorId === activeFloorId)) {
      const u = axis === 'XZ' ? hy.x : hy.y;
      if (hy.kind === 'RECALQUE') {
        const pt = toS(u, floor.elevation + 0.25);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(pt.x - 6, pt.y - 4, 12, 8);
      } else {
        const pT = toS(u - 0.3, hy.z + 0.45);
        const pB = toS(u + 0.3, hy.z - 0.45);
        ctx.fillStyle = '#DC2626';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.fillRect(pT.x, pT.y, Math.max(10, pB.x - pT.x), Math.max(14, pB.y - pT.y));
        ctx.strokeRect(pT.x, pT.y, Math.max(10, pB.x - pT.x), Math.max(14, pB.y - pT.y));
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 8px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(hy.tag, (pT.x + pB.x) / 2, pT.y - 4);
      }
    }

    // Right-hand dimension callouts: H_teto, Δh (Teto -> Instalação), H_instalação
    const dimX = slabR.x + 22;
    const pFloorDim = toS(maxU - 1.5, floor.elevation);
    const pCeilDim = toS(maxU - 1.5, cY);
    const pInstDim = toS(maxU - 1.5, floor.elevation + installH);

    // Total ceiling height arrow
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dimX, pFloorDim.y);
    ctx.lineTo(dimX, pCeilDim.y);
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`H_teto = ${ceilingH.toFixed(2)} m`, dimX + 6, (pFloorDim.y + pCeilDim.y) / 2);

    // Δh drop arrow (Teto -> Instalação)
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dimX - 10, pCeilDim.y);
    ctx.lineTo(dimX - 10, pInstDim.y);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(`Δh = ${dropM.toFixed(2)} m`, dimX + 6, pCeilDim.y + 10);
    ctx.fillStyle = '#7DD3FC';
    ctx.fillText(`H_inst = ${installH.toFixed(2)} m`, dimX + 6, pInstDim.y + 22);

    // Title legend
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`CORTE ${axis === 'XZ' ? 'LONGITUDINAL (Eixo X-Z)' : 'TRANSVERSAL (Eixo Y-Z)'} — ${floor.code}`, 18, 22);
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Azul: Rede Sprinklers   |   Vermelho: Rede Hidrantes   |   Âmbar: Estantes / Vigas', 18, 37);
  }, [project, activeFloorId, axis, floor]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-[#090D14]">
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div className="absolute top-3 right-3 flex items-center gap-1 bg-[#0F1623]/95 border border-[#1E293B] rounded p-1 text-xs">
        <button
          onClick={() => setAxis('XZ')}
          className={`px-2.5 py-1 rounded font-mono cursor-pointer ${axis === 'XZ' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-white'}`}
        >
          Corte X-Z
        </button>
        <button
          onClick={() => setAxis('YZ')}
          className={`px-2.5 py-1 rounded font-mono cursor-pointer ${axis === 'YZ' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-white'}`}
        >
          Corte Y-Z
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// VISTA ISOMÉTRICA 30°/30° (AXONOMÉTRICA ORTOGONAL)
// ============================================================================

export const CadIsometricView: React.FC<ProjectionProps> = ({ project, activeFloorId }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(20);
  const [pan, setPan] = useState({ x: 0, y: 20 });
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);

  const floor = project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0];

  useEffect(() => {
    const cont = containerRef.current;
    const canvas = canvasRef.current;
    if (!cont || !canvas || !floor) return;

    const dpr = window.devicePixelRatio || 1;
    const w = cont.clientWidth || 800;
    const h = cont.clientHeight || 500;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#090D14';
    ctx.fillRect(0, 0, w, h);

    // Compute centroid to keep isometric drawing nicely centered
    const xs: number[] = [];
    const ys: number[] = [];
    project.zones.filter((z) => z.floorId === activeFloorId).forEach((z) => z.polygon.forEach((p) => { xs.push(p.x); ys.push(p.y); }));
    project.pipes.filter((p) => p.floorId === activeFloorId).forEach((p) => {
      const a = project.nodes.find((n) => n.id === p.startNodeId);
      const b = project.nodes.find((n) => n.id === p.endNodeId);
      if (a) { xs.push(a.x); ys.push(a.y); }
      if (b) { xs.push(b.x); ys.push(b.y); }
    });
    const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 10;
    const cy = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 6;
    const cz = floor.elevation + floor.ceilingHeight * 0.45;

    const cos30 = Math.cos(Math.PI / 6);
    const sin30 = Math.sin(Math.PI / 6);

    const iso = (x: number, y: number, z: number) => {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      return {
        x: w / 2 + pan.x + (dx - dy) * cos30 * zoom,
        y: h / 2 + pan.y + ((dx + dy) * sin30 - dz) * zoom,
      };
    };

    // Draw reference floor axes
    const origin = iso(0, 0, floor.elevation);
    const axX = iso(5, 0, floor.elevation);
    const axY = iso(0, 5, floor.elevation);
    const axZ = iso(0, 0, floor.elevation + 3);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#EF4444'; ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(axX.x, axX.y); ctx.stroke();
    ctx.strokeStyle = '#10B981'; ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(axY.x, axY.y); ctx.stroke();
    ctx.strokeStyle = '#38BDF8'; ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(axZ.x, axZ.y); ctx.stroke();
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#EF4444'; ctx.fillText('X', axX.x + 4, axX.y);
    ctx.fillStyle = '#10B981'; ctx.fillText('Y', axY.x - 10, axY.y + 4);
    ctx.fillStyle = '#38BDF8'; ctx.fillText('Z', axZ.x + 4, axZ.y);

    // Draw zones on slab
    for (const z of project.zones.filter((zo) => zo.floorId === activeFloorId)) {
      if (z.polygon.length < 3) continue;
      ctx.beginPath();
      z.polygon.forEach((pt, i) => {
        const s = iso(pt.x, pt.y, floor.elevation);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(37,99,235,0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56,189,248,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Vertical corner posts up to ceiling
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      z.polygon.forEach((pt) => {
        const b = iso(pt.x, pt.y, floor.elevation);
        const t = iso(pt.x, pt.y, floor.elevation + floor.ceilingHeight);
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.stroke();
      });
      ctx.restore();
    }

    // Draw Storage Racks wireframe if enabled
    const storage = project.storageConfig;
    if (storage?.enabled) {
      const rx1 = Math.max(2, (xs.length ? Math.min(...xs) : 2) + 2);
      const ry1 = Math.max(2, (ys.length ? Math.min(...ys) : 2) + 2);
      const rLen = Math.min(8, storage.rackWidthM * 0.7);
      const rDep = Math.min(2.6, storage.rackDepthM);
      const rH = Math.min(floor.ceilingHeight - 0.5, storage.maxStorageHeightM);
      for (let i = 0; i < 2; i++) {
        const y0 = ry1 + i * (rDep + Math.max(1.8, storage.mainAisleWidthM * 0.8));
        const corners = [
          iso(rx1, y0, floor.elevation),
          iso(rx1 + rLen, y0, floor.elevation),
          iso(rx1 + rLen, y0 + rDep, floor.elevation),
          iso(rx1, y0 + rDep, floor.elevation),
          iso(rx1, y0, floor.elevation + rH),
          iso(rx1 + rLen, y0, floor.elevation + rH),
          iso(rx1 + rLen, y0 + rDep, floor.elevation + rH),
          iso(rx1, y0 + rDep, floor.elevation + rH),
        ];
        ctx.strokeStyle = 'rgba(245,158,11,0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const nk = (k + 1) % 4;
          ctx.moveTo(corners[k].x, corners[k].y); ctx.lineTo(corners[nk].x, corners[nk].y);
          ctx.moveTo(corners[k + 4].x, corners[k + 4].y); ctx.lineTo(corners[nk + 4].x, corners[nk + 4].y);
          ctx.moveTo(corners[k].x, corners[k].y); ctx.lineTo(corners[k + 4].x, corners[k + 4].y);
        }
        ctx.stroke();
      }
    }

    // Draw Pipes (Sprinkler blue vs Hydrant crimson)
    const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
    for (const pipe of project.pipes.filter((p) => p.floorId === activeFloorId)) {
      const a = nodesById.get(pipe.startNodeId);
      const b = nodesById.get(pipe.endNodeId);
      if (!a || !b) continue;
      const pA = iso(a.x, a.y, a.z);
      const pB = iso(b.x, b.y, b.z);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = pipe.networkKind === 'HYDRANT' ? '#EF4444' : pipe.role === 'BRANCH' ? '#0EA5E9' : '#38BDF8';
      ctx.lineWidth = pipe.networkKind === 'HYDRANT' ? 2.8 : Math.max(1.5, pipe.nominalDiameterMm / 30);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Draw Sprinklers
    for (const spr of project.sprinklers.filter((s) => s.floorId === activeFloorId)) {
      const sp = iso(spr.x, spr.y, spr.elevation);
      ctx.fillStyle = spr.activeInRemoteArea ? '#EF4444' : '#38BDF8';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Draw Hydrants
    for (const hy of (project.hydrants ?? []).filter((hi) => hi.floorId === activeFloorId)) {
      const sp = iso(hy.x, hy.y, hy.z);
      ctx.fillStyle = hy.kind === 'RECALQUE' ? '#F59E0B' : '#DC2626';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.fillRect(sp.x - 5, sp.y - 7, 10, 14);
      ctx.strokeRect(sp.x - 5, sp.y - 7, 10, 14);
      ctx.fillStyle = '#FCA5A5';
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(hy.tag, sp.x + 8, sp.y + 3);
    }

    // Legend
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`VISTA ISOMÉTRICA (30°/30°) — ${floor.code} · Ortogonal 90°`, 18, 22);
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Arraste p/ mover · Roda p/ zoom · Azul: Sprinklers · Vermelho: Hidrantes · Âmbar: Racks', 18, 37);
  }, [project, activeFloorId, zoom, pan, floor]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-[#090D14] cursor-grab"
      onPointerDown={(e) => { dragRef.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y }; }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        setPan({ x: dragRef.current.px + (e.clientX - dragRef.current.sx), y: dragRef.current.py + (e.clientY - dragRef.current.sy) });
      }}
      onPointerUp={() => { dragRef.current = null; }}
      onPointerLeave={() => { dragRef.current = null; }}
      onWheel={(e) => {
        e.preventDefault();
        setZoom((z) => Math.max(6, Math.min(80, z * (e.deltaY < 0 ? 1.12 : 0.89))));
      }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <button
        onClick={() => { setZoom(20); setPan({ x: 0, y: 20 }); }}
        className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F1623]/95 border border-[#1E293B] text-xs text-[#CBD5E1] hover:text-white cursor-pointer"
      >
        <Maximize2 className="w-3 h-3" /> Centralizar
      </button>
    </div>
  );
};
