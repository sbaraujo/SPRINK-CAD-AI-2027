import React, { useMemo, useRef, useState } from 'react';
import { Download, Printer, Layers, Box, Columns2, LayoutGrid } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import type { SygmaProjectModel } from '../types/projectModel';

type SheetMode = 'MULTIPLE' | 'PLAN' | 'SECTION_XZ' | 'SECTION_YZ' | 'ISO';

function getFloorExtents(project: SygmaProjectModel, floorId: string) {
  const xs: number[] = [];
  const ys: number[] = [];
  project.zones.filter((z) => z.floorId === floorId).forEach((z) => z.polygon.forEach((p) => { xs.push(p.x); ys.push(p.y); }));
  project.archElements.filter((a) => a.floorId === floorId).forEach((a) => { xs.push(a.x1, a.x2); ys.push(a.y1, a.y2); });
  project.sprinklers.filter((s) => s.floorId === floorId).forEach((s) => { xs.push(s.x); ys.push(s.y); });
  (project.hydrants ?? []).filter((h) => h.floorId === floorId).forEach((h) => { xs.push(h.x); ys.push(h.y); });
  project.nodes.filter((n) => n.floorId === floorId).forEach((n) => { xs.push(n.x); ys.push(n.y); });
  if (xs.length === 0) { xs.push(0, 24); ys.push(0, 16); }
  return {
    minX: Math.min(...xs) - 2,
    maxX: Math.max(...xs) + 2,
    minY: Math.min(...ys) - 2,
    maxY: Math.max(...ys) + 2,
  };
}

function isHydrantPipe(pipeTag: string): boolean {
  return pipeTag.startsWith('HID') || pipeTag.startsWith('H-') || pipeTag.includes('HID');
}

