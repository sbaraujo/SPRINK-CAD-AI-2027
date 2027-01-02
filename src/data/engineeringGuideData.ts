export interface GuideRow {
  cells: string[];
}

export interface BulbTempRow {
  tempRange: string;
  classification: string;
  colorName: string;
  hexColors: string[];
  typicalUse: string;
}

export interface ChecklistItem {
  id: string;
  category: string;
  text: string;
  normRef: string;
  critical?: boolean;
}

export interface ChecklistPhase {
  id: 'PRE_PROJETO' | 'PROJETO' | 'ENTREGA';
  title: string;
  subtitle: string;
  items: ChecklistItem[];
}

export interface InspectionRow {
  frequency: string;
  subsystem: string;
  activity: string;
  criteria: string;
  ref: string;
}

export interface RoleResponsibility {
  role: string;
  summary: string;
  duties: string[];
}

// ============================================================================
// 1. CLASSIFICAÇÃO E SELEÇÃO DE SPRINKLERS (NFPA 13 / NBR 10897)
// ============================================================================

export const SPRINKLER_ORIENTATIONS: Array<{
  type: string;
  position: string;
  recommendedUse: string;
  notes: string;
}> = [
  {
    type: 'Pendente (Pendent)',
    position: 'Teto, defletor voltado para baixo',
    recommendedUse: 'Mais comum em escritórios, lojas, shoppings e hotéis',
    notes: 'Requer atenção em sistemas secos (risco de acúmulo de água residual e congelamento; usar dry sprinkler se necessário).',
  },
  {
    type: 'Upright (Para cima)',
    position: 'Teto/ramal, defletor voltado para cima',
    recommendedUse: 'Sistemas secos, pré-ação, estacionamentos e tubulação exposta',
    notes: 'Drena naturalmente para a rede. Ideal para proteção de entreforro e depósitos sem forro.',
  },
  {
    type: 'Sidewall (Lateral)',
    position: 'Parede, próximo ao teto',
    recommendedUse: 'Corredores, quartos de hotel, salas estreitas e áreas sem forro viável',
    notes: 'Observar distância máxima à parede oposta e obstruções laterais (sancas, luminárias).',
  },
  {
    type: 'Concealed (Oculto)',
    position: 'Embutido com tampa estética nivelada ao forro',
    recommendedUse: 'Ambientes arquitetônicos nobres, recepções, auditórios',
    notes: 'A tampa (cover plate) possui temperatura de desprendimento inferior à da ampola; nunca pintar a tampa.',
  },
  {
    type: 'Recessed / Flush',
    position: 'Semi-embutido (canopla recuada) ou rente ao forro',
    recommendedUse: 'Comércios, hospitais e escritórios com acabamento limpo',
    notes: 'Verificar compatibilidade da canopla certificada (UL/FM) com o modelo exato do bico.',
  },
];

export const SPRINKLER_RESPONSES: Array<{
  type: string;
  rti: string;
  application: string;
  tip: string;
}> = [
  {
    type: 'Standard Response (SR)',
    rti: 'RTI > 80 (m·s)^0,5',
    application: 'Indústrias, áreas de serviço, CMDA em depósitos e riscos ordinários/extra',
    tip: 'Padrão tradicional; não usar onde a norma exige resposta rápida (ex.: hospitais, quartos, LH específicos).',
  },
  {
    type: 'Quick Response (QR)',
    rti: 'RTI ≤ 50 (m·s)^0,5',
    application: 'Mais comum em edificações comerciais, escritórios, shoppings e áreas ocupadas',
    tip: 'Permite redução de área de operação em Light Hazard (teto ≤ 6,1 m) conforme regras da NFPA 13.',
  },
  {
    type: 'ESFR (Early Suppression Fast Response)',
    rti: 'RTI ≤ 50 (m·s)^0,5 (alta vazão/K)',
    application: 'Armazéns e estocagem alta (High-Piled Storage) sem sprinklers in-rack (quando aplicável)',
    tip: 'Exige rigor absoluto em clearance (≥ 900 mm), obstruções e declividade do teto (máx. 2:12 / 9,5°).',
  },
];

export const SPRINKLER_APPLICATIONS: Array<{
  type: string;
  characteristic: string;
  typicalK: string;
  useCase: string;
}> = [
  {
    type: 'Spray Padrão (SSU / SSP)',
    characteristic: 'Cobertura normal (até 12,1–20,9 m² conforme risco)',
    typicalK: 'K5.6 (80) a K8.0 (115)',
    useCase: 'Uso geral em edificações comerciais, residenciais e industriais.',
  },
  {
    type: 'Cobertura Estendida (EC)',
    characteristic: 'Área protegida maior (até 37 m² em LH)',
    typicalK: 'K8.0 (115) a K25.2 (360)',
    useCase: 'Salas amplas, estacionamentos, corredores e depósitos de baixa densidade.',
  },
  {
    type: 'ESFR',
    characteristic: 'Supressão precoce do fogo (gotas grandes + alto momento)',
    typicalK: 'K14 (202) a K33.6 (484)',
    useCase: 'Centros logísticos e armazéns de pé-direito elevado.',
  },
  {
    type: 'CMSA (Control Mode Specific Application)',
    characteristic: 'Modo controle para aplicação específica (gotas grandes)',
    typicalK: 'K11.2 (160) a K25.2 (360)',
    useCase: 'Armazéns com restrições para ESFR ou sistemas secos em estocagem.',
  },
  {
    type: 'CMDA (Control Mode Density/Area)',
    characteristic: 'Projeto clássico por densidade (mm/min) × área (m²)',
    typicalK: 'K5.6 (80) a K16.8 (242)',
    useCase: 'Comércios, indústrias e depósitos (combinado com In-Rack quando preciso).',
  },
  {
    type: 'Residencial',
    characteristic: 'Resposta ultrarrápida para proteção à vida em moradias',
    typicalK: 'K3.0 (43) a K5.8 (84)',
    useCase: 'Residências e apartamentos (NFPA 13R / 13D / NBR 10897).',
  },
  {
    type: 'Dry Sprinkler (Corpo Longo)',
    characteristic: 'Selo na extremidade quente, corpo seco sem água no frio',
    typicalK: 'K5.6 (80) a K11.2 (160)',
    useCase: 'Câmaras frigoríficas, docas externas e áreas com risco de congelamento.',
  },
  {
    type: 'Open / Aberto (Dilúvio)',
    characteristic: 'Sem elemento termossensível (acionado por válvula de dilúvio)',
    typicalK: 'K5.6 (80) a K16.8 (242)',
    useCase: 'Transformadores, hangares, tanques inflamáveis e cortinas d’água.',
  },
];

