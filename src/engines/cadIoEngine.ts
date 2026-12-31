import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ArchitecturalElement, SygmaProjectModel } from '../types/projectModel';
import { createId } from './geometry';
import { detectInterferences } from './interferenceEngine';
import { computeFluidDeliveryTime } from './hydraulicEngine';
import { generateProjectBoq } from './materialsEngine';
import { runNormativeAudit } from './normativeEngine';
import { countNonOrthogonalPipes, enforceOrthogonal90Pipes } from './pipeRouting';
import { analyzePumpAndSupply } from './pumpAndReservoir';
import { analyzeRemoteArea } from './sprinklerLayout';
import { barToMeterH2O } from './units';

export function exportFloorToDxf(project: SygmaProjectModel, floorId: string): string {
  const out: string[] = [];
  const push = (code: number, value: string | number) => {
    out.push(String(code), String(value));
  };

  // Guarantee strict 90° orthogonal pipes before exporting CAD geometry
  const ortho = enforceOrthogonal90Pipes(project.nodes, project.pipes, floorId);
  const nodesById = new Map(ortho.nodes.map((n) => [n.id, n]));

  // DXF Header (units = meters, AutoCAD R12/2000 compatible)
  push(0, 'SECTION');
  push(2, 'HEADER');
  push(9, '$ACADVER');
  push(1, 'AC1009');
  push(9, '$INSUNITS');
  push(70, 6);
  push(0, 'ENDSEC');

  // Layer table
  const dxfLayers: Array<[string, number]> = [
    ['ARCH_WALLS', 7],
    ['ARCH_DOORS', 8],
    ['STRUCT_BEAMS', 2],
    ['STRUCT_COLUMNS', 9],
    ['ZONES', 5],
    ['PIPES_MAIN', 4],
    ['PIPES_BRANCH', 1],
    ['SPRINKLERS', 1],
    ['EQUIPMENT', 3],
    ['DIMENSIONS', 6],
    ['ANNOTATIONS', 7],
  ];
  push(0, 'SECTION');
  push(2, 'TABLES');
  push(0, 'TABLE');
  push(2, 'LAYER');
  push(70, dxfLayers.length);
  for (const [name, color] of dxfLayers) {
    push(0, 'LAYER');
    push(2, name);
    push(70, 0);
    push(62, color);
    push(6, 'CONTINUOUS');
  }
  push(0, 'ENDTAB');
  push(0, 'ENDSEC');

  // Entities
  push(0, 'SECTION');
  push(2, 'ENTITIES');

  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number, color = 7, z1 = 0, z2 = 0) => {
    push(0, 'LINE');
    push(8, layer);
    push(62, color);
    push(10, x1.toFixed(3));
    push(20, y1.toFixed(3));
    push(30, z1.toFixed(3));
    push(11, x2.toFixed(3));
    push(21, y2.toFixed(3));
    push(31, z2.toFixed(3));
  };

  const addCircle = (layer: string, cx: number, cy: number, r: number, color = 1) => {
    push(0, 'CIRCLE');
    push(8, layer);
    push(62, color);
    push(10, cx.toFixed(3));
    push(20, cy.toFixed(3));
    push(30, 0);
    push(40, r.toFixed(3));
  };

  const addText = (layer: string, x: number, y: number, text: string, h = 0.25, color = 7) => {
    push(0, 'TEXT');
    push(8, layer);
    push(62, color);
    push(10, x.toFixed(3));
    push(20, y.toFixed(3));
    push(30, 0);
    push(40, h);
    push(1, text);
  };

  // Architectural elements
  for (const el of project.archElements.filter((e) => e.floorId === floorId)) {
    if (el.type === 'COLUMN') {
      const hw = Math.max(0.1, el.width / 2);
      addLine('STRUCT_COLUMNS', el.x1 - hw, el.y1 - hw, el.x1 + hw, el.y1 - hw, 9);
      addLine('STRUCT_COLUMNS', el.x1 + hw, el.y1 - hw, el.x1 + hw, el.y1 + hw, 9);
      addLine('STRUCT_COLUMNS', el.x1 + hw, el.y1 + hw, el.x1 - hw, el.y1 + hw, 9);
      addLine('STRUCT_COLUMNS', el.x1 - hw, el.y1 + hw, el.x1 - hw, el.y1 - hw, 9);
    } else {
      addLine(el.layerId, el.x1, el.y1, el.x2, el.y2, el.type === 'BEAM' ? 2 : el.type === 'DOOR' ? 8 : 7);
    }
  }

  // Zones
  for (const z of project.zones.filter((zn) => zn.floorId === floorId)) {
    for (let i = 0; i < z.polygon.length; i++) {
      const a = z.polygon[i];
      const b = z.polygon[(i + 1) % z.polygon.length];
      addLine('ZONES', a.x, a.y, b.x, b.y, 5);
    }
    if (z.polygon.length > 0) {
      const cx = z.polygon.reduce((s, p) => s + p.x, 0) / z.polygon.length;
      const cy = z.polygon.reduce((s, p) => s + p.y, 0) / z.polygon.length;
      addText('ANNOTATIONS', cx, cy, `${z.name} (${z.hazardClass} - ${z.areaM2.toFixed(1)} m2)`, 0.28, 5);
    }
  }

  // Strictly 90° orthogonal pipes
  for (const pipe of ortho.pipes.filter((p) => p.floorId === floorId)) {
    const a = nodesById.get(pipe.startNodeId);
    const b = nodesById.get(pipe.endNodeId);
    if (!a || !b) continue;
    const isMain = pipe.role !== 'BRANCH';
    addLine(isMain ? 'PIPES_MAIN' : 'PIPES_BRANCH', a.x, a.y, b.x, b.y, isMain ? 4 : 1, a.z, b.z);
    // Only place horizontal/plan text labels on non-pure-vertical risers
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0.2) {
      addText('ANNOTATIONS', (a.x + b.x) / 2, (a.y + b.y) / 2 + 0.16, `${pipe.tag} DN${pipe.nominalDiameterMm}`, 0.2, isMain ? 4 : 2);
    }
  }

  // Sprinklers
  for (const spr of project.sprinklers.filter((s) => s.floorId === floorId)) {
    addCircle('SPRINKLERS', spr.x, spr.y, 0.22, 1);
    addLine('SPRINKLERS', spr.x - 0.18, spr.y, spr.x + 0.18, spr.y, 1);
    addLine('SPRINKLERS', spr.x, spr.y - 0.18, spr.x, spr.y + 0.18, 1);
    addText('ANNOTATIONS', spr.x + 0.26, spr.y + 0.14, `${spr.tag} K${spr.kFactorMetric}`, 0.18, 7);
  }

  // Equipment
  for (const eq of project.equipment.filter((e) => e.floorId === floorId)) {
    addCircle('EQUIPMENT', eq.x, eq.y, 0.45, 3);
    addText('ANNOTATIONS', eq.x + 0.52, eq.y + 0.1, `${eq.tag} ${eq.type}`, 0.22, 3);
  }

  // Dimensions & annotations
  for (const ann of project.annotations.filter((a) => a.floorId === floorId)) {
    if (ann.type === 'DIMENSION' && ann.x2 !== undefined && ann.y2 !== undefined) {
      addLine('DIMENSIONS', ann.x1, ann.y1, ann.x2, ann.y2, 6);
      const len = Math.hypot(ann.x2 - ann.x1, ann.y2 - ann.y1);
      addText('DIMENSIONS', (ann.x1 + ann.x2) / 2, (ann.y1 + ann.y2) / 2 + 0.15, `${len.toFixed(2)} m`, 0.22, 6);
    } else if (ann.text) {
      addText('ANNOTATIONS', ann.x1, ann.y1, ann.text, 0.28, 7);
    }
  }

  push(0, 'ENDSEC');
  push(0, 'EOF');
  return out.join('\n');
}

