import type {
  HydrantPoint,
  NetworkTopologyType,
  PipeMaterialId,
  PipeNode,
  PipeSegment,
  SprinklerHead,
  SygmaProjectModel,
} from '../types/projectModel';
import { computeEquivalentLength, getAvailableDns, getPipeSpec, PIPE_MATERIALS } from './catalog';
import { createId, dist3D } from './geometry';
import { solveHydraulicNetwork, pipeHeadLossFromFlowSI } from './hydraulicEngine';
import { meterH2OToBar, waterViscosityAtTemp } from './units';

export interface RouteGenerationResult {
  nodes: PipeNode[];
  pipes: PipeSegment[];
}

export function generateOrthogonalPipeNetwork(
  floorId: string,
  sprinklers: SprinklerHead[],
  riserX: number,
  riserY: number,
  floorElev: number,
  pipeElevOffset: number,
  topology: NetworkTopologyType,
  material: PipeMaterialId,
  includeSourceNode = true,
  sourcePressureBar = 6.2
): RouteGenerationResult {
  const mat = PIPE_MATERIALS[material] ?? PIPE_MATERIALS.STEEL_SCH40;
  const floorHeads = sprinklers.filter((s) => s.floorId === floorId);
  const nodes: PipeNode[] = [];
  const pipes: PipeSegment[] = [];

  if (floorHeads.length === 0) return { nodes, pipes };

  const pipeZ = Number((floorElev + pipeElevOffset).toFixed(2));
  let nodeSeq = 1;
  let pipeSeq = 1;

  const mkNode = (
    x: number,
    y: number,
    z: number,
    nodeType: PipeNode['nodeType'],
    extra: Partial<PipeNode> = {}
  ): PipeNode => {
    const n: PipeNode = {
      id: createId('N'),
      tag: `N-${nodeSeq++}`,
      floorId,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
      nodeType,
      ...extra,
    };
    nodes.push(n);
    return n;
  };

  const mkPipe = (
    a: PipeNode,
    b: PipeNode,
    dn: number,
    role: PipeSegment['role'],
    fittings: PipeSegment['fittings'] = []
  ): PipeSegment => {
    const spec = getPipeSpec(material, dn);
    const len = Math.max(0.15, dist3D(a, b));
    const eqLen = computeEquivalentLength(fittings, dn, mat.cFactor);
    const p: PipeSegment = {
      id: createId('P'),
      tag: `T-${pipeSeq++}`,
      floorId,
      startNodeId: a.id,
      endNodeId: b.id,
      nominalDiameterMm: dn,
      internalDiameterMm: spec.internalDiameterMm,
      material,
      role,
      cFactor: mat.cFactor,
      roughnessMm: mat.roughnessMm,
      lengthM: Number(len.toFixed(2)),
      equivalentLengthM: Number(eqLen.toFixed(2)),
      fittings,
    };
    pipes.push(p);
    return p;
  };

  // Group sprinklers into rows (branch lines) by Y coordinate tolerance (0.9m)
  const sortedByY = [...floorHeads].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: SprinklerHead[][] = [];
  for (const h of sortedByY) {
    const existing = rows.find((r) => Math.abs(r[0].y - h.y) <= 0.9);
    if (existing) existing.push(h);
    else rows.push([h]);
  }
  rows.forEach((r) => r.sort((a, b) => a.x - b.x));

  // Cross-main X position: left edge for TREE, both edges for LOOP/GRID
  const minX = Math.min(...floorHeads.map((h) => h.x));
  const maxX = Math.max(...floorHeads.map((h) => h.x));
  const mainLeftX = Math.max(0.5, minX - 0.8);
  const mainRightX = maxX + 0.8;

  const riserNode = mkNode(riserX, riserY, floorElev + 0.2, includeSourceNode ? 'SOURCE' : 'RISER_BASE', {
    tag: includeSourceNode ? 'FONTE-1' : 'RISER',
    fixedPressureBar: includeSourceNode ? sourcePressureBar : undefined,
  });

  const leftMainNodes: PipeNode[] = [];
  const rightMainNodes: PipeNode[] = [];

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    const rowY = Number((row.reduce((acc, s) => acc + s.y, 0) / row.length).toFixed(2));
    const leftJunction = mkNode(mainLeftX, rowY, pipeZ, 'JUNCTION');
    leftMainNodes.push(leftJunction);

    let prev = leftJunction;
    for (let i = 0; i < row.length; i++) {
      const spr = row[i];
      const sprNode = mkNode(spr.x, rowY, pipeZ, 'SPRINKLER', {
        tag: spr.tag,
        sprinklerId: spr.id,
      });
      // Diameter sizing heuristic along branch
      const headsDownstream = row.length - i;
      const dn = headsDownstream >= 5 ? 50 : headsDownstream >= 3 ? 40 : headsDownstream >= 2 ? 32 : 25;
      mkPipe(prev, sprNode, dn, 'BRANCH', [{ type: i === 0 ? 'TEE_BRANCH' : 'TEE_RUN', count: 1 }]);
      prev = sprNode;
    }

    if (topology === 'GRID' || topology === 'LOOP') {
      const rightJunction = mkNode(mainRightX, rowY, pipeZ, 'JUNCTION');
      rightMainNodes.push(rightJunction);
      mkPipe(prev, rightJunction, 32, 'BRANCH', [{ type: 'ELBOW_90', count: 1 }]);
    }
  }

  // Connect left cross-main sequentially
  for (let i = 0; i < leftMainNodes.length - 1; i++) {
    mkPipe(leftMainNodes[i], leftMainNodes[i + 1], topology === 'GRID' ? 80 : 100, 'CROSS_MAIN', [
      { type: 'TEE_RUN', count: 1 },
    ]);
  }

  // Connect riser strictly in 90° axis-aligned segments: vertical -> Y -> X
  if (leftMainNodes.length > 0) {
    const targetNode = leftMainNodes[0];
    let cur = riserNode;
    if (Math.abs(pipeZ - cur.z) > 0.01) {
      const riserTop = mkNode(cur.x, cur.y, pipeZ, 'RISER_TOP');
      mkPipe(cur, riserTop, 100, 'RISER', [{ type: 'ALARM_VALVE', count: 1 }]);
      cur = riserTop;
    }
    if (Math.abs(targetNode.y - cur.y) > 0.01 && Math.abs(targetNode.x - cur.x) > 0.01) {
      const turnNode = mkNode(cur.x, targetNode.y, pipeZ, 'JUNCTION');
      mkPipe(cur, turnNode, 100, 'MAIN', [{ type: 'ELBOW_90', count: 1 }]);
      mkPipe(turnNode, targetNode, 100, 'MAIN', [{ type: 'ELBOW_90', count: 1 }]);
    } else if (Math.hypot(targetNode.x - cur.x, targetNode.y - cur.y) > 0.01) {
      mkPipe(cur, targetNode, 100, 'MAIN', [{ type: 'ELBOW_90', count: 1 }]);
    }
  }

  // Connect right cross-main for GRID / LOOP
  if (topology === 'GRID' && rightMainNodes.length > 1) {
    for (let i = 0; i < rightMainNodes.length - 1; i++) {
      mkPipe(rightMainNodes[i], rightMainNodes[i + 1], 80, 'CROSS_MAIN', [{ type: 'TEE_RUN', count: 1 }]);
    }
    // Close top and bottom headers if >= 2 rows
    mkPipe(leftMainNodes[0], rightMainNodes[0], 80, 'HEADER', [{ type: 'ELBOW_90', count: 1 }]);
  } else if (topology === 'LOOP' && rightMainNodes.length > 1) {
    // Only loop the perimeter cross-mains
    for (let i = 0; i < rightMainNodes.length - 1; i++) {
      mkPipe(rightMainNodes[i], rightMainNodes[i + 1], 80, 'CROSS_MAIN', [{ type: 'ELBOW_90', count: 1 }]);
    }
    mkPipe(leftMainNodes[0], rightMainNodes[0], 80, 'HEADER', [{ type: 'ELBOW_90', count: 1 }]);
    mkPipe(
      leftMainNodes[leftMainNodes.length - 1],
      rightMainNodes[rightMainNodes.length - 1],
      80,
      'HEADER',
      [{ type: 'ELBOW_90', count: 1 }]
    );
  }

  return { nodes, pipes };
}

