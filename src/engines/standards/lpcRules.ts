import type { NormativeRequirement, SygmaProjectModel } from '../../types/projectModel';

export const LPC_RULES_META = {
  id: 'LPC' as const,
  shortName: 'LPC Rules',
  fullTitle: 'LPC Rules for Automatic Sprinkler Installations (BS EN 12845 + Historical Technical Bulletins)',
  edition: 'LPC Rules (TB separados — histórico)',
  year: 2015,
  jurisdiction: 'Reino Unido / Seguradoras (RISCAuthority)',
  scope: 'Regras LPC separadas explicitamente dos boletins técnicos históricos (TB). Não misturar automaticamente com EN 12845 ou NFPA 13.',
} as const;

export interface LpcHistoricalBulletin {
  code: string;
  title: string;
  status: 'HISTORICO_REFERENCIA' | 'VERIFICAR_REVISAO_VIGENTE';
  topic: string;
  note: string;
}

/**
 * Explicitly separated historical Technical Bulletins (TB) from LPC Rules.
 * Always flagged as historical reference requiring insurer/AHJ verification.
 */
export const LPC_HISTORICAL_BULLETINS: LpcHistoricalBulletin[] = [
  {
    code: 'TB 203',
    title: 'Protection of Storage in Racks (Historical)',
    status: 'HISTORICO_REFERENCIA',
    topic: 'Armazenagem em estantes / in-rack',
    note: 'Boletim técnico histórico LPC; confirmar compatibilidade com revisão atual RISCAuthority antes de especificar.',
  },
  {
    code: 'TB 209',
    title: 'Automatic Sprinkler Protection of Cold Stores',
    status: 'VERIFICAR_REVISAO_VIGENTE',
    topic: 'Câmaras frias e sistemas secos/alternados',
    note: 'Requisitos especiais de drenagem e formação de gelo.',
  },
  {
    code: 'TB 215',
    title: 'Control of Fire Water Supplies and Pump Rooms',
    status: 'VERIFICAR_REVISAO_VIGENTE',
    topic: 'Fontes de água e redundância de bombas',
    note: 'Não substituir automaticamente pelos requisitos NFPA 20 ou NBR 13714.',
  },
  {
    code: 'TB 221',
    title: 'Protection of Mezzanines and Solid Shelves',
    status: 'HISTORICO_REFERENCIA',
    topic: 'Mezaninos e prateleiras sólidas',
    note: 'Aplica-se apenas mediante validação expressa da seguradora.',
  },
];

export function evaluateLpcRequirements(project: SygmaProjectModel): NormativeRequirement[] {
  const res = project.hydraulicResults;
  const hasStorage = Boolean(project.storageConfig?.enabled);
  const reqs: NormativeRequirement[] = [
    {
      id: 'LPC-BASE',
      standard: 'LPC',
      edition: LPC_RULES_META.edition,
      section: 'TB-List',
      tableOrFigure: 'Boletins Técnicos Separados',
      conditions: 'Enquadramento LPC Rules (RISCAuthority)',
      parameter: 'Isolamento de boletins técnicos históricos',
      unit: 'doc',
      valueOrRange: 'Aprovação explícita da seguradora',
      method: 'Verificação documental',
      exceptions: 'Boletins históricos (TB) não são misturados automaticamente às normas base EN 12845/NFPA 13.',
      evidence: `${LPC_HISTORICAL_BULLETINS.length} boletins catalogados em módulo isolado.`,
      result: 'REVISAO_PROFISSIONAL',
    },
    {
      id: 'LPC-HYD',
      standard: 'LPC',
      edition: LPC_RULES_META.edition,
      section: 'LPC Calc',
      tableOrFigure: 'Base EN 12845 §13 + TB',
      conditions: `Sistema ${project.metadata.systemType ?? 'WET'}`,
      parameter: 'Velocidade e pressão mínima na rede',
      unit: 'bar / m/s',
      valueOrRange: 'P ≥ 0.50 bar · V ≤ 6.0 m/s (princ.)',
      method: 'Cálculo hidráulico completo',
      exceptions: 'Verificar TB 215 se houver bomba dedicada de seguradora.',
      evidence: res && project.hydraulicResultsValid
        ? `Pmin=${res.minSprinklerPressureBar.toFixed(2)} bar · Vmáx=${res.maxVelocityMs.toFixed(2)} m/s`
        : 'Cálculo pendente',
      result: !res || !project.hydraulicResultsValid
        ? 'PENDENTE'
        : res.minSprinklerPressureBar >= 0.5 && res.maxVelocityMs <= 6.0
          ? 'CONFORME'
          : 'NAO_CONFORME',
    },
  ];

  if (hasStorage) {
    reqs.push({
      id: 'LPC-TB203',
      standard: 'LPC',
      edition: LPC_RULES_META.edition,
      section: 'TB 203 (Histórico)',
      tableOrFigure: 'Proteção de armazenagem',
      conditions: 'Armazenagem em racks ativa',
      parameter: 'Validação de TB 203 / TB 221 para racks',
      unit: 'check',
      valueOrRange: 'Revisão obrigatória por seguradora',
      method: 'Inspeção documental LPC',
      exceptions: 'Não aplicar automaticamente regras de LH/OH em HHS.',
      evidence: `Configuração de armazenagem: ${project.storageConfig?.commodityClass}, h=${project.storageConfig?.maxStorageHeightM.toFixed(1)} m.`,
      result: 'REVISAO_PROFISSIONAL',
    });
  }

  return reqs;
}