export const BULB_TEMPERATURE_TABLE: BulbTempRow[] = [
  {
    tempRange: '57–77 °C',
    classification: 'Ordinária',
    colorName: 'Laranja / Vermelha',
    hexColors: ['#F97316', '#EF4444'],
    typicalUse: 'Escritórios, lojas, shoppings, residências (teto máx. ~38 °C).',
  },
  {
    tempRange: '79–107 °C',
    classification: 'Intermediária',
    colorName: 'Amarela / Verde',
    hexColors: ['#EAB308', '#22C55E'],
    typicalUse: 'Cozinhas comerciais, casas de máquinas, claraboias, entreforros quentes (teto até ~66 °C).',
  },
  {
    tempRange: '121–149 °C',
    classification: 'Alta',
    colorName: 'Azul',
    hexColors: ['#3B82F6'],
    typicalUse: 'Caldeiras, fornos, fundições, tubulações de vapor e claraboias solares.',
  },
  {
    tempRange: '163–191 °C',
    classification: 'Extra Alta',
    colorName: 'Roxa',
    hexColors: ['#A855F7'],
    typicalUse: 'Áreas industriais com fontes térmicas intensas (teto até ~149 °C).',
  },
  {
    tempRange: '204–260 °C+',
    classification: 'Muito Extra Alta',
    colorName: 'Preta',
    hexColors: ['#1F2937'],
    typicalUse: 'Equipamentos de altíssima temperatura, estufas e dutos de exaustão industrial.',
  },
];

export const MOST_USED_DAILY: string[] = [
  'Pendente Resposta Rápida (QR) — K5.6 / K8.0 (68 °C vermelha)',
  'Upright (Para cima) — áreas expostas, entreforro e sistemas secos',
  'Sidewall (Lateral) — corredores e quartos com restrição de teto',
  'Concealed (Oculto) — forros nobres e recepções arquitetônicas',
  'ESFR (Early Suppression Fast Response) — armazéns e centros logísticos',
];

export const SPRINKLER_TIPS: string[] = [
  'Nunca misture fatores K ou tempos de resposta diferentes no mesmo compartimento de controle de incêndio sem justificativa hidráulica e aprovação do AHJ.',
  'Em locais com temperatura ambiente elevada (sob telha metálica sem isolamento, docas voltadas para o oeste ou próximo a luminárias quentes), adote ampola Intermediária (79–107 °C, amarela/verde) para evitar disparos espúrios.',
  'Preveja guarda de proteção (cage) para sprinklers pendentes não embutidos em áreas com pé-direito inferior a 2,50 m ou risco de impacto mecânico.',
  'Respeite rigorosamente as distâncias mínimas entre bicos (1,8 m para spray padrão) para evitar o efeito "cold soldering" (um bico molhar e resfriar a ampola do vizinho).',
];

// ============================================================================
// 2. DEPÓSITOS / ARMAZÉNS — HIGH-PILED STORAGE (NFPA 13)
// ============================================================================

export const HIGH_PILED_STEPS: Array<{ step: number; title: string; detail: string }> = [
  {
    step: 1,
    title: 'Classificar a mercadoria (pior caso)',
    detail: 'Identificar Classe I–IV ou Plásticos Grupo A / B / C (expandido ou não), % de plástico em peso/volume, embalagem (papelão, filme, engradado) e tipo de pallet (madeira ou plástico — pallet de plástico eleva em 1 a 2 classes!). A pior mercadoria governa todo o setor.',
  },
  {
    step: 2,
    title: 'Definir altura máxima de armazenamento e altura do teto',
    detail: 'Separar Low-Piled vs. High-Piled. Limites típicos para High-Piled: Classe I–IV acima de 3,7 m; Plásticos Grupo A acima de 1,5–1,8 m. Checar o clearance (distância livre entre o topo da carga e o defletor: ≥ 900 mm para ESFR e ≥ 450 mm para CMDA).',
  },
  {
    step: 3,
    title: 'Definir arranjo de armazenamento e largura dos corredores',
    detail: 'Mapear se é solid-piled, palletized, bin-box/shelf ou rack (single/double/multiple-row, drive-in, push-back, flow rack, open-top containers, prateleiras sólidas). Confirmar largura mínima dos corredores (aisle width ≥ 1,2 m / 2,4 m), pois influencia fortemente a demanda e necessidade de In-Rack.',
  },
  {
    step: 4,
    title: 'Escolher o método de proteção',
    detail: 'Avaliar ESFR (preferencial em galpões altos sem prateleiras sólidas e com teto ≤ 9,5°), CMSA ou CMDA + In-Rack Sprinklers. Evitar sistemas secos/pré-ação em High-Piled e ESFR sempre que possível (restrições severas na NFPA 13).',
  },
  {
    step: 5,
    title: 'Aplicar as tabelas e capítulos da NFPA 13',
    detail: 'Selecionar densidade/área (CMDA), número de sprinklers × pressão mínima (ESFR/CMSA), fator K, temperatura e resposta. Verificar se há exigência de sprinklers In-Rack, barreiras horizontais e espaçamento nos flues longitudinais/transversais.',
  },
  {
    step: 6,
    title: 'Executar o cálculo hidráulico completo',
    detail: 'Dimensionar a rede (preferencialmente em malha/Grid para CMDA e árvore/anel balanceado para ESFR), somar a demanda dos 8 bicos In-Rack mais remotos quando aplicável e verificar velocidades, perdas em VGA/backflow e ponto mais desfavorável.',
  },
  {
    step: 7,
    title: 'Verificar abastecimento de água e casa de bombas',
    detail: 'Somar vazão de sprinklers + Hose Stream Allowance (típico NFPA 13: 250–500 gpm ≈ 946–1.893 L/min). Multiplicar pela duração (60–120 min) para definir o volume útil do reservatório. Validar curva da bomba, pressão disponível e NPSHd vs. NPSHr.',
  },
];