const ORTHO_EPS = 0.015; // 1.5 cm tolerance

/**
 * Counts pipe segments that are inclined/diagonal in 3D (more than one non-zero delta among dx, dy, dz).
 */
export function countNonOrthogonalPipes(
  nodes: PipeNode[],
  pipes: PipeSegment[],
  floorId?: string
): { count: number; pipeIds: string[] } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pipeIds: string[] = [];
  for (const p of pipes) {
    if (floorId && p.floorId !== floorId) continue;
    const a = byId.get(p.startNodeId);
    const b = byId.get(p.endNodeId);
    if (!a || !b) continue;
    const nonZeroAxes =
      (Math.abs(b.x - a.x) > ORTHO_EPS ? 1 : 0) +
      (Math.abs(b.y - a.y) > ORTHO_EPS ? 1 : 0) +
      (Math.abs(b.z - a.z) > ORTHO_EPS ? 1 : 0);
    if (nonZeroAxes > 1) pipeIds.push(p.id);
  }
  return { count: pipeIds.length, pipeIds };
}

/**
 * Guarantees that EVERY pipe segment in the network (or specified floor) is strictly
 * orthogonal (90° axis-aligned: purely X, purely Y, or purely Z).
 * Any diagonal/inclined pipe is split into axis-aligned legs joined by ELBOW_90 junction nodes.
 */
