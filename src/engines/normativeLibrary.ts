import type { HazardClass, NormativeStandardId } from '../types/projectModel';

export interface NormativeStandardEntry {
  id: NormativeStandardId;
  shortName: string;
  fullTitle: string;
  edition: string;
  year: number;
  jurisdiction: string;
  scope: string;
  verificationMode: 'REFERENCIA_INDICATIVA' | 'CRITERIO_PROJETISTA';
  notes: string;
  defaultLimits: {
    minSprinklerPressureBar: number;
    maxSprinklerPressureBar: number;
    maxVelocityMainMs: number;
    maxVelocityBranchMs: number;
    maxFrictionMainBarPerM: number;
    maxFrictionBranchBarPerM: number;
    npshMinMarginM: number;
    drySystemFdtLimitSec: number;
    slopeAreaIncreaseThresholdDeg: number;
    slopeAreaIncreaseFactor: number;
  };
  hazardReferences: Partial<Record<HazardClass, { clause: string; densityMmMin: number; areaM2: number; durationMin: number }>>;
}

/**
 * Structured, traceable normative library decoupled from the hydraulic solver.
 * Criteria can be audited, updated, or extended without modifying numerical engines.
 */
export const NORMATIVE_LIBRARY: Record<NormativeStandardId, NormativeStandardEntry> = {
  NFPA13: {
    id: 'NFPA13',
    shortName: 'NFPA 13',
    fullTitle: 'Standard for the Installation of Sprinkler Systems',
    edition: '2019 Edition',
    year: 2019,
    jurisdiction: 'EUA / Internacional',
    scope: 'Projeto, dimensionamento, espaçamento e critérios hidráulicos de sistemas de sprinklers (módulo isolado nfpa13_2019.ts).',
    verificationMode: 'REFERENCIA_INDICATIVA',
    notes: 'Edição 2019 conforme auditoria técnica. Requer verificação de anexos locais e aprovação pela AHJ. Valores de velocidade são boas práticas de projeto.',
    defaultLimits: {
      minSprinklerPressureBar: 0.48, // ~7 psi
      maxSprinklerPressureBar: 12.1, // ~175 psi
      maxVelocityMainMs: 6.0,
      maxVelocityBranchMs: 9.0,
      maxFrictionMainBarPerM: 0.045,
      maxFrictionBranchBarPerM: 0.09,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46, // 2:12
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {
      LH: { clause: '§19.3.3.1.1 (Density/Area 2019)', densityMmMin: 4.1, areaM2: 139.4, durationMin: 30 },
      OH1: { clause: '§19.3.3.1.1 (Density/Area 2019)', densityMmMin: 6.1, areaM2: 139.4, durationMin: 60 },
      OH2: { clause: '§19.3.3.1.1 (Density/Area 2019)', densityMmMin: 8.1, areaM2: 139.4, durationMin: 60 },
      EH1: { clause: '§19.3.3.1.1 (Density/Area 2019)', densityMmMin: 12.2, areaM2: 232.3, durationMin: 90 },
      EH2: { clause: '§19.3.3.1.1 (Density/Area 2019)', densityMmMin: 16.3, areaM2: 232.3, durationMin: 120 },
    },
  },
  NFPA20: {
    id: 'NFPA20',
    shortName: 'NFPA 20',
    fullTitle: 'Standard for the Installation of Stationary Pumps for Fire Protection',
    edition: '2022 Edition',
    year: 2022,
    jurisdiction: 'EUA / Internacional',
    scope: 'Seleção, curvas H×Q (shutoff ≤140%, sobrecarga ≥65%), NPSH, acionadores e casa de bombas.',
    verificationMode: 'REFERENCIA_INDICATIVA',
    notes: 'Aplicável apenas quando o projeto adota NFPA 20 para bombas (não é injetado automaticamente em EN 12845 ou NBR 10897).',
    defaultLimits: {
      minSprinklerPressureBar: 0.48,
      maxSprinklerPressureBar: 12.1,
      maxVelocityMainMs: 4.6, // sucção típica
      maxVelocityBranchMs: 6.0,
      maxFrictionMainBarPerM: 0.04,
      maxFrictionBranchBarPerM: 0.08,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46,
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {},
  },
  NBR10897: {
    id: 'NBR10897',
    shortName: 'ABNT NBR 10897',
    fullTitle: 'Sistemas de proteção contra incêndio por chuveiros automáticos — Requisitos',
    edition: '2020 (3ª edição)',
    year: 2020,
    jurisdiction: 'Brasil',
    scope: 'Projeto, curvas Figura 42, restrições §8.5.4, cálculo hidráulico §9.4 e aceitação no Brasil (módulo nbr10897_2020.ts).',
    verificationMode: 'REFERENCIA_INDICATIVA',
    notes: 'Deve ser verificada em conjunto com instruções técnicas estaduais (ex.: COSCIP-RJ, IT-23 SP) e ART assinada.',
    defaultLimits: {
      minSprinklerPressureBar: 0.5,
      maxSprinklerPressureBar: 12.0,
      maxVelocityMainMs: 5.0,
      maxVelocityBranchMs: 8.0,
      maxFrictionMainBarPerM: 0.045,
      maxFrictionBranchBarPerM: 0.09,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46,
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {
      LH: { clause: 'Figura 42 / §9.4 (Risco Leve)', densityMmMin: 4.1, areaM2: 139, durationMin: 30 },
      OH1: { clause: 'Figura 42 / §9.4 (Ordinário I)', densityMmMin: 6.1, areaM2: 139, durationMin: 60 },
      OH2: { clause: 'Figura 42 / §9.4 (Ordinário II)', densityMmMin: 8.1, areaM2: 139, durationMin: 60 },
      EH1: { clause: 'Figura 42 / §9.4 (Extraordinário I)', densityMmMin: 12.2, areaM2: 232, durationMin: 90 },
      EH2: { clause: 'Figura 42 / §9.4 (Extraordinário II)', densityMmMin: 16.3, areaM2: 232, durationMin: 120 },
    },
  },
  EN12845: {
    id: 'EN12845',
    shortName: 'EN 12845',
    fullTitle: 'Fixed firefighting systems — Automatic sprinkler systems — Design, installation and maintenance',
    edition: 'EN 12845:2015',
    year: 2015,
    jurisdiction: 'União Europeia',
    scope: 'Classificação LH/OH/HHP/HHS, categorias de armazenagem e cálculo hidráulico Seção 13 (módulo en12845_2015.ts).',
    verificationMode: 'REFERENCIA_INDICATIVA',
    notes: 'Edição base EN 12845:2015. Anexos nacionais europeus (ex.: Portugal SCIE/RT-SCIE) podem impor requisitos adicionais.',
    defaultLimits: {
      minSprinklerPressureBar: 0.35, // OH; LH = 0.70 bar (verificado por classe no módulo en12845_2015.ts)
      maxSprinklerPressureBar: 12.0,
      maxVelocityMainMs: 6.0,
      maxVelocityBranchMs: 10.0,
      maxFrictionMainBarPerM: 0.045,
      maxFrictionBranchBarPerM: 0.09,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46,
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {
      LH: { clause: 'Tabela 3 (LH)', densityMmMin: 2.25, areaM2: 84, durationMin: 30 },
      OH1: { clause: 'Tabela 3 (OH1)', densityMmMin: 5.0, areaM2: 72, durationMin: 60 },
      OH2: { clause: 'Tabela 3 (OH2)', densityMmMin: 5.0, areaM2: 144, durationMin: 60 },
      OH3: { clause: 'Tabela 3 (OH3)', densityMmMin: 5.0, areaM2: 216, durationMin: 60 },
    },
  },
  LPC: {
    id: 'LPC',
    shortName: 'LPC Rules',
    fullTitle: 'LPC Rules for Automatic Sprinkler Installations (Historical Technical Bulletins Separated)',
    edition: 'LPC Rules (TB isolados)',
    year: 2015,
    jurisdiction: 'Reino Unido / RISCAuthority',
    scope: 'Regras LPC com boletins técnicos históricos (TB 203, TB 209, TB 215, TB 221) estritamente separados (módulo lpcRules.ts).',
    verificationMode: 'REFERENCIA_INDICATIVA',
    notes: 'Boletins históricos TB não são misturados automaticamente às normas base. Requer validação da seguradora/AHJ.',
    defaultLimits: {
      minSprinklerPressureBar: 0.5,
      maxSprinklerPressureBar: 12.0,
      maxVelocityMainMs: 6.0,
      maxVelocityBranchMs: 10.0,
      maxFrictionMainBarPerM: 0.045,
      maxFrictionBranchBarPerM: 0.09,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46,
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {},
  },
  UNI10779: {
    id: 'UNI10779',
    shortName: 'UNI 10779',
    fullTitle: 'Impianti di estinzione incendi — Reti di idranti — Progettazione, installazione ed esercizio',
    edition: 'UNI 10779:2021',
    year: 2021,
    jurisdiction: 'Itália',
    scope: 'Redes de hidrantes (livelli 1, 2 e 3), proteção interna/externa e autonomia.',
    verificationMode: 'REFERENCIA_INDICATIVA',
    notes: 'Aplicável como referência indicativa para redes de hidrantes; confirmar edição vigente com projetista local.',
    defaultLimits: {
      minSprinklerPressureBar: 0.5,
      maxSprinklerPressureBar: 12.0,
      maxVelocityMainMs: 6.0,
      maxVelocityBranchMs: 8.0,
      maxFrictionMainBarPerM: 0.045,
      maxFrictionBranchBarPerM: 0.09,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46,
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {},
  },
  CUSTOM: {
    id: 'CUSTOM',
    shortName: 'Critério Personalizado',
    fullTitle: 'Critérios Técnicos Definidos pelo Engenheiro Projetista',
    edition: 'Configuração do Projeto',
    year: 2026,
    jurisdiction: 'Definida pelo Projetista',
    scope: 'Parâmetros manuais configurados na ficha do projeto.',
    verificationMode: 'CRITERIO_PROJETISTA',
    notes: 'Todos os limites derivam exclusivamente das entradas definidas pelo responsável técnico.',
    defaultLimits: {
      minSprinklerPressureBar: 0.5,
      maxSprinklerPressureBar: 12.0,
      maxVelocityMainMs: 6.0,
      maxVelocityBranchMs: 9.0,
      maxFrictionMainBarPerM: 0.045,
      maxFrictionBranchBarPerM: 0.09,
      npshMinMarginM: 0.5,
      drySystemFdtLimitSec: 60,
      slopeAreaIncreaseThresholdDeg: 9.46,
      slopeAreaIncreaseFactor: 1.3,
    },
    hazardReferences: {},
  },
};

export const BRAZILIAN_HYDRANT_STANDARD_META = {
  id: 'NBR13714',
  fullTitle: 'ABNT NBR 13714 — Sistemas de hidrantes e de mangotinhos para combate a incêndio',
  edition: '2000 (referência base + ITs estaduais / COSCIP-RJ)',
  jurisdiction: 'Brasil',
  note: 'Para aprovação junto ao Corpo de Bombeiros, confirmar sempre a Instrução Técnica / COSCIP estadual vigente.',
} as const;

export function getNormativeEditionLabel(std: NormativeStandardId): string {
  const entry = NORMATIVE_LIBRARY[std];
  return `${entry.shortName} (${entry.edition} — ${entry.jurisdiction})`;
}

export interface AuditInventoryItem {
  subsystem: string;
  capability: string;
  classification:
    | 'IMPLEMENTADA_TESTADA'
    | 'IMPLEMENTADA_PARCIAL'
    | 'SEM_VALIDACAO'
    | 'APENAS_INTERFACE'
    | 'NAO_IMPLEMENTADA'
    | 'SDK_EXTERNO';
  evidence: string;
}

export const SYSTEM_AUDIT_INVENTORY: AuditInventoryItem[] = [
  { subsystem: 'Modelo Central', capability: 'Única fonte de verdade React + Zustand + Undo/Redo + histórico', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/store/useProjectStore.ts & src/types/projectModel.ts' },
  { subsystem: 'CAD 2D', capability: 'Paredes, vigas, pilares, zonas ret./polig., sprinklers, hidrantes, tubos 90°, snaps, calibração 2 pts', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/components/CadCanvas2D.tsx' },
  { subsystem: 'CAD 2D/DXF', capability: 'Importação DXF (LINE/LWPOLYLINE) e exportação DXF 100% ortogonal 90°', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/cadIoEngine.ts' },
  { subsystem: 'CAD / DWG / PDF Vetor', capability: 'Importação nativa DWG e parser vetorial PDF (além de raster PNG/JPEG)', classification: 'SDK_EXTERNO', evidence: 'Requer SDK licenciado (ODA/AutoCAD) ou pdf.js vetorial dedicado' },
  { subsystem: 'BIM 3D / Three.js', capability: 'Renderização 3D, pisos dinâmicos, telhados 1/2 águas, abrigos hidrantes, colisões, raycast', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/components/BimViewer3D.tsx' },
  { subsystem: 'BIM / IFC', capability: 'Exportação IFC2x3 / IFC4 e importação IFC (roundtrip estrutural + tubagens + sprinklers)', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/bimIfcEngine.ts' },
  { subsystem: 'Plugins Nativos', capability: 'Add-ins diretos AutoCAD, BricsCAD, Revit e Navisworks', classification: 'SDK_EXTERNO', evidence: 'Integração atual via formatos abertos DXF e IFC' },
  { subsystem: 'Motor Hidráulico', capability: 'Newton-Raphson + Hardy-Cross, HW & Darcy-Weisbach (Colebrook-White), desconexão e resíduos', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/hydraulicEngine.ts' },
  { subsystem: 'Auto Size Pipes', capability: 'Dimensionamento iterativo NFPA 13 (velocidade + perda de carga) com histórico Undo', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/pipeRouting.ts' },
  { subsystem: 'Sistemas Especiais', capability: 'FDT (Dry/Preaction) com classificação explícita de estimativa vs. entrada', classification: 'IMPLEMENTADA_PARCIAL', evidence: 'computeFluidDeliveryTime (estimativa analítica; não substitui FDT UL/FM)' },
  { subsystem: 'Hidrantes (BR)', capability: 'NBR 13714 / COSCIP-RJ, distribuição automática, cálculo SPM/CBMERJ e combinado SPK+HID', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/fireProtectionExtras.ts & HydrantsView.tsx' },
  { subsystem: 'VGA & Casa de Bombas', capability: 'VGA com ΔP, 2 motores (Elétrico/Gerador/Diesel), Gerador kVA, Jockey, pressostatos, curva CSV', classification: 'IMPLEMENTADA_TESTADA', evidence: 'fireProtectionExtras.ts & pumpAndReservoir.ts' },
  { subsystem: 'Normas', capability: 'Biblioteca estruturada (NFPA 13/20, NBR 10897/13714, EN 12845, UNI 10779) + auditoria', classification: 'IMPLEMENTADA_TESTADA', evidence: 'normativeLibrary.ts & normativeEngine.ts' },
  { subsystem: 'Interferências 3D', capability: 'Deteção AABB 3D contínua + desvio ortogonal aprovado pelo projetista', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/interferenceEngine.ts' },
  { subsystem: 'Materiais & Fabricação', capability: 'BOQ EUR/BRL (câmbio do dia), FFD barras 6 m, suportes, sísmicos, Spools/Etiquetas CSV', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/materialsEngine.ts' },
  { subsystem: 'Documentação PDF', capability: 'PDF Executivo (memorial BR, SPK, HID, VGA, CMI, laudo, detalhes vetoriais) + Manual ilustrado', classification: 'IMPLEMENTADA_TESTADA', evidence: 'src/engines/cadIoEngine.ts' },
  { subsystem: 'Web Workers', capability: 'Execução assíncrona em thread separada para projetos > 5.000 bicos', classification: 'NAO_IMPLEMENTADA', evidence: 'Execução principal síncrona adequada até ~1.500 nós' },
  { subsystem: 'Copiloto IA', capability: 'Assistente técnico opcional supervisionado via /api/ai', classification: 'IMPLEMENTADA_PARCIAL', evidence: 'Requer GEMINI_API_KEY configurada no servidor' },
];