export function importDxfText(dxfText: string, floorId: string, unitScaleFactor = 1): ArchitecturalElement[] {
  const lines = dxfText.split(/\r?\n/).map((l) => l.trim());
  const elements: ArchitecturalElement[] = [];
  let inEntities = false;
  let i = 0;

  while (i < lines.length - 1) {
    const code = lines[i];
    const val = lines[i + 1];
    if (code === '2' && val === 'ENTITIES') inEntities = true;
    if (code === '0' && val === 'ENDSEC' && inEntities) break;

    if (inEntities && code === '0' && val === 'LINE') {
      let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
      let layer = 'ARCH_WALLS';
      i += 2;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        if (c === '10') x1 = (parseFloat(v) || 0) * unitScaleFactor;
        if (c === '20') y1 = (parseFloat(v) || 0) * unitScaleFactor;
        if (c === '11') x2 = (parseFloat(v) || 0) * unitScaleFactor;
        if (c === '21') y2 = (parseFloat(v) || 0) * unitScaleFactor;
        i += 2;
      }
      if (Math.hypot(x2 - x1, y2 - y1) < 1e-4) continue;
      const isBeam = /beam|viga/i.test(layer);
      const isDoor = /door|porta|vao|vão/i.test(layer);
      elements.push({
        id: createId('DXF'),
        floorId,
        type: isBeam ? 'BEAM' : isDoor ? 'DOOR' : 'WALL',
        layerId: isBeam ? 'STRUCT_BEAMS' : isDoor ? 'ARCH_DOORS' : 'ARCH_WALLS',
        name: `DXF ${isBeam ? 'Viga' : isDoor ? 'Porta' : 'Parede'} ${elements.length + 1}`,
        x1: Number(x1.toFixed(3)),
        y1: Number(y1.toFixed(3)),
        x2: Number(x2.toFixed(3)),
        y2: Number(y2.toFixed(3)),
        width: isBeam ? 0.3 : 0.2,
        height: isBeam ? 0.45 : 3.2,
        elevationBase: isBeam ? 3.2 : 0,
        validationState: 'PENDING',
        recognitionConfidence: 0.9,
        origin: 'IMPORTED',
      });
      continue;
    }

    if (inEntities && code === '0' && val === 'LWPOLYLINE') {
      let layer = 'ARCH_WALLS';
      let closed = false;
      const pts: Array<{ x: number; y: number }> = [];
      let pendingX: number | null = null;
      i += 2;
      while (i < lines.length - 1 && lines[i] !== '0') {
        const c = lines[i];
        const v = lines[i + 1];
        if (c === '8') layer = v;
        if (c === '70') closed = (parseInt(v, 10) & 1) === 1;
        if (c === '10') pendingX = (parseFloat(v) || 0) * unitScaleFactor;
        if (c === '20' && pendingX !== null) {
          pts.push({ x: pendingX, y: (parseFloat(v) || 0) * unitScaleFactor });
          pendingX = null;
        }
        i += 2;
      }
      const isBeam = /beam|viga/i.test(layer);
      const count = closed ? pts.length : pts.length - 1;
      for (let k = 0; k < count; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % pts.length];
        if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
        elements.push({
          id: createId('DXF'),
          floorId,
          type: isBeam ? 'BEAM' : 'WALL',
          layerId: isBeam ? 'STRUCT_BEAMS' : 'ARCH_WALLS',
          name: `DXF ${isBeam ? 'Viga' : 'Parede'} ${elements.length + 1}`,
          x1: Number(a.x.toFixed(3)),
          y1: Number(a.y.toFixed(3)),
          x2: Number(b.x.toFixed(3)),
          y2: Number(b.y.toFixed(3)),
          width: isBeam ? 0.3 : 0.2,
          height: isBeam ? 0.45 : 3.2,
          elevationBase: isBeam ? 3.2 : 0,
          validationState: 'PENDING',
          recognitionConfidence: 0.9,
          origin: 'IMPORTED',
        });
      }
      continue;
    }

    i += 2;
  }
  return elements;
}

