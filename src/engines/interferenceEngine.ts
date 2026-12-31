import type { ArchitecturalElement, ClashItem, SygmaProjectModel } from '../types/projectModel';
import { getPipeSpec } from './catalog';
import { aabbDistance, aabbOverlapCenter, createId, segmentToAABB, type AABB3D } from './geometry';

function archElementToAABB(el: ArchitecturalElement, floorElevation: number): AABB3D {
  const halfW = Math.max(0.08, el.width / 2);
  const zMin = floorElevation + el.elevationBase;
  const zMax = zMin + Math.max(0.1, el.height);

  if (el.type === 'COLUMN') {
    const cx = el.x1;
    const cy = el.y1;
    return {
      minX: cx - halfW,
      maxX: cx + halfW,
      minY: cy - halfW,
      maxY: cy + halfW,
      minZ: zMin,
      maxZ: zMax,
    };
  }

  return {
    minX: Math.min(el.x1, el.x2) - halfW,
    maxX: Math.max(el.x1, el.x2) + halfW,
    minY: Math.min(el.y1, el.y2) - halfW,
    maxY: Math.max(el.y1, el.y2) + halfW,
    minZ: zMin,
    maxZ: zMax,
  };
}

export function detectInterferences(project: SygmaProjectModel, proximityThresholdM = 0.08): ClashItem[] {
  const clashes: ClashItem[] = [];
  const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
  const floorsById = new Map(project.floors.map((f) => [f.id, f]));

  const obstacles = project.archElements.filter(
    (e) => e.type === 'BEAM' || e.type === 'COLUMN' || e.type === 'OBSTACLE' || e.type === 'WALL'
  );

  for (const pipe of project.pipes) {
    const n1 = nodesById.get(pipe.startNodeId);
    const n2 = nodesById.get(pipe.endNodeId);
    if (!n1 || !n2) continue;

    // Skip vertical risers piercing slab/wall by default unless colliding with beam/column
    const isVertical = Math.abs(n1.x - n2.x) < 0.05 && Math.abs(n1.y - n2.y) < 0.05;
    const spec = getPipeSpec(pipe.material, pipe.nominalDiameterMm);
    const radiusM = (spec.outerDiameterMm / 2) / 1000;
    const pBox = segmentToAABB(n1, n2, radiusM);

    for (const el of obstacles) {
      if (el.floorId !== pipe.floorId) continue;
      if (el.type === 'WALL' && !isVertical) continue; // Allow branch/main crossings through walls with sleeve

      const floor = floorsById.get(el.floorId);
      const floorElev = floor?.elevation ?? 0;
      const eBox = archElementToAABB(el, floorElev);
      const dist = aabbDistance(pBox, eBox);

      if (dist <= 0.001) {
        const loc = aabbOverlapCenter(pBox, eBox);
        const dropNeeded = Math.max(0.18, pBox.maxZ - eBox.minZ + 0.12);
        clashes.push({
          id: createId('CL'),
          floorId: pipe.floorId,
          pipeId: pipe.id,
          pipeTag: pipe.tag,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          classification: 'INTERFERENCIA_FISICA',
          severity: el.type === 'BEAM' || el.type === 'COLUMN' ? 'CRITICA' : 'MEDIA',
          clearanceMm: 0,
          location: { x: Number(loc.x.toFixed(2)), y: Number(loc.y.toFixed(2)), z: Number(loc.z.toFixed(2)) },
          proposedElevationOffsetM: Number((-dropNeeded).toFixed(2)),
          description: `Colisão física entre tubagem ${pipe.tag} (DN${pipe.nominalDiameterMm}) e ${el.type} "${el.name}". Sugestão: desviar cota em -${dropNeeded.toFixed(2)} m.`,
        });
      } else if (dist <= proximityThresholdM && (el.type === 'BEAM' || el.type === 'COLUMN')) {
        const loc = {
          x: (Math.max(pBox.minX, eBox.minX) + Math.min(pBox.maxX, eBox.maxX)) / 2 || (n1.x + n2.x) / 2,
          y: (Math.max(pBox.minY, eBox.minY) + Math.min(pBox.maxY, eBox.maxY)) / 2 || (n1.y + n2.y) / 2,
          z: (n1.z + n2.z) / 2,
        };
        clashes.push({
          id: createId('CL'),
          floorId: pipe.floorId,
          pipeId: pipe.id,
          pipeTag: pipe.tag,
          elementId: el.id,
          elementName: el.name,
          elementType: el.type,
          classification: 'PROXIMIDADE',
          severity: 'AVISO',
          clearanceMm: Math.round(dist * 1000),
          location: { x: Number(loc.x.toFixed(2)), y: Number(loc.y.toFixed(2)), z: Number(loc.z.toFixed(2)) },
          proposedElevationOffsetM: -0.15,
          description: `Folga reduzida (${Math.round(dist * 1000)} mm) entre ${pipe.tag} e ${el.type} "${el.name}".`,
        });
      }
    }
  }

  return clashes.sort((a, b) => {
    const order = { CRITICA: 0, MEDIA: 1, AVISO: 2 };
    return order[a.severity] - order[b.severity];
  });
}