export const HIGH_PILED_CRITERIA_MATRIX: Array<{ criterion: string; technicalRule: string; riskNote: string }> = [
  {
    criterion: 'Classificação da mercadoria',
    technicalRule: 'Classe I, II, III, IV; Plásticos Grupo A (expandido / não expandido), Grupo B e Grupo C; % de plástico, embalagem e tipo de pallet (madeira vs. plástico).',
    riskNote: 'Pior mercadoria governa o projeto. Nunca subestimar pallets de plástico sem reforço de proteção.',
  },
  {
    criterion: 'Altura de armazenagem',
    technicalRule: 'Low-Piled vs. High-Piled. Limites típicos de referência: Classe I–IV até 3,7 m; Plásticos Grupo A até 1,5–1,8 m.',
    riskNote: 'Acima desses limites, aplicar integralmente os capítulos de armazenamento da NFPA 13.',
  },
  {
    criterion: 'Altura do teto e clearance',
    technicalRule: 'Clearance livre entre topo da estocagem e defletor: ≥ 900 mm (36 in) para ESFR e ≥ 450 mm (18 in) para CMDA.',
    riskNote: 'Excesso de distância teto-topo da carga reduz eficácia térmica e exige nível maior de proteção.',
  },
  {
    criterion: 'Configuração de estocagem',
    technicalRule: 'Solid-piled, palletized, bin-box/shelf, rack (single, double, multiple-row, drive-in, push-back), open-top containers, solid shelves.',
    riskNote: 'Prateleiras sólidas (solid shelves) e caixas abertas no topo (open-top) bloqueiam o fluxo vertical e exigem In-Rack.',
  },
  {
    criterion: 'Largura dos corredores (Aisle Width)',
    technicalRule: 'Corredores estreitos (< 1,2 m) elevam risco de salto de fogo; corridors ≥ 2,4 m permitem menor densidade em algumas tabelas.',
    riskNote: 'Validar com o layout operacional de empilhadeiras antes de congelar o projeto.',
  },
  {
    criterion: 'Encapsulamento',
    technicalRule: 'Identificar se as cargas são completamente ou parcialmente encapsuladas (filme stretch/shrink nos lados e topo).',
    riskNote: 'Encapsulamento impede que a água inicial molhe o combustível — eleva substancialmente a densidade requerida.',
  },
  {
    criterion: 'Sistema CMDA / CMSA / ESFR + In-Rack',
    technicalRule: 'Critérios hidráulicos: densidade (mm/min), área de operação (m²), nº de sprinklers abertos (ex.: 12 bicos ESFR), pressão mínima, K, temperatura e resposta.',
    riskNote: 'Sistemas In-Rack: definir níveis, espaçamento nos flues e calcular os 8 bicos mais remotos (quando aplicável).',
  },
  {
    criterion: 'Abastecimento de água & Hose Stream',
    technicalRule: 'Vazão total = Sprinklers + Hose Stream Allowance (250 a 500 gpm). Duração típica: 60 a 120 min conforme método/risco.',
    riskNote: 'Considerar volume morto/vórtice no reservatório e reserva técnica efetiva para bombas.',
  },
  {
    criterion: 'Obstruções sob o teto',
    technicalRule: 'Verificar vigas, dutos > 1,2 m, mezaninos, passarelas, esteiras e porta-pallets. Prever sprinklers sob obstruções contínuas.',
    riskNote: 'Para ESFR, obstruções próximo ao bico são críticas: alinhar eixos entre terças e dutos.',
  },
  {
    criterion: 'Sistema molhado vs. seco / pré-ação',
    technicalRule: 'Preferência absoluta por sistema molhado (wet pipe). Sistemas secos/pré-ação têm severas restrições em High-Piled e ESFR.',
    riskNote: 'Em áreas frias, verificar limites de entrega de água (FDT) e uso de sprinklers apropriados.',
  },
  {
    criterion: 'Condições especiais & AHJ',
    technicalRule: 'Inclinação do teto (máx. 2:12 / 9,5° para ESFR sem medidas especiais), ventilação/HVLS, mezaninos, pneus, aerossóis, líquidos inflamáveis, bobinas de papel.',
    riskNote: 'Confirmar sempre requisitos adicionais de seguradora (FM Global) e Corpo de Bombeiros (AHJ).',
  },
];

// ============================================================================
// 3. REDES DE HIDRANTES (NBR 13714)
// ============================================================================

export const HYDRANT_TOPOLOGIES: Array<{ name: string; reliability: string; bestFor: string; notes: string }> = [
  {
    name: 'Árvore (Dead-End)',
    reliability: 'Baixa',
    bestFor: 'Pequenas áreas e baixo risco',
    notes: 'Simples e econômica, porém apresenta maiores perdas de carga e falha total à jusante se houver rompimento.',
  },
  {
    name: 'Anel (Loop)',
    reliability: 'Alta (Preferida)',
    bestFor: 'Maioria dos projetos comerciais e industriais',
    notes: 'Alimenta cada hidrante por dois caminhos, equaliza pressões e reduz diâmetros da rede principal.',
  },
  {
    name: 'Malha (Grid)',
    reliability: 'Máxima',
    bestFor: 'Grandes complexos logísticos, shoppings e alto risco',
    notes: 'Máxima redundância hidráulica e possibilidade de isolar trechos com válvulas de seccionamento sem parar a rede.',
  },
];

export const HYDRANT_SYSTEM_TYPES: Array<{
  type: string;
  hoseType: string;
  diameter: string;
  maxLength: string;
  simultaneous: string;
  minFlowPoint: string;
  totalFlow: string;
  nozzle: string;
}> = [
  {
    type: 'Tipo 1',
    hoseType: 'Mangotinho',
    diameter: '25 ou 32 mm',
    maxLength: '30 m',
    simultaneous: '2',
    minFlowPoint: '80 ou 100 L/min',
    totalFlow: '160 ou 200 L/min',
    nozzle: 'Regulável',
  },
  {
    type: 'Tipo 2',
    hoseType: 'Hidrante',
    diameter: '40 mm (1½")',
    maxLength: '30 m (2×15 m)',
    simultaneous: '2',
    minFlowPoint: '300 L/min (alt. 130)',
    totalFlow: '600 L/min',
    nozzle: 'Tronco-cônico Ø16 ou regulável',
  },
  {
    type: 'Tipo 3',
    hoseType: 'Hidrante',
    diameter: '65 mm (2½")',
    maxLength: '30 m (2×15 m)',
    simultaneous: '2',
    minFlowPoint: '900 L/min',
    totalFlow: '1.800 L/min',
    nozzle: 'Tronco-cônico Ø25 ou regulável',
  },
];

export const HYDRANT_GUIDELINES: string[] = [
  'Diâmetro mínimo DN 65 na rede principal e colunas de hidrantes (preferência prática: DN 65–100+). Ramais de mangotinho podem usar diâmetro menor se comprovados hidraulicamente.',
  'Preferir 2 lances de mangueira (hidrante duplo / 2×15 m) em riscos médios e altos. Comprimento máximo usual de 30 m (podendo chegar a 60 m mediante cálculo hidráulico e aprovação da norma estadual/AHJ).',
  'Preferir sempre esguicho regulável (jato compacto + neblina) pela versatilidade e proteção térmica do operador; esguicho tronco-cônico e agulheta também são admitidos conforme tipo.',
  'Alcance mínimo do jato compacto: ≥ 8 m no ponto hidraulicamente mais desfavorável.',
  'Pressão máxima preferencial na válvula/rede: ≤ 1.000 kPa (≈ 10 bar / 102 mca). Acima disso, instalar válvula redutora de pressão (VRP) ou placa de orifício.',
  'Considerar sempre no mínimo 2 pontos mais desfavoráveis em operação simultânea (ou mais, se exigido por legislação estadual/Corpo de Bombeiros específico).',
];

// ============================================================================
// 4. PERDAS DE CARGA A CALCULAR NO MEMORIAL
// ============================================================================

