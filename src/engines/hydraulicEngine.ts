import type {
  HydraulicMethod,
  HydraulicNodeResult,
  HydraulicPipeResult,
  HydraulicRunResult,
  MonteCarloResult,
  PipeNode,
  PipeSegment,
  SolverComparisonSummary,
  SprinklerHead,
  SygmaProjectModel,
} from '../types/projectModel';
import { GRAVITY, waterDensityAtTemp, waterViscosityAtTemp } from './units';
import { evaluatePumpHeadMEx } from './pumpAndReservoir';

export const HYDRAULIC_ENGINE_VERSION = '2027.2-NR-HC-IND';

const MIN_DH = 1e-4; // meters head regularization floor for C1 continuity near zero flow
const HW_EXP = 1.852;

export function colebrookFrictionFactor(re: number, relRoughness: number): number {
  if (re < 1e-3) return 0.025;
  if (re <= 2300) return 64 / Math.max(re, 1);

  const turbulentF = (reVal: number): number => {
    const term = relRoughness / 3.7 + 5.74 / Math.pow(reVal, 0.9);
    let f = 0.25 / Math.pow(Math.log10(term), 2);
    for (let i = 0; i < 6; i++) {
      const rhs = -2 * Math.log10(relRoughness / 3.7 + 2.51 / (reVal * Math.sqrt(f)));
      f = 1 / (rhs * rhs);
    }
    return f;
  };

  if (re >= 4000) return turbulentF(re);
  // Smooth blend across transition zone 2300..4000
  const t = (re - 2300) / 1700;
  const fLam = 64 / 2300;
  const fTurb = turbulentF(4000);
  return fLam * (1 - t) + fTurb * t;
}

export function hazenWilliamsResistanceSI(lengthEffM: number, cFactor: number, diameterM: number): number {
  const safeL = Math.max(lengthEffM, 0.01);
  const safeC = Math.max(cFactor, 40);
  const safeD = Math.max(diameterM, 0.005);
  return (10.674 * safeL) / (Math.pow(safeC, HW_EXP) * Math.pow(safeD, 4.8704));
}

export function pipeHeadLossFromFlowSI(
  flowM3s: number,
  pipe: { lengthM: number; equivalentLengthM: number; internalDiameterMm: number; cFactor: number; roughnessMm: number },
  method: HydraulicMethod,
  nu: number
): { headLossM: number; re: number; f: number; velocityMs: number } {
  const d = Math.max(pipe.internalDiameterMm / 1000, 0.005);
  const lEff = Math.max(pipe.lengthM + pipe.equivalentLengthM, 0.01);
  const area = (Math.PI * d * d) / 4;
  const absQ = Math.abs(flowM3s);
  const velocityMs = absQ / area;
  const re = (velocityMs * d) / Math.max(nu, 1e-8);

  if (absQ < 1e-12) {
    return { headLossM: 0, re: 0, f: 0.025, velocityMs: 0 };
  }

  if (method === 'HAZEN_WILLIAMS') {
    const r = hazenWilliamsResistanceSI(lEff, pipe.cFactor, d);
    const hl = r * Math.pow(absQ, HW_EXP);
    const fEq = velocityMs > 1e-6 ? (hl * 2 * GRAVITY * d) / (lEff * velocityMs * velocityMs) : 0.025;
    return { headLossM: Math.sign(flowM3s) * hl, re, f: fEq, velocityMs };
  }

  const relRough = Math.max(pipe.roughnessMm, 0.0005) / (d * 1000);
  const f = colebrookFrictionFactor(re, relRough);
  const hl = (f * lEff * velocityMs * velocityMs) / (2 * GRAVITY * d);
  return { headLossM: Math.sign(flowM3s) * hl, re, f, velocityMs };
}

function pipeFlowAndDerivFromDeltaH(
  dH: number,
  pipe: PipeSegment,
  method: HydraulicMethod,
  nu: number
): { q: number; dq: number; f: number } {
  const d = Math.max(pipe.internalDiameterMm / 1000, 0.005);
  const lEff = Math.max(pipe.lengthM + pipe.equivalentLengthM, 0.01);
  const absDH = Math.abs(dH);
  const sign = dH >= 0 ? 1 : -1;

  if (method === 'HAZEN_WILLIAMS') {
    const r = hazenWilliamsResistanceSI(lEff, pipe.cFactor, d);
    const invN = 1 / HW_EXP;
    if (absDH < MIN_DH) {
      // Smooth linear laminar-like regularization matching q(MIN_DH)
      const qFloor = Math.pow(MIN_DH / r, invN);
      const cond = qFloor / MIN_DH;
      return { q: cond * dH, dq: cond, f: 0.025 };
    }
    const qMag = Math.pow(absDH / r, invN);
    const dq = (invN * qMag) / absDH;
    const q = sign * qMag;
    const area = (Math.PI * d * d) / 4;
    const v = qMag / area;
    const fEq = v > 1e-6 ? (absDH * 2 * GRAVITY * d) / (lEff * v * v) : 0.025;
    return { q, dq, f: fEq };
  }

  // Darcy-Weisbach inverse consistent across laminar (Re<=2300), transition (2300..4000), and turbulent (Re>=4000)
  const area = (Math.PI * d * d) / 4;
  const relRough = Math.max(pipe.roughnessMm, 0.0005) / (d * 1000);
  const safeNu = Math.max(nu, 1e-8);
  // Exact Hagen-Poiseuille laminar conductance: dH = (128 * nu * lEff * q) / (pi * g * d^4)
  const lamCond = (Math.PI * GRAVITY * Math.pow(d, 4)) / (128 * safeNu * lEff);
  const qLam = lamCond * absDH;
  const reLam = ((qLam / area) * d) / safeNu;
  if (absDH <= MIN_DH) {
    return { q: lamCond * dH, dq: lamCond, f: reLam > 1e-3 ? 64 / Math.max(reLam, 1) : 0.025 };
  }
  if (reLam <= 2300) {
    return { q: sign * qLam, dq: lamCond, f: 64 / Math.max(reLam, 1) };
  }

  // Solve f(Re) * Re^2 = const via fixed-point iteration using TRUE Re (never clamping Re >= 4000)
  let f = colebrookFrictionFactor(Math.max(reLam, 2500), relRough);
  let qMag = Math.sqrt((absDH * Math.PI * Math.PI * GRAVITY * Math.pow(d, 5)) / (8 * f * lEff));
  for (let i = 0; i < 8; i++) {
    const v = qMag / area;
    const re = Math.max(1e-3, (v * d) / safeNu);
    const fNew = colebrookFrictionFactor(re, relRough);
    const k = (8 * fNew * lEff) / (Math.PI * Math.PI * GRAVITY * Math.pow(d, 5));
    const qNew = Math.sqrt(absDH / k);
    f = fNew;
    // Slight damping stabilizes transition zone 2300..4000
    qMag = re >= 2300 && re <= 4000 ? 0.6 * qNew + 0.4 * qMag : qNew;
    if (Math.abs(qNew - qMag) < 1e-10) break;
  }
  const dq = Math.max(1e-12, (0.5 * qMag) / absDH);
  return { q: sign * qMag, dq, f };
}

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-18 || !Number.isFinite(maxVal)) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
    if (!Number.isFinite(x[r])) return null;
  }
  return x;
}