const PlanSvg: React.FC<{ project: SygmaProjectModel; floorId: string; w: number; h: number }> = ({ project, floorId, w, h }) => {
  const ext = getFloorExtents(project, floorId);
  const pad = 42;
  const sx = (w - pad * 2) / Math.max(1, ext.maxX - ext.minX);
  const sy = (h - pad * 2) / Math.max(1, ext.maxY - ext.minY);
  const scale = Math.min(sx, sy);
  const ox = pad + ((w - pad * 2) - (ext.maxX - ext.minX) * scale) / 2;
  const oy = pad + ((h - pad * 2) - (ext.maxY - ext.minY) * scale) / 2;
  const px = (x: number) => ox + (x - ext.minX) * scale;
  const py = (y: number) => h - (oy + (y - ext.minY) * scale);

  const nodeMap = new Map(project.nodes.map((n) => [n.id, n]));
  const floor = project.floors.find((f) => f.id === floorId);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full bg-[#090D14]">
      <rect x="0" y="0" width={w} height={h} fill="#090D14" />
      <text x="12" y="20" fill="#CBD5E1" fontSize="11" fontFamily="monospace" fontWeight="600">
        PLANTA 2D — {floor?.code ?? floorId} (Elev. {(floor?.elevation ?? 0).toFixed(2)} m · Vetorial, sem WebGL/3D)
      </text>

      {/* Zones */}
      {project.zones.filter((z) => z.floorId === floorId).map((z) => (
        <polygon
          key={z.id}
          points={z.polygon.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')}
          fill="rgba(37,99,235,0.08)"
          stroke="#2563EB"
          strokeWidth="1.2"
          strokeDasharray="6,4"
        />
      ))}

      {/* Remote Area Polygon */}
      {floor?.remoteAreaPolygon && floor.remoteAreaPolygon.length >= 3 && (
        <polygon
          points={floor.remoteAreaPolygon.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')}
          fill="rgba(245,158,11,0.12)"
          stroke="#F59E0B"
          strokeWidth="1.5"
          strokeDasharray="4,3"
        />
      )}

      {/* Architectural Elements */}
      {project.archElements.filter((a) => a.floorId === floorId).map((a) => (
        a.type === 'COLUMN' ? (
          <rect
            key={a.id}
            x={px(a.x1) - 4}
            y={py(a.y1) - 4}
            width="8"
            height="8"
            fill="#475569"
            stroke="#94A3B8"
            strokeWidth="0.8"
          />
        ) : (
          <line
            key={a.id}
            x1={px(a.x1)}
            y1={py(a.y1)}
            x2={px(a.x2)}
            y2={py(a.y2)}
            stroke={a.type === 'BEAM' ? '#475569' : '#94A3B8'}
            strokeWidth={a.type === 'WALL' ? 2.6 : 1.4}
            strokeDasharray={a.type === 'BEAM' ? '4,3' : undefined}
          />
        )
      ))}

      {/* Pipes: Sprinklers (blue) vs Hydrants (crimson) */}
      {project.pipes.filter((p) => p.floorId === floorId).map((p) => {
        const a = nodeMap.get(p.startNodeId);
        const b = nodeMap.get(p.endNodeId);
        if (!a || !b) return null;
        const isHid = isHydrantPipe(p.tag);
        return (
          <line
            key={p.id}
            x1={px(a.x)}
            y1={py(a.y)}
            x2={px(b.x)}
            y2={py(b.y)}
            stroke={isHid ? '#DC2626' : p.role === 'BRANCH' ? '#38BDF8' : '#2563EB'}
            strokeWidth={isHid ? 2.6 : p.role === 'BRANCH' ? 1.5 : 2.8}
          />
        );
      })}

      {/* Sprinklers */}
      {project.sprinklers.filter((s) => s.floorId === floorId).map((s) => (
        <g key={s.id}>
          <circle
            cx={px(s.x)}
            cy={py(s.y)}
            r={s.activeInRemoteArea ? 4.2 : 3.0}
            fill={s.activeInRemoteArea ? '#F59E0B' : '#0EA5E9'}
            stroke="#090D14"
            strokeWidth="0.9"
          />
        </g>
      ))}

      {/* Hydrants */}
      {(project.hydrants ?? []).filter((hy) => hy.floorId === floorId).map((hy) => (
        <g key={hy.id}>
          <rect x={px(hy.x) - 5.5} y={py(hy.y) - 5.5} width="11" height="11" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1" />
          <text x={px(hy.x) + 8} y={py(hy.y) + 3} fill="#FCA5A5" fontSize="9" fontFamily="monospace">{hy.tag}</text>
        </g>
      ))}

      {/* Scale bar */}
      <g transform={`translate(${w - 135}, ${h - 24})`}>
        <line x1="0" y1="0" x2={scale * 5} y2="0" stroke="#CBD5E1" strokeWidth="2" />
        <text x="0" y="-5" fill="#94A3B8" fontSize="9" fontFamily="monospace">5.0 m</text>
      </g>
    </svg>
  );
};

const SectionSvg: React.FC<{ project: SygmaProjectModel; floorId: string; axis: 'XZ' | 'YZ'; w: number; h: number }> = ({
  project,
  floorId,
  axis,
  w,
  h,
}) => {
  const floor = project.floors.find((f) => f.id === floorId) ?? project.floors[0];
  const ext = getFloorExtents(project, floorId);
  const minU = axis === 'XZ' ? ext.minX : ext.minY;
  const maxU = axis === 'XZ' ? ext.maxX : ext.maxY;
  const baseZ = floor?.elevation ?? 0;
  const ceilH = floor?.ceilingHeight ?? 4.0;
  const dropM = floor?.installationDropM ?? 0.3;
  const instZ = baseZ + Math.max(1.8, ceilH - dropM);
  const slopeDeg = floor?.roofSlopeDeg ?? 0;
  const rType = floor?.roofType ?? 'FLAT';
  const rise =
    rType !== 'FLAT' && slopeDeg > 0.1
      ? ((maxU - minU - 4) / (rType === 'GABLE' ? 2 : 1)) * Math.tan((Math.min(45, slopeDeg) * Math.PI) / 180)
      : 0;
  const minZ = baseZ - 0.8;
  const maxZ = baseZ + ceilH + rise + 1.4;

  const padL = 54;
  const padR = 110;
  const padT = 36;
  const padB = 34;
  const sx = (w - padL - padR) / Math.max(1, maxU - minU);
  const sz = (h - padT - padB) / Math.max(1, maxZ - minZ);
  const scale = Math.min(sx, sz);
  const ox = padL + ((w - padL - padR) - (maxU - minU) * scale) / 2;
  const oy = padT + ((h - padT - padB) - (maxZ - minZ) * scale) / 2;
  const pu = (u: number) => ox + (u - minU) * scale;
  const pz = (z: number) => oy + (maxZ - z) * scale;
  const nodeMap = new Map(project.nodes.map((n) => [n.id, n]));
  const storage = project.storageConfig;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full bg-[#090D14]">
      <rect x="0" y="0" width={w} height={h} fill="#090D14" />
      <text x="12" y="20" fill="#CBD5E1" fontSize="11" fontFamily="monospace" fontWeight="600">
        CORTE {axis} — {floor?.code ?? floorId} (H_teto={ceilH.toFixed(2)} m · Δh={dropM.toFixed(2)} m · H_inst={(ceilH - dropM).toFixed(2)} m)
      </text>

      {/* Elevation gridlines */}
      {Array.from({ length: Math.ceil(maxZ - minZ) + 1 }, (_, i) => Math.floor(minZ) + i).map((z) => (
        <g key={z}>
          <line x1={padL} y1={pz(z)} x2={w - padR} y2={pz(z)} stroke="rgba(148,163,184,0.12)" />
          <text x={padL - 6} y={pz(z) + 3} textAnchor="end" fill="#64748B" fontSize="9" fontFamily="monospace">
            {z.toFixed(1)}m
          </text>
        </g>
      ))}

      {/* Floor slab */}
      <rect x={pu(minU + 1)} y={pz(baseZ)} width={Math.max(10, (maxU - minU - 2) * scale)} height="8" fill="#1E293B" stroke="#475569" />

      {/* Roof/Ceiling profile */}
      {rType === 'GABLE' && rise > 0.05 ? (
        <polyline
          points={`${pu(minU + 1)},${pz(baseZ + ceilH)} ${pu((minU + maxU) / 2)},${pz(baseZ + ceilH + rise)} ${pu(maxU - 1)},${pz(baseZ + ceilH)}`}
          fill="none"
          stroke="#94A3B8"
          strokeWidth="2"
        />
      ) : rType === 'SINGLE_SLOPE' && rise > 0.05 ? (
        <line x1={pu(minU + 1)} y1={pz(baseZ + ceilH)} x2={pu(maxU - 1)} y2={pz(baseZ + ceilH + rise)} stroke="#94A3B8" strokeWidth="2" />
      ) : (
        <line x1={pu(minU + 1)} y1={pz(baseZ + ceilH)} x2={pu(maxU - 1)} y2={pz(baseZ + ceilH)} stroke="#94A3B8" strokeWidth="2" />
      )}

      {/* Installation plane dashed line */}
      <line x1={pu(minU + 1)} y1={pz(instZ)} x2={pu(maxU - 1)} y2={pz(instZ)} stroke="#38BDF8" strokeWidth="1" strokeDasharray="4,4" />

      {/* Storage rack silhouette if enabled */}
      {storage?.enabled && (
        <rect
          x={pu(minU + 3)}
          y={pz(baseZ + Math.min(ceilH - 0.3, storage.maxStorageHeightM))}
          width={Math.max(24, (maxU - minU - 8) * scale)}
          height={Math.max(10, Math.min(ceilH - 0.3, storage.maxStorageHeightM) * scale)}
          fill="rgba(245,158,11,0.12)"
          stroke="#F59E0B"
          strokeWidth="1.2"
          strokeDasharray="3,2"
        />
      )}

      {/* Pipes projected on X-Z or Y-Z */}
      {project.pipes.filter((p) => p.floorId === floorId).map((p) => {
        const a = nodeMap.get(p.startNodeId);
        const b = nodeMap.get(p.endNodeId);
        if (!a || !b) return null;
        const u1 = axis === 'XZ' ? a.x : a.y;
        const u2 = axis === 'XZ' ? b.x : b.y;
        const isHid = isHydrantPipe(p.tag);
        return (
          <line
            key={p.id}
            x1={pu(u1)}
            y1={pz(a.z)}
            x2={pu(u2)}
            y2={pz(b.z)}
            stroke={isHid ? '#DC2626' : '#38BDF8'}
            strokeWidth={isHid ? 2.4 : 1.7}
          />
        );
      })}

      {/* Sprinklers */}
      {project.sprinklers.filter((s) => s.floorId === floorId).map((s) => {
        const u = axis === 'XZ' ? s.x : s.y;
        return <circle key={s.id} cx={pu(u)} cy={pz(s.elevation)} r="3.2" fill={s.activeInRemoteArea ? '#F59E0B' : '#0EA5E9'} />;
      })}

      {/* Right-side elevation legend */}
      <g transform={`translate(${w - padR + 10}, ${pz(baseZ + ceilH)})`}>
        <text x="0" y="0" fill="#CBD5E1" fontSize="9" fontFamily="monospace">Teto {(baseZ + ceilH).toFixed(2)}m</text>
      </g>
      <g transform={`translate(${w - padR + 10}, ${pz(instZ) + 10})`}>
        <text x="0" y="0" fill="#38BDF8" fontSize="9" fontFamily="monospace">Inst. {instZ.toFixed(2)}m</text>
      </g>
      <g transform={`translate(${w - padR + 10}, ${pz(baseZ)})`}>
        <text x="0" y="0" fill="#94A3B8" fontSize="9" fontFamily="monospace">Piso {baseZ.toFixed(2)}m</text>
      </g>
    </svg>
  );
};

const IsometricSvg: React.FC<{ project: SygmaProjectModel; floorId: string; w: number; h: number }> = ({ project, floorId, w, h }) => {
  const floor = project.floors.find((f) => f.id === floorId) ?? project.floors[0];
  const ext = getFloorExtents(project, floorId);
  const baseZ = floor?.elevation ?? 0;
  const ceilH = floor?.ceilingHeight ?? 4.0;
  const cos30 = Math.cos(Math.PI / 6);
  const sin30 = Math.sin(Math.PI / 6);

  const isoRaw = (x: number, y: number, z: number) => ({
    u: (x - y) * cos30,
    v: (x + y) * sin30 - z,
  });

  const corners = [
    isoRaw(ext.minX, ext.minY, baseZ),
    isoRaw(ext.maxX, ext.minY, baseZ),
    isoRaw(ext.maxX, ext.maxY, baseZ),
    isoRaw(ext.minX, ext.maxY, baseZ),
    isoRaw(ext.minX, ext.minY, baseZ + ceilH + 1),
    isoRaw(ext.maxX, ext.maxY, baseZ + ceilH + 1),
  ];
  const minU = Math.min(...corners.map((c) => c.u));
  const maxU = Math.max(...corners.map((c) => c.u));
  const minV = Math.min(...corners.map((c) => c.v));
  const maxV = Math.max(...corners.map((c) => c.v));
  const pad = 42;
  const scale = Math.min((w - pad * 2) / Math.max(1, maxU - minU), (h - pad * 2) / Math.max(1, maxV - minV));
  const ox = pad + ((w - pad * 2) - (maxU - minU) * scale) / 2;
  const oy = pad + ((h - pad * 2) - (maxV - minV) * scale) / 2;
  const pIso = (x: number, y: number, z: number) => {
    const r = isoRaw(x, y, z);
    return { x: ox + (r.u - minU) * scale, y: oy + (r.v - minV) * scale };
  };
  const nodeMap = new Map(project.nodes.map((n) => [n.id, n]));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full bg-[#090D14]">
      <rect x="0" y="0" width={w} height={h} fill="#090D14" />
      <text x="12" y="20" fill="#CBD5E1" fontSize="11" fontFamily="monospace" fontWeight="600">
        ISOMÉTRICO 30°/30° — {floor?.code ?? floorId} (Projeção Axonométrica Vetorial 2D)
      </text>

      {/* Floor box outline */}
      {(() => {
        const p1 = pIso(ext.minX, ext.minY, baseZ);
        const p2 = pIso(ext.maxX, ext.minY, baseZ);
        const p3 = pIso(ext.maxX, ext.maxY, baseZ);
        const p4 = pIso(ext.minX, ext.maxY, baseZ);
        return (
          <polygon
            points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`}
            fill="rgba(30,41,59,0.28)"
            stroke="#475569"
            strokeWidth="1.2"
          />
        );
      })()}

      {/* Pipes */}
      {project.pipes.filter((p) => p.floorId === floorId).map((p) => {
        const a = nodeMap.get(p.startNodeId);
        const b = nodeMap.get(p.endNodeId);
        if (!a || !b) return null;
        const p1 = pIso(a.x, a.y, a.z);
        const p2 = pIso(b.x, b.y, b.z);
        const isHid = isHydrantPipe(p.tag);
        return (
          <line
            key={p.id}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={isHid ? '#DC2626' : p.role === 'BRANCH' ? '#38BDF8' : '#2563EB'}
            strokeWidth={isHid ? 2.5 : p.role === 'BRANCH' ? 1.5 : 2.6}
          />
        );
      })}

      {/* Sprinklers */}
      {project.sprinklers.filter((s) => s.floorId === floorId).map((s) => {
        const pt = pIso(s.x, s.y, s.elevation);
        return <circle key={s.id} cx={pt.x} cy={pt.y} r="3" fill={s.activeInRemoteArea ? '#F59E0B' : '#0EA5E9'} />;
      })}

      {/* Hydrants */}
      {(project.hydrants ?? []).filter((hy) => hy.floorId === floorId).map((hy) => {
        const pt = pIso(hy.x, hy.y, hy.z);
        return <rect key={hy.id} x={pt.x - 4} y={pt.y - 4} width="8" height="8" fill="#DC2626" stroke="#FFF" strokeWidth="0.9" />;
      })}

      {/* Mini triad */}
      <g transform={`translate(48, ${h - 36})`}>
        <line x1="0" y1="0" x2={22 * cos30} y2={22 * sin30} stroke="#EF4444" strokeWidth="1.6" />
        <text x={25 * cos30} y={26 * sin30} fill="#EF4444" fontSize="9" fontFamily="monospace">X</text>
        <line x1="0" y1="0" x2={-22 * cos30} y2={22 * sin30} stroke="#10B981" strokeWidth="1.6" />
        <text x={-30 * cos30} y={26 * sin30} fill="#10B981" fontSize="9" fontFamily="monospace">Y</text>
        <line x1="0" y1="0" x2="0" y2="-24" stroke="#38BDF8" strokeWidth="1.6" />
        <text x="-3" y="-28" fill="#38BDF8" fontSize="9" fontFamily="monospace">Z</text>
      </g>
    </svg>
  );
};

export const IndependentViewsPanel: React.FC = () => {
  const { project, activeFloorId, setToast } = useProjectStore();
  const [mode, setMode] = useState<SheetMode>('MULTIPLE');
  const exportWrapRef = useRef<HTMLDivElement>(null);

  const floor = useMemo(
    () => project.floors.find((f) => f.id === activeFloorId) ?? project.floors[0],
    [project.floors, activeFloorId]
  );

  const downloadActiveSvg = () => {
    const svg = exportWrapRef.current?.querySelector('svg');
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sygma_${floor?.code ?? 'piso'}_${mode.toLowerCase()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setToast({ text: `Prancha vetorial SVG (${mode}) exportada com sucesso.`, tone: 'success' });
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0F17] overflow-hidden">
      {/* Header Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0F1623] border-b border-[#1E293B]">
        <div>
          <h2 className="text-xs font-semibold text-white">Pranchas Independentes: 2D · Corte · Isométrico</h2>
          <p className="text-[11px] text-[#94A3B8]">
            Renderização vetorial SVG pura (totalmente independente do motor 3D/Three.js). Piso {floor?.code} — Sprinklers (azul) e Hidrantes (vermelho).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {(
            [
              { id: 'MULTIPLE', label: 'Prancha 3 Vistas', icon: LayoutGrid },
              { id: 'PLAN', label: 'Planta 2D', icon: Layers },
              { id: 'SECTION_XZ', label: 'Corte X-Z', icon: Columns2 },
              { id: 'SECTION_YZ', label: 'Corte Y-Z', icon: Columns2 },
              { id: 'ISO', label: 'Isométrico', icon: Box },
            ] as const
          ).map((b) => {
            const Icon = b.icon;
            return (
              <button
                key={b.id}
                onClick={() => setMode(b.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border cursor-pointer ${
                  mode === b.id
                    ? 'bg-[#2563EB]/25 border-[#2563EB] text-white'
                    : 'bg-[#0B0F17] border-[#263142] text-[#94A3B8] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {b.label}
              </button>
            );
          })}
          <button
            onClick={downloadActiveSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0F172A] border border-[#334155] text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" /> SVG
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0F172A] border border-[#334155] text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#34D399]" /> Imprimir
          </button>
        </div>
      </div>

      {/* Canvas Area */}
      <div ref={exportWrapRef} className="flex-1 min-h-0 overflow-auto p-3">
        {mode === 'MULTIPLE' ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 h-full min-h-[540px]">
            <div className="rounded-lg border border-[#1E293B] overflow-hidden xl:row-span-2 min-h-[320px]">
              <PlanSvg project={project} floorId={activeFloorId} w={760} h={560} />
            </div>
            <div className="rounded-lg border border-[#1E293B] overflow-hidden min-h-[250px]">
              <SectionSvg project={project} floorId={activeFloorId} axis="XZ" w={680} h={280} />
            </div>
            <div className="rounded-lg border border-[#1E293B] overflow-hidden min-h-[250px]">
              <IsometricSvg project={project} floorId={activeFloorId} w={680} h={280} />
            </div>
          </div>
        ) : (
          <div className="h-full min-h-[480px] rounded-lg border border-[#1E293B] overflow-hidden">
            {mode === 'PLAN' && <PlanSvg project={project} floorId={activeFloorId} w={1000} h={620} />}
            {mode === 'SECTION_XZ' && <SectionSvg project={project} floorId={activeFloorId} axis="XZ" w={1000} h={560} />}
            {mode === 'SECTION_YZ' && <SectionSvg project={project} floorId={activeFloorId} axis="YZ" w={1000} h={560} />}
            {mode === 'ISO' && <IsometricSvg project={project} floorId={activeFloorId} w={1000} h={620} />}
          </div>
        )}
      </div>
    </div>
  );
};