export const HEAD_LOSS_COMPONENTS: Array<{
  category: string;
  formulaOrMethod: string;
  elements: string;
  limitsAndTips: string;
}> = [
  {
    category: 'Distribuídas (Atrito em Tubulações)',
    formulaOrMethod: 'Hazen-Williams: hf = 10,674 · L · Q^1,852 / (C^1,852 · D^4,8704) [SI]',
    elements: 'Sucção, recalque, colunas (risers), redes principais (mains), cross-mains, ramais (branch lines), drops e sprigs.',
    limitsAndTips: 'Informar o coeficiente C do material (aço preto molhado C=120, seco C=100, galvanizado C=120, FoFo revestido C=140, CPVC/PEAD C=150).',
  },
  {
    category: 'Localizadas (Comprimentos Equivalentes)',
    formulaOrMethod: 'Leq tabelado (NFPA 13 / NBR 13714) ou coeficiente K localizado',
    elements: 'Cotovelos 90°/45°, tês (passagem direta/saída lateral/bilateral), reduções, válvulas (gaveta, borboleta, retenção, angular, alarme/VGA, seco, pré-ação, dilúvio), registros, bocais, filtros (strainers), medidores de vazão e backflow preventer.',
    limitsAndTips: 'Atenção: backflow preventer, válvula de alarme e medidores possuem perdas reais de fabricante que devem ser somadas em kPa/bar/mca (não apenas Leq genérico).',
  },
  {
    category: 'Específicas de Hidrantes',
    formulaOrMethod: 'Perda de mangueira + esguicho + válvula angular + adaptadores',
    elements: 'Lances de mangueira Ø38/40 mm ou Ø63/65 mm, esguicho regulável ou tronco-cônico (Q = K·√P), válvula globo angular 45° (L/D típico 170) e adaptador Storz.',
    limitsAndTips: 'Confirmar sempre a pressão mínima na ponta do esguicho e o alcance teórico do jato compacto (≥ 8 m).',
  },
  {
    category: 'Elevação (Altura Geométrica)',
    formulaOrMethod: 'Hg = Δz = cota ponto mais desfavorável − cota nível mínimo de água',
    elements: 'Desnível do reservatório até o ponto mais desfavorável + altura de sucção (positiva/afogada ou negativa) + altura de recalque.',
    limitsAndTips: 'Adotar sempre o nível operacional mais crítico (reservatório quase vazio — nível mínimo útil) para a pressão estática e NPSHd.',
  },
  {
    category: 'Casa de Bombas & NPSH',
    formulaOrMethod: 'NPSHd = (Patm/γ) − (Pv/γ) ± hs − hfsucção  >  NPSHr (+ margem ≥ 0,6–1,0 m)',
    elements: 'Sucção (redução excêntrica com topo reto, registro gaveta OS&Y, filtro se aplicável), recalque (válvula de retenção, registro OS&Y, junta elástica, manômetros, medidor de vazão, linha de teste) e bomba jockey.',
    limitsAndTips: 'Verificar NPSHd vs. NPSHr obrigatoriamente na vazão de 150% da nominal (ponto de sobrecarga NFPA 20)! Bomba principal afogada é sempre recomendada.',
  },
  {
    category: 'Velocidades, Pressão Residual & AMT',
    formulaOrMethod: 'v = 4Q / (πD²)  |  AMT = Hgeom + Σhftotal + Presidual',
    elements: 'Pressão residual no ponto mais desfavorável, AMT total da bomba, velocidades por trecho e tabela resumo completa nó-a-nó.',
    limitsAndTips: 'Limites recomendados: Sucção ≤ 4,0 m/s (ideal ≤ 1,5–2,0 m/s para evitar cavitação) e Rede/Recalque ≤ 5,0 m/s (ideal ≤ 3,5–5,0 m/s conforme norma).',
  },
];

// ============================================================================
// CHECKLIST DE AUDITORIA E REVISÃO COMPLETA (3 FASES)
// ============================================================================

export const AUDIT_CHECKLIST_PHASES: ChecklistPhase[] = [
  {
    id: 'PRE_PROJETO',
    title: 'Fase 1 — Pré-Projeto (Levantamento & Critérios)',
    subtitle: 'Validação de dados de entrada, normas aplicáveis, riscos e abastecimento de água antes de iniciar o traçado.',
    items: [
      { id: 'pre-1', category: 'Normas & AHJ', text: 'Normas aplicáveis definidas e registradas (NFPA 13, NBR 10897, NBR 13714, COSCIP/IT estadual, seguradora FM/IRB).', normRef: 'NFPA 13 Cap. 4', critical: true },
      { id: 'pre-2', category: 'Classificação de Risco', text: 'Ocupação e risco classificados pelo pior cenário (LH, OH1, OH2, EH1, EH2 ou High-Piled Storage I–IV / Plásticos A–C).', normRef: 'NFPA 13 Cap. 4 / 20', critical: true },
      { id: 'pre-3', category: 'High-Piled', text: 'Se houver depósito: altura de estocagem, tipo de pallet, encapsulamento, largura de corredores e altura do teto levantados.', normRef: 'NFPA 13 Cap. 20–25' },
      { id: 'pre-4', category: 'Arquitetura', text: 'Plantas arquitetônicas atualizadas e corretamente escaladas (calibração 2 pontos / unidade DXF confirmada).', normRef: 'Boas práticas CAD', critical: true },
      { id: 'pre-5', category: 'Estrutura & Interferências', text: 'Vigas, terças, dutos de HVAC, bandejas elétricas, forros e inclinação do telhado mapeados.', normRef: 'NFPA 13 Cap. 10–14' },
      { id: 'pre-6', category: 'Abastecimento', text: 'Reserva técnica de incêndio (RTI), cota mínima/máxima do reservatório e necessidade de rede pública/hidrante de recalque confirmados.', normRef: 'NFPA 20 / NBR 13714', critical: true },
      { id: 'pre-7', category: 'Energia & CMI', text: 'Disponibilidade elétrica para bomba principal, grupo gerador / motor diesel e localização da casa de bombas verificadas.', normRef: 'NFPA 20 / NBR 10897' },
    ],
  },
  {
    id: 'PROJETO',
    title: 'Fase 2 — Durante o Projeto (Modelagem & Hidráulica)',
    subtitle: 'Verificações de geometria, seleção de equipamentos, dimensionamento hidráulico e interferências.',
    items: [
      { id: 'prj-1', category: 'Sprinklers', text: 'Orientação, resposta (SR/QR/ESFR), fator K e temperatura da ampola compatíveis com o ambiente e risco.', normRef: 'NFPA 13 Cap. 7–14', critical: true },
      { id: 'prj-2', category: 'Cobertura & Obstruções', text: 'Espaçamento máx./mín. (evitar cold soldering), afastamento de paredes e proteção sob obstruções/dutos/mezaninos conferidos.', normRef: 'NFPA 13 Cap. 10' },
      { id: 'prj-3', category: 'Clearance ESFR', text: 'Clearance livre ≥ 900 mm para ESFR (e ≥ 450 mm para CMDA) e inclinação de teto verificados.', normRef: 'NFPA 13 Cap. 23', critical: true },
      { id: 'prj-4', category: 'Traçado 90°', text: 'Rede 100% ortogonal (ângulos retos de 90° no plano XY e trechos verticais puros no eixo Z), sem diagonais.', normRef: 'Diretriz de Projeto', critical: true },
      { id: 'prj-5', category: 'Hidrantes (NBR 13714)', text: 'Caminhamento das mangueiras (≤ 30 m típico), cobertura de 100% da área, 2 pontos simultâneos e DN mínimo 65 na rede principal.', normRef: 'NBR 13714', critical: true },
      { id: 'prj-6', category: 'Esguichos & Alcance', text: 'Alcance do jato compacto ≥ 8 m e pressão máxima ≤ 1.000 kPa (ou VRP prevista) validados.', normRef: 'NBR 13714' },
      { id: 'prj-7', category: 'Área Remota', text: 'Área remota de cálculo dimensionada conforme risco (e regra +30% para telhados > 9,46° / 2:12 se aplicável).', normRef: 'NFPA 13 Cap. 28', critical: true },
      { id: 'prj-8', category: 'Cálculo Hidráulico', text: 'Convergência do solver validada; perdas distribuídas (C correto), localizadas (Leq), VGA, backflow, mangueiras e desnível incluídos.', normRef: 'NFPA 13 / NBR 13714', critical: true },
      { id: 'prj-9', category: 'Velocidades & NPSH', text: 'Velocidades ≤ 4,0 m/s na sucção e ≤ 5,0 m/s na rede; NPSHd > NPSHr mesmo em 150% da vazão nominal.', normRef: 'NFPA 20', critical: true },
      { id: 'prj-10', category: 'Hose Stream & Duração', text: 'Vazão combinada (sprinklers + hidrantes/hose 250–500 gpm) e duração (60–120 min) compatíveis com o reservatório.', normRef: 'NFPA 13 Tab. 20.12' },
      { id: 'prj-11', category: 'Suportação & Drenos', text: 'Suportes, contravento sísmico (quando aplicável), dreno principal, válvula de teste do inspetor e chaves de fluxo previstos.', normRef: 'NFPA 13 Cap. 16–18' },
    ],
  },
  {
    id: 'ENTREGA',
    title: 'Fase 3 — Entrega Final & Aprovação',
    subtitle: 'Auditoria de documentação executiva, compatibilização BIM, fabricação e dossiê para AHJ/Cliente.',
    items: [
      { id: 'ent-1', category: 'Memorial Descritivo', text: 'Memorial descritivo e memória de cálculo (sprinklers + hidrantes + combinado + CMI) revisados e sem divergências.', normRef: 'NBR 10897 / 13714', critical: true },
      { id: 'ent-2', category: 'Plantas & Cortes', text: 'Plantas baixas, cortes, isométricos, diagrama unifilar da casa de bombas e detalhes típicos de montagem e VGA emitidos.', normRef: 'Projeto Executivo', critical: true },
      { id: 'ent-3', category: 'Interoperabilidade CAD/BIM', text: 'Exportação DXF ortogonal e modelo IFC2x3/IFC4 conferidos sem colisões críticas com estrutura ou HVAC.', normRef: 'BIM Coordenação' },
      { id: 'ent-4', category: 'Lista de Materiais (BOQ)', text: 'Quantitativo de tubos (stocklisting 6 m), conexões, suportes, válvulas, bombas e hidrantes conferido com câmbio/moeda.', normRef: 'Orçamento Executivo' },
      { id: 'ent-5', category: 'Placas de Risco Hidráulico', text: 'Placas de identificação hidráulica (dados de densidade, área, vazão e pressão no ponto de comando) especificadas.', normRef: 'NFPA 13 §29.5' },
      { id: 'ent-6', category: 'Responsabilidade Técnica', text: 'ART / RRT emitida e assinada por engenheiro habilitado; dossiê preparado para aprovação do Corpo de Bombeiros (AHJ).', normRef: 'Exigência Legal', critical: true },
      { id: 'ent-7', category: 'Manual de O&M', text: 'Manual do Usuário (operação, inspeções, testes, manutenção e emergência) entregue ao proprietário/síndico.', normRef: 'NFPA 25 / NBR 10897', critical: true },
    ],
  },
];