export function enforceOrthogonal90Pipes(
  nodes: PipeNode[],
  pipes: PipeSegment[],
  floorId?: string
): { nodes: PipeNode[]; pipes: PipeSegment[]; fixedCount: number } {
  const nextNodes = [...nodes];
  const nodeById = new Map(nextNodes.map((n) => [n.id, n]));
  const nextPipes: PipeSegment[] = [];
  let fixedCount = 0;
  let seq = nextNodes.length + 1;

  for (const p of pipes) {
    if (floorId && p.floorId !== floorId) {
      nextPipes.push(p);
      continue;
    }
    const a = nodeById.get(p.startNodeId);
    const b = nodeById.get(p.endNodeId);
    if (!a || !b) {
      nextPipes.push(p);
      continue;
    }
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    const dz = Math.abs(b.z - a.z);
    const nonZeroAxes =
      (dx > ORTHO_EPS ? 1 : 0) + (dy > ORTHO_EPS ? 1 : 0) + (dz > ORTHO_EPS ? 1 : 0);

    if (nonZeroAxes <= 1) {
      nextPipes.push(p);
      continue;
    }

    fixedCount++;
    // Build intermediate orthogonal corners: Z (vertical) first, then X, then Y
    const chain: PipeNode[] = [a];
    let cur = a;

    if (dz > ORTHO_EPS && (dx > ORTHO_EPS || dy > ORTHO_EPS)) {
      const zCorner: PipeNode = {
        id: createId('N'),
        tag: `N-O${seq++}`,
        floorId: p.floorId,
        x: cur.x,
        y: cur.y,
        z: b.z,
        nodeType: 'JUNCTION',
      };
      nextNodes.push(zCorner);
      nodeById.set(zCorner.id, zCorner);
      chain.push(zCorner);
      cur = zCorner;
    }

    if (dx > ORTHO_EPS && dy > ORTHO_EPS) {
      const xyCorner: PipeNode = {
        id: createId('N'),
        tag: `N-O${seq++}`,
        floorId: p.floorId,
        x: b.x,
        y: cur.y,
        z: cur.z,
        nodeType: 'JUNCTION',
      };
      nextNodes.push(xyCorner);
      nodeById.set(xyCorner.id, xyCorner);
      chain.push(xyCorner);
    }

    chain.push(b);

    const baseFittings = p.fittings ?? [];
    for (let i = 0; i < chain.length - 1; i++) {
      const n1 = chain[i];
      const n2 = chain[i + 1];
      const legLen = Math.max(0.05, dist3D(n1, n2));
      const legFittings =
        i === 0
          ? [...baseFittings, { type: 'ELBOW_90' as const, count: 1 }]
          : i === chain.length - 2
            ? [{ type: 'ELBOW_90' as const, count: 1 }]
            : [{ type: 'ELBOW_90' as const, count: 1 }];
      nextPipes.push({
        ...p,
        id: i === 0 ? p.id : createId('P'),
        tag: chain.length === 2 ? p.tag : `${p.tag}.${i + 1}`,
        startNodeId: n1.id,
        endNodeId: n2.id,
        lengthM: Number(legLen.toFixed(2)),
        fittings: legFittings,
        equivalentLengthM: Number(
          computeEquivalentLength(legFittings, p.nominalDiameterMm, p.cFactor).toFixed(2)
        ),
      });
    }
  }

  return { nodes: nextNodes, pipes: nextPipes, fixedCount };
}

export interface PipeOptimizationReport {
  upgradedCount: number;
  oldMaxVelocityMs: number;
  newMaxVelocityMs: number;
  oldMinPressureBar: number;
  newMinPressureBar: number;
  costDeltaEur: number;
  updatedPipes: PipeSegment[];
}

export function optimizePipeDiameters(project: SygmaProjectModel): PipeOptimizationReport {
  const baseline = solveHydraulicNetwork(project, { skipComparison: true });
  const maxVel = project.metadata.maxVelocityMs || 6.0;
  const maxDropPerM = 0.08; // bar/m target

  let upgradedCount = 0;
  let costDeltaEur = 0;

  const updatedPipes = project.pipes.map((pipe) => {
    const res = baseline.pipeResults[pipe.id];
    if (!res || Math.abs(res.flowLmin) < 1) return pipe;
    const dns = getAvailableDns(pipe.material);
    let idx = dns.findIndex((d) => d >= pipe.nominalDiameterMm);
    if (idx < 0) idx = dns.length - 1;

    const oldSpec = getPipeSpec(pipe.material, pipe.nominalDiameterMm);
    const shouldUpgrade =
      res.velocityMs > maxVel * 0.92 ||
      res.frictionLossPerMeterBar > maxDropPerM ||
      (baseline.minSprinklerPressureBar < project.metadata.minSprinklerPressureBar &&
        pipe.role !== 'BRANCH' &&
        Math.abs(res.flowLmin) > 150);

    if (shouldUpgrade && idx < dns.length - 1) {
      const newDn = dns[idx + 1];
      const newSpec = getPipeSpec(pipe.material, newDn);
      upgradedCount++;
      costDeltaEur += (newSpec.pricePerMeterEur - oldSpec.pricePerMeterEur) * pipe.lengthM;
      return {
        ...pipe,
        nominalDiameterMm: newDn,
        internalDiameterMm: newSpec.internalDiameterMm,
        equivalentLengthM: Number(computeEquivalentLength(pipe.fittings, newDn, pipe.cFactor).toFixed(2)),
      };
    }
    return pipe;
  });

  const optimized = solveHydraulicNetwork({ ...project, pipes: updatedPipes }, { skipComparison: true });

  return {
    upgradedCount,
    oldMaxVelocityMs: baseline.maxVelocityMs,
    newMaxVelocityMs: optimized.maxVelocityMs,
    oldMinPressureBar: baseline.minSprinklerPressureBar,
    newMinPressureBar: optimized.minSprinklerPressureBar,
    costDeltaEur,
    updatedPipes,
  };
}

export type Nfpa13SizingMode = 'UPGRADE_ONLY' | 'AUTO_UP_AND_DOWN';