export function exportFloorToSvg(project: SygmaProjectModel, floorId: string): string {
  const scale = 28;
  const pad = 40;
  const allX: number[] = [0, 28];
  const allY: number[] = [0, 18];
  project.archElements.filter((e) => e.floorId === floorId).forEach((e) => { allX.push(e.x1, e.x2); allY.push(e.y1, e.y2); });
  project.sprinklers.filter((s) => s.floorId === floorId).forEach((s) => { allX.push(s.x); allY.push(s.y); });

  const minX = Math.min(...allX);
  const maxX = Math.max(...allX);
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);
  const width = Math.ceil((maxX - minX) * scale + pad * 2);
  const height = Math.ceil((maxY - minY) * scale + pad * 2);
  const tx = (x: number) => ((x - minX) * scale + pad).toFixed(1);
  const ty = (y: number) => ((maxY - y) * scale + pad).toFixed(1);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="background:#0B0F17;font-family:monospace">`,
    `<text x="${pad}" y="24" fill="#E6ECF4" font-size="13">${project.metadata.name} — Planta ${project.floors.find((f) => f.id === floorId)?.name ?? floorId}</text>`,
  ];

  for (const el of project.archElements.filter((e) => e.floorId === floorId)) {
    if (el.type === 'COLUMN') {
      parts.push(`<rect x="${Number(tx(el.x1)) - 5}" y="${Number(ty(el.y1)) - 5}" width="10" height="10" fill="#64748B"/>`);
    } else {
      const col = el.type === 'BEAM' ? '#F59E0B' : '#94A3B8';
      parts.push(`<line x1="${tx(el.x1)}" y1="${ty(el.y1)}" x2="${tx(el.x2)}" y2="${ty(el.y2)}" stroke="${col}" stroke-width="${el.type === 'BEAM' ? 2.5 : 3}" stroke-dasharray="${el.type === 'BEAM' ? '6,4' : ''}"/>`);
    }
  }

  const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
  for (const p of project.pipes.filter((pi) => pi.floorId === floorId)) {
    const a = nodesById.get(p.startNodeId);
    const b = nodesById.get(p.endNodeId);
    if (!a || !b) continue;
    const sw = p.role === 'BRANCH' ? 2 : 4;
    parts.push(`<line x1="${tx(a.x)}" y1="${ty(a.y)}" x2="${tx(b.x)}" y2="${ty(b.y)}" stroke="#38BDF8" stroke-width="${sw}"/>`);
  }

  for (const s of project.sprinklers.filter((sp) => sp.floorId === floorId)) {
    parts.push(`<circle cx="${tx(s.x)}" cy="${ty(s.y)}" r="5" fill="#EF4444" stroke="#FFF" stroke-width="1"/>`);
    parts.push(`<text x="${Number(tx(s.x)) + 7}" y="${Number(ty(s.y)) + 4}" fill="#E2E8F0" font-size="9">${s.tag}</text>`);
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getLastTableY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40;
}

function drawPumpCurveInPdf(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  points: Array<{ flowLmin: number; pumpHeadM: number; systemHeadM: number }>,
  dutyFlow: number,
  dutyHead: number
): void {
  if (points.length < 2) return;
  const maxQ = Math.max(100, ...points.map((p) => p.flowLmin));
  const maxH = Math.max(20, ...points.map((p) => Math.max(p.pumpHeadM, p.systemHeadM) * 1.15));

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(x, y, w, h, 'FD');

  // Grid lines
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  for (let i = 1; i <= 4; i++) {
    const gy = y + (h * i) / 5;
    doc.line(x, gy, x + w, gy);
    const gx = x + (w * i) / 5;
    doc.line(gx, y, gx, y + h);
  }

  const mapX = (q: number) => x + (q / maxQ) * w;
  const mapY = (head: number) => y + h - (Math.min(head, maxH) / maxH) * h;

  // Pump curve (blue)
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.7);
  for (let i = 0; i < points.length - 1; i++) {
    doc.line(mapX(points[i].flowLmin), mapY(points[i].pumpHeadM), mapX(points[i + 1].flowLmin), mapY(points[i + 1].pumpHeadM));
  }

  // System curve (amber)
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.7);
  for (let i = 0; i < points.length - 1; i++) {
    doc.line(mapX(points[i].flowLmin), mapY(points[i].systemHeadM), mapX(points[i + 1].flowLmin), mapY(points[i + 1].systemHeadM));
  }

  // Duty point marker
  if (dutyFlow > 0 && dutyHead > 0) {
    doc.setFillColor(16, 185, 129);
    doc.circle(mapX(dutyFlow), mapY(dutyHead), 1.6, 'F');
    doc.setFontSize(7);
    doc.setTextColor(6, 95, 70);
    doc.text(`Ponto: ${dutyFlow.toFixed(0)} L/min @ ${dutyHead.toFixed(1)} m`, Math.min(x + w - 42, mapX(dutyFlow) + 3), Math.max(y + 5, mapY(dutyHead) - 2));
  }

  // Axis captions & legend
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`0`, x, y + h + 3.5);
  doc.text(`${maxQ.toFixed(0)} L/min`, x + w - 16, y + h + 3.5);
  doc.text(`${maxH.toFixed(0)} m`, x - 11, y + 3);
  doc.setTextColor(37, 99, 235);
  doc.text('— Curva da Bomba', x + 4, y + 5);
  doc.setTextColor(217, 119, 6);
  doc.text('— Curva do Sistema', x + 36, y + 5);
}

function drawBarChartInPdf(
  doc: jsPDF,
  title: string,
  x: number,
  y: number,
  w: number,
  h: number,
  bars: Array<{ label: string; value: number; color: [number, number, number] }>,
  unit: string,
  refLine?: { value: number; label: string; color: [number, number, number] }
): void {
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(x, y, w, h, 'FD');

  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + 3, y + 5);

  const innerX = x + 10;
  const innerY = y + 9;
  const innerW = w - 14;
  const innerH = h - 18;

  if (bars.length === 0) {
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Sem dados ativos para este gráfico.', innerX + 6, innerY + innerH / 2);
    return;
  }

  const maxVal = Math.max(
    1e-3,
    ...bars.map((b) => b.value),
    refLine ? refLine.value * 1.15 : 0
  ) * 1.12;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 3; i++) {
    const gy = innerY + (innerH * i) / 3;
    doc.line(innerX, gy, innerX + innerW, gy);
  }

  const slotW = innerW / bars.length;
  const barW = Math.max(2, Math.min(12, slotW * 0.65));

  bars.forEach((b, idx) => {
    const bh = Math.max(0.5, (b.value / maxVal) * innerH);
    const bx = innerX + idx * slotW + (slotW - barW) / 2;
    const by = innerY + innerH - bh;
    doc.setFillColor(b.color[0], b.color[1], b.color[2]);
    doc.rect(bx, by, barW, bh, 'F');
    doc.setFontSize(5.5);
    doc.setTextColor(71, 85, 105);
    doc.text(b.label.slice(0, 7), bx + barW / 2, innerY + innerH + 3.5, { align: 'center' });
    doc.text(b.value.toFixed(b.value >= 100 ? 0 : 1), bx + barW / 2, Math.max(innerY + 2, by - 1), { align: 'center' });
  });

  if (refLine && refLine.value <= maxVal) {
    const ry = innerY + innerH - (refLine.value / maxVal) * innerH;
    doc.setDrawColor(refLine.color[0], refLine.color[1], refLine.color[2]);
    doc.setLineWidth(0.45);
    doc.line(innerX, ry, innerX + innerW, ry);
    doc.setFontSize(6);
    doc.setTextColor(refLine.color[0], refLine.color[1], refLine.color[2]);
    doc.text(`${refLine.label} (${refLine.value.toFixed(1)} ${unit})`, innerX + innerW - 1, Math.max(innerY + 2, ry - 1), { align: 'right' });
  }

  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text(`${maxVal.toFixed(maxVal >= 100 ? 0 : 1)} ${unit}`, x + 1, innerY + 2);
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 1280;
          canvas.height = img.naturalHeight || 720;
          const ctx = canvas.getContext('2d');
          if (!ctx) { resolve(null); return; }
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  } catch {
    return null;
  }
}

export async function generateIllustratedManualPdf(
  project: SygmaProjectModel,
  imageUrls: { cadImport: string; hydraulics: string; multifloor: string }
): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const dateStr = new Date().toLocaleDateString('pt-PT');

  const [imgCad, imgHydro, imgMulti] = await Promise.all([
    loadImageAsDataUrl(imageUrls.cadImport),
    loadImageAsDataUrl(imageUrls.hydraulics),
    loadImageAsDataUrl(imageUrls.multifloor),
  ]);

  const header = (title: string) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 16, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 16, 210, 1.1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text('SYGMA SPRINKCAD AI PRO 2027 — MANUAL TÉCNICO ILUSTRADO', 14, 10.5);
    doc.setTextColor(180, 198, 224);
    doc.text(title, 196, 10.5, { align: 'right' });
  };

  // Cover page
  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, 210, 297, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 4, 'F');
  doc.setTextColor(56, 189, 248);
  doc.setFontSize(10);
  doc.text('GUIA COMPLETO DE ENGENHARIA E OPERAÇÃO', 18, 42);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(26);
  doc.text('Manual Técnico Completo', 18, 60);
  doc.setFontSize(15);
  doc.setTextColor(203, 213, 225);
  doc.text('SYGMA SPRINKCAD AI — ADVANCED ENGINEERING PRO 2027', 18, 72);
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text('SYGMA AIS — ARTIFICIAL INTELLIGENCE SYSTEMS  ·  Direção Técnica: Prof. Sérgio Araújo', 18, 86);
  if (imgMulti) {
    doc.addImage(imgMulti, 'JPEG', 18, 105, 174, 98);
  }
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  const tocLines = [
    'Capítulo 1 — Fluxo de Trabalho: Importação CAD, Escala por 2 Pontos e Zonas Poligonais',
    'Capítulo 2 — Sobreposição Multi-Níveis (Plantas Diferentes) e Telhados Inclinados (1/2 Águas)',
    'Capítulo 3 — Área Remota de Cálculo, Traçado Estritamente 90° e Assistentes (Wizards)',
    'Capítulo 4 — Motor Hidráulico Duplo (Hazen-Williams / Darcy-Weisbach), FDT e NPSH',
    'Capítulo 5 — Auditoria Normativa, Gráficos Técnicos, Stocklisting 6 m e Limites da Plataforma',
  ];
  tocLines.forEach((l, i) => doc.text(l, 18, 220 + i * 7));
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Emitido em ${dateStr}  ·  Versão do Motor Hidráulico: 2027.1-NR-HC`, 18, 282);

  // Page 2: CAD Import & Polygonal Zones
  doc.addPage();
  header('Cap. 1 — Importação CAD & Zonas');
  let y = 26;
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Importação CAD, Calibração por 2 Pontos e Zonas Poligonais', 14, y);
  y += 6;
  if (imgCad) {
    doc.addImage(imgCad, 'JPEG', 14, y, 182, 102);
    y += 108;
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Figura 1 — Planta importada com calibração por 2 pontos, zona poligonal azul e rede ortogonal estritamente a 90°.', 14, y);
    y += 7;
  }
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const ch1 = [
    '1.1 Início sem Exemplo: O sistema inicia propositadamente em branco na aba Arquitetura para que possa importar diretamente plantas vetoriais DXF (LINE / LWPOLYLINE) ou imagens raster (PNG/JPEG) do seu projeto real.',
    '1.2 Conversão de Unidades e Calibração 2 Pontos: Ao importar DXF, escolha a unidade original (m, cm ou mm). Para ajustar escalas desconhecidas tanto em imagem quanto em DXF vetorial, ative a ferramenta "Calibrar", clique em dois pontos cuja cota real conhece e introduza a distância em metros.',
    '1.3 Distribuição Retangular e Poligonal: No CAD 2D, utilize "Zona" (retângulo rápido) ou "Zona Poligonal" (múltiplos cliques fechando com duplo-clique, Enter ou clique no vértice inicial). O gerador automático distribui sprinklers exclusivamente dentro do polígono com afastamento de vigas.',
    '1.4 Regra Inviolável de 90° Ortogonal: Toda a tubagem horizontal e vertical (geração Tree/Grid/Loop, desenho manual, resolução de colisões e exportação DXF) é mantida a 0° / 90° / Z vertical. Trechos inclinados são automaticamente quebrados em joelhos de 90°.',
  ];
  for (const para of ch1) {
    const lines = doc.splitTextToSize(para, 182);
    doc.text(lines, 14, y);
    y += lines.length * 4.8 + 3.5;
  }

  // Page 3: Multi-level overlay & Sloped Roofs
  doc.addPage();
  header('Cap. 2 — Multi-Níveis & Coberturas');
  y = 26;
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Sobreposição de Níveis, Plantas Diferentes e Telhados Inclinados', 14, y);
  y += 6;
  if (imgMulti) {
    doc.addImage(imgMulti, 'JPEG', 14, y, 182, 102);
    y += 108;
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Figura 2 — Torre estreita apoiada sobre pódio comercial largo com risers verticais alinhados e cobertura em duas águas.', 14, y);
    y += 7;
  }
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const ch2 = [
    '2.1 Plantas de Formatos Diferentes: Cada pavimento armazena a sua própria geometria, cota absoluta (z), pé-direito e zona/planta base. Isto permite modelar pódios largos (ex.: shopping center) suportando torres estreitas de vários andares (ex.: 50 pisos) mantendo a prumada dos risers perfeitamente vertical.',
    '2.2 Sobreposição de Referência no CAD 2D: Na barra superior do CAD 2D, selecione um segundo piso no campo "Sobreposição". A planta do piso escolhido aparece tracejada atrás do piso ativo com o desnível Δz, facilitando o alinhamento de shafts e colunas.',
    '2.3 Telhados Inclinados (1 Água / 2 Águas): Na aba Sprinklers, defina o tipo de cobertura (Plana, 1 Água ou 2 Águas), a inclinação em graus e o eixo da cumeeira (X ou Y). Cada sprinkler recebe automaticamente a sua cota exata z(x, y) acompanhando o forro, refletida no visor BIM 3D.',
    '2.4 Área Remota de Cálculo (+30% NFPA 13): Desenhe a área remota com a ferramenta "Área Remota" no CAD 2D. O sistema compara a área desenhada contra a área exigida pela classe de risco e aplica automaticamente +30% quando a inclinação do telhado excede 9.46° (2:12), emitindo avisos explícitos se subdimensionada ou excessiva.',
  ];
  for (const para of ch2) {
    const lines = doc.splitTextToSize(para, 182);
    doc.text(lines, 14, y);
    y += lines.length * 4.8 + 3.5;
  }

  // Page 4: Hydraulics & Curves
  doc.addPage();
  header('Cap. 3 — Hidráulica, FDT & NPSH');
  y = 26;
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Motor Hidráulico Duplo, Curvas, FDT, NPSH e Dimensionamento NFPA 13', 14, y);
  y += 6;
  if (imgHydro) {
    doc.addImage(imgHydro, 'JPEG', 14, y, 182, 102);
    y += 108;
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Figura 3 — Curva característica da bomba vs. curva do sistema, ponto de operação, perfil de pressões e limite de velocidade.', 14, y);
    y += 7;
  }
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  const ch3 = [
    '3.1 Solver Newton-Raphson + Hardy-Cross: Resolve redes ramificadas, em anel (Loop) e em grelha (Grid) com Hazen-Williams ou Darcy-Weisbach (Colebrook-White implícito). Em redes com malhas fechadas, executa verificação cruzada independente por Hardy-Cross.',
    '3.2 Dimensionamento Automático NFPA 13: Ajusta iterativamente os diâmetros nominais de cada trecho respeitando perda de carga unitária máxima (bar/m), velocidade máxima (m/s), DN mínimo por função e reforço opcional para pressão no nó mais desfavorável.',
    '3.3 Pressão Dinâmica (Pv), FDT e NPSH: Calcula Pv = ρ·v²/2 por trecho, estima o Fluid Delivery Time (FDT) em sistemas secos/pré-ação e verifica NPSHa vs. NPSHr contra cavitação da bomba.',
    '3.4 Stocklisting & Plano de Corte 6 m: Otimização 1D First-Fit Decreasing (FFD) agrupada por material e DN para barras comerciais de 6.0 m com cálculo real de sobra (%), além de suportes e contraventamento sísmico (≥ DN65). Exportação em CSV e Excel (.xls).',
  ];
  for (const para of ch3) {
    const lines = doc.splitTextToSize(para, 182);
    doc.text(lines, 14, y);
    y += lines.length * 4.8 + 3.5;
  }

  // Page 5: Reference Table & Scope Honesty Matrix
  doc.addPage();
  header('Cap. 4 — Referência & Limites');
  y = 26;
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Critérios Normativos de Referência e Matriz de Capacidades', 14, y);
  y += 5;
  autoTable(doc, {
    startY: y,
    head: [['Classe', 'Densidade (mm/min)', 'Área Projeto (m²)', 'Espaç. Máx (m)', 'Área/Bico Máx (m²)', 'Duração']],
    body: [
      ['LH (Leve)', '4.1', '139', '4.6', '20.9', '30 min'],
      ['OH1 (Ordinário 1)', '6.1', '139', '4.6', '12.1', '60 min'],
      ['OH2 (Ordinário 2)', '8.1', '139', '4.6', '12.1', '60–90 min'],
      ['EH1 (Extra 1)', '12.2', '232', '3.7', '9.3', '90 min'],
      ['EH2 (Extra 2)', '16.3', '232', '3.7', '9.3', '120 min'],
    ],
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });
  y = getLastTableY(doc) + 8;

  autoTable(doc, {
    startY: y,
    head: [['Funcionalidade / Integração', 'Estado nesta Plataforma Web', 'Nota Técnica']],
    body: [
      ['CAD 2D / BIM 3D Three.js / Zonas Poligonais', 'NATIVO NO BROWSER', 'Completo em tempo real'],
      ['Motor Newton-Raphson + Hardy-Cross (HW/DW)', 'NATIVO NO BROWSER', 'Validado por 4 benchmarks'],
      ['DXF Import/Export, IFC 2x3/4, SVG, PDF, Excel (.xls)', 'NATIVO NO BROWSER', 'Exportação real local'],
      ['Telhados 1/2 Águas, Área Remota (+30%), FDT, NPSH', 'NATIVO NO BROWSER', 'Com avisos automáticos'],
      ['Stocklisting 6 m FFD + Sísmico + Relatório Executivo', 'NATIVO NO BROWSER', 'Sobra % e gráficos vetoriais'],
      ['Plugins nativos AutoCAD / Revit / Navisworks / DWG SDK', 'REQUER DESKTOP / SDK', 'Use ponte DXF e IFC abertos'],
    ],
    styles: { fontSize: 7.5 },
    headStyles: { fillColor: [30, 58, 138] },
  });

  addPdfFooters(doc, project, dateStr, true);
  doc.save(`${project.metadata.code}_Manual_Ilustrado_SYGMA.pdf`);
}