// ============================================================================
// MANUAL DO USUÁRIO — OPERAÇÃO E MANUTENÇÃO (NFPA 25 / NBR 13714 / NBR 10897)
// ============================================================================

export const OM_RESPONSIBILITIES: RoleResponsibility[] = [
  {
    role: 'Proprietário / Síndico / Gestor Predial',
    summary: 'Responsável legal permanente pela disponibilidade, operacionalidade e integridade do sistema.',
    duties: [
      'Garantir que todas as válvulas de bloqueio permaneçam abertas e supervisionadas/lacre intacto.',
      'Contratar empresa especializada e engenheiro habilitado para inspeções, testes e manutenções (ITM).',
      'Assegurar que reformas, mudanças de layout, mezaninos ou alteração de carga estocada sejam previamente avaliados.',
      'Manter dossiê técnico completo atualizado e acessível para fiscalização do Corpo de Bombeiros e seguradora.',
    ],
  },
  {
    role: 'Engenheiro Responsável Técnico',
    summary: 'Responsável pelas validações de cálculo, alterações de projeto, testes de aceitação e laudos.',
    duties: [
      'Emitir ART/RRT de projeto, instalação, comissionamento e laudos periódicos de manutenção.',
      'Avaliar o impacto hidráulico sempre que houver alteração de risco, pé-direito, mercadoria ou ampliação.',
      'Validar resultados de teste de curva de bomba (flow test anual), FDT e teste hidrostático após reparos.',
    ],
  },
  {
    role: 'Brigada de Incêndio / Equipe Interna',
    summary: 'Primeira resposta em emergências e acompanhamento de rotinas simples de inspeção visual.',
    duties: [
      'Conhecer a localização exata de todas as VGAs, bombas, hidrantes, drenos e registros de recalque.',
      'Executar inspeção visual periódica (lacres, manômetros, mangueiras, obstruções) e registrar no livro de ocorrências.',
      'Operar hidrantes e isolar ramais SOMENTE após confirmação de extinção total pelo Corpo de Bombeiros ou comando responsável.',
    ],
  },
  {
    role: 'Empresa Especializada de Manutenção',
    summary: 'Execução técnica de manutenção preventiva, corretiva, calibrações e testes normativos.',
    duties: [
      'Realizar testes trimestrais, semestrais, anuais e quinquenais conforme NFPA 25 / NBR 10897 / NBR 13714.',
      'Manter estoque de sprinklers sobressalentes (mesmos modelos/K/temperaturas) e chave especial de instalação.',
      'Emitir relatórios fotográficos com não conformidades classificadas (crítica, não crítica, impedimento) e prazo de correção.',
    ],
  },
];