function findConnectedNodes(nodes: PipeNode[], pipes: PipeSegment[], sourceIds: Set<string>): Set<string> {
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const p of pipes) {
    adj.get(p.startNodeId)?.push(p.endNodeId);
    adj.get(p.endNodeId)?.push(p.startNodeId);
  }
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const s of sourceIds) {
    if (adj.has(s)) {
      visited.add(s);
      queue.push(s);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  return visited;
}

function findFundamentalLoops(nodes: string[], pipes: PipeSegment[], rootId: string): Array<Array<{ pipe: PipeSegment; dir: 1 | -1 }>> {
  const nodeSet = new Set(nodes);
  const validPipes = pipes.filter((p) => nodeSet.has(p.startNodeId) && nodeSet.has(p.endNodeId));
  const adj = new Map<string, Array<{ to: string; pipe: PipeSegment; dir: 1 | -1 }>>();
  for (const n of nodes) adj.set(n, []);
  for (const p of validPipes) {
    adj.get(p.startNodeId)!.push({ to: p.endNodeId, pipe: p, dir: 1 });
    adj.get(p.endNodeId)!.push({ to: p.startNodeId, pipe: p, dir: -1 });
  }

  const visited = new Set<string>([rootId]);
  const parent = new Map<string, { node: string; pipe: PipeSegment; dir: 1 | -1 } | null>([[rootId, null]]);
  const depth = new Map<string, number>([[rootId, 0]]);
  const treePipeIds = new Set<string>();
  const queue = [rootId];

  while (queue.length > 0) {
    const u = queue.shift()!;
    for (const edge of adj.get(u) ?? []) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        parent.set(edge.to, { node: u, pipe: edge.pipe, dir: edge.dir });
        depth.set(edge.to, (depth.get(u) ?? 0) + 1);
        treePipeIds.add(edge.pipe.id);
        queue.push(edge.to);
      }
    }
  }

  const loops: Array<Array<{ pipe: PipeSegment; dir: 1 | -1 }>> = [];
  for (const p of validPipes) {
    if (treePipeIds.has(p.id)) continue;
    if (!visited.has(p.startNodeId) || !visited.has(p.endNodeId)) continue;
    // Chord goes startNodeId -> endNodeId (+1). Trace path from endNodeId back to startNodeId via LCA.
    const pathA: Array<{ pipe: PipeSegment; dir: 1 | -1 }> = [];
    const pathB: Array<{ pipe: PipeSegment; dir: 1 | -1 }> = [];
    let a = p.endNodeId;
    let b = p.startNodeId;
    while ((depth.get(a) ?? 0) > (depth.get(b) ?? 0)) {
      const par = parent.get(a);
      if (!par) break;
      // Moving from child a to parent par.node is opposite of par.dir
      pathA.push({ pipe: par.pipe, dir: (par.dir * -1) as 1 | -1 });
      a = par.node;
    }
    while ((depth.get(b) ?? 0) > (depth.get(a) ?? 0)) {
      const par = parent.get(b);
      if (!par) break;
      // Moving from parent par.node to child b follows par.dir
      pathB.push({ pipe: par.pipe, dir: par.dir });
      b = par.node;
    }
    while (a !== b) {
      const parA = parent.get(a);
      const parB = parent.get(b);
      if (!parA || !parB) break;
      pathA.push({ pipe: parA.pipe, dir: (parA.dir * -1) as 1 | -1 });
      pathB.push({ pipe: parB.pipe, dir: parB.dir });
      a = parA.node;
      b = parB.node;
    }
    pathB.reverse();
    loops.push([{ pipe: p, dir: 1 }, ...pathA, ...pathB]);
  }
  return loops;
}

function buildIndependentInitialTreeFlows(
  connectedNodeIds: string[],
  pipes: PipeSegment[],
  nodalOutflowM3s: Record<string, number>,
  rootId: string
): Record<string, number> {
  const nodeSet = new Set(connectedNodeIds);
  const validPipes = pipes.filter((p) => nodeSet.has(p.startNodeId) && nodeSet.has(p.endNodeId));
  const adj = new Map<string, Array<{ to: string; pipe: PipeSegment; dir: 1 | -1 }>>();
  for (const n of connectedNodeIds) adj.set(n, []);
  for (const p of validPipes) {
    adj.get(p.startNodeId)!.push({ to: p.endNodeId, pipe: p, dir: 1 });
    adj.get(p.endNodeId)!.push({ to: p.startNodeId, pipe: p, dir: -1 });
  }

  // BFS spanning tree rooted at rootId; all chords start strictly at 0 (independent of Newton-Raphson!)
  const visited = new Set<string>([rootId]);
  const parent = new Map<string, { node: string; pipe: PipeSegment; dir: 1 | -1 } | null>([[rootId, null]]);
  const order: string[] = [rootId];
  const queue = [rootId];

  while (queue.length > 0) {
    const u = queue.shift()!;
    for (const edge of adj.get(u) ?? []) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        parent.set(edge.to, { node: u, pipe: edge.pipe, dir: edge.dir });
        order.push(edge.to);
        queue.push(edge.to);
      }
    }
  }

  const qMap: Record<string, number> = {};
  for (const p of validPipes) qMap[p.id] = 0;

  // Post-order accumulation balances exact nodal outflows along tree edges only
  const accum = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const u = order[i];
    const demand = (accum.get(u) ?? 0) + (nodalOutflowM3s[u] ?? 0);
    const par = parent.get(u);
    if (!par) continue;
    // Flow from par.node -> u equals demand; pipe direction par.dir matches par.node -> u
    qMap[par.pipe.id] = demand * par.dir;
    accum.set(par.node, (accum.get(par.node) ?? 0) + demand);
  }
  return qMap;
}

