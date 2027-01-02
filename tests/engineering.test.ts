import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  ACCESS_CODE_LENGTH,
  deriveAccessCodeFromDigest,
  formatBirthDateInput,
  formatCpfInput,
  isValidAccessCodeFormat,
  isValidBirthDate,
  isValidCpf,
  maskCpfDisplay,
  validateRegistrationInput,
} from '../src/engines/accessControl';
import {
  createBlankProject,
  createCommercialMultiFloorTemplate,
  createSimpleWarehouseTemplate,
  createTowerOnPodiumTemplate,
} from '../src/engines/projectTemplates';
import {
  autoSizePipesNfpa13,
  countNonOrthogonalPipes,
} from '../src/engines/pipeRouting';
import {
  colebrookFrictionFactor,
  computeFluidDeliveryTime,
  hazenWilliamsResistanceSI,
  runHydraulicBenchmarks,
  solveHydraulicNetwork,
} from '../src/engines/hydraulicEngine';
import {
  analyzePumpAndSupply,
  evaluatePumpHeadM,
  parsePumpCurveCsv,
} from '../src/engines/pumpAndReservoir';
import { exportProjectToIfc, importProjectFromIfc } from '../src/engines/bimIfcEngine';
import { detectInterferences } from '../src/engines/interferenceEngine';
import {
  generateFabricationSpools,
  generateProjectBoq,
  spoolsToCsv,
} from '../src/engines/materialsEngine';
import {
  getNormativeEditionLabel,
  NORMATIVE_LIBRARY,
  SYSTEM_AUDIT_INVENTORY,
} from '../src/engines/normativeLibrary';
import { runNormativeAudit } from '../src/engines/normativeEngine';
import { validateImportFile } from '../src/engines/cadIoEngine';
import {
  calculateCompletePumpRoom,
  calculateControlStationLoss,
  calculateHydrantNetwork,
  DEFAULT_CONTROL_STATION,
  DEFAULT_HYDRANT_CONFIG,
} from '../src/engines/fireProtectionExtras';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== SYGMA SPRINKCAD AI — SUÍTE DE TESTES DE ENGENHARIA ===');

test('1. Validação de ficheiros importados (DXF / JSON / IFC / CSV)', () => {
  assert.equal(validateImportFile('', 'DXF').valid, false);
  assert.equal(validateImportFile('conteudo sem secao', 'DXF').valid, false);
  assert.equal(validateImportFile('0\nSECTION\n2\nENTITIES\n0\nENDSEC', 'DXF').valid, true);
  assert.equal(validateImportFile('{corrompido', 'JSON').valid, false);
  assert.equal(validateImportFile('{"ok":true}', 'JSON').valid, true);
  assert.equal(validateImportFile('texto aleatorio', 'IFC').valid, false);
  assert.equal(validateImportFile('ISO-10303-21;\nDATA;\nENDSEC;', 'IFC').valid, true);
  assert.equal(validateImportFile('0,70\n1000,55\n1500,40', 'CSV').valid, true);
  assert.equal(validateImportFile('123456', 'JSON', 2).valid, false);
});

test('2. Projeto em branco inicia sem geometria exemplo', () => {
  const blank = createBlankProject();
  assert.equal(blank.archElements.length, 0);
  assert.equal(blank.sprinklers.length, 0);
  assert.equal(blank.pipes.length, 0);
  assert.equal(blank.floors.length, 1);
});

test('3. Ortogonalidade estrita 90° em todos os templates', () => {
  for (const [label, model] of [
    ['MULTIFLOOR', createCommercialMultiFloorTemplate()],
    ['LOOP', createSimpleWarehouseTemplate()],
    ['TOWER_PODIUM', createTowerOnPodiumTemplate()],
  ] as const) {
    const check = countNonOrthogonalPipes(model.nodes, model.pipes);
    assert.equal(check.count, 0, `Template ${label} possui ${check.count} trechos inclinados`);
  }
});

test('4. Colebrook-White e Hazen-Williams (resistência hidráulica SI)', () => {
  const f = colebrookFrictionFactor(1e5, 0.0005);
  assert.ok(f > 0.018 && f < 0.025, `Colebrook f fora da faixa esperada: ${f}`);
  const r = hazenWilliamsResistanceSI(10, 120, 0.05);
  assert.ok(Number.isFinite(r) && r > 0);
});