export const INSPECTION_SCHEDULE_TABLE: InspectionRow[] = [
  {
    frequency: 'Semanal',
    subsystem: 'Casa de Bombas (CMI)',
    activity: 'Inspeção visual do ambiente, temperatura, válvulas abertas, nível do reservatório e partida sem vazão (churn) — 30 min (diesel) / 10 min (elétrica).',
    criteria: 'Pressão estável, sem vazamentos anormais, baterias/carregadores e nível de combustível ≥ 2/3.',
    ref: 'NFPA 25 Cap. 8',
  },
  {
    frequency: 'Mensal',
    subsystem: 'Válvulas, Manômetros & Hidrantes',
    activity: 'Verificar lacres/cadeados de válvulas, pressão nos manômetros das VGAs, estado visual de abrigos de hidrantes, mangueiras, chaves Storz e esguichos.',
    criteria: 'Válvulas totalmente abertas e lacradas; manômetros dentro da faixa nominal; abrigos desobstruídos.',
    ref: 'NFPA 25 / NBR 13714',
  },
  {
    frequency: 'Trimestral',
    subsystem: 'Alarmes, Chaves de Fluxo & Recalque',
    activity: 'Teste de alarme de fluxo de água (pela válvula de teste do inspetor), inspeção de supervisão elétrica das válvulas e inspeção do hidrante de recalque.',
    criteria: 'Sinalização imediata na central (≤ 90 s para sistemas molhados); tampão e vedação do recalque íntegros.',
    ref: 'NFPA 25 Cap. 5 / 13',
  },
  {
    frequency: 'Semestral',
    subsystem: 'Hidrantes & Mangueiras',
    activity: 'Reorganização das mangueiras (mudar dobras para evitar vincos), teste visual de juntas Storz e verificação da válvula de retenção/dreno.',
    criteria: 'Ausência de ressecamento, furos, bolor ou dificuldade de acoplamento rápido Storz.',
    ref: 'NBR 13714 / NBR 12779',
  },
  {
    frequency: 'Anual',
    subsystem: 'Sprinklers, Dreno Principal, Bombas & Mangueiras',
    activity: 'Inspeção visual de 100% dos sprinklers (sem pintura, danos, corrosão ou obstrução < 450 mm), teste de dreno principal, teste de vazão da bomba (curva 0%, 100%, 150%) e ensaio hidrostático das mangueiras (NBR 12779).',
    criteria: 'Queda de pressão no dreno ≤ 10% vs. histórico; curva da bomba dentro da tolerância (≥ 95% nominal); mangueiras sem vazamento.',
    ref: 'NFPA 25 / NBR 12779',
  },
  {
    frequency: 'Quinquenal (5 anos)',
    subsystem: 'Interna de Tubulação, Manômetros & Retenção',
    activity: 'Inspeção interna contra corrosão/MIC/obstrução em tubos e válvulas, calibração/substituição de manômetros e verificação de conexões do recalque.',
    criteria: 'Passagem livre sem incrustações severas; manômetros calibrados (erro ≤ ±3% fundo de escala).',
    ref: 'NFPA 25 Cap. 14',
  },
];

export const PREVENTIVE_MAINTENANCE_ITEMS: Array<{ system: string; actions: string[] }> = [
  {
    system: 'Sprinklers e Tubulações',
    actions: [
      'Jamais pintar, colar adesivos, pendurar enfeites, cabos ou luminárias nos bicos e tubulações.',
      'Substituir imediatamente qualquer sprinkler pintado, torto, corroído ou com ampola sem líquido.',
      'Manter caixa de reserva com chave especial e bicos sobressalentes (mínimo 6 a 24 unid. conforme tamanho da rede — NFPA 25).',
    ],
  },
  {
    system: 'Casa de Bombas (CMI)',
    actions: [
      'Conferir semanalmente selo mecânico/gaxeta (pequeno gotejamento controlado em gaxeta é normal para refrigeração).',
      'Trocar óleo e filtros do motor diesel conforme horas de operação ou anualmente; testar transferência automática (QTA) e gerador.',
      'Limpar crivo/filtro de sucção e verificar operação automática da bomba jockey (pressões de liga/desliga).',
    ],
  },
  {
    system: 'Hidrantes e Mangotinhos',
    actions: [
      'Realizar teste hidrostático anual das mangueiras conforme NBR 12779 e secar completamente à sombra antes de guardar.',
      'Lubrificar hastes/roscas de válvulas globo angulares e registros de gaveta sem contaminar a vedação interna.',
      'Garantir sinalização fotoluminescente íntegra e desobstrução frontal mínima de 1,0 m em todos os abrigos.',
    ],
  },
];

export const FIRE_EMERGENCY_PROTOCOL: Array<{ phase: string; colorHex: string; steps: string[] }> = [
  {
    phase: '1. Durante o Incêndio (Ação Imediata)',
    colorHex: '#EF4444',
    steps: [
      'Confirmar o disparo do alarme, iniciar evacuação ordenada pelas rotas de fuga e acionar imediatamente o Corpo de Bombeiros (193).',
      'NÃO desligar as bombas de incêndio nem fechar as VGAs enquanto houver foco ativo ou fumaça no local.',
      'Equipe treinada (Brigada): combater apenas princípios de incêndio seguros usando extintores/hidrantes sem comprometer a própria retirada.',
      'Permitir livre acesso do Corpo de Bombeiros ao hidrante de recalque e à central de alarme/casa de bombas.',
    ],
  },
  {
    phase: '2. Contenção & Combate Controlado',
    colorHex: '#F59E0B',
    steps: [
      'Se o sistema de sprinklers atuou, ele está controlando ou suprimindo o fogo — manter energia elétrica geral desligada nas áreas molhadas (exceto bomba de incêndio e sistemas de emergência).',
      'Somente o Comandante de Operações do Corpo de Bombeiros (ou brigada sob confirmação inequívoca de extinção) deve autorizar o fechamento da válvula seccional da área afetada.',
    ],
  },
  {
    phase: '3. Pós-Evento & Recomposição do Sistema',
    colorHex: '#10B981',
    steps: [
      'Notificar imediatamente o proprietário, seguradora e autoridade competente (AHJ) caso o sistema fique temporariamente fora de operação (Impairment / Fire Watch obrigatório!).',
      'Drenar o ramal afetado, substituir TODOS os sprinklers atuados ou expostos ao calor por novos certificados de mesmo modelo/K/temperatura.',
      'Reabrir a válvula lentamente, purgar o ar pelo ponto mais alto, inspecionar vazamentos, recalibrar/recarregar bomba e religar supervisão elétrica.',
      'Registrar o evento, fotos, causa provável, peças trocadas e assinatura do responsável técnico no livro de ocorrências.',
    ],
  },
];

export const REQUIRED_SITE_DOCUMENTS: string[] = [
  'Projeto Executivo "As-Built" completo (plantas baixas, cortes, isométricos, casa de bombas e detalhes) em formato físico e digital.',
  'Memorial Descritivo e Memória de Cálculo Hidráulica (Sprinklers, Hidrantes, Combinado e CMI/NPSH).',
  'Placas de Risco Hidráulico fixadas permanentemente junto a cada VGA / válvula de alarme.',
  'Certificados dos equipamentos instalados (sprinklers UL/FM/ABNT, bombas, válvulas, mangueiras e detectores).',
  'Laudo de Teste Hidrostático inicial, Comissionamento e relatório de curva de bomba (aceitação).',
  'ART / RRT assinadas (projeto, execução e manutenção periódica) e AVCB / CLCB vigente.',
  'Este Manual do Usuário / O&M, fichas de inspeção semanal/mensal/anual (ITM) e registro de impedimentos (impairments).',
  'Plano de Emergência, contato 24h da empresa de manutenção, engenheiro responsável e Corpo de Bombeiros (193).',
];

// ============================================================================
// 5. CASA DE BOMBAS NFPA 20 (SKID COMPLETO — 11 CATEGORIAS)
// ============================================================================