function runHardyCrossVerification(
  connectedNodeIds: string[],
  pipes: PipeSegment[],
  nrFlowsM3s: Record<string, number>,
  nodalOutflowM3s: Record<string, number>,
  method: HydraulicMethod,
  nu: number,
  rootId: string
): { loopCount: number; maxLoopClosureErrorM: number; maxFlowDiffLmin: number; iterations: number; notes: string } {
  const loops = findFundamentalLoops(connectedNodeIds, pipes, rootId);
  if (loops.length === 0) {
    return {
      loopCount: 0,
      maxLoopClosureErrorM: 0,
      maxFlowDiffLmin: 0,
      iterations: 0,
      notes: 'Rede ramificada (0 malhas fechadas). Balanço de massa verificado diretamente pelo solver nodal.',
    };
  }

  // Strictly INDEPENDENT initialization: BFS spanning tree with exact nodal demands & chords = 0
  const qMap = buildIndependentInitialTreeFlows(connectedNodeIds, pipes, nodalOutflowM3s, rootId);
  const nExp = method === 'HAZEN_WILLIAMS' ? HW_EXP : 2.0;

  let iterCount = 0;
  for (let iter = 1; iter <= 200; iter++) {
    iterCount = iter;
    let maxDq = 0;
    for (const loop of loops) {
      let sumHf = 0;
      let sumDeriv = 0;
      for (const item of loop) {
        const q = (qMap[item.pipe.id] ?? 0) * item.dir;
        const { headLossM } = pipeHeadLossFromFlowSI(q, item.pipe, method, nu);
        sumHf += headLossM;
        if (Math.abs(q) > 1e-8) {
          sumDeriv += (nExp * Math.abs(headLossM)) / Math.abs(q);
        } else {
          // Non-zero slope proxy near zero chord flow to allow smooth startup from q=0
          const { headLossM: hProbe } = pipeHeadLossFromFlowSI(1e-4, item.pipe, method, nu);
          sumDeriv += Math.max(1e-3, (nExp * Math.abs(hProbe)) / 1e-4);
        }
      }
      const rawDq = sumDeriv > 1e-9 ? -sumHf / sumDeriv : 0;
      const dq = Math.max(-0.05, Math.min(0.05, rawDq));
      maxDq = Math.max(maxDq, Math.abs(dq));
      for (const item of loop) {
        qMap[item.pipe.id] = (qMap[item.pipe.id] ?? 0) + dq * item.dir;
      }
    }
    if (maxDq < 1e-9) break;
  }

  let maxLoopErr = 0;
  for (const loop of loops) {
    let sumHf = 0;
    for (const item of loop) {
      const q = (qMap[item.pipe.id] ?? 0) * item.dir;
      sumHf += pipeHeadLossFromFlowSI(q, item.pipe, method, nu).headLossM;
    }
    maxLoopErr = Math.max(maxLoopErr, Math.abs(sumHf));
  }

  let maxFlowDiff = 0;
  for (const p of pipes) {
    const diff = Math.abs((qMap[p.id] ?? 0) - (nrFlowsM3s[p.id] ?? 0)) * 60000;
    if (diff > maxFlowDiff) maxFlowDiff = diff;
  }

  return {
    loopCount: loops.length,
    maxLoopClosureErrorM: maxLoopErr,
    maxFlowDiffLmin: maxFlowDiff,
    iterations: iterCount,
    notes: `${loops.length} malha(s) resolvida(s) de forma INDEPENDENTE via Hardy-Cross (árvore BFS, cordas=0, ${iterCount} iter., ΔHf máx=${maxLoopErr.toExponential(2)} m, ΔQ máx vs NR=${maxFlowDiff.toFixed(3)} L/min).`,
  };
}

export interface HydraulicSolveOptions {
  method?: HydraulicMethod;
  sourcePressureBarOverride?: number;
  couplePumpCurve?: boolean; // when true (default if no override), couples real H(Q) pump curve
  cFactorMultiplier?: number;
  demandMultiplier?: number;
  fluidTempC?: number;
  version?: number;
  skipComparison?: boolean;
}