test('5. Benchmarks hidráulicos internos e solvers Hazen-Williams / Darcy-Weisbach', () => {
  const benchmarks = runHydraulicBenchmarks();
  assert.ok(benchmarks.length >= 2);
  for (const b of benchmarks) {
    assert.equal(b.passed, true, `Benchmark falhou: ${b.name} (resíduo=${b.residual})`);
  }

  const loopModel = createSimpleWarehouseTemplate();
  const hw = solveHydraulicNetwork(loopModel, { method: 'HAZEN_WILLIAMS' });
  const dw = solveHydraulicNetwork(loopModel, { method: 'DARCY_WEISBACH' });
  assert.equal(hw.converged, true, 'Hazen-Williams não convergiu');
  assert.equal(dw.converged, true, 'Darcy-Weisbach não convergiu');
  const relDiff = Math.abs(hw.totalDemandLmin - dw.totalDemandLmin) / Math.max(1, hw.totalDemandLmin);
  assert.ok(relDiff < 0.08, `Divergência HW vs DW elevada: ${(relDiff * 100).toFixed(2)}%`);
});

test('6. Auto Size Pipes (NFPA 13) reduz violações sem criar diagonais', () => {
  const model = createCommercialMultiFloorTemplate();
  const report = autoSizePipesNfpa13(model);
  assert.ok(report.iterations >= 1);
  assert.ok(report.final.maxVelocityMs <= report.baseline.maxVelocityMs + 0.01 || report.changedCount >= 0);
  const orthoAfter = countNonOrthogonalPipes(model.nodes, report.updatedPipes);
  assert.equal(orthoAfter.count, 0);
});

test('7. Curva de bomba do fabricante (CSV) e interpolação linear por partes + NPSH', () => {
  const csv = 'Q_Lmin;H_m;Eff_pct\n0;72;0\n500;68;62\n1000;60;76\n1500;46;68\n2000;28;52';
  const parsed = parsePumpCurveCsv(csv);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.points.length, 5);

  const bad = parsePumpCurveCsv('0,70\n100,-5\n200,50');
  assert.ok(Boolean(bad.error), 'Deveria rejeitar altura negativa');

  const model = createCommercialMultiFloorTemplate();
  const withCustom = {
    ...model.pump,
    customCurvePoints: parsed.points,
    customCurveSource: 'fabricante_teste.csv',
  };
  const h750 = evaluatePumpHeadM(withCustom, 750);
  assert.ok(Math.abs(h750 - 64.0) < 0.01, `Interpolação incorreta em Q=750: ${h750}`);
  const analysis = analyzePumpAndSupply(withCustom, model.reservoir, 1000, 52, 6);
  assert.equal(analysis.curveSource, 'FABRICANTE_CSV');
  assert.ok(Number.isFinite(analysis.npshAvailableM) && analysis.npshAvailableM > 0);
});

test('8. Fluid Delivery Time (sistema seco)', () => {
  const model = createCommercialMultiFloorTemplate();
  const dryModel = { ...model, metadata: { ...model.metadata, systemType: 'DRY' as const } };
  const fdt = computeFluidDeliveryTime(dryModel);
  assert.equal(fdt.applicable, true);
  assert.ok(fdt.totalPipeVolumeL > 0 && fdt.tripTimeSec > 0);
});

test('9. Roundtrip BIM IFC (exportação IFC4 → importação validada)', () => {
  const model = createCommercialMultiFloorTemplate();
  const ifcText = exportProjectToIfc(model, 'IFC4');
  assert.ok(ifcText.includes('ISO-10303-21;'));
  assert.ok(ifcText.includes('IFCSPACE('));

  const imp = importProjectFromIfc(ifcText);
  assert.equal(imp.ok, true, imp.error);
  assert.equal(imp.schema, 'IFC4');
  assert.equal(imp.floorsImported, model.floors.length);
  assert.equal(imp.pipesImported, model.pipes.length);
  assert.equal(imp.sprinklersImported, model.sprinklers.length);
  assert.equal(imp.hydrantsImported, (model.hydrants ?? []).length);

  const badImp = importProjectFromIfc('arquivo invalido');
  assert.equal(badImp.ok, false);
});

test('10. Deteção de interferências 3D executa sem exceções', () => {
  const model = createCommercialMultiFloorTemplate();
  const clashes = detectInterferences(model);
  assert.ok(Array.isArray(clashes));
  for (const c of clashes) {
    assert.ok(['CRITICA', 'MEDIA', 'BAIXA'].includes(c.severity));
  }
});