export const NFPA20_PUMP_SKID_COMPONENTS: Array<{
  num: number;
  category: string;
  components: string;
  criticalNote: string;
}> = [
  { num: 1, category: 'Base Estrutural (Skid)', components: 'Base rígida em perfis de aço carbono, coxins antivibração, chumbadores e nivelamento.', criticalNote: 'Evita desalinhamento de acoplamento e transmissão de vibração estrutural.' },
  { num: 2, category: 'Bomba Principal (Main)', components: 'Voluta em ferro fundido/bronze (UL/FM), motor elétrico TEFC, acoplamento flexível com proteção.', criticalNote: 'Nunca usar a bomba principal para compensar pequenos vazamentos (função da jockey).' },
  { num: 3, category: 'Bomba Reserva (Standby)', components: 'Motor elétrico (via gerador/QTA) ou motor diesel industrial com tanque de combustível (≥8 h), 2 baterias 12 V, carregador e escapamento com silenciador.', criticalNote: 'Partida automática em falha de energia ou queda de pressão abaixo da bomba principal.' },
  { num: 4, category: 'Bomba Jockey', components: 'Bomba centrífuga vertical multiestágio em aço inox (~1–5% da vazão nominal) e selo mecânico.', criticalNote: 'Ajuste típico: Liga +0,3 a +0,7 bar acima da principal; Desliga +0,7 bar acima do liga.' },
  { num: 5, category: '3 Quadros de Comando Separados', components: 'Painel Principal (UL 218 / vermelho), Painel Reserva + QTA/ATS (azul/cinza) e Painel Jockey independente (verde).', criticalNote: 'OBRIGATÓRIO: cada bomba possui seu próprio painel dedicado e supervisionado.' },
  { num: 6, category: '3 Linhas de Sensoriamento de Pressão', components: '3 tubos individuais de cobre ou inox ligando o coletor de recalque a cada painel, com válvulas de retenção de 3/32" (orifício restritor).', criticalNote: 'OBRIGATÓRIO: nunca compartilhar uma única linha de sensoriamento entre bombas.' },
  { num: 7, category: 'Válvulas & Acessórios de Sucção/Recalque', components: 'Válvulas gaveta OS&Y (haste ascendente) na sucção e recalque, retenção, alívio de circulação, alívio principal (diesel), redução excêntrica (topo reto) e filtro Y/crivo.', criticalNote: 'Redução excêntrica na sucção sempre com o lado plano para cima para evitar bolsas de ar.' },
  { num: 8, category: 'Manômetros', components: 'Manômetro composto na sucção e manômetro de descarga no recalque principal e jockey.', criticalNote: 'Faixa recomendada: pressão de trabalho entre 35% e 75% do fundo de escala.' },
  { num: 9, category: 'Linha de Teste & Medidor de Vazão', components: 'Cabeçote de teste com 3 válvulas de 2½" (ou mais conforme vazão) e medidor de vazão Venturi/eletromagnético.', criticalNote: 'Permite ensaio anual de curva da bomba (0%, 100% e 150% da vazão nominal).' },
  { num: 10, category: 'Segurança, Sinalização & Drenagem', components: 'Iluminação de emergência autônoma, extintor CO₂ 6 kg, placa identificadora NFPA 20, PCF e ralo de piso.', criticalNote: 'Acesso permanente e ventilação adequados (obrigatório p/ arrefecimento do motor diesel).' },
  { num: 11, category: 'Ligação ao Reservatório (RTI)', components: 'Barrilete de sucção afogada conectado à RTI, placa antivórtice e interligação flangeada.', criticalNote: 'Verificar NPSHd > NPSHr (+ margem ≥ 0,6–1,0 m) na condição de 150% da vazão.' },
];

export const NFPA20_GOLDEN_RULE =
  'REGRA DE OURO NFPA 20: Cada bomba (Principal, Reserva e Jockey) DEVE possuir seu próprio quadro de comando e sua própria linha individual de sensoriamento de pressão em cobre/inox. A bomba principal JAMAIS deve ser utilizada como bomba jockey.';

// ============================================================================
// 6. CHECKLIST DE DADOS DE ESTOCAGEM / RACKS (11 SEÇÕES NFPA 13)
// ============================================================================

export const RACK_DATA_CHECKLIST_11: Array<{
  num: number;
  section: string;
  requiredData: string;
  impact: string;
}> = [
  { num: 1, section: 'Classificação da Mercadoria', requiredData: 'Classe I–IV ou Plásticos Grupo A/B/C (expandido ou não), % de plástico, embalagem e tipo de pallet (madeira/plástico/metal).', impact: 'A pior mercadoria governa todo o setor; pallet plástico pode elevar em até 2 classes.' },
  { num: 2, section: 'Altura de Armazenagem & Teto', requiredData: 'Altura máxima da carga, altura da estrutura do rack, altura do teto (H_teto) e diferença teto-defletor (Δh).', impact: 'Define Low-Piled vs. High-Piled e clearance mínimo (≥ 900 mm ESFR / ≥ 450 mm CMDA).' },
  { num: 3, section: 'Arranjo / Configuração', requiredData: 'Solid-piled, palletized, bin-box/shelf, single/double/multiple-row rack, drive-in, push-back, flow rack.', impact: 'Determina tabelas aplicáveis na NFPA 13 e necessidade de In-Rack.' },
  { num: 4, section: 'Largura dos Corredores', requiredData: 'Corredor principal (main aisle), corredores transversais e afastamento mínimo entre racks.', impact: 'Corredores estreitos (< 1,2 m) elevam risco de propagação horizontal.' },
  { num: 5, section: 'Espaços de Ventilação (Flues)', requiredData: 'Flues longitudinais (≥ 150 mm típicos) e transversais (≥ 75–150 mm), alinhamento vertical e espaçamento.', impact: 'Essenciais para penetração de água e dissipação da pluma térmica.' },
  { num: 6, section: 'Tipo de Prateleira (Shelf)', requiredData: 'Aberta (open/grade) ou sólida (solid), material e área contínua da prateleira.', impact: 'Prateleiras sólidas (> 1,9 m² / 20 ft²) bloqueiam o jato e exigem In-Rack.' },
  { num: 7, section: 'Encapsulamento', requiredData: 'Sem filme, parcial ou completo (filme stretch/shrink nos lados e topo).', impact: 'Dificulta o umedecimento inicial e aumenta a densidade requerida.' },
  { num: 8, section: 'Sistema & Critério Hidráulico', requiredData: 'CMDA, CMSA, ESFR ou CMDA+In-Rack; sistema molhado/seco; densidade, área, nº de bicos, pressão mínima, K e temperatura.', impact: 'Define diâmetros, pressão de serviço e seleção da casa de bombas.' },
  { num: 9, section: 'Sprinklers In-Rack', requiredData: 'Exigência, número de níveis, espaçamento horizontal/vertical, barreiras horizontais e bicos remotos (típ. 8).', impact: 'Soma demanda adicional obrigatória ao sistema de teto.' },
  { num: 10, section: 'Abastecimento & Hose Stream', requiredData: 'Hose Stream Allowance (250–500 gpm) e duração normativa (60–120 min).', impact: 'Dimensiona diretamente o volume útil da RTI.' },
  { num: 11, section: 'Obstruções & Riscos Especiais', requiredData: 'Vigas, dutos > 1,2 m, mezaninos, inclinação do telhado (≤ 9,5° p/ ESFR), exaustão de fumaça, pneus, aerossóis, notas AHJ.', impact: 'Pode inviabilizar ESFR e exigir aprovação específica da seguradora/AHJ.' },
];

// ============================================================================
// 7. DICAS DO PROJETISTA (SÍNTESE PRÁTICA DE ALTO NÍVEL)
// ============================================================================