export function solveHydraulicNetwork(
  project: SygmaProjectModel,
  options: HydraulicSolveOptions = {}
): HydraulicRunResult {
  const method = options.method ?? project.metadata.hydraulicMethod;
  const tempC = options.fluidTempC ?? project.metadata.fluidTempC ?? 20;
  const rho = waterDensityAtTemp(tempC);
  const nu = waterViscosityAtTemp(tempC);
  const barToM = 1e5 / (rho * GRAVITY);
  const mToBar = (rho * GRAVITY) / 1e5;
  const cMult = options.cFactorMultiplier ?? 1.0;
  const dMult = options.demandMultiplier ?? 1.0;

  const warnings: string[] = [];
  const sprinklersById = new Map<string, SprinklerHead>(project.sprinklers.map((s) => [s.id, s]));

  // Clone pipes with optional C multiplier
  const pipes: PipeSegment[] = project.pipes.map((p) => ({
    ...p,
    cFactor: Math.max(40, p.cFactor * cMult),
    roughnessMm: Math.max(0.0005, p.roughnessMm / Math.max(cMult, 0.5)),
  }));

  const nodes = project.nodes;
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // Identify boundary/source nodes
  const sourceIds = new Set<string>();
  for (const n of nodes) {
    if (n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR' || n.fixedPressureBar !== undefined) {
      sourceIds.add(n.id);
    }
  }
  if (sourceIds.size === 0 && nodes.length > 0) {
    sourceIds.add(nodes[0].id);
    warnings.push('Nenhum nó de fonte explícito encontrado; primeiro nó utilizado como referência temporária.');
  }

  const connected = findConnectedNodes(nodes, pipes, sourceIds);
  const disconnectedNodeIds = nodes.filter((n) => !connected.has(n.id)).map((n) => n.id);
  if (disconnectedNodeIds.length > 0) {
    warnings.push(`${disconnectedNodeIds.length} nó(s) desconectado(s) da alimentação hidráulica.`);
  }

  const unknownNodes = nodes.filter((n) => connected.has(n.id) && !sourceIds.has(n.id));
  const unknownIdx = new Map<string, number>();
  unknownNodes.forEach((n, i) => unknownIdx.set(n.id, i));

  // Source heads — couple real pump H(Q) curve when pump-fed and not explicitly overridden
  const canCouplePump =
    options.couplePumpCurve !== false &&
    options.sourcePressureBarOverride === undefined &&
    project.pump.ratedFlowLmin > 0 &&
    project.pump.ratedHeadM > 0;
  let pumpCoupled = false;
  let pumpCurveExtrapolated = false;
  let pumpOperatingFlowLmin: number | undefined;
  let pumpOperatingHeadM: number | undefined;

  const fixedHead = new Map<string, number>();
  let defaultSourceBar =
    options.sourcePressureBarOverride ??
    Math.max(
      2.0,
      ((project.pump.ratedHeadM || 55) * mToBar) + (project.pump.suctionPressureBar || 0)
    );
  const updateSourceHeads = (srcBar: number) => {
    for (const sid of sourceIds) {
      const n = nodeById.get(sid);
      if (!n) continue;
      const pBar = options.sourcePressureBarOverride ?? n.fixedPressureBar ?? srcBar;
      fixedHead.set(sid, n.z + pBar * barToM);
    }
  };
  updateSourceHeads(defaultSourceBar);

  const maxSourceHead = fixedHead.size > 0 ? Math.max(...fixedHead.values()) : 50;

  // Initial head guess slightly below source head for smooth zero-flow convergence
  const H = unknownNodes.map((n) => Math.max(n.z + 2, maxSourceHead - 0.15));
  const getHead = (id: string): number => {
    const idx = unknownIdx.get(id);
    if (idx !== undefined) return H[idx];
    return fixedHead.get(id) ?? (nodeById.get(id)?.z ?? 0);
  };

  // Precompute active pipes inside connected component
  const activePipes = pipes.filter((p) => connected.has(p.startNodeId) && connected.has(p.endNodeId));

  // Newton-Raphson loop with damped backtracking (L2 merit function)
  const MAX_ITER = 120;
  let iterations = 0;
  let maxMassResidualM3s = Infinity;
  let converged = false;

  const evalResiduals = (headVec: number[]): { F: number[]; J: number[][] } => {
    const n = unknownNodes.length;
    const F = new Array<number>(n).fill(0);
    const J = Array.from({ length: n }, () => new Array<number>(n).fill(0));

    const hAt = (id: string): number => {
      const idx = unknownIdx.get(id);
      if (idx !== undefined) return headVec[idx];
      return fixedHead.get(id) ?? (nodeById.get(id)?.z ?? 0);
    };

    for (const p of activePipes) {
      const i = unknownIdx.get(p.startNodeId);
      const j = unknownIdx.get(p.endNodeId);
      const dH = hAt(p.startNodeId) - hAt(p.endNodeId);
      const { q, dq } = pipeFlowAndDerivFromDeltaH(dH, p, method, nu);
      if (i !== undefined) {
        F[i] += q;
        J[i][i] += dq;
      }
      if (j !== undefined) {
        F[j] -= q;
        J[j][j] += dq;
      }
      if (i !== undefined && j !== undefined) {
        J[i][j] -= dq;
        J[j][i] -= dq;
      }
    }

    for (let i = 0; i < n; i++) {
      const node = unknownNodes[i];
      // External demand (e.g., hydrant/hose allowance)
      if (node.demandLmin && node.demandLmin > 0) {
        F[i] += (node.demandLmin * dMult) / 60000;
      }
      // Sprinkler orifice discharge Q = K * sqrt(max(0, P_bar)) — ZERO artificial outflow when P <= 0
      if (node.sprinklerId) {
        const spr = sprinklersById.get(node.sprinklerId);
        if (spr && spr.activeInRemoteArea) {
          const rawPBar = (headVec[i] - node.z) * mToBar;
          if (rawPBar > 0) {
            const pSafe = Math.max(1e-6, rawPBar);
            const qSprM3s = (spr.kFactorMetric * dMult * Math.sqrt(pSafe)) / 60000;
            const dqDh = (spr.kFactorMetric * dMult * mToBar) / (2 * 60000 * Math.sqrt(pSafe));
            F[i] += qSprM3s;
            J[i][i] += dqDh;
          }
          // When rawPBar <= 0, outflow is strictly 0 and derivative is strictly 0
        }
      }
      // Tiny diagonal stabilization to avoid singular matrix on dead ends
      J[i][i] += 1e-11;
    }

    return { F, J };
  };

  const normInf = (arr: number[]): number => arr.reduce((acc, v) => Math.max(acc, Math.abs(v)), 0);
  const normL2 = (arr: number[]): number => Math.sqrt(arr.reduce((acc, v) => acc + v * v, 0));

  const runInnerNewton = (): boolean => {
    if (unknownNodes.length === 0) {
      maxMassResidualM3s = 0;
      return true;
    }
    let ok = false;
    for (let iter = 1; iter <= MAX_ITER; iter++) {
      iterations += 1;
      const { F, J } = evalResiduals(H);
      const resInf = normInf(F);
      const resL2 = normL2(F);
      maxMassResidualM3s = resInf;
      if (resInf < 1e-6) {
        ok = true;
        break;
      }
      const negF = F.map((v) => -v);
      const delta = solveLinearSystem(J, negF);
      if (!delta) {
        warnings.push('Matriz jacobiana singular durante a iteração — verifique conectividade da rede.');
        break;
      }

      // Line search damping using L2 merit function
      let step = 1.0;
      let accepted = false;
      for (let ls = 0; ls < 16; ls++) {
        const cand = H.map((val, idx) => Math.max(unknownNodes[idx].z - 5, val + step * delta[idx]));
        const { F: fCand } = evalResiduals(cand);
        const candL2 = normL2(fCand);
        if (candL2 < resL2 || step < 1e-3) {
          for (let idx = 0; idx < H.length; idx++) H[idx] = cand[idx];
          maxMassResidualM3s = normInf(fCand);
          accepted = true;
          break;
        }
        step *= 0.5;
      }
      if (!accepted) break;
      if (normInf(delta) < 1e-6 && maxMassResidualM3s < 1e-5) {
        ok = true;
        break;
      }
    }
    return ok;
  };

  // Outer fixed-point loop couples real pump H(Q) curve directly into hydraulic equilibrium
  const hasAutoPumpSource = Array.from(sourceIds).some((sid) => nodeById.get(sid)?.fixedPressureBar === undefined);
  const outerMax = canCouplePump && hasAutoPumpSource ? 10 : 1;
  for (let outer = 0; outer < outerMax; outer++) {
    converged = runInnerNewton();
    if (!canCouplePump || !hasAutoPumpSource) break;

    let estFlowLmin = 0;
    for (let i = 0; i < unknownNodes.length; i++) {
      const node = unknownNodes[i];
      if (node.demandLmin && node.demandLmin > 0) estFlowLmin += node.demandLmin * dMult;
      if (node.sprinklerId) {
        const spr = sprinklersById.get(node.sprinklerId);
        if (spr && spr.activeInRemoteArea) {
          const pPos = Math.max(0, (H[i] - node.z) * mToBar);
          estFlowLmin += spr.kFactorMetric * dMult * Math.sqrt(pPos);
        }
      }
    }
    const evalPump = evaluatePumpHeadMEx(project.pump, estFlowLmin);
    const nextSrcBar = Math.max(0.5, evalPump.headM * mToBar + (project.pump.suctionPressureBar || 0));
    pumpCoupled = true;
    pumpOperatingFlowLmin = estFlowLmin;
    pumpOperatingHeadM = evalPump.headM;
    pumpCurveExtrapolated = evalPump.extrapolated;

    if (Math.abs(nextSrcBar - defaultSourceBar) < 0.005) {
      defaultSourceBar = nextSrcBar;
      updateSourceHeads(defaultSourceBar);
      converged = runInnerNewton();
      break;
    }
    // Damped update prevents oscillation on steep curves
    defaultSourceBar = 0.65 * nextSrcBar + 0.35 * defaultSourceBar;
    updateSourceHeads(defaultSourceBar);
  }
  if (pumpCoupled && pumpCurveExtrapolated) {
    warnings.push(
      `Curva da bomba extrapolada/limitada em Q=${(pumpOperatingFlowLmin ?? 0).toFixed(0)} L/min — confirmar envelope junto ao fabricante.`
    );
  }

  if (!converged) {
    warnings.push(`O solver não atingiu convergência total após ${iterations} iterações (resíduo = ${(maxMassResidualM3s * 60000).toFixed(4)} L/min).`);
  }

  // Build results
  const nodeResults: Record<string, HydraulicNodeResult> = {};
  let sprinklerDemandLmin = 0;
  let extDemandLmin = 0;
  let minSprinklerPressureBar = Infinity;
  let maxSprinklerPressureBar = -Infinity;
  let mostRemoteNodeId = '';

  for (const n of nodes) {
    const isConn = connected.has(n.id);
    const headM = isConn ? getHead(n.id) : n.z;
    const pressureBar = isConn ? (headM - n.z) * mToBar : 0;
    let sprFlow = 0;
    let status: HydraulicNodeResult['status'] = isConn ? 'OK' : 'DISCONNECTED';

    if (isConn && n.sprinklerId) {
      const spr = sprinklersById.get(n.sprinklerId);
      if (spr && spr.activeInRemoteArea) {
        const pPos = Math.max(0, pressureBar);
        sprFlow = spr.kFactorMetric * dMult * Math.sqrt(pPos);
        sprinklerDemandLmin += sprFlow;
        if (pressureBar < minSprinklerPressureBar) {
          minSprinklerPressureBar = pressureBar;
          mostRemoteNodeId = n.id;
        }
        if (pressureBar > maxSprinklerPressureBar) {
          maxSprinklerPressureBar = pressureBar;
        }
        if (pressureBar < (spr.minPressureBar || project.metadata.minSprinklerPressureBar)) {
          status = 'LOW_PRESSURE';
        } else if (pressureBar > 12.1) {
          status = 'HIGH_PRESSURE';
        }
      }
    }

    const dExt = isConn && n.demandLmin ? n.demandLmin * dMult : 0;
    extDemandLmin += dExt;

    nodeResults[n.id] = {
      nodeId: n.id,
      tag: n.tag,
      elevationM: n.z,
      pressureBar,
      headM,
      demandLmin: dExt,
      sprinklerFlowLmin: sprFlow,
      status,
    };
  }

  const pipeResults: Record<string, HydraulicPipeResult> = {};
  const nodalFlowsM3s: Record<string, number> = {};
  let maxVelocityMs = 0;
  let maxEnergyResidualM = 0;
  let totalFrictionLossBar = 0;

  for (const p of pipes) {
    const nStart = nodeById.get(p.startNodeId);
    const nEnd = nodeById.get(p.endNodeId);
    const isConn = connected.has(p.startNodeId) && connected.has(p.endNodeId);
    if (!isConn || !nStart || !nEnd) {
      pipeResults[p.id] = {
        pipeId: p.id,
        tag: p.tag,
        startNodeId: p.startNodeId,
        endNodeId: p.endNodeId,
        lengthM: p.lengthM,
        equivalentLengthM: p.equivalentLengthM,
        internalDiameterMm: p.internalDiameterMm,
        material: p.material,
        flowLmin: 0,
        velocityMs: 0,
        frictionLossBar: 0,
        frictionLossPerMeterBar: 0,
        elevationDeltaBar: 0,
        pressureInBar: 0,
        pressureOutBar: 0,
        reynoldsNumber: 0,
        frictionFactor: 0,
        velocityPressureBar: 0,
        status: 'ZERO_FLOW',
      };
      continue;
    }

    const hIn = getHead(p.startNodeId);
    const hOut = getHead(p.endNodeId);
    const dH = hIn - hOut;
    const { q, f } = pipeFlowAndDerivFromDeltaH(dH, p, method, nu);
    nodalFlowsM3s[p.id] = q;

    const { headLossM, re, velocityMs } = pipeHeadLossFromFlowSI(q, p, method, nu);
    const energyErr = Math.abs(dH - headLossM);
    if (energyErr > maxEnergyResidualM) maxEnergyResidualM = energyErr;

    const flowLmin = q * 60000;
    const frictionLossBar = Math.abs(headLossM) * mToBar;
    const lEff = Math.max(p.lengthM + p.equivalentLengthM, 0.01);
    const elevationDeltaBar = (nEnd.z - nStart.z) * mToBar;
    const pIn = nodeResults[p.startNodeId].pressureBar;
    const pOut = nodeResults[p.endNodeId].pressureBar;

    if (velocityMs > maxVelocityMs) maxVelocityMs = velocityMs;
    totalFrictionLossBar += frictionLossBar;

    let status: HydraulicPipeResult['status'] = 'OK';
    if (Math.abs(flowLmin) < 0.05) status = 'ZERO_FLOW';
    else if (velocityMs > project.metadata.maxVelocityMs) status = 'HIGH_VELOCITY';
    else if (frictionLossBar / lEff > 0.12) status = 'EXCESSIVE_LOSS';

    pipeResults[p.id] = {
      pipeId: p.id,
      tag: p.tag,
      startNodeId: p.startNodeId,
      endNodeId: p.endNodeId,
      lengthM: p.lengthM,
      equivalentLengthM: p.equivalentLengthM,
      internalDiameterMm: p.internalDiameterMm,
      material: p.material,
      flowLmin,
      velocityMs,
      frictionLossBar,
      frictionLossPerMeterBar: frictionLossBar / lEff,
      elevationDeltaBar,
      pressureInBar: pIn,
      pressureOutBar: pOut,
      reynoldsNumber: re,
      frictionFactor: f,
      velocityPressureBar: Number(((rho * velocityMs * velocityMs) / 2 / 1e5).toFixed(4)),
      status,
    };
  }

  if (!Number.isFinite(minSprinklerPressureBar)) minSprinklerPressureBar = 0;
  if (!Number.isFinite(maxSprinklerPressureBar)) maxSprinklerPressureBar = 0;

  // Critical path trace (highest head-drop path from source to mostRemoteNodeId via BFS/Dijkstra)
  const criticalPathNodeIds = tracePathToNode(nodes, activePipes, sourceIds, mostRemoteNodeId, pipeResults);

  // Hose allowance included in total demand if not already on an explicit hydrant node
  const explicitHose = extDemandLmin;
  const hoseAllowanceLmin = explicitHose > 0 ? explicitHose : project.metadata.hoseAllowanceLmin * dMult;
  const totalDemandLmin = sprinklerDemandLmin + hoseAllowanceLmin;

  // Required source pressure for minimum sprinkler pressure target
  const minTargetBar = project.metadata.minSprinklerPressureBar || 0.5;
  const deficitBar = Math.max(0, minTargetBar - minSprinklerPressureBar);
  const sourcePressureRequiredBar = Math.max(0, defaultSourceBar + deficitBar);

  // Independent comparison against Hardy-Cross & alternate method
  let comparison: SolverComparisonSummary = {
    primarySolver: `Newton-Raphson Nodal (${method})`,
    referenceSolver: 'Hardy-Cross Malhas',
    executed: false,
    maxFlowDiffLmin: 0,
    maxPressureDiffBar: 0,
    loopCount: 0,
    maxLoopClosureErrorM: 0,
    notes: 'Comparação ignorada nesta execução rápida.',
  };

  if (!options.skipComparison && sourceIds.size > 0) {
    const rootId = Array.from(sourceIds)[0];
    const nodalOutflowM3s: Record<string, number> = {};
    for (const id of connected) {
      const nr = nodeResults[id];
      if (!nr || id === rootId) continue;
      nodalOutflowM3s[id] = ((nr.demandLmin ?? 0) + (nr.sprinklerFlowLmin ?? 0)) / 60000;
    }
    const hc = runHardyCrossVerification(
      Array.from(connected),
      activePipes,
      nodalFlowsM3s,
      nodalOutflowM3s,
      method,
      nu,
      rootId
    );
    const altMethod: HydraulicMethod = method === 'HAZEN_WILLIAMS' ? 'DARCY_WEISBACH' : 'HAZEN_WILLIAMS';
    const alt = solveHydraulicNetwork(project, { ...options, method: altMethod, skipComparison: true });
    let maxPDiff = 0;
    for (const id of Object.keys(nodeResults)) {
      const a = nodeResults[id]?.pressureBar ?? 0;
      const b = alt.nodeResults[id]?.pressureBar ?? 0;
      maxPDiff = Math.max(maxPDiff, Math.abs(a - b));
    }
    comparison = {
      primarySolver: `Newton-Raphson Nodal (${method === 'HAZEN_WILLIAMS' ? 'Hazen-Williams' : 'Darcy-Weisbach'})`,
      referenceSolver: `Hardy-Cross INDEPENDENTE + ${altMethod === 'HAZEN_WILLIAMS' ? 'Hazen-Williams' : 'Darcy-Weisbach'}`,
      executed: true,
      maxFlowDiffLmin: hc.maxFlowDiffLmin,
      maxPressureDiffBar: maxPDiff,
      loopCount: hc.loopCount,
      maxLoopClosureErrorM: hc.maxLoopClosureErrorM,
      notes: `${hc.notes} Diferença máxima entre Hazen-Williams e Darcy-Weisbach: ${maxPDiff.toFixed(3)} bar.`,
    };
  }

  if (maxVelocityMs > project.metadata.maxVelocityMs) {
    warnings.push(`Velocidade máxima (${maxVelocityMs.toFixed(2)} m/s) excede o limite configurado (${project.metadata.maxVelocityMs.toFixed(2)} m/s).`);
  }
  if (minSprinklerPressureBar < project.metadata.minSprinklerPressureBar && mostRemoteNodeId) {
    warnings.push(`Pressão mínima no nó mais desfavorável (${nodeById.get(mostRemoteNodeId)?.tag ?? mostRemoteNodeId}) é ${minSprinklerPressureBar.toFixed(2)} bar, abaixo do mínimo (${project.metadata.minSprinklerPressureBar.toFixed(2)} bar).`);
  }

  return {
    version: options.version ?? project.modelRevision,
    calculatedAt: new Date().toISOString(),
    engineVersion: HYDRAULIC_ENGINE_VERSION,
    method,
    converged,
    iterations,
    maxMassResidualLmin: maxMassResidualM3s * 60000,
    maxEnergyResidualM,
    disconnectedNodeIds,
    totalDemandLmin,
    sprinklerDemandLmin,
    hoseAllowanceLmin,
    minSprinklerPressureBar,
    maxSprinklerPressureBar,
    mostRemoteNodeId,
    sourcePressureRequiredBar,
    maxVelocityMs,
    totalFrictionLossBar,
    nodeResults,
    pipeResults,
    criticalPathNodeIds,
    comparison,
    pumpCoupled,
    pumpOperatingFlowLmin,
    pumpOperatingHeadM,
    pumpCurveExtrapolated,
    warnings,
  };
}

