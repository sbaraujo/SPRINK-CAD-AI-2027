import type { Point2D, Point3D } from '../types/projectModel';

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function dist3D(a: Point3D, b: Point3D): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

export function midpoint2D(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function snapToGrid(p: Point2D, gridStep: number): Point2D {
  if (gridStep <= 0) return p;
  return {
    x: Math.round(p.x / gridStep) * gridStep,
    y: Math.round(p.y / gridStep) * gridStep,
  };
}

export function applyOrthoConstraint(anchor: Point2D, current: Point2D): Point2D {
  const dx = Math.abs(current.x - anchor.x);
  const dy = Math.abs(current.y - anchor.y);
  return dx >= dy ? { x: current.x, y: anchor.y } : { x: anchor.x, y: current.y };
}

export function polygonArea(poly: Point2D[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    sum += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
  }
  return Math.abs(sum) / 2;
}

export function polygonCentroid(poly: Point2D[]): Point2D {
  if (poly.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

export function polygonBounds(poly: Point2D[]): { minX: number; minY: number; maxX: number; maxY: number } {
  if (poly.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function pointInPolygon(point: Point2D, poly: Point2D[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDistance(p: Point2D, a: Point2D, b: Point2D): { distance: number; closest: Point2D } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) {
    return { distance: dist2D(p, a), closest: { x: a.x, y: a.y } };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const closest = { x: a.x + t * dx, y: a.y + t * dy };
  return { distance: dist2D(p, closest), closest };
}

export function distancePointToPolygonEdges(p: Point2D, poly: Point2D[]): number {
  if (poly.length < 2) return Infinity;
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    const { distance } = pointToSegmentDistance(p, poly[i], poly[j]);
    if (distance < minD) minD = distance;
  }
  return minD;
}

export interface AABB3D {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function segmentToAABB(a: Point3D, b: Point3D, radius: number): AABB3D {
  return {
    minX: Math.min(a.x, b.x) - radius,
    maxX: Math.max(a.x, b.x) + radius,
    minY: Math.min(a.y, b.y) - radius,
    maxY: Math.max(a.y, b.y) + radius,
    minZ: Math.min(a.z, b.z) - radius,
    maxZ: Math.max(a.z, b.z) + radius,
  };
}

export function aabbDistance(a: AABB3D, b: AABB3D): number {
  const dx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
  const dy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
  const dz = Math.max(0, Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ));
  return Math.hypot(dx, dy, dz);
}

export function aabbOverlapCenter(a: AABB3D, b: AABB3D): Point3D {
  return {
    x: (Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) / 2,
    y: (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2,
    z: (Math.max(a.minZ, b.minZ) + Math.min(a.maxZ, b.maxZ)) / 2,
  };
}

export function createId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface SpatialBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  id: string;
}

export function querySpatialBoxes(boxes: SpatialBox[], query: { minX: number; minY: number; maxX: number; maxY: number }): string[] {
  const hits: string[] = [];
  for (const b of boxes) {
    if (b.maxX >= query.minX && b.minX <= query.maxX && b.maxY >= query.minY && b.minY <= query.maxY) {
      hits.push(b.id);
    }
  }
  return hits;
}