export const DESIGNER_TIPS_LIST: Array<{ title: string; tip: string; tag: string }> = [
  { tag: 'GEOMETRIA', title: 'Traçado 100% em 90°', tip: 'Mantenha toda a rede de sprinklers e hidrantes rigorosamente ortogonal (eixos X, Y e Z). Tubulações inclinadas em planta dificultam fabricação, aumentam perdas de conexão e são rejeitadas na compatibilização BIM.' },
  { tag: 'HIDRÁULICA', title: 'Prefira Anel (Loop) em Hidrantes', tip: 'Sempre que a arquitetura permitir, feche a rede de hidrantes em anel ou malha. Dois caminhos de alimentação reduzem drasticamente a perda de carga, equalizam pressões e garantem redundância em caso de manutenção.' },
  { tag: 'COTAS', title: 'Informe sempre H_teto e Δh', tip: 'Antes de lançar o traçado automático, defina com precisão a altura do teto (H_teto) e a diferença até o plano de instalação/defletor (Δh). Essa diferença determina diretamente a cota Z da rede e o clearance livre sobre cargas.' },
  { tag: 'ARQUIVOS', title: 'Calibre a Planta em 2 Pontos', tip: 'Ao importar DWG/DXF/PDF de terceiros, meça sempre uma porta ou vão conhecido com a ferramenta de calibração antes de lançar qualquer sprinkler — erros de escala 10× ou 1000× comprometem todo o cálculo.' },
  { tag: 'ESFR', title: 'Clearance e Inclinação são Críticos', tip: 'Para sprinklers ESFR, garanta pelo menos 900 mm entre o topo da mercadoria e o defletor, alinhe ramais fora de vigas/dutos e respeite inclinação máxima do telhado de 2:12 (9,46°).' },
  { tag: 'BOMBAS', title: 'Teste NPSHd em 150% da Vazão', tip: 'A maioria dos problemas de cavitação ocorre na vazão de sobrecarga (150%). Sempre confira NPSHd > NPSHr (+ 0,6 m de margem) no ponto de 150% com o reservatório no nível mínimo útil.' },
  { tag: 'MEMORIAL', title: 'Verifique Perdas Reais de Equipamentos', tip: 'Válvula de governo e alarme (VGA), backflow preventer e medidor de vazão possuem quedas de pressão elevadas. Use curvas/tabelas reais do fabricante além dos comprimentos equivalentes (Leq) de joelhos e tês.' },
  { tag: 'ENTREGA', title: 'Exporte DXF, IFC e PDF Completo', tip: 'Finalize sempre verificando as colisões críticas no BIM 3D, a ortogonalidade 90° no CAD, e emita o pacote executivo com PDF de cálculo + Guia/Checklist de Auditoria + DXF e IFC4.' },
];

// ============================================================================
// 8. MANUAL PASSO A PASSO DO SOFTWARE SYGMA SPRINKCAD AI PRO
// ============================================================================

export const STEP_BY_STEP_USER_MANUAL: Array<{
  step: number;
  module: string;
  action: string;
  details: string;
}> = [
  { step: 1, module: 'CAD 2D — Planta', action: 'Desenhar e redimensionar zonas (arrastar e soltar)', details: 'Selecione a ferramenta Zona Retangular ou Área Remota, clique e arraste na planta para criar. Após selecionar uma zona, use as 8 alças laterais/cantos para expandir ou o centro para mover com precisão.' },
  { step: 2, module: 'CAD 2D — Rede Completa', action: 'Definir H_teto, Δh e traçar Sprinklers + Hidrantes (90°)', details: 'Clique no botão "Rede Completa" na barra superior do CAD 2D. Informe Altura do Teto (m), Diferença Teto − Instalação (Δh m), modelo de sprinkler/fator K e topologias de Sprinklers e Hidrantes. O sistema gera toda a rede em ângulos retos de 90°.' },
  { step: 3, module: 'Vistas CAD', action: 'Alternar entre 2D Planta, Corte e Isométrico', details: 'Use o seletor no topo do CAD 2D: "2D Planta" (edição), "Corte" (X-Z / Y-Z exibindo cotas H_teto, Δh, H_inst, racks, clearance, tubos azuis e hidrantes vermelhos) e "Isométrico" (projeção axonométrica 30°/30° com zoom e arraste).' },
  { step: 4, module: 'Aba Sprinklers', action: 'Configurar Estantes / Racks (11 categorias NFPA 13)', details: 'Role até o painel "Estantes / Racks — High-Piled Storage". Preencha as 11 seções (mercadoria, alturas, arranjo, corredores, flues, prateleiras, encapsulamento, sistema, In-Rack, hose stream e obstruções) e acompanhe em tempo real o status Low/High-Piled e avisos de clearance.' },
  { step: 5, module: 'Aba Hidrantes', action: 'Escolher topologia (Anel/Malha/Árvore) e traçar rede', details: 'Defina a classe de risco NBR 13714 / COSCIP-RJ, escolha a topologia (recomendada: Anel / Loop) e clique em "Traçar Rede (90°)" para lançar a rede vermelha de hidrantes separada da rede azul de sprinklers.' },
  { step: 6, module: 'Aba BIM 3D', action: 'Inspecionar rede, hidrantes, racks e Skid NFPA 20', details: 'Ative/oculte as camadas "Hidrantes", "Racks" e "CMI Skid" na barra inferior. Clique em "Casa Bombas" para enquadrar o Skid NFPA 20 completo (principal elétrica, reserva diesel/elétrica, jockey, 3 painéis, 3 linhas de sensoriamento em cobre, válvulas OS&Y, manômetros, medidor de vazão e RTI).' },
  { step: 7, module: 'Relatórios & Guia', action: 'Executar cálculo, auditar e exportar documentos', details: 'Rode o dimensionamento automático (Auto Size Pipes) e o solver hidráulico. Confira a aba "Auditoria & Checklist" (3 fases salvas automaticamente) e exporte o Memorial Executivo PDF, o Guia/Checklist/Manual O&M em PDF ou Markdown, DXF CAD e IFC4.' },
  { step: 8, module: 'Aba Vistas 2D', action: 'Pranchas independentes 2D · Corte · Isométrico (SVG)', details: 'Acesse a aba "Vistas 2D" para visualizar Planta 2D, Corte X-Z, Corte Y-Z e Isométrico 30°/30° de forma totalmente independente do motor BIM 3D/WebGL, com exportação vetorial SVG e impressão direta.' },
  { step: 9, module: 'Normas & Motor 2027.2', action: 'Normas separadas, Hardy-Cross independente e Painel Final', details: 'O motor hidráulico 2027.2-NR-HC-IND acopla a curva real H(Q) da bomba, elimina descarga artificial em P ≤ 0, corrige Darcy-Weisbach laminar/transição/turbulento e valida malhas por Hardy-Cross independente (árvore BFS, cordas=0). Na aba "Normas", selecione NFPA 13:2019, ABNT NBR 10897:2020 (Figura 42 / §8.5.4 / §9.4), EN 12845:2015 (§13) ou LPC Rules (boletins TB isolados) e verifique os 10 indicadores independentes do Painel Final de Conformidade (sem média global que oculte bloqueios críticos).' },
];