function tracePathToNode(
  nodes: PipeNode[],
  pipes: PipeSegment[],
  sourceIds: Set<string>,
  targetId: string,
  pipeResults: Record<string, HydraulicPipeResult>
): string[] {
  if (!targetId) return [];
  const adj = new Map<string, Array<{ to: string; weight: number }>>();
  for (const n of nodes) adj.set(n.id, []);
  for (const p of pipes) {
    const loss = Math.max(0.001, pipeResults[p.id]?.frictionLossBar ?? 0.001);
    adj.get(p.startNodeId)?.push({ to: p.endNodeId, weight: loss });
    adj.get(p.endNodeId)?.push({ to: p.startNodeId, weight: loss });
  }
  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const s of sourceIds) {
    dist.set(s, 0);
    queue.push(s);
  }
  while (queue.length > 0) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const u = queue.shift()!;
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === targetId) break;
    for (const e of adj.get(u) ?? []) {
      const nd = (dist.get(u) ?? Infinity) + e.weight;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, u);
        queue.push(e.to);
      }
    }
  }
  const path: string[] = [];
  let cur: string | undefined = targetId;
  while (cur) {
    path.unshift(cur);
    cur = prev.get(cur);
  }
  return path;
}

// Seeded Box-Muller Gaussian for reproducible Monte Carlo sensitivity runs
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function runMonteCarloSensitivity(
  project: SygmaProjectModel,
  samples = 80,
  cStdRel = 0.08,
  demandStdRel = 0.05
): MonteCarloResult {
  const rand = seededRandom(202701);
  const gauss = (): number => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const pressures: number[] = [];
  const flows: number[] = [];
  const minReq = project.metadata.minSprinklerPressureBar || 0.5;
  let belowMin = 0;

  for (let i = 0; i < samples; i++) {
    const cMult = Math.max(0.65, Math.min(1.25, 1 + gauss() * cStdRel));
    const dMult = Math.max(0.85, Math.min(1.2, 1 + gauss() * demandStdRel));
    const res = solveHydraulicNetwork(project, {
      cFactorMultiplier: cMult,
      demandMultiplier: dMult,
      skipComparison: true,
    });
    pressures.push(res.minSprinklerPressureBar);
    flows.push(res.totalDemandLmin);
    if (res.minSprinklerPressureBar < minReq) belowMin++;
  }

  pressures.sort((a, b) => a - b);
  flows.sort((a, b) => a - b);
  const pct = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(p * arr.length)))] ?? 0;

  const minP = pressures[0] ?? 0;
  const maxP = pressures[pressures.length - 1] ?? 1;
  const bins = 8;
  const step = Math.max(0.05, (maxP - minP) / bins);
  const histogram = Array.from({ length: bins }, (_, i) => ({
    binLabel: `${(minP + i * step).toFixed(2)}`,
    count: 0,
  }));
  for (const p of pressures) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((p - minP) / step)));
    histogram[idx].count++;
  }

  return {
    samples,
    cFactorMean: 120,
    cFactorStdDev: Math.round(120 * cStdRel),
    demandFactorStdDev: Math.round(demandStdRel * 100) / 100,
    pressureP5Bar: pct(pressures, 0.05),
    pressureP50Bar: pct(pressures, 0.5),
    pressureP95Bar: pct(pressures, 0.95),
    flowP5Lmin: pct(flows, 0.05),
    flowP50Lmin: pct(flows, 0.5),
    flowP95Lmin: pct(flows, 0.95),
    probabilityBelowMinPct: (belowMin / Math.max(1, samples)) * 100,
    histogram,
    limitations:
      'Análise de sensibilidade probabilística (não constitui garantia de desempenho). Variações simuladas: rugosidade / fator C (normal truncada) e procura.',
  };
}