export interface Nfpa13SizingOptions {
  /** 'UPGRADE_ONLY' only increases undersized pipes; 'AUTO_UP_AND_DOWN' selects the smallest catalog DN meeting all limits. */
  mode: Nfpa13SizingMode;
  /** Maximum velocity for mains, cross-mains, headers and risers (m/s). Typical NFPA 13 design practice: 6.0 m/s (~20 ft/s). */
  maxVelocityMainMs: number;
  /** Maximum velocity for branch lines (m/s). Typical NFPA 13 design practice: 9.0–9.75 m/s (~30–32 ft/s) or strict 6.0 m/s. */
  maxVelocityBranchMs: number;
  /** Maximum unit friction loss for mains, cross-mains, headers and risers (bar/m). 0.045 bar/m ≈ 0.20 psi/ft. */
  maxFrictionMainBarPerM: number;
  /** Maximum unit friction loss for branch lines (bar/m). 0.090 bar/m ≈ 0.40 psi/ft. */
  maxFrictionBranchBarPerM: number;
  /** Minimum nominal diameter allowed (mm). NFPA 13 minimum for steel pipe is typically DN25 (1 in). */
  minPipeDnMm: number;
  /** Allow stepping up high-loss main/riser pipes when most-remote sprinkler pressure falls below minimum. */
  enforceMinSprinklerPressure: boolean;
  /** Maximum iterative hydraulic sizing passes. */
  maxIterations: number;
}

export const DEFAULT_NFPA13_SIZING_OPTIONS: Nfpa13SizingOptions = {
  mode: 'AUTO_UP_AND_DOWN',
  maxVelocityMainMs: 6.0,
  maxVelocityBranchMs: 9.0,
  maxFrictionMainBarPerM: 0.045,
  maxFrictionBranchBarPerM: 0.09,
  minPipeDnMm: 25,
  enforceMinSprinklerPressure: true,
  maxIterations: 8,
};

export interface Nfpa13SizingChange {
  pipeId: string;
  tag: string;
  role: PipeSegment['role'];
  material: PipeMaterialId;
  flowLmin: number;
  oldDn: number;
  newDn: number;
  oldVelocityMs: number;
  newVelocityMs: number;
  oldFrictionBarPerM: number;
  newFrictionBarPerM: number;
  reason: string;
}

export interface Nfpa13SizingViolation {
  pipeId: string;
  tag: string;
  role: PipeSegment['role'];
  dn: number;
  flowLmin: number;
  velocityMs: number;
  velocityLimitMs: number;
  frictionBarPerM: number;
  frictionLimitBarPerM: number;
  issue: string;
}

export interface Nfpa13SizingSnapshot {
  maxVelocityMs: number;
  maxFrictionBarPerM: number;
  minPressureBar: number;
  sourcePressureRequiredBar: number;
  totalDemandLmin: number;
  estimatedPipeCostEur: number;
  converged: boolean;
}

export interface Nfpa13SizingReport {
  executedAt: string;
  method: SygmaProjectModel['metadata']['hydraulicMethod'];
  options: Nfpa13SizingOptions;
  iterations: number;
  converged: boolean;
  changedCount: number;
  upgradedCount: number;
  downsizedCount: number;
  costDeltaEur: number;
  baseline: Nfpa13SizingSnapshot;
  final: Nfpa13SizingSnapshot;
  changes: Nfpa13SizingChange[];
  remainingViolations: Nfpa13SizingViolation[];
  updatedPipes: PipeSegment[];
  notes: string[];
}

function estimatePipesCostEur(pipes: PipeSegment[]): number {
  return pipes.reduce((acc, p) => {
    const spec = getPipeSpec(p.material, p.nominalDiameterMm);
    return acc + spec.pricePerMeterEur * p.lengthM;
  }, 0);
}

function getRoleLimits(
  role: PipeSegment['role'],
  opts: Nfpa13SizingOptions
): { maxVelMs: number; maxFricBarPerM: number } {
  if (role === 'BRANCH') {
    return { maxVelMs: Math.max(0.5, opts.maxVelocityBranchMs), maxFricBarPerM: Math.max(0.005, opts.maxFrictionBranchBarPerM) };
  }
  return { maxVelMs: Math.max(0.5, opts.maxVelocityMainMs), maxFricBarPerM: Math.max(0.005, opts.maxFrictionMainBarPerM) };
}

/**
 * Iterative automated pipe sizing routine based on friction loss (bar/m) and velocity (m/s)
 * limits following NFPA 13 hydraulic calculation practice (Hazen-Williams / Darcy-Weisbach).
 * Every sizing decision is deterministic, reproducible, and audited per pipe segment.
 */