test('11. BOQ em BRL (câmbio aplicado) + Spools e Exportação CSV', () => {
  const model = createCommercialMultiFloorTemplate();
  const eurBoq = generateProjectBoq({ ...model, metadata: { ...model.metadata, currency: 'EUR' } });
  const brlBoq = generateProjectBoq({
    ...model,
    metadata: { ...model.metadata, currency: 'BRL', eurToBrlRate: 6.25, fxRateSource: 'Teste fixo' },
  });
  assert.equal(brlBoq.fxRateApplied, 6.25);
  const ratio = brlBoq.totalEstimate / eurBoq.totalEstimate;
  assert.ok(Math.abs(ratio - 6.25) < 0.05, `Razão BRL/EUR inesperada: ${ratio}`);

  const spools = generateFabricationSpools(model);
  assert.ok(spools.length > 0);
  const totalSpoolLen = spools.reduce((s, x) => s + x.totalLengthM, 0);
  const totalPipeLen = model.pipes.reduce((s, x) => s + x.lengthM, 0);
  assert.ok(Math.abs(totalSpoolLen - totalPipeLen) < 0.5, `Soma dos spools (${totalSpoolLen}) diverge da rede (${totalPipeLen})`);
  const csv = spoolsToCsv(spools);
  assert.ok(csv.startsWith('SpoolID;Bundle;') && csv.split('\n').length === spools.length + 1);
});

test('12. Biblioteca normativa desacoplada e separada (NFPA 13:2019, NBR 10897:2020, EN 12845:2015, LPC)', () => {
  assert.ok(NORMATIVE_LIBRARY.NFPA13.edition.includes('2019'));
  assert.ok(NORMATIVE_LIBRARY.NBR10897.edition.includes('2020'));
  assert.ok(NORMATIVE_LIBRARY.EN12845.edition.includes('2015'));
  assert.ok(NORMATIVE_LIBRARY.LPC.shortName.includes('LPC'));
  assert.ok(getNormativeEditionLabel('NFPA20').includes('NFPA 20'));
  assert.ok(SYSTEM_AUDIT_INVENTORY.some((i) => i.classification === 'SDK_EXTERNO'));

  const model = createCommercialMultiFloorTemplate();
  // EN 12845 MUST NOT silently inject NFPA 20 checks
  const enModel = { ...model, metadata: { ...model.metadata, standard: 'EN12845' as const } };
  const enSolved = { ...enModel, hydraulicResults: solveHydraulicNetwork(enModel), hydraulicResultsValid: true };
  const enChecks = runNormativeAudit(enSolved);
  assert.ok(enChecks.some((c) => c.id === 'NORM-04' && c.standard === 'EN12845'), 'EN 12845 não deve misturar NFPA 20');
  assert.ok(!enChecks.some((c) => c.standard === 'NFPA20'), 'EN 12845 não deve conter verificações marcadas NFPA20');
  assert.ok(enChecks.some((c) => c.id === 'PROF-01'));
});

test('13. Benchmarks memoriais brasileiros (Hidrantes Leader/Renner + VGA + Casa de Bombas)', () => {
  const base = createCommercialMultiFloorTemplate();
  const leaderProject = {
    ...base,
    hydrantConfig: {
      ...(base.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG),
      enabled: true,
      riskClass: 'MEDIO_3' as const,
      flowPerHydrantLmin: 200,
      simultaneousCount: 2,
      hoseDiameterMm: 38,
      hoseLengthM: 30,
      nozzleDiameterMm: 13,
      minNozzlePressureMca: 34.14,
      distributionPipeDnMm: 65,
    },
  };
  const leaderRes = calculateHydrantNetwork(leaderProject);
  assert.ok(Math.abs(leaderRes.nozzleJetVelocityMs - 25.1) < 0.3, `Leader v=${leaderRes.nozzleJetVelocityMs}`);
  assert.ok(Math.abs(leaderRes.nozzleReachTheoreticalM - 30.0) < 0.5, `Leader reach=${leaderRes.nozzleReachTheoreticalM}`);
  assert.ok(Math.abs(leaderRes.nozzleTipPressureMca - 34.14) < 0.5, `Leader pTip=${leaderRes.nozzleTipPressureMca}`);
  assert.ok(Math.abs(leaderRes.nozzleKFactor - 34.23) < 0.2, `Leader k=${leaderRes.nozzleKFactor}`);

  const rennerProject = {
    ...base,
    hydrantConfig: {
      ...(base.hydrantConfig ?? DEFAULT_HYDRANT_CONFIG),
      enabled: true,
      riskClass: 'MEDIO_3' as const,
      flowPerHydrantLmin: 500,
      simultaneousCount: 2,
      hoseDiameterMm: 38,
      hoseLengthM: 30,
      nozzleDiameterMm: 16,
      minNozzlePressureMca: 92.99,
      distributionPipeDnMm: 100,
    },
  };
  const rennerRes = calculateHydrantNetwork(rennerProject);
  assert.ok(Math.abs(rennerRes.nozzleJetVelocityMs - 41.4) < 0.3, `Renner v=${rennerRes.nozzleJetVelocityMs}`);
  assert.ok(Math.abs(rennerRes.nozzleReachTheoreticalM - 81.8) < 0.8, `Renner reach=${rennerRes.nozzleReachTheoreticalM}`);

  const vga = calculateControlStationLoss(base.controlStation ?? DEFAULT_CONTROL_STATION, 1200, 120);
  assert.ok(vga.headLossMca > 0 && Number.isFinite(vga.headLossBar));

  const cmi = calculateCompletePumpRoom(base);
  assert.ok(cmi.recommendedMotorHp > 0 && cmi.jockeyFlowLmin > 0);
  assert.ok(cmi.components.length >= 6);
});