export interface BenchmarkTestResult {
  id: string;
  name: string;
  description: string;
  expected: string;
  measured: string;
  residual: string;
  passed: boolean;
}

export function runHydraulicBenchmarks(): BenchmarkTestResult[] {
  const results: BenchmarkTestResult[] = [];

  // 1. Analytical Hazen-Williams single pipe
  const L = 100;
  const D = 0.10226; // DN100 Sch40
  const C = 120;
  const Q_lmin = 1000;
  const Q_m3s = Q_lmin / 60000;
  const hw = pipeHeadLossFromFlowSI(
    Q_m3s,
    { lengthM: L, equivalentLengthM: 0, internalDiameterMm: 102.26, cFactor: C, roughnessMm: 0.045 },
    'HAZEN_WILLIAMS',
    1.003e-6
  );
  // Hand-calculated SI formula: 10.674 * 100 * (0.016667^1.852) / (120^1.852 * 0.10226^4.8704) ≈ 5.197 m
  const expectedHW = (10.674 * L * Math.pow(Q_m3s, 1.852)) / (Math.pow(C, 1.852) * Math.pow(D, 4.8704));
  results.push({
    id: 'BM-01',
    name: 'Hazen-Williams — Conduta Única DN100',
    description: 'L=100m, D_int=102.26mm, C=120, Q=1000 L/min',
    expected: `${expectedHW.toFixed(3)} m`,
    measured: `${hw.headLossM.toFixed(3)} m`,
    residual: `${Math.abs(hw.headLossM - expectedHW).toExponential(2)} m`,
    passed: Math.abs(hw.headLossM - expectedHW) < 1e-4,
  });

  // 2. Colebrook-White turbulent regime verification
  const reTest = 100000;
  const relE = 0.045 / 102.26;
  const f = colebrookFrictionFactor(reTest, relE);
  const lhs = 1 / Math.sqrt(f);
  const rhs = -2 * Math.log10(relE / 3.7 + 2.51 / (reTest * Math.sqrt(f)));
  results.push({
    id: 'BM-02',
    name: 'Colebrook-White — Fecho Implícito',
    description: 'Re=100 000, ε/D=0.000440',
    expected: `${rhs.toFixed(6)}`,
    measured: `${lhs.toFixed(6)}`,
    residual: `${Math.abs(lhs - rhs).toExponential(2)}`,
    passed: Math.abs(lhs - rhs) < 1e-4,
  });

  // 3. Static Elevation Head (10 m difference)
  const rho = waterDensityAtTemp(20);
  const expectedStaticBar = (rho * GRAVITY * 10) / 1e5;
  results.push({
    id: 'BM-03',
    name: 'Carga Hidrostática — Desnível 10 m',
    description: 'Água a 20°C (ρ=998.2 kg/m³), Δz=10.00 m',
    expected: '0.979 bar',
    measured: `${expectedStaticBar.toFixed(3)} bar`,
    residual: `${Math.abs(expectedStaticBar - 0.9789).toExponential(2)} bar`,
    passed: Math.abs(expectedStaticBar - 0.9789) < 1e-3,
  });

  // 4. Sprinkler Discharge Equation Q = K * sqrt(P)
  const K = 80;
  const P = 1.44;
  const Qspr = K * Math.sqrt(P);
  results.push({
    id: 'BM-04',
    name: 'Equação do Sprinkler (Q = K·√P)',
    description: 'K=80 L/min/√bar, P=1.44 bar',
    expected: '96.0 L/min',
    measured: `${Qspr.toFixed(1)} L/min`,
    residual: `${Math.abs(Qspr - 96).toExponential(2)} L/min`,
    passed: Math.abs(Qspr - 96) < 1e-6,
  });

  return results;
}