export function generateTechnicalPdfReport(
  project: SygmaProjectModel,
  section: 'COMPLETO' | 'HIDRAULICA' | 'NORMATIVO' | 'BOQ' | 'INTERFERENCIAS' | 'MANUAL'
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const dateStr = new Date().toLocaleDateString('pt-PT');
  const timeStr = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const h = project.hydraulicResults;
  const boq = generateProjectBoq(project);
  const checks = runNormativeAudit(project);
  const clashes = detectInterferences(project);
  const orthoCheck = countNonOrthogonalPipes(project.nodes, project.pipes);

  const drawInteriorHeader = (pageTitle: string) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 16, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 16, 210, 1.1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text('SYGMA SPRINKCAD AI — PRO 2027', 14, 10.5);
    doc.setTextColor(180, 198, 224);
    doc.text(`${project.metadata.code} · Rev. ${project.metadata.revision} · ${pageTitle}`, 196, 10.5, { align: 'right' });
  };

  let y = 26;

  // ========== FORMAL COVER PAGE (COMPLETO) ==========
  if (section === 'COMPLETO') {
    doc.setFillColor(11, 15, 23);
    doc.rect(0, 0, 210, 297, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 0, 210, 4, 'F');

    doc.setTextColor(56, 189, 248);
    doc.setFontSize(10);
    doc.text('DOSSIÊ TÉCNICO DE ENGENHARIA CONTRA INCÊNDIO', 18, 36);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    const titleLines = doc.splitTextToSize(project.metadata.name || 'Projeto de Rede de Sprinklers', 174);
    doc.text(titleLines, 18, 52);

    doc.setFontSize(11);
    doc.setTextColor(148, 163, 184);
    doc.text('SYGMA SPRINKCAD AI — ADVANCED ENGINEERING PRO 2027', 18, 52 + titleLines.length * 10 + 4);

    // Metadata box
    const boxY = 98;
    doc.setFillColor(15, 22, 35);
    doc.setDrawColor(38, 49, 66);
    doc.roundedRect(18, boxY, 174, 58, 2, 2, 'FD');

    const metaRows: Array<[string, string]> = [
      ['Código / Revisão', `${project.metadata.code}  ·  Rev. ${project.metadata.revision}`],
      ['Cliente / Local', `${project.metadata.client || '—'}  ·  ${project.metadata.location || '—'}`],
      ['Empresa / Editora', project.metadata.company || 'SYGMA AIS — ARTIFICIAL INTELLIGENCE SYSTEMS'],
      ['Responsável Técnico', `${project.metadata.engineerName || 'Prof. Sérgio Araújo'}${project.metadata.engineerLicense ? ` (${project.metadata.engineerLicense})` : ''}`],
      ['Norma / Método', `${project.metadata.standard}  ·  ${project.metadata.hydraulicMethod}`],
      ['Data de Emissão', `${dateStr} às ${timeStr}`],
    ];
    let my = boxY + 10;
    metaRows.forEach(([k, v]) => {
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(k.toUpperCase(), 25, my);
      doc.setFontSize(9.5);
      doc.setTextColor(230, 236, 244);
      doc.text(v, 72, my);
      my += 8.2;
    });

    // Cover KPI cards
    const kpiY = 170;
    const kpis: Array<[string, string]> = [
      ['PROCURA HIDRÁULICA', h ? `${h.totalDemandLmin.toFixed(0)} L/min` : 'Não calculado'],
      ['SPRINKLERS / TRECHOS', `${project.sprinklers.length} / ${project.pipes.length}`],
      ['CONFORMIDADE / REVER', `${checks.filter((c) => c.status === 'CONFORME').length} OK · ${checks.filter((c) => c.status !== 'CONFORME').length} pendentes`],
      ['ORÇAMENTO ESTIMADO', `${boq.totalEstimate.toFixed(0)} ${boq.currency}`],
    ];
    kpis.forEach(([label, val], idx) => {
      const cx = 18 + (idx % 2) * 89;
      const cy = kpiY + Math.floor(idx / 2) * 26;
      doc.setFillColor(15, 22, 35);
      doc.setDrawColor(38, 49, 66);
      doc.roundedRect(cx, cy, 85, 21, 1.5, 1.5, 'FD');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(label, cx + 5, cy + 7.5);
      doc.setFontSize(12);
      doc.setTextColor(56, 189, 248);
      doc.text(val, cx + 5, cy + 15.5);
    });

    // Table of Contents
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text('ÍNDICE DO DOSSIÊ', 18, 232);
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    const toc = [
      '1. Edifício, Pavimentos e Critérios de Projeto',
      '2. Resumo de Cálculo Hidráulico e Verificação Cruzada',
      '3. Abastecimento de Água, Bomba de Incêndio (NFPA 20) e Curvas',
      '4. Matriz de Conformidade Normativa (Indicativa)',
      '5. Ortogonalidade 90° e Interferências 3D',
      '6. Lista de Materiais (BOQ) e Orçamento Estimado',
      '7. Notas Técnicas e Assinaturas de Responsabilidade',
    ];
    toc.forEach((line, idx) => doc.text(line, 18, 240 + idx * 5.8));

    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Documento técnico gerado localmente por SYGMA SprinkCAD AI Pro 2027. Não substitui certificação legal nem aprovação pela Autoridade Competente (AHJ).', 18, 286);

    doc.addPage();
    drawInteriorHeader('Dossiê Técnico Completo');
    y = 26;
  } else {
    drawInteriorHeader(section === 'MANUAL' ? 'Manual Técnico' : `Relatório ${section}`);
    doc.setTextColor(20, 28, 42);
    doc.setFontSize(14);
    doc.text(project.metadata.name || 'Projeto SYGMA SprinkCAD AI', 14, y);
    y += 5.5;
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${project.metadata.code} · Rev. ${project.metadata.revision} · Emitido em ${dateStr} às ${timeStr} · Resp.: ${project.metadata.engineerName}`, 14, y);
    y += 8;
  }

  doc.setTextColor(20, 28, 42);

  // ========== MANUAL ==========
  if (section === 'MANUAL') {
    doc.setFontSize(13);
    doc.text('Manual Técnico de Utilização', 14, y);
    y += 8;
    doc.setFontSize(9.5);
    const paragraphs = [
      '1. Arquitetura Unificada: Todos os módulos (CAD 2D, BIM 3D, Hidráulica, Bombas, Normas, Interferências e BOQ) partilham o mesmo modelo de dados. Qualquer edição geométrica invalida automaticamente os resultados hidráulicos anteriores.',
      '2. Fluxo sem Exemplo (Planta CAD + Escala): O projeto inicia em branco para importação direta de plantas DXF (LINE / LWPOLYLINE) ou imagem base (PNG/JPEG), com conversão de unidades (m/cm/mm) e calibração por 2 pontos.',
      '3. Traçado Estritamente Ortogonal 90°: Toda a rede (geração automática, desenho manual, desvios de colisões e exportação DXF) é mantida estritamente em ângulos retos de 90° (eixos X, Y ou Z).',
      '4. Motor Hidráulico Duplo e Dimensionamento NFPA 13: Solver nodal Newton-Raphson com Armijo L2, verificação independente via Hardy-Cross e rotina iterativa de dimensionamento por perda de carga unitária (bar/m) e velocidade (m/s).',
      '5. Auditoria Normativa e IA Opcional: A matriz normativa distingue verificações matemáticas, geométricas, normativas indicativas e revisão profissional. A IA é opcional e nunca altera o modelo sem aprovação explícita.',
    ];
    for (const p of paragraphs) {
      const split = doc.splitTextToSize(p, 182);
      doc.text(split, 14, y);
      y += split.length * 5.2 + 4;
    }
    addPdfFooters(doc, project, dateStr, false);
    doc.save(`${project.metadata.code}_Manual_Tecnico.pdf`);
    return;
  }

  // ========== SECTION 1: BUILDING & ZONES ==========
  if (section === 'COMPLETO') {
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('1. Edifício, Pavimentos e Zonas Protegidas', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Código', 'Pavimento', 'Cota (m)', 'Pé-direito (m)', 'Forro (m)', 'Inclinação (°)']],
      body: project.floors.map((f) => [
        f.code,
        f.name,
        f.elevation.toFixed(2),
        f.height.toFixed(2),
        f.ceilingHeight.toFixed(2),
        f.roofSlopeDeg.toFixed(1),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });
    y = getLastTableY(doc) + 6;

    if (project.zones.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [['Zona / Compartimento', 'Classe Risco', 'Área (m²)', 'Dens. (mm/min)', 'Área Op. (m²)', 'Hidr. (L/min)', 'Duração']],
        body: project.zones.map((z) => [
          z.name,
          z.hazardClass,
          z.areaM2.toFixed(1),
          z.designDensityMmMin.toFixed(1),
          z.designAreaM2.toFixed(0),
          z.hoseAllowanceLmin.toFixed(0),
          `${z.durationMin} min`,
        ]),
        styles: { fontSize: 7.5 },
        headStyles: { fillColor: [30, 58, 138] },
      });
      y = getLastTableY(doc) + 10;
    }
  }

  // ========== SECTION 2: HYDRAULICS SUMMARY ==========
  if (section === 'COMPLETO' || section === 'HIDRAULICA') {
    if (y > 220) { doc.addPage(); drawInteriorHeader('Memória de Cálculo Hidráulico'); y = 26; }
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Resumo do Cálculo Hidráulico e Verificação Cruzada', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Parâmetro', 'Valor']],
      body: [
        ['Norma de referência', project.metadata.standard],
        ['Equação de perda de carga', project.metadata.hydraulicMethod],
        ['Topologia da rede', `${project.metadata.topologyType} (Ortogonalidade 90°: ${orthoCheck.count === 0 ? 'OK — 0 inclinados' : `${orthoCheck.count} inclinado(s)`})`],
        ['Pavimentos / Sprinklers / Tubagens', `${project.floors.length} / ${project.sprinklers.length} / ${project.pipes.length}`],
        ['Estado dos resultados', h ? (project.hydraulicResultsValid ? `Atualizado (Rev. ${h.version} · Motor ${h.engineVersion})` : 'DESATUALIZADO — Recalcular') : 'Não calculado'],
        ['Procura total (Sprinklers + Hidrantes)', h ? `${h.totalDemandLmin.toFixed(1)} L/min (${h.sprinklerDemandLmin.toFixed(1)} + ${h.hoseAllowanceLmin.toFixed(1)})` : '—'],
        ['Pressão mínima no nó crítico', h ? `${h.minSprinklerPressureBar.toFixed(2)} bar (Alvo ≥ ${project.metadata.minSprinklerPressureBar.toFixed(2)} bar)` : '—'],
        ['Pressão requerida na fonte', h ? `${h.sourcePressureRequiredBar.toFixed(2)} bar` : '—'],
        ['Velocidade máxima', h ? `${h.maxVelocityMs.toFixed(2)} m/s (Limite: ${project.metadata.maxVelocityMs.toFixed(1)} m/s)` : '—'],
        ['Convergência / Balanço de massa', h ? `${h.converged ? 'Convergiu' : 'Não convergiu'} · ${h.iterations} iter. · Res. máx. ${h.maxMassResidualLmin.toExponential(2)} L/min` : '—'],
        ['Verificação Hardy-Cross / Método Alt.', h?.comparison.executed ? `${h.comparison.loopCount} malha(s) · Erro fecho ${h.comparison.maxLoopClosureErrorM.toExponential(1)} m · ΔP máx. ${h.comparison.maxPressureDiffBar.toFixed(3)} bar` : '—'],
      ],
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 58, 138] },
      columnStyles: { 0: { cellWidth: 68 } },
    });
    y = getLastTableY(doc) + 8;

    if (h) {
      if (y > 220) { doc.addPage(); drawInteriorHeader('Tabela de Trechos Hidráulicos'); y = 26; }
      doc.setFontSize(10.5);
      doc.text('Tabela Completa de Trechos de Tubagem', 14, y);
      y += 3.5;
      autoTable(doc, {
        startY: y,
        head: [['Trecho', 'DN int. (mm)', 'L (m)', 'L_eq (m)', 'Q (L/min)', 'v (m/s)', 'J (bar/m)', 'ΔP (bar)', 'Estado']],
        body: Object.values(h.pipeResults).map((p) => [
          p.tag,
          p.internalDiameterMm.toFixed(1),
          p.lengthM.toFixed(2),
          p.equivalentLengthM.toFixed(2),
          p.flowLmin.toFixed(1),
          p.velocityMs.toFixed(2),
          p.frictionLossPerMeterBar.toFixed(3),
          p.frictionLossBar.toFixed(3),
          p.status,
        ]),
        styles: { fontSize: 7 },
        headStyles: { fillColor: [15, 23, 42] },
      });
      y = getLastTableY(doc) + 8;

      // Active sprinkler nodes summary
      const activeNodes = Object.values(h.nodeResults).filter((n) => n.demandLmin > 0.1 || n.sprinklerFlowLmin > 0.1);
      if (activeNodes.length > 0) {
        if (y > 220) { doc.addPage(); drawInteriorHeader('Nós Ativos e Pressões'); y = 26; }
        doc.setFontSize(10.5);
        doc.text('Pressões e Caudais nos Sprinklers Ativos (Área de Operação)', 14, y);
        y += 3.5;
        autoTable(doc, {
          startY: y,
          head: [['Nó / Tag', 'Cota (m)', 'Carga (m)', 'Pressão (bar)', 'Caudal (L/min)', 'Estado']],
          body: activeNodes.map((n) => [
            n.tag,
            n.elevationM.toFixed(2),
            n.headM.toFixed(2),
            n.pressureBar.toFixed(2),
            (n.sprinklerFlowLmin > 0 ? n.sprinklerFlowLmin : n.demandLmin).toFixed(1),
            n.status,
          ]),
          styles: { fontSize: 7.5 },
          headStyles: { fillColor: [30, 58, 138] },
        });
        y = getLastTableY(doc) + 10;
      }

      // Section 3: Pump Curve & NFPA 20
      const pumpRes = analyzePumpAndSupply(
        project.pump,
        project.reservoir,
        h.totalDemandLmin,
        barToMeterH2O(h.sourcePressureRequiredBar),
        Math.max(0, (project.floors[project.floors.length - 1]?.elevation ?? 0) - project.reservoir.waterLevelM)
      );
      if (y > 165) { doc.addPage(); drawInteriorHeader('Abastecimento de Água e Bomba (NFPA 20)'); y = 26; }
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      doc.text('3. Abastecimento de Água, Curva da Bomba e Reserva (NFPA 20)', 14, y);
      y += 5;

      drawPumpCurveInPdf(doc, 22, y, 168, 56, pumpRes.curvePoints, pumpRes.dutyFlowLmin, pumpRes.dutyHeadM);
      y += 63;

      autoTable(doc, {
        startY: y,
        head: [['Verificação NFPA 20 / Reserva', 'Medido', 'Referência', 'Estado']],
        body: pumpRes.nfpa20Checks.map((c) => [c.rule, c.measured, c.target, c.passed ? 'CONFORME' : 'REVER']),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 58, 138] },
      });
      y = getLastTableY(doc) + 8;

      // Extra engineering vector charts page
      const fdt = computeFluidDeliveryTime(project);
      doc.addPage();
      drawInteriorHeader('Gráficos Técnicos de Engenharia');
      y = 24;
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      doc.text('3.1 Gráficos Técnicos de Pressão, Velocidade, Perda de Carga e Custos', 14, y);
      y += 5;

      const activePressBars = Object.values(h.nodeResults)
        .filter((n) => n.sprinklerFlowLmin > 0.1)
        .sort((a, b) => a.pressureBar - b.pressureBar)
        .slice(0, 12)
        .map((n) => ({
          label: n.tag,
          value: n.pressureBar,
          color: (n.pressureBar < project.metadata.minSprinklerPressureBar ? [220, 38, 38] : [37, 99, 235]) as [number, number, number],
        }));
      drawBarChartInPdf(
        doc,
        'Perfil de Pressão Residual nos Sprinklers Ativos (bar)',
        14, y, 182, 54,
        activePressBars,
        'bar',
        { value: project.metadata.minSprinklerPressureBar, label: 'Mín.', color: [220, 38, 38] }
      );
      y += 60;

      const velBars = Object.values(h.pipeResults)
        .filter((p) => p.velocityMs > 0.05)
        .sort((a, b) => b.velocityMs - a.velocityMs)
        .slice(0, 12)
        .map((p) => ({
          label: p.tag,
          value: p.velocityMs,
          color: (p.velocityMs > project.metadata.maxVelocityMs ? [220, 38, 38] : [14, 165, 233]) as [number, number, number],
        }));
      drawBarChartInPdf(
        doc,
        'Velocidade nos Trechos Mais Críticos (m/s)',
        14, y, 182, 54,
        velBars,
        'm/s',
        { value: project.metadata.maxVelocityMs, label: 'Limite', color: [217, 119, 6] }
      );
      y += 60;

      const lossBars = Object.values(h.pipeResults)
        .filter((p) => p.frictionLossBar > 0.001)
        .sort((a, b) => b.frictionLossBar - a.frictionLossBar)
        .slice(0, 10)
        .map((p) => ({
          label: p.tag,
          value: p.frictionLossBar,
          color: [245, 158, 11] as [number, number, number],
        }));
      drawBarChartInPdf(doc, 'Maiores Perdas de Carga por Trecho (bar)', 14, y, 90, 52, lossBars, 'bar');

      const catMap = new Map<string, number>();
      boq.items.forEach((it) => catMap.set(it.category, (catMap.get(it.category) ?? 0) + it.subtotal));
      const costBars = Array.from(catMap.entries()).map(([cat, val]) => ({
        label: cat.slice(0, 7),
        value: val,
        color: [16, 185, 129] as [number, number, number],
      }));
      drawBarChartInPdf(doc, `Distribuição de Custos BOQ (${boq.currency})`, 106, y, 90, 52, costBars, boq.currency);
      y += 60;

      // Remote area + FDT summary note
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(14, y, 182, 22, 1.5, 1.5, 'F');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      const raLines = project.floors.map((f) => {
        const ra = analyzeRemoteArea(project, f.id);
        return `${f.code} (${f.roofType ?? 'FLAT'} ${f.roofSlopeDeg.toFixed(0)}°): req ${ra.requiredAreaM2.toFixed(0)} m² / ${ra.hasDrawnPolygon ? `desenhada ${ra.drawnAreaM2.toFixed(0)} m²` : `ativa ${ra.effectiveActiveAreaM2.toFixed(0)} m²`} [${ra.status}]`;
      });
      doc.text(`Sistema: ${project.metadata.systemType ?? 'WET'}  |  FDT: ${fdt.applicable ? `${fdt.tripTimeSec.toFixed(1)} s (${fdt.totalPipeVolumeL.toFixed(0)} L)` : 'N/A (sistema húmido)'}  |  NPSHa: ${pumpRes.npshAvailableM.toFixed(2)} m (margem ${pumpRes.npshMarginM.toFixed(2)} m)`, 18, y + 6.5);
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(`Áreas Remotas: ${raLines.slice(0, 3).join('  ·  ')}`, 18, y + 13);
      doc.text(`Stocklisting 6 m: ${boq.totalBars6m} barra(s)  ·  Sobra estimada: ${boq.totalScrapM.toFixed(1)} m (${boq.scrapPct.toFixed(1)}%)  ·  Suportes: ${boq.totalHangers}  ·  Sísmicos: ${boq.seismicBracesCount}`, 18, y + 18.5);
      y += 28;
    }
  }

  // ========== SECTION 4: NORMATIVE COMPLIANCE MATRIX ==========
  if (section === 'COMPLETO' || section === 'NORMATIVO') {
    if (y > 200) { doc.addPage(); drawInteriorHeader('Matriz de Conformidade Normativa'); y = 26; }
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('4. Matriz de Conformidade Normativa (Indicativa)', 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Cat.', 'Referência / Regra', 'Valor Medido', 'Critério', 'Estado', 'Ação / Nota']],
      body: checks.map((c) => [
        c.category,
        `${c.standard} ${c.reference ? `(${c.reference}) ` : ''}${c.rule}`,
        c.measuredValue,
        c.targetValue,
        c.status,
        c.remediationHint || c.evidence || '—',
      ]),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [15, 23, 42] },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 4) {
          const val = String(data.cell.raw ?? '');
          if (val === 'CONFORME') data.cell.styles.textColor = [5, 150, 105];
          else if (val === 'NAO_CONFORME') data.cell.styles.textColor = [220, 38, 38];
          else data.cell.styles.textColor = [217, 119, 6];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    y = getLastTableY(doc) + 10;
  }

  // ========== SECTION 5: ORTHOGONALITY & 3D CLASHES ==========
  if (section === 'COMPLETO' || section === 'INTERFERENCIAS') {
    if (y > 210) { doc.addPage(); drawInteriorHeader('Interferências 3D e Ortogonalidade 90°'); y = 26; }
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('5. Verificação Ortogonal 90° e Interferências 3D', 14, y);
    y += 5;
    doc.setFontSize(8.5);
    doc.setTextColor(orthoCheck.count === 0 ? 5 : 220, orthoCheck.count === 0 ? 150 : 38, orthoCheck.count === 0 ? 105 : 38);
    doc.text(
      orthoCheck.count === 0
        ? 'Ortogonalidade 90°: CONFORME — 0 trechos inclinados/diagonais na rede.'
        : `Ortogonalidade 90°: ATENÇÃO — ${orthoCheck.count} trecho(s) inclinado(s) detetado(s).`,
      14,
      y
    );
    y += 4;
    doc.setTextColor(20, 28, 42);
    autoTable(doc, {
      startY: y,
      head: [['Sev.', 'Tubagem', 'Elemento', 'Classificação', 'Folga (mm)', 'Local (m)']],
      body:
        clashes.length > 0
          ? clashes.map((c) => [c.severity, c.pipeTag, c.elementName, c.classification, c.clearanceMm, `${c.location.x}, ${c.location.y}, ${c.location.z}`])
          : [['—', '—', 'Nenhuma interferência física detetada', '—', '—', '—']],
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [153, 27, 27] },
    });
    y = getLastTableY(doc) + 10;
  }

  // ========== SECTION 6: BILL OF MATERIALS (BOQ) ==========
  if (section === 'COMPLETO' || section === 'BOQ') {
    if (y > 195) { doc.addPage(); drawInteriorHeader('Lista de Materiais (BOQ)'); y = 26; }
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`6. Lista de Materiais (BOQ) e Orçamento Estimado (${boq.currency})`, 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [['Cat.', 'Descrição', 'Un', 'Qtd', 'P. Unit.', 'Subtotal']],
      body:
        boq.items.length > 0
          ? boq.items.map((it) => [it.category, it.description, it.unit, it.quantityTotal, it.unitPrice.toFixed(2), it.subtotal.toFixed(2)])
          : [['—', 'Sem materiais quantificados no modelo ativo', '—', '0', '0.00', '0.00']],
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [15, 23, 42] },
    });
    y = getLastTableY(doc) + 5;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(14, y, 182, 16, 1.5, 1.5, 'F');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Comprimento total de tubagem: ${boq.totalPipeLengthM.toFixed(1)} m   ·   Peso estimado: ${boq.totalPipeWeightKg.toFixed(1)} kg`, 18, y + 6);
    doc.setFontSize(9);
    doc.text(`Materiais: ${boq.materialSubtotal.toFixed(2)} ${boq.currency}  |  Mão de obra est.: ${boq.laborEstimate.toFixed(2)} ${boq.currency}  |  TOTAL: ${boq.totalEstimate.toFixed(2)} ${boq.currency}`, 18, y + 12);
    y += 24;
  }

  // ========== SECTION 7: TECHNICAL NOTES & SIGNATURES ==========
  if (section === 'COMPLETO') {
    if (y > 225) { doc.addPage(); drawInteriorHeader('Notas Técnicas e Assinaturas'); y = 26; }
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('7. Notas Técnicas e Termo de Responsabilidade', 14, y);
    y += 6;
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const notes = doc.splitTextToSize(
      `Este relatório foi gerado automaticamente por SYGMA SprinkCAD AI Pro 2027 (SYGMA AIS — ARTIFICIAL INTELLIGENCE SYSTEMS · Direção Técnica: Prof. Sérgio Araújo). Os valores hidráulicos, de materiais e de verificação normativa refletem diretamente o modelo de projeto na Revisão ${project.modelRevision}. A matriz normativa tem caráter técnico indicativo e NÃO constitui certificação legal nem substitui revisão, assinatura e aprovação pelo engenheiro habilitado e pela autoridade competente (AHJ).`,
      182
    );
    doc.text(notes, 14, y);
    y += notes.length * 4.5 + 18;

    doc.setDrawColor(100, 116, 139);
    doc.line(22, y, 92, y);
    doc.line(118, y, 188, y);
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(`${project.metadata.engineerName || 'Prof. Sérgio Araújo'}`, 57, y + 5, { align: 'center' });
    doc.text('Cliente / Revisor Técnico', 153, y + 5, { align: 'center' });
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(project.metadata.engineerLicense || 'Responsável Técnico', 57, y + 9, { align: 'center' });
    doc.text(`${project.metadata.client || '—'} · ${dateStr}`, 153, y + 9, { align: 'center' });
  }

  addPdfFooters(doc, project, dateStr, section === 'COMPLETO');
  doc.save(`${project.metadata.code}_Relatorio_${section}.pdf`);
}

function addPdfFooters(doc: jsPDF, project: SygmaProjectModel, dateStr: string, hasCover: boolean): void {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    if (p === 1 && hasCover) {
      continue;
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(14, 286, 196, 286);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`${project.metadata.company || 'SYGMA AIS'} · ${project.metadata.code} Rev.${project.metadata.revision} · ${dateStr}`, 14, 291);
    doc.text(`Página ${p} de ${totalPages}`, 196, 291, { align: 'right' });
  }
}