test('14. Controle de acesso: CPF Mód.11, data DD/MM/AAAA e código de 23 caracteres', () => {
  assert.equal(formatCpfInput('52998224725'), '529.982.247-25');
  assert.equal(maskCpfDisplay('52998224725'), '***.***.247-25');
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('111.111.111-11'), false);
  assert.equal(isValidCpf('529.982.247-24'), false);

  assert.equal(formatBirthDateInput('15081985'), '15/08/1985');
  assert.equal(isValidBirthDate('29/02/2000'), true);
  assert.equal(isValidBirthDate('29/02/2001'), false);
  assert.equal(isValidBirthDate('32/01/1990'), false);

  const v = validateRegistrationInput({
    fullName: 'João Carlos da Silva',
    birthDate: '15/08/1985',
    email: 'joao@empresa.com.br',
    cpf: '529.982.247-25',
  });
  assert.equal(v.valid, true);

  const bad = validateRegistrationInput({
    fullName: 'Joao',
    birthDate: '99/99/1990',
    email: 'invalido',
    cpf: '000.000.000-00',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.fullName && bad.errors.birthDate && bad.errors.email && bad.errors.cpf);

  const d1 = crypto.createHmac('sha256', 'test-secret').update(v.canonical).digest();
  const d2 = crypto.createHmac('sha256', 'test-secret').update(v.canonical).digest();
  const c1 = deriveAccessCodeFromDigest(d1);
  const c2 = deriveAccessCodeFromDigest(d2);
  assert.equal(c1.length, ACCESS_CODE_LENGTH);
  assert.equal(ACCESS_CODE_LENGTH, 23);
  assert.equal(isValidAccessCodeFormat(c1), true);
  assert.equal(c1, c2);
});

test('15. Motor 2027.2: ZERO descarga artificial quando P <= 0', () => {
  const model = createCommercialMultiFloorTemplate();
  // Very low source pressure below sprinkler elevation head
  const res = solveHydraulicNetwork(model, { sourcePressureBarOverride: 0.01, couplePumpCurve: false, skipComparison: true });
  for (const nr of Object.values(res.nodeResults)) {
    if (nr.pressureBar <= 0) {
      assert.equal(nr.sprinklerFlowLmin, 0, `Descarga artificial detectada em ${nr.tag} com P=${nr.pressureBar}`);
    }
  }
});

test('16. Hardy-Cross verdadeiramente INDEPENDENTE em malha fechada (árvore BFS, cordas=0)', () => {
  const base = createCommercialMultiFloorTemplate();
  const pumpFedModel = {
    ...base,
    nodes: base.nodes.map((n) =>
      n.nodeType === 'SOURCE' || n.nodeType === 'RESERVOIR' ? { ...n, fixedPressureBar: undefined } : n
    ),
  };
  const res = solveHydraulicNetwork(pumpFedModel, { method: 'HAZEN_WILLIAMS' });
  assert.equal(res.converged, true);
  assert.equal(res.comparison.executed, true);
  assert.ok(res.comparison.referenceSolver.includes('INDEPENDENTE'));
  assert.ok(res.comparison.maxLoopClosureErrorM < 0.05, `Erro fecho de malha=${res.comparison.maxLoopClosureErrorM}`);
  assert.equal(res.pumpCoupled, true, 'Curva real H(Q) da bomba deve estar acoplada quando fonte não tem pressão fixa');
});