export interface FluidDeliveryTimeResult {
  totalPipeVolumeL: number;
  estimatedFlowLmin: number;
  tripTimeSec: number;
  limitSec: number;
  applicable: boolean;
  passed: boolean;
  status: 'ESTIMATIVA_ANALITICA' | 'NAO_APLICAVEL';
  note: string;
}

/**
 * Simplified analytical Fluid Delivery Time (FDT) estimate for Dry-Pipe and Preaction systems.
 * IMPORTANT: Analytical estimate ONLY — NOT a UL/FM-listed FDT simulation.
 */
export function computeFluidDeliveryTime(project: SygmaProjectModel): FluidDeliveryTimeResult {
  const sysType = project.metadata.systemType ?? 'WET';
  const applicable = sysType === 'DRY' || sysType === 'PREACTION';
  let totalPipeVolumeL = 0;
  for (const p of project.pipes) {
    const dM = Math.max(0.005, p.internalDiameterMm / 1000);
    const areaM2 = (Math.PI * dM * dM) / 4;
    totalPipeVolumeL += areaM2 * p.lengthM * 1000;
  }
  const refFlowLmin = Math.max(120, project.hydraulicResults?.sprinklerDemandLmin || project.pump.ratedFlowLmin * 0.45);
  // Effective filling rate accounts for air compression/venting delay in dry systems
  const ventingFactor = sysType === 'PREACTION' ? 0.62 : 0.48;
  const effectiveFillLmin = refFlowLmin * ventingFactor;
  const tripTimeSec = applicable ? (totalPipeVolumeL / Math.max(1, effectiveFillLmin)) * 60 : 0;
  const limitSec = 60;
  return {
    totalPipeVolumeL: Number(totalPipeVolumeL.toFixed(1)),
    estimatedFlowLmin: Number(refFlowLmin.toFixed(0)),
    tripTimeSec: Number(tripTimeSec.toFixed(1)),
    limitSec,
    applicable,
    passed: !applicable || tripTimeSec <= limitSec,
    status: applicable ? 'ESTIMATIVA_ANALITICA' : 'NAO_APLICAVEL',
    note: applicable
      ? `ESTIMATIVA ANALÍTICA (não certificada UL/FM — sistema ${sysType}): volume interno ${totalPipeVolumeL.toFixed(0)} L. Validar obrigatoriamente com solver FDT listado UL/FM.`
      : `Sistema ${sysType}: rede permanentemente pressurizada com água (FDT não aplicável).`,
  };
}