export function autoSizePipesNfpa13(
  project: SygmaProjectModel,
  partialOpts?: Partial<Nfpa13SizingOptions>
): Nfpa13SizingReport {
  const options: Nfpa13SizingOptions = {
    ...DEFAULT_NFPA13_SIZING_OPTIONS,
    ...partialOpts,
  };
  const method = project.metadata.hydraulicMethod;
  const nu = waterViscosityAtTemp(project.metadata.fluidTempC || 20);
  const maxIter = Math.max(1, Math.min(20, options.maxIterations));

  const originalPipesById = new Map(project.pipes.map((p) => [p.id, p]));
  const baselineHydro = solveHydraulicNetwork(project, { skipComparison: true });
  const baselineCost = estimatePipesCostEur(project.pipes);

  const baselineMaxFric = Object.values(baselineHydro.pipeResults).reduce(
    (m, r) => Math.max(m, r.frictionLossPerMeterBar),
    0
  );

  const baselineSnapshot: Nfpa13SizingSnapshot = {
    maxVelocityMs: baselineHydro.maxVelocityMs,
    maxFrictionBarPerM: baselineMaxFric,
    minPressureBar: baselineHydro.minSprinklerPressureBar,
    sourcePressureRequiredBar: baselineHydro.sourcePressureRequiredBar,
    totalDemandLmin: baselineHydro.totalDemandLmin,
    estimatedPipeCostEur: baselineCost,
    converged: baselineHydro.converged,
  };

  let workingPipes = project.pipes.map((p) => ({ ...p }));
  let currentHydro = baselineHydro;
  let iterations = 0;
  let converged = false;

  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;
    let changedThisPass = 0;

    // Track current friction & velocity violations to pick smallest compliant DN
    const nextPipes = workingPipes.map((pipe) => {
      const pRes = currentHydro.pipeResults[pipe.id];
      const dns = getAvailableDns(pipe.material).filter((d) => d >= options.minPipeDnMm);
      const validDns = dns.length > 0 ? dns : getAvailableDns(pipe.material);
      if (validDns.length === 0) return pipe;

      const absFlowLmin = pRes ? Math.abs(pRes.flowLmin) : 0;
      const { maxVelMs, maxFricBarPerM } = getRoleLimits(pipe.role, options);

      // For near-zero flow segments, only enforce minimum diameter when AUTO_UP_AND_DOWN or undersized
      if (absFlowLmin < 0.5) {
        if (pipe.nominalDiameterMm < options.minPipeDnMm) {
          const newDn = validDns[0];
          const spec = getPipeSpec(pipe.material, newDn);
          changedThisPass++;
          return {
            ...pipe,
            nominalDiameterMm: newDn,
            internalDiameterMm: spec.internalDiameterMm,
            equivalentLengthM: Number(computeEquivalentLength(pipe.fittings, newDn, pipe.cFactor).toFixed(2)),
          };
        }
        return pipe;
      }

      const flowM3s = absFlowLmin / 60000;
      const startIdx =
        options.mode === 'UPGRADE_ONLY'
          ? Math.max(0, validDns.findIndex((d) => d >= pipe.nominalDiameterMm))
          : 0;

      let chosenDn = validDns[validDns.length - 1];
      for (let i = startIdx; i < validDns.length; i++) {
        const candidateDn = validDns[i];
        const candidateSpec = getPipeSpec(pipe.material, candidateDn);
        const evalLoss = pipeHeadLossFromFlowSI(
          flowM3s,
          {
            lengthM: 1.0, // evaluate pure linear friction loss per 1 m
            equivalentLengthM: 0,
            internalDiameterMm: candidateSpec.internalDiameterMm,
            cFactor: pipe.cFactor,
            roughnessMm: pipe.roughnessMm,
          },
          method,
          nu
        );
        const fricBarPerM = meterH2OToBar(Math.abs(evalLoss.headLossM));
        if (evalLoss.velocityMs <= maxVelMs && fricBarPerM <= maxFricBarPerM) {
          chosenDn = candidateDn;
          break;
        }
      }

      if (chosenDn !== pipe.nominalDiameterMm) {
        const spec = getPipeSpec(pipe.material, chosenDn);
        changedThisPass++;
        return {
          ...pipe,
          nominalDiameterMm: chosenDn,
          internalDiameterMm: spec.internalDiameterMm,
          equivalentLengthM: Number(computeEquivalentLength(pipe.fittings, chosenDn, pipe.cFactor).toFixed(2)),
        };
      }
      return pipe;
    });

    // Optional minimum pressure check: if still under min sprinkler pressure, step up the single highest-head-loss main/riser
    if (
      changedThisPass === 0 &&
      options.enforceMinSprinklerPressure &&
      currentHydro.converged &&
      currentHydro.minSprinklerPressureBar < project.metadata.minSprinklerPressureBar
    ) {
      let bestIdx = -1;
      let worstHeadLossBar = 0;
      nextPipes.forEach((p, idx) => {
        if (p.role === 'BRANCH') return;
        const r = currentHydro.pipeResults[p.id];
        if (!r || Math.abs(r.flowLmin) < 5) return;
        const dns = getAvailableDns(p.material);
        const pos = dns.findIndex((d) => d >= p.nominalDiameterMm);
        if (pos >= 0 && pos < dns.length - 1 && r.frictionLossBar > worstHeadLossBar) {
          worstHeadLossBar = r.frictionLossBar;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0) {
        const p = nextPipes[bestIdx];
        const dns = getAvailableDns(p.material);
        const pos = dns.findIndex((d) => d >= p.nominalDiameterMm);
        const newDn = dns[pos + 1];
        const spec = getPipeSpec(p.material, newDn);
        nextPipes[bestIdx] = {
          ...p,
          nominalDiameterMm: newDn,
          internalDiameterMm: spec.internalDiameterMm,
          equivalentLengthM: Number(computeEquivalentLength(p.fittings, newDn, p.cFactor).toFixed(2)),
        };
        changedThisPass++;
      }
    }

    workingPipes = nextPipes;
    currentHydro = solveHydraulicNetwork({ ...project, pipes: workingPipes }, { skipComparison: true });

    if (changedThisPass === 0) {
      converged = true;
      break;
    }
  }

  const finalCost = estimatePipesCostEur(workingPipes);
  const finalMaxFric = Object.values(currentHydro.pipeResults).reduce(
    (m, r) => Math.max(m, r.frictionLossPerMeterBar),
    0
  );

  const changes: Nfpa13SizingChange[] = [];
  let upgradedCount = 0;
  let downsizedCount = 0;
  const remainingViolations: Nfpa13SizingViolation[] = [];

  for (const pipe of workingPipes) {
    const orig = originalPipesById.get(pipe.id)!;
    const oldRes = baselineHydro.pipeResults[pipe.id];
    const newRes = currentHydro.pipeResults[pipe.id];
    const { maxVelMs, maxFricBarPerM } = getRoleLimits(pipe.role, options);

    if (orig.nominalDiameterMm !== pipe.nominalDiameterMm) {
      const reasons: string[] = [];
      if (orig.nominalDiameterMm < options.minPipeDnMm) {
        reasons.push(`DN mín. NFPA 13 (${options.minPipeDnMm} mm)`);
      }
      if (oldRes && oldRes.velocityMs > maxVelMs) {
        reasons.push(`v=${oldRes.velocityMs.toFixed(2)}>${maxVelMs.toFixed(1)} m/s`);
      }
      if (oldRes && oldRes.frictionLossPerMeterBar > maxFricBarPerM) {
        reasons.push(`J=${oldRes.frictionLossPerMeterBar.toFixed(3)}>${maxFricBarPerM.toFixed(3)} bar/m`);
      }
      if (pipe.nominalDiameterMm < orig.nominalDiameterMm) {
        downsizedCount++;
        reasons.push('Otimização ao menor DN admissível');
      } else {
        upgradedCount++;
        if (reasons.length === 0) reasons.push('Redução de perda de carga para pressão mínima');
      }

      changes.push({
        pipeId: pipe.id,
        tag: pipe.tag,
        role: pipe.role,
        material: pipe.material,
        flowLmin: newRes ? Math.abs(newRes.flowLmin) : 0,
        oldDn: orig.nominalDiameterMm,
        newDn: pipe.nominalDiameterMm,
        oldVelocityMs: oldRes?.velocityMs ?? 0,
        newVelocityMs: newRes?.velocityMs ?? 0,
        oldFrictionBarPerM: oldRes?.frictionLossPerMeterBar ?? 0,
        newFrictionBarPerM: newRes?.frictionLossPerMeterBar ?? 0,
        reason: reasons.join(' · '),
      });
    }

    if (newRes && Math.abs(newRes.flowLmin) >= 0.5) {
      const velOver = newRes.velocityMs > maxVelMs + 1e-3;
      const fricOver = newRes.frictionLossPerMeterBar > maxFricBarPerM + 1e-4;
      if (velOver || fricOver) {
        remainingViolations.push({
          pipeId: pipe.id,
          tag: pipe.tag,
          role: pipe.role,
          dn: pipe.nominalDiameterMm,
          flowLmin: Math.abs(newRes.flowLmin),
          velocityMs: newRes.velocityMs,
          velocityLimitMs: maxVelMs,
          frictionBarPerM: newRes.frictionLossPerMeterBar,
          frictionLimitBarPerM: maxFricBarPerM,
          issue: [
            velOver ? `Velocidade acima do limite (${newRes.velocityMs.toFixed(2)} > ${maxVelMs.toFixed(1)} m/s)` : '',
            fricOver ? `Perda unitária acima do limite (${newRes.frictionLossPerMeterBar.toFixed(3)} > ${maxFricBarPerM.toFixed(3)} bar/m)` : '',
          ]
            .filter(Boolean)
            .join('; '),
        });
      }
    }
  }

  const notes: string[] = [
    `Critérios aplicados conforme prática de cálculo hidráulico NFPA 13 (${method === 'HAZEN_WILLIAMS' ? 'Hazen-Williams' : 'Darcy-Weisbach'}): DN mín. ${options.minPipeDnMm} mm; Coletoras/Risers ≤ ${options.maxVelocityMainMs.toFixed(1)} m/s e ≤ ${options.maxFrictionMainBarPerM.toFixed(3)} bar/m; Ramais ≤ ${options.maxVelocityBranchMs.toFixed(1)} m/s e ≤ ${options.maxFrictionBranchBarPerM.toFixed(3)} bar/m.`,
    'Nota normativa: a NFPA 13 não fixa um limite universal único de velocidade/perda por metro para todas as redes; confirme os limites finais com a autoridade competente (AHJ) e o engenheiro responsável.',
  ];
  if (project.pipes.length === 0) {
    notes.push('Nenhuma tubagem presente no modelo ativo para dimensionar.');
  }

  return {
    executedAt: new Date().toISOString(),
    method,
    options,
    iterations,
    converged,
    changedCount: changes.length,
    upgradedCount,
    downsizedCount,
    costDeltaEur: finalCost - baselineCost,
    baseline: baselineSnapshot,
    final: {
      maxVelocityMs: currentHydro.maxVelocityMs,
      maxFrictionBarPerM: finalMaxFric,
      minPressureBar: currentHydro.minSprinklerPressureBar,
      sourcePressureRequiredBar: currentHydro.sourcePressureRequiredBar,
      totalDemandLmin: currentHydro.totalDemandLmin,
      estimatedPipeCostEur: finalCost,
      converged: currentHydro.converged,
    },
    changes,
    remainingViolations,
    updatedPipes: workingPipes,
    notes,
  };
}

/**
 * Generates a strict 90-degree orthogonal hydrant distribution pipe network
 * (NBR 13714) connecting pump/riser to every hydrant cabinet on a floor.
 * Supports TREE (dead-end), LOOP (perimeter ring — recommended), and GRID topologies.
 */
export function generateOrthogonalHydrantNetwork(
  floorId: string,
  hydrants: HydrantPoint[],
  riserX: number,
  riserY: number,
  floorElev: number,
  ceilingHeight: number,
  topology: NetworkTopologyType = 'LOOP',
  mainDnMm = 80,
  branchDnMm = 65,
  material: PipeMaterialId = 'STEEL_SCH40'
): RouteGenerationResult {
  const mat = PIPE_MATERIALS[material] ?? PIPE_MATERIALS.STEEL_SCH40;
  const floorHydrants = hydrants.filter((h) => h.floorId === floorId);
  const nodes: PipeNode[] = [];
  const pipes: PipeSegment[] = [];

  if (floorHydrants.length === 0) return { nodes, pipes };

  const safeMainDn = Math.max(65, mainDnMm);
  const safeBranchDn = Math.max(65, branchDnMm);
  const headerZ = Number((floorElev + Math.max(2.6, ceilingHeight - 0.55)).toFixed(2));
  const valveZ = Number((floorElev + 1.2).toFixed(2));
  let nodeSeq = 1;
  let pipeSeq = 1;

  const mkNode = (x: number, y: number, z: number, nodeType: PipeNode['nodeType'], tag?: string): PipeNode => {
    const n: PipeNode = {
      id: createId('HN'),
      tag: tag ?? `HN-${nodeSeq++}`,
      floorId,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
      nodeType,
    };
    nodes.push(n);
    return n;
  };

  const mkPipe = (
    a: PipeNode,
    b: PipeNode,
    dn: number,
    role: PipeSegment['role'],
    fittings: PipeSegment['fittings'] = []
  ): PipeSegment | null => {
    const len = dist3D(a, b);
    if (len < 0.05) return null;
    const spec = getPipeSpec(material, dn);
    const eqLen = computeEquivalentLength(fittings, dn, mat.cFactor);
    const p: PipeSegment = {
      id: createId('HP'),
      tag: `HT-${pipeSeq++}`,
      floorId,
      startNodeId: a.id,
      endNodeId: b.id,
      nominalDiameterMm: dn,
      internalDiameterMm: spec.internalDiameterMm,
      material,
      role,
      cFactor: mat.cFactor,
      roughnessMm: mat.roughnessMm,
      lengthM: Number(len.toFixed(2)),
      equivalentLengthM: Number(eqLen.toFixed(2)),
      fittings,
      networkKind: 'HYDRANT',
    };
    pipes.push(p);
    return p;
  };

  const connectOrtho = (
    a: PipeNode,
    b: PipeNode,
    dn: number,
    role: PipeSegment['role']
  ) => {
    // Axis-aligned X -> Y -> Z strict 90-degree routing
    let cur = a;
    if (Math.abs(b.x - cur.x) > 0.05 && Math.abs(b.y - cur.y) > 0.05) {
      const mid = mkNode(b.x, cur.y, cur.z, 'JUNCTION');
      mkPipe(cur, mid, dn, role, [{ type: 'ELBOW_90', count: 1 }]);
      cur = mid;
    }
    if (Math.abs(b.x - cur.x) > 0.05 || Math.abs(b.y - cur.y) > 0.05) {
      const top = Math.abs(b.z - cur.z) > 0.05 ? mkNode(b.x, b.y, cur.z, 'JUNCTION') : b;
      mkPipe(cur, top, dn, role, [{ type: 'ELBOW_90', count: 1 }]);
      cur = top;
    }
    if (Math.abs(b.z - cur.z) > 0.05) {
      mkPipe(cur, b, dn, role, [{ type: 'ELBOW_90', count: 1 }]);
    }
  };

  // Perimeter ring bounds encompassing all hydrants on the floor
  const xs = floorHydrants.map((h) => h.x);
  const ys = floorHydrants.map((h) => h.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  // Riser from pump / shaft base up to hydrant header elevation
  const riserBase = mkNode(riserX, riserY, floorElev + 0.2, 'RISER_BASE', 'H-RISER');
  const riserTop = mkNode(riserX, riserY, headerZ, 'RISER_TOP', 'H-TOPO');
  mkPipe(riserBase, riserTop, safeMainDn, 'RISER', [{ type: 'GATE_VALVE', count: 1 }]);

  if (topology === 'LOOP' || topology === 'GRID') {
    const pad = 0.25;
    const rx1 = Number((minX - pad).toFixed(2));
    const rx2 = Number((maxX + pad).toFixed(2));
    const ry1 = Number((minY - pad).toFixed(2));
    const ry2 = Number((maxY + pad).toFixed(2));

    const cSW = mkNode(rx1, ry1, headerZ, 'JUNCTION', 'H-ANEL-SW');
    const cSE = mkNode(rx2, ry1, headerZ, 'JUNCTION', 'H-ANEL-SE');
    const cNE = mkNode(rx2, ry2, headerZ, 'JUNCTION', 'H-ANEL-NE');
    const cNW = mkNode(rx1, ry2, headerZ, 'JUNCTION', 'H-ANEL-NW');

    // Feed ring strictly at 90 degrees from riser top
    connectOrtho(riserTop, cSW, safeMainDn, 'MAIN');

    // Perimeter closed ring (Anel)
    if (Math.abs(rx2 - rx1) > 0.2) {
      mkPipe(cSW, cSE, safeMainDn, 'HEADER', [{ type: 'ELBOW_90', count: 1 }]);
      mkPipe(cNE, cNW, safeMainDn, 'HEADER', [{ type: 'ELBOW_90', count: 1 }]);
    }
    if (Math.abs(ry2 - ry1) > 0.2) {
      mkPipe(cSE, cNE, safeMainDn, 'HEADER', [{ type: 'ELBOW_90', count: 1 }]);
      mkPipe(cNW, cSW, safeMainDn, 'HEADER', [{ type: 'ELBOW_90', count: 1 }]);
    }

    // Optional central cross-tie for GRID topology
    if (topology === 'GRID' && rx2 - rx1 > 8 && ry2 - ry1 > 8) {
      const midY = Number(((ry1 + ry2) / 2).toFixed(2));
      const mW = mkNode(rx1, midY, headerZ, 'JUNCTION');
      const mE = mkNode(rx2, midY, headerZ, 'JUNCTION');
      mkPipe(mW, mE, safeMainDn, 'CROSS_MAIN', [{ type: 'TEE_BRANCH', count: 2 }]);
    }

    // Connect each hydrant cabinet orthogonally to nearest ring edge + vertical drop to 1.20 m
    for (const h of floorHydrants) {
      const dLeft = Math.abs(h.x - rx1);
      const dRight = Math.abs(h.x - rx2);
      const dBot = Math.abs(h.y - ry1);
      const dTop = Math.abs(h.y - ry2);
      const minD = Math.min(dLeft, dRight, dBot, dTop);

      let tapX = h.x;
      let tapY = h.y;
      if (minD === dLeft) tapX = rx1;
      else if (minD === dRight) tapX = rx2;
      else if (minD === dBot) tapY = ry1;
      else tapY = ry2;

      const tapNode = mkNode(tapX, tapY, headerZ, 'JUNCTION');
      const dropTop = mkNode(h.x, h.y, headerZ, 'JUNCTION');
      const targetZ = h.kind === 'RECALQUE' ? Number((floorElev + 0.35).toFixed(2)) : valveZ;
      const valveNode = mkNode(h.x, h.y, targetZ, 'JUNCTION', h.tag);

      if (Math.hypot(dropTop.x - tapNode.x, dropTop.y - tapNode.y) > 0.05) {
        connectOrtho(tapNode, dropTop, safeBranchDn, 'BRANCH');
        mkPipe(dropTop, valveNode, safeBranchDn, 'BRANCH', [{ type: 'GATE_VALVE', count: 1 }]);
      } else {
        mkPipe(tapNode, valveNode, safeBranchDn, 'BRANCH', [{ type: 'GATE_VALVE', count: 1 }]);
      }
    }
  } else {
    // TREE (Dead-End): spine along average Y + orthogonal branches to each hydrant
    const spineY = Number(((minY + maxY) / 2).toFixed(2));
    const startSpine = mkNode(minX, spineY, headerZ, 'JUNCTION');
    connectOrtho(riserTop, startSpine, safeMainDn, 'MAIN');

    const sorted = [...floorHydrants].sort((a, b) => a.x - b.x || a.y - b.y);
    let prevSpine = startSpine;
    for (const h of sorted) {
      const junction =
        Math.abs(h.x - prevSpine.x) > 0.05 ? mkNode(h.x, spineY, headerZ, 'JUNCTION') : prevSpine;
      if (junction !== prevSpine) {
        mkPipe(prevSpine, junction, safeMainDn, 'MAIN', [{ type: 'TEE_RUN', count: 1 }]);
        prevSpine = junction;
      }
      const targetZ = h.kind === 'RECALQUE' ? Number((floorElev + 0.35).toFixed(2)) : valveZ;
      const dropTop = mkNode(h.x, h.y, headerZ, 'JUNCTION');
      const valveNode = mkNode(h.x, h.y, targetZ, 'JUNCTION', h.tag);
      if (Math.abs(dropTop.y - junction.y) > 0.05) {
        mkPipe(junction, dropTop, safeBranchDn, 'BRANCH', [{ type: 'TEE_BRANCH', count: 1 }]);
        mkPipe(dropTop, valveNode, safeBranchDn, 'BRANCH', [{ type: 'ELBOW_90', count: 1 }]);
      } else {
        mkPipe(junction, valveNode, safeBranchDn, 'BRANCH', [{ type: 'GATE_VALVE', count: 1 }]);
      }
    }
  }

  return { nodes, pipes };
}