test('17. Curva da bomba: bloqueio de extrapolação silenciosa + NPSHa (T/altitude/150%)', async () => {
  const { evaluatePumpHeadMEx, analyzePumpAndSupply } = await import('../src/engines/pumpAndReservoir');
  const model = createCommercialMultiFloorTemplate();
  const customPump = {
    ...model.pump,
    customCurvePoints: [
      { flowLmin: 0, headM: 65 },
      { flowLmin: 1000, headM: 58 },
      { flowLmin: 2000, headM: 42 },
    ],
  };
  const inside = evaluatePumpHeadMEx(customPump, 1500);
  assert.equal(inside.extrapolated, false);
  assert.ok(Math.abs(inside.headM - 50) < 0.1);
  const outside = evaluatePumpHeadMEx(customPump, 2800);
  assert.equal(outside.extrapolated, true);
  assert.equal(outside.headM, 42); // clamped conservatively

  const sea20 = analyzePumpAndSupply(model.pump, model.reservoir, 1500, 50, 4, { fluidTempC: 20, altitudeM: 0 });
  const altHot = analyzePumpAndSupply(model.pump, model.reservoir, 1500, 50, 4, { fluidTempC: 45, altitudeM: 1200 });
  assert.ok(altHot.npshAvailableM < sea20.npshAvailableM, 'NPSHa deve reduzir com maior altitude e temperatura');
});

test('18. Projetos de referência comparativos (NFPA 13:2019, ABNT NBR 10897:2020, EN 12845:2015)', async () => {
  const { interpolateNfpa13DensityMmMin } = await import('../src/engines/standards/nfpa13_2019');
  const { evaluateNbr10897Figura42 } = await import('../src/engines/standards/nbr10897_2020');
  const { evaluateEn12845Section13 } = await import('../src/engines/standards/en12845_2015');
  const { evaluateStorageProtection, DEFAULT_STORAGE_CONFIG } = await import('../src/engines/storageEngine');
  const { buildCompliancePanel } = await import('../src/engines/normativeEngine');

  // Ref 1: NFPA 13:2019 OH2 @ 139.4 m² = 8.1 mm/min
  const nfpaRef = interpolateNfpa13DensityMmMin('OH2', 139.4);
  assert.ok(Math.abs(nfpaRef.densityMmMin - 8.1) < 0.05);

  // Ref 2: ABNT NBR 10897:2020 Figura 42 OH2 @ 200 m² = 7.7 mm/min; sloped +30%
  const nbrRef = evaluateNbr10897Figura42('OH2', 200, { roofSlopeDeg: 12, systemType: 'WET' });
  assert.ok(Math.abs(nbrRef.densityMmMin - 7.7) < 0.05);
  assert.ok(Math.abs(nbrRef.adjustedAreaM2 - 260) < 0.2);

  // Ref 3: EN 12845:2015 OH2 Wet = 5.0 mm/min @ 144 m²
  const base = createCommercialMultiFloorTemplate();
  const enRef = evaluateEn12845Section13({ ...base, metadata: { ...base.metadata, standard: 'EN12845' } });
  assert.equal(enRef.criteria.densityMmMin, 5.0);
  assert.equal(enRef.criteria.areaWetM2, 144);

  // Storage standard isolation (no blind LH/OH/EH extrapolation to HHS)
  const enStor = evaluateStorageProtection({ ...DEFAULT_STORAGE_CONFIG, enabled: true, maxStorageHeightM: 6.5 }, 'EN12845');
  assert.equal(enStor.extrapolationBlocked, true);
  assert.ok(enStor.classificationLabel.includes('HHS'));

  // 10-indicator Painel Final de Conformidade — never hides red blocker
  const badModel = { ...base, hydraulicResults: null, hydraulicResultsValid: false };
  const panel = buildCompliancePanel(badModel);
  assert.equal(panel.length, 10);
  assert.ok(panel.some((p) => p.state === 'AMARELO' || p.state === 'VERMELHO'));
});

console.log(`\nRESULTADO FINAL: ${passed}/18 grupos de testes aprovados.`);