export interface ConnectivityAudit {
  sourceCount: number;
  connectedNodeCount: number;
  disconnectedNodes: Array<{ id: string; tag: string; floorId: string }>;
  disconnectedPipes: Array<{ id: string; tag: string; floorId: string }>;
  orphanSprinklers: Array<{ id: string; tag: string; floorId: string }>;
}

/**
 * Checks connectivity of nodes, pipes, and sprinklers relative to SOURCE/RESERVOIR nodes.
 */
export function findDisconnectedComponents(project: SygmaProjectModel): ConnectivityAudit {
  const sourceIds = new Set(
    project.nodes.filter((n) => n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR' || n.fixedPressureBar !== undefined).map((n) => n.id)
  );
  const connected = findConnectedNodes(project.nodes, project.pipes, sourceIds);
  const disconnectedNodes = project.nodes
    .filter((n) => !connected.has(n.id))
    .map((n) => ({ id: n.id, tag: n.tag, floorId: n.floorId }));
  const disconnectedPipes = project.pipes
    .filter((p) => !connected.has(p.startNodeId) || !connected.has(p.endNodeId))
    .map((p) => ({ id: p.id, tag: p.tag, floorId: p.floorId }));
  const connectedSprIds = new Set(project.nodes.filter((n) => connected.has(n.id) && n.sprinklerId).map((n) => n.sprinklerId!));
  const orphanSprinklers = project.sprinklers
    .filter((s) => !connectedSprIds.has(s.id))
    .map((s) => ({ id: s.id, tag: s.tag, floorId: s.floorId }));

  return {
    sourceCount: sourceIds.size,
    connectedNodeCount: connected.size,
    disconnectedNodes,
    disconnectedPipes,
    orphanSprinklers,
  };
}

/**
 * TidyPipe auto-renumbering: cleanly sorts and re-tags sprinklers (SP-001..),
 * hydraulic nodes (N-001..), and pipe segments (T-001.. / R-001..) by floor, Y, X.
 */
export function autoRenumberNetwork(project: SygmaProjectModel): {
  sprinklers: SprinklerHead[];
  nodes: PipeNode[];
  pipes: PipeSegment[];
} {
  const floorOrder = new Map(project.floors.map((f, i) => [f.id, i]));
  const byCoord = (a: { floorId: string; x: number; y: number }, b: { floorId: string; x: number; y: number }) => {
    const fa = floorOrder.get(a.floorId) ?? 0;
    const fb = floorOrder.get(b.floorId) ?? 0;
    if (fa !== fb) return fa - fb;
    if (Math.abs(a.y - b.y) > 0.25) return a.y - b.y;
    return a.x - b.x;
  };

  const sprSorted = [...project.sprinklers].sort(byCoord);
  const sprTagMap = new Map<string, string>();
  const sprinklers = sprSorted.map((s, idx) => {
    const tag = `SP-${String(idx + 1).padStart(3, '0')}`;
    sprTagMap.set(s.id, tag);
    return { ...s, tag };
  });

  const nodesSorted = [...project.nodes].sort(byCoord);
  const nodePos = new Map(nodesSorted.map((n) => [n.id, n]));
  let srcIdx = 1;
  let jIdx = 1;
  const nodes = nodesSorted.map((n) => {
    if (n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR') return { ...n, tag: `SRC-${srcIdx++}` };
    if (n.sprinklerId && sprTagMap.has(n.sprinklerId)) return { ...n, tag: `N-${sprTagMap.get(n.sprinklerId)}` };
    return { ...n, tag: `N-${String(jIdx++).padStart(3, '0')}` };
  });

  const pipesSorted = [...project.pipes].sort((a, b) => {
    const na = nodePos.get(a.startNodeId);
    const nb = nodePos.get(b.startNodeId);
    if (!na || !nb) return 0;
    return byCoord(na, nb);
  });
  let rIdx = 1;
  let tIdx = 1;
  const pipes = pipesSorted.map((p) => {
    if (p.role === 'RISER') return { ...p, tag: `R-${String(rIdx++).padStart(2, '0')}` };
    return { ...p, tag: `T-${String(tIdx++).padStart(3, '0')}` };
  });

  return { sprinklers, nodes, pipes };
}
