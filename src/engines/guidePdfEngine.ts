import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ComplianceCheckItem, SygmaProjectModel } from '../types/projectModel';
import {
  AUDIT_CHECKLIST_PHASES,
  BULB_TEMPERATURE_TABLE,
  DESIGNER_TIPS_LIST,
  FIRE_EMERGENCY_PROTOCOL,
  HEAD_LOSS_COMPONENTS,
  HIGH_PILED_CRITERIA_MATRIX,
  HIGH_PILED_STEPS,
  HYDRANT_GUIDELINES,
  HYDRANT_SYSTEM_TYPES,
  HYDRANT_TOPOLOGIES,
  INSPECTION_SCHEDULE_TABLE,
  MOST_USED_DAILY,
  NFPA20_GOLDEN_RULE,
  NFPA20_PUMP_SKID_COMPONENTS,
  OM_RESPONSIBILITIES,
  PREVENTIVE_MAINTENANCE_ITEMS,
  RACK_DATA_CHECKLIST_11,
  REQUIRED_SITE_DOCUMENTS,
  SPRINKLER_APPLICATIONS,
  SPRINKLER_ORIENTATIONS,
  SPRINKLER_RESPONSES,
  SPRINKLER_TIPS,
  STEP_BY_STEP_USER_MANUAL,
} from '../data/engineeringGuideData';

export interface LiveProjectSnapshot {
  totalSprinklers: number;
  totalPipes: number;
  nonOrthogonalPipes: number;
  hydraulicValid: boolean;
  converged: boolean;
  totalDemandLmin: number | null;
  maxVelocityMs: number | null;
  auditItems: ComplianceCheckItem[];
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof last?.finalY === 'number' ? last.finalY : fallback;
}

function ensureSpace(doc: jsPDF, y: number, needed: number, headerFn: (title: string) => void, sectionLabel: string): number {
  if (y + needed > 278) {
    doc.addPage();
    headerFn(sectionLabel);
    return 24;
  }
  return y;
}

function drawSectionBanner(doc: jsPDF, y: number, numLabel: string, title: string, accent: [number, number, number]): number {
  doc.setFillColor(15, 23, 42);
  doc.rect(14, y, 182, 9.5, 'F');
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.rect(14, y, 2.5, 9.5, 'F');
  doc.setTextColor(accent[0], accent[1], accent[2]);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(numLabel, 19.5, y + 6.2);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10.5);
  doc.text(title, 36, y + 6.3);
  doc.setFont('helvetica', 'normal');
  return y + 13;
}

function drawSubTitle(doc: jsPDF, y: number, title: string): number {
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, y);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(14, y + 1.5, 196, y + 1.5);
  doc.setFont('helvetica', 'normal');
  return y + 5.5;
}

function drawBulletList(
  doc: jsPDF,
  y: number,
  items: string[],
  headerFn: (title: string) => void,
  sectionLabel: string,
  fontSize = 8
): number {
  doc.setFontSize(fontSize);
  doc.setTextColor(30, 41, 59);
  for (const item of items) {
    const wrapped = doc.splitTextToSize(`• ${item}`, 178) as string[];
    y = ensureSpace(doc, y, wrapped.length * 3.8 + 2, headerFn, sectionLabel);
    doc.text(wrapped, 16, y);
    y += wrapped.length * 3.8 + 1.4;
  }
  return y + 1.5;
}

export function generateCompleteGuideAndManualPdf(
  project: SygmaProjectModel,
  checkedIds: Record<string, boolean>,
  live: LiveProjectSnapshot
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const dateStr = new Date().toLocaleDateString('pt-BR');
  const totalItems = AUDIT_CHECKLIST_PHASES.reduce((acc, p) => acc + p.items.length, 0);
  const doneItems = AUDIT_CHECKLIST_PHASES.reduce(
    (acc, p) => acc + p.items.filter((i) => Boolean(checkedIds[i.id])).length,
    0
  );

  const drawHeader = (sectionTitle: string) => {
    doc.setFillColor(11, 15, 23);
    doc.rect(0, 0, 210, 14, 'F');
    doc.setFillColor(220, 38, 38);
    doc.rect(0, 14, 210, 0.9, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('SYGMA SPRINKCAD AI PRO 2027 — GUIA DE ENGENHARIA, AUDITORIA & MANUAL O&M', 14, 9);
    doc.setTextColor(203, 213, 225);
    doc.setFont('helvetica', 'normal');
    doc.text(sectionTitle, 196, 9, { align: 'right' });
  };

  // ==================== COVER PAGE ====================
  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, 210, 297, 'F');
  doc.setFillColor(220, 38, 38);
  doc.rect(0, 0, 210, 4.5, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 4.5, 210, 1.5, 'F');

  doc.setTextColor(248, 113, 113);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('DOCUMENTAÇÃO TÉCNICA DE REFERÊNCIA · NFPA 13 · NBR 10897 · NBR 13714 · NFPA 25', 18, 42);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(23);
  doc.text('Guia Orientativo Completo,', 18, 60);
  doc.text('Auditoria & Manual do Usuário', 18, 71);

  doc.setFontSize(12.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text('Redes de Sprinklers (incluindo High-Piled Storage) e Sistemas de Hidrantes', 18, 84);

  // Metadata card
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(51, 65, 85);
  doc.roundedRect(18, 102, 174, 48, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text('PROJETO ATIVO ASSOCIADO', 25, 112);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(project.metadata.name || 'Projeto sem título', 25, 120);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Norma base: ${project.metadata.standard}  |  Método: ${project.metadata.hydraulicMethod}`, 25, 129);
  doc.text(`Elementos no modelo: ${live.totalSprinklers} sprinklers · ${live.totalPipes} trechos · ${live.nonOrthogonalPipes} diagonais`, 25, 136);
  doc.text(`Checklist de Auditoria: ${doneItems}/${totalItems} itens verificados  |  Emissão: ${dateStr}`, 25, 143);

  // TOC
  doc.setTextColor(56, 189, 248);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('SUMÁRIO EXECUTIVO', 18, 172);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(226, 232, 240);
  const toc = [
    'PARTE I — GUIA ORIENTATIVO COMPLETO PARA PROJETISTAS',
    '   1. Classificação e Seleção de Sprinklers (Orientação, Resposta, Aplicação e Ampolas)',
    '   2. Projeto de Sprinklers em Depósitos / Armazéns (High-Piled Storage — 7 Etapas)',
    '   3. Redes de Hidrantes e Mangotinhos (NBR 13714 — Topologias e Tipos 1, 2 e 3)',
    '   4. Perdas de Carga Obrigatórias no Memorial Hidráulico',
    'PARTE II — CHECKLIST DE AUDITORIA E REVISÃO DO SISTEMA',
    '   5. Auditoria Automática do Projeto Ativo (Modelo CAD/Hidráulico)',
    '   6. Checklist Completo: Pré-Projeto, Durante o Projeto e Entrega Final',
    'PARTE III — MANUAL DO USUÁRIO (OPERAÇÃO E MANUTENÇÃO)',
    '   7. Responsabilidades, Inspeções Periódicas e Manutenção Preventiva',
    '   8. Protocolo de Ações em Caso de Incêndio e Recomposição',
    '   9. Documentação Obrigatória na Edificação',
  ];
  toc.forEach((line, idx) => {
    const isPart = line.startsWith('PARTE');
    doc.setFont('helvetica', isPart ? 'bold' : 'normal');
    doc.setTextColor(isPart ? 248 : 203, isPart ? 113 : 213, isPart ? 113 : 225);
    doc.text(line, 18, 183 + idx * 7.5);
  });

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('SYGMA AIS — Artificial Intelligence Systems · Direção Técnica: Prof. Sérgio Araújo', 18, 282);

  // ==================== PART I: DESIGNER GUIDE ====================
  doc.addPage();
  let label = 'Parte I — Guia do Projetista';
  drawHeader(label);
  let y = 22;

  y = drawSectionBanner(doc, y, 'SEÇÃO 1', 'Classificação e Seleção de Sprinklers (NFPA 13 / NBR 10897)', [56, 189, 248]);

  y = drawSubTitle(doc, y, '1.1 Por Orientação');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Orientação', 'Posição / Defletor', 'Uso Recomendado', 'Observações Práticas']],
    body: SPRINKLER_ORIENTATIONS.map((r) => [r.type, r.position, r.recommendedUse, r.notes]),
    styles: { fontSize: 7.4, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 35) + 5;

  y = ensureSpace(doc, y, 42, drawHeader, label);
  y = drawSubTitle(doc, y, '1.2 Por Resposta e Aplicação');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Tipo de Resposta', 'RTI', 'Aplicação Principal', 'Dica de Engenharia']],
    body: SPRINKLER_RESPONSES.map((r) => [r.type, r.rti, r.application, r.tip]),
    styles: { fontSize: 7.4, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 26) + 4;

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Aplicação', 'Característica Técnica', 'Fator K Típico', 'Caso de Uso']],
    body: SPRINKLER_APPLICATIONS.map((r) => [r.type, r.characteristic, r.typicalK, r.useCase]),
    styles: { fontSize: 7.3, cellPadding: 1.9, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.4 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 40) + 5;

  y = ensureSpace(doc, y, 55, drawHeader, label);
  y = drawSubTitle(doc, y, '1.3 Temperatura de Ativação (Cor da Ampola)');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Temperatura Aprox.', 'Classificação', 'Cor da Ampola', 'Aplicação Típica']],
    body: BULB_TEMPERATURE_TABLE.map((r) => [r.tempRange, r.classification, r.colorName, r.typicalUse]),
    styles: { fontSize: 7.5, cellPadding: 2.1, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.6 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 32) + 5;

  y = ensureSpace(doc, y, 30, drawHeader, label);
  y = drawSubTitle(doc, y, '1.4 Mais Usados no Dia a Dia & Dicas Práticas');
  y = drawBulletList(doc, y, MOST_USED_DAILY, drawHeader, label, 7.8);
  y = drawBulletList(doc, y, SPRINKLER_TIPS, drawHeader, label, 7.6);

  // Section 2: High-Piled Storage
  doc.addPage();
  drawHeader(label);
  y = 22;
  y = drawSectionBanner(doc, y, 'SEÇÃO 2', 'Sprinklers em Depósitos / Armazéns (High-Piled Storage)', [245, 158, 11]);

  y = drawSubTitle(doc, y, '2.1 Ordem Prática de Projeto (7 Etapas)');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Etapa', 'Atividade', 'Critério e Detalhamento Prático']],
    body: HIGH_PILED_STEPS.map((s) => [`${s.step}`, s.title, s.detail]),
    columnStyles: { 0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 50, fontStyle: 'bold' } },
    styles: { fontSize: 7.3, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    alternateRowStyles: { fillColor: [255, 251, 235] },
  });
  y = getFinalY(doc, y + 60) + 5;

  y = ensureSpace(doc, y, 50, drawHeader, label);
  y = drawSubTitle(doc, y, '2.2 Matriz de Critérios Obrigatórios (NFPA 13)');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Critério Obrigatório', 'Regra Técnica de Referência', 'Alerta de Projeto']],
    body: HIGH_PILED_CRITERIA_MATRIX.map((c) => [c.criterion, c.technicalRule, c.riskNote]),
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' } },
    styles: { fontSize: 7.1, cellPadding: 1.85, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Section 3: Hydrants NBR 13714 & Section 4: Head Losses
  doc.addPage();
  drawHeader(label);
  y = 22;
  y = drawSectionBanner(doc, y, 'SEÇÃO 3', 'Redes de Hidrantes e Mangotinhos (NBR 13714)', [239, 68, 68]);

  y = drawSubTitle(doc, y, '3.1 Topologias de Rede');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Topologia', 'Confiabilidade', 'Indicação', 'Características Hidráulicas']],
    body: HYDRANT_TOPOLOGIES.map((t) => [t.name, t.reliability, t.bestFor, t.notes]),
    styles: { fontSize: 7.4, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
    alternateRowStyles: { fillColor: [254, 242, 242] },
  });
  y = getFinalY(doc, y + 25) + 5;

  y = drawSubTitle(doc, y, '3.2 Classificação dos Sistemas (Tipos 1, 2 e 3)');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Tipo', 'Mangueira', 'Diâmetro', 'Comp. Máx.', 'Saídas', 'Vazão Mín. Ponto', 'Vazão Total (2)', 'Esguicho Típico']],
    body: HYDRANT_SYSTEM_TYPES.map((h) => [
      h.type,
      h.hoseType,
      h.diameter,
      h.maxLength,
      h.simultaneous,
      h.minFlowPoint,
      h.totalFlow,
      h.nozzle,
    ]),
    styles: { fontSize: 6.9, cellPadding: 1.8, textColor: [30, 41, 59] },
    headStyles: { fillColor: [153, 27, 27], textColor: 255, fontSize: 7 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 25) + 5;

  y = drawSubTitle(doc, y, '3.3 Diretrizes de Diâmetros, Mangueiras, Esguichos e Desempenho');
  y = drawBulletList(doc, y, HYDRANT_GUIDELINES, drawHeader, label, 7.6);

  y = ensureSpace(doc, y, 55, drawHeader, label);
  y += 3;
  y = drawSectionBanner(doc, y, 'SEÇÃO 4', 'Perdas de Carga Obrigatórias no Memorial Hidráulico', [16, 185, 129]);
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Parcela de Perda', 'Equação / Método', 'Componentes a Incluir', 'Limites e Dicas Práticas']],
    body: HEAD_LOSS_COMPONENTS.map((c) => [c.category, c.formulaOrMethod, c.elements, c.limitsAndTips]),
    columnStyles: { 0: { cellWidth: 34, fontStyle: 'bold' } },
    styles: { fontSize: 7.1, cellPadding: 1.9, textColor: [30, 41, 59] },
    headStyles: { fillColor: [6, 78, 59], textColor: 255, fontSize: 7.3 },
    alternateRowStyles: { fillColor: [236, 253, 245] },
  });
  y = getFinalY(doc, y + 40) + 5;

  // Section 4.1: NFPA 20 Pump Room SKID (11 Categories)
  y = ensureSpace(doc, y, 55, drawHeader, label);
  y = drawSectionBanner(doc, y, 'SEÇÃO 4B', 'Casa de Bombas NFPA 20 — Skid Completo (11 Categorias)', [234, 179, 8]);
  doc.setFontSize(7.6);
  doc.setTextColor(153, 27, 27);
  const ruleWrap = doc.splitTextToSize(NFPA20_GOLDEN_RULE, 180) as string[];
  doc.text(ruleWrap, 14, y);
  y += ruleWrap.length * 3.8 + 2.5;
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['#', 'Categoria', 'Componentes Obrigatórios', 'Observação Crítica']],
    body: NFPA20_PUMP_SKID_COMPONENTS.map((c) => [`${c.num}`, c.category, c.components, c.criticalNote]),
    columnStyles: { 0: { cellWidth: 9, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 38, fontStyle: 'bold' } },
    styles: { fontSize: 6.9, cellPadding: 1.75, textColor: [30, 41, 59] },
    headStyles: { fillColor: [113, 63, 18], textColor: 255, fontSize: 7.2 },
    alternateRowStyles: { fillColor: [254, 252, 232] },
  });
  y = getFinalY(doc, y + 40) + 5;

  // Section 4C: 11-Category Rack Data Checklist & Designer Tips
  y = ensureSpace(doc, y, 55, drawHeader, label);
  y = drawSubTitle(doc, y, 'Dados Obrigatórios de Estantes / Racks (11 Seções NFPA 13)');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['#', 'Seção', 'Dados Necessários', 'Impacto no Projeto']],
    body: RACK_DATA_CHECKLIST_11.map((r) => [`${r.num}`, r.section, r.requiredData, r.impact]),
    columnStyles: { 0: { cellWidth: 9, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 36, fontStyle: 'bold' } },
    styles: { fontSize: 6.8, cellPadding: 1.7, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.1 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 40) + 5;

  y = ensureSpace(doc, y, 42, drawHeader, label);
  y = drawSubTitle(doc, y, 'Dicas Práticas do Projetista');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Área', 'Dica', 'Recomendação Prática']],
    body: DESIGNER_TIPS_LIST.map((d) => [d.tag, d.title, d.tip]),
    columnStyles: { 0: { cellWidth: 22, fontStyle: 'bold' }, 1: { cellWidth: 42, fontStyle: 'bold' } },
    styles: { fontSize: 7.1, cellPadding: 1.85, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.3 },
    alternateRowStyles: { fillColor: [240, 249, 255] },
  });

  // ==================== PART II: AUDIT & CHECKLIST ====================
  doc.addPage();
  label = 'Parte II — Auditoria & Checklist';
  drawHeader(label);
  y = 22;
  y = drawSectionBanner(doc, y, 'SEÇÃO 5', 'Auditoria Automática do Projeto Ativo', [56, 189, 248]);

  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Indicador do Modelo', 'Valor Medido', 'Situação']],
    body: [
      ['Sprinklers / Trechos de tubulação', `${live.totalSprinklers} bicos / ${live.totalPipes} trechos`, live.totalPipes > 0 ? 'MODELADO' : 'EM BRANCO'],
      ['Ortogonalidade estrita 90°', `${live.nonOrthogonalPipes} trecho(s) fora de 90°`, live.nonOrthogonalPipes === 0 ? 'CONFORME' : 'CORRIGIR'],
      ['Solver hidráulico', live.hydraulicValid ? (live.converged ? 'Convergido' : 'Não convergido') : 'Pendente recálculo', live.hydraulicValid && live.converged ? 'OK' : 'PENDENTE'],
      ['Vazão total / Velocidade máxima', `${live.totalDemandLmin != null ? `${live.totalDemandLmin.toFixed(1)} L/min` : '—'} / ${live.maxVelocityMs != null ? `${live.maxVelocityMs.toFixed(2)} m/s` : '—'}`, live.maxVelocityMs != null && live.maxVelocityMs <= 5.0 ? 'OK' : 'VERIFICAR'],
      ['Checklist manual concluído', `${doneItems} de ${totalItems} itens`, doneItems === totalItems ? 'COMPLETO' : 'EM ANDAMENTO'],
    ],
    styles: { fontSize: 7.6, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.6 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 32) + 5;

  if (live.auditItems.length > 0) {
    y = drawSubTitle(doc, y, '5.1 Verificações Normativas Automáticas (Última Execução)');
    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [['Norma', 'Regra Auditada', 'Medido', 'Alvo', 'Status']],
      body: live.auditItems.slice(0, 14).map((a) => [a.standard, a.rule, a.measuredValue, a.targetValue, a.status]),
      styles: { fontSize: 6.9, cellPadding: 1.7, textColor: [30, 41, 59] },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    y = getFinalY(doc, y + 30) + 5;
  }

  y = ensureSpace(doc, y, 40, drawHeader, label);
  y = drawSectionBanner(doc, y, 'SEÇÃO 6', 'Checklist Completo de Auditoria e Revisão (3 Fases)', [220, 38, 38]);
  for (const phase of AUDIT_CHECKLIST_PHASES) {
    y = ensureSpace(doc, y, 32, drawHeader, label);
    y = drawSubTitle(doc, y, phase.title);
    autoTable(doc, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [['OK', 'Categoria', 'Item de Verificação', 'Referência']],
      body: phase.items.map((item) => [
        checkedIds[item.id] ? '✓' : '☐',
        item.category,
        `${item.critical ? '[CRÍTICO] ' : ''}${item.text}`,
        item.normRef,
      ]),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 30, fontStyle: 'bold' },
        3: { cellWidth: 28 },
      },
      styles: { fontSize: 7.0, cellPadding: 1.7, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    y = getFinalY(doc, y + 25) + 4;
  }

  // ==================== PART III: USER MANUAL (O&M) ====================
  doc.addPage();
  label = 'Parte III — Manual do Usuário (O&M)';
  drawHeader(label);
  y = 22;
  y = drawSectionBanner(doc, y, 'SEÇÃO 7', 'Manual do Usuário — Operação, Responsabilidades & ITM', [16, 185, 129]);

  y = drawSubTitle(doc, y, '7.1 Responsabilidades Legais e Operacionais');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Ator / Função', 'Escopo', 'Principais Obrigações']],
    body: OM_RESPONSIBILITIES.map((r) => [r.role, r.summary, r.duties.map((d) => `• ${d}`).join('\n')]),
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' }, 1: { cellWidth: 42 } },
    styles: { fontSize: 7.1, cellPadding: 1.9, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.3 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 40) + 5;

  y = ensureSpace(doc, y, 50, drawHeader, label);
  y = drawSubTitle(doc, y, '7.2 Cronograma de Inspeções e Testes Periódicos (NFPA 25 / NBR 13714)');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Periodicidade', 'Subsistema', 'Atividade de ITM', 'Critério de Aceitação', 'Norma']],
    body: INSPECTION_SCHEDULE_TABLE.map((i) => [i.frequency, i.subsystem, i.activity, i.criteria, i.ref]),
    columnStyles: { 0: { cellWidth: 22, fontStyle: 'bold' }, 4: { cellWidth: 22 } },
    styles: { fontSize: 6.9, cellPadding: 1.8, textColor: [30, 41, 59] },
    headStyles: { fillColor: [6, 78, 59], textColor: 255, fontSize: 7.1 },
    alternateRowStyles: { fillColor: [236, 253, 245] },
  });
  y = getFinalY(doc, y + 45) + 5;

  y = ensureSpace(doc, y, 42, drawHeader, label);
  y = drawSubTitle(doc, y, '7.3 Plano de Manutenção Preventiva por Subsistema');
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Subsistema', 'Ações Preventivas Obrigatórias']],
    body: PREVENTIVE_MAINTENANCE_ITEMS.map((m) => [m.system, m.actions.map((a) => `• ${a}`).join('\n')]),
    columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' } },
    styles: { fontSize: 7.3, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });
  y = getFinalY(doc, y + 32) + 5;

  y = ensureSpace(doc, y, 50, drawHeader, label);
  y = drawSectionBanner(doc, y, 'SEÇÃO 8', 'Protocolo de Ações em Caso de Incêndio & Recomposição', [239, 68, 68]);
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Etapa da Emergência', 'Procedimentos Obrigatórios']],
    body: FIRE_EMERGENCY_PROTOCOL.map((p) => [p.phase, p.steps.map((s) => `• ${s}`).join('\n')]),
    columnStyles: { 0: { cellWidth: 44, fontStyle: 'bold' } },
    styles: { fontSize: 7.3, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [153, 27, 27], textColor: 255, fontSize: 7.4 },
    alternateRowStyles: { fillColor: [254, 242, 242] },
  });
  y = getFinalY(doc, y + 35) + 5;

  y = ensureSpace(doc, y, 42, drawHeader, label);
  y = drawSectionBanner(doc, y, 'SEÇÃO 9', 'Documentação Obrigatória que Deve Permanecer na Edificação', [56, 189, 248]);
  y = drawBulletList(doc, y, REQUIRED_SITE_DOCUMENTS, drawHeader, label, 7.8);

  y = ensureSpace(doc, y, 50, drawHeader, label);
  y = drawSectionBanner(doc, y, 'SEÇÃO 10', 'Manual Passo a Passo — Uso do SYGMA SprinkCAD AI Pro', [37, 99, 235]);
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [['Passo', 'Módulo', 'Ação', 'Como Executar']],
    body: STEP_BY_STEP_USER_MANUAL.map((s) => [`${s.step}`, s.module, s.action, s.details]),
    columnStyles: { 0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 32, fontStyle: 'bold' }, 2: { cellWidth: 42, fontStyle: 'bold' } },
    styles: { fontSize: 7.1, cellPadding: 1.9, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.3 },
    alternateRowStyles: { fillColor: [239, 246, 255] },
  });

  // Page numbering footer on all pages except cover
  const pageCount = doc.getNumberOfPages();
  for (let p = 2; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, 286, 196, 286);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`Emitido em ${dateStr} · Revisão Técnica obrigatória por engenheiro habilitado / AHJ`, 14, 290.5);
    doc.text(`Página ${p - 1} de ${pageCount - 1}`, 196, 290.5, { align: 'right' });
  }

  doc.save(`SYGMA_Guia_Auditoria_Manual_OM_${dateStr.replace(/\//g, '-')}.pdf`);
}

export function exportGuideAndManualMarkdown(
  project: SygmaProjectModel,
  checkedIds: Record<string, boolean>,
  live: LiveProjectSnapshot
): void {
  const dateStr = new Date().toLocaleDateString('pt-BR');
  const lines: string[] = [
    '# GUIA ORIENTATIVO COMPLETO, AUDITORIA & MANUAL DO USUÁRIO',
    '**Redes de Sprinklers (incluindo High-Piled Storage) e Sistemas de Hidrantes (NBR 13714)**',
    `> SYGMA SprinkCAD AI Pro 2027 · Projeto ativo: **${project.metadata.name}** · Emitido em ${dateStr}`,
    '',
    '---',
    '',
    '## PARTE I — GUIA ORIENTATIVO COMPLETO PARA PROJETISTAS',
    '',
    '### 1. Classificação e Seleção de Sprinklers',
    '',
    '#### Por Orientação',
    '| Orientação | Posição / Defletor | Uso Recomendado | Observações |',
    '|---|---|---|---|',
    ...SPRINKLER_ORIENTATIONS.map((r) => `| ${r.type} | ${r.position} | ${r.recommendedUse} | ${r.notes} |`),
    '',
    '#### Por Resposta',
    '| Resposta | RTI | Aplicação | Dica |',
    '|---|---|---|---|',
    ...SPRINKLER_RESPONSES.map((r) => `| ${r.type} | ${r.rti} | ${r.application} | ${r.tip} |`),
    '',
    '#### Por Aplicação',
    '| Aplicação | Característica | Fator K Típico | Uso |',
    '|---|---|---|---|',
    ...SPRINKLER_APPLICATIONS.map((r) => `| ${r.type} | ${r.characteristic} | ${r.typicalK} | ${r.useCase} |`),
    '',
    '#### Por Temperatura de Ativação (Cor da Ampola)',
    '| Temperatura | Classificação | Cor da Ampola | Aplicação Típica |',
    '|---|---|---|---|',
    ...BULB_TEMPERATURE_TABLE.map((r) => `| ${r.tempRange} | ${r.classification} | ${r.colorName} | ${r.typicalUse} |`),
    '',
    '#### Mais Usados no Dia a Dia',
    ...MOST_USED_DAILY.map((m) => `- ${m}`),
    '',
    '#### Dicas Práticas',
    ...SPRINKLER_TIPS.map((t) => `- ${t}`),
    '',
    '### 2. Projeto de Sprinklers em Depósitos / Armazéns (High-Piled Storage)',
    '',
    '#### Ordem Prática de Projeto (7 Etapas)',
    ...HIGH_PILED_STEPS.map((s) => `${s.step}. **${s.title}:** ${s.detail}`),
    '',
    '#### Critérios Obrigatórios (NFPA 13)',
    '| Critério | Regra Técnica | Alerta |',
    '|---|---|---|',
    ...HIGH_PILED_CRITERIA_MATRIX.map((c) => `| ${c.criterion} | ${c.technicalRule} | ${c.riskNote} |`),
    '',
    '### 3. Redes de Hidrantes (NBR 13714)',
    '',
    '#### Topologias',
    '| Topologia | Confiabilidade | Indicação | Notas |',
    '|---|---|---|---|',
    ...HYDRANT_TOPOLOGIES.map((t) => `| ${t.name} | ${t.reliability} | ${t.bestFor} | ${t.notes} |`),
    '',
    '#### Tipos de Sistema',
    '| Tipo | Mangueira | Diâmetro | Comp. Máx. | Saídas | Vazão Mín. Ponto | Vazão Total (2) | Esguicho |',
    '|---|---|---|---|---|---|---|---|',
    ...HYDRANT_SYSTEM_TYPES.map((h) => `| ${h.type} | ${h.hoseType} | ${h.diameter} | ${h.maxLength} | ${h.simultaneous} | ${h.minFlowPoint} | ${h.totalFlow} | ${h.nozzle} |`),
    '',
    '#### Diretrizes Obrigatórias',
    ...HYDRANT_GUIDELINES.map((g) => `- ${g}`),
    '',
    '### 4. Perdas de Carga a Calcular no Memorial',
    '| Parcela | Método / Fórmula | Componentes | Limites / Dicas |',
    '|---|---|---|---|',
    ...HEAD_LOSS_COMPONENTS.map((c) => `| ${c.category} | ${c.formulaOrMethod} | ${c.elements} | ${c.limitsAndTips} |`),
    '',
    '---',
    '',
    '## PARTE II — CHECKLIST DE AUDITORIA E REVISÃO COMPLETA',
    '',
    `### Auditoria Rápida do Projeto Ativo (${project.metadata.name})`,
    `- Sprinklers: **${live.totalSprinklers}** | Trechos: **${live.totalPipes}** | Fora de 90°: **${live.nonOrthogonalPipes}**`,
    `- Cálculo hidráulico: **${live.hydraulicValid ? (live.converged ? 'Convergido' : 'Não convergido') : 'Pendente'}**`,
    `- Vazão total: **${live.totalDemandLmin != null ? `${live.totalDemandLmin.toFixed(1)} L/min` : '—'}** | Velocidade máx.: **${live.maxVelocityMs != null ? `${live.maxVelocityMs.toFixed(2)} m/s` : '—'}**`,
    '',
    ...AUDIT_CHECKLIST_PHASES.flatMap((phase) => [
      `### ${phase.title}`,
      ...phase.items.map(
        (i) => `- [${checkedIds[i.id] ? 'x' : ' '}] **${i.category}** (${i.normRef})${i.critical ? ' [CRÍTICO]' : ''}: ${i.text}`
      ),
      '',
    ]),
    '---',
    '',
    '## PARTE III — MANUAL DO USUÁRIO (OPERAÇÃO E MANUTENÇÃO)',
    '',
    '### Responsabilidades',
    ...OM_RESPONSIBILITIES.flatMap((r) => [
      `#### ${r.role}`,
      r.summary,
      ...r.duties.map((d) => `- ${d}`),
      '',
    ]),
    '### Inspeções e Testes Periódicos (ITM)',
    '| Periodicidade | Subsistema | Atividade | Critério | Referência |',
    '|---|---|---|---|---|',
    ...INSPECTION_SCHEDULE_TABLE.map((i) => `| ${i.frequency} | ${i.subsystem} | ${i.activity} | ${i.criteria} | ${i.ref} |`),
    '',
    '### Manutenção Preventiva',
    ...PREVENTIVE_MAINTENANCE_ITEMS.flatMap((m) => [
      `#### ${m.system}`,
      ...m.actions.map((a) => `- ${a}`),
      '',
    ]),
    '### Ações em Caso de Incêndio e Recomposição',
    ...FIRE_EMERGENCY_PROTOCOL.flatMap((p) => [
      `#### ${p.phase}`,
      ...p.steps.map((s) => `- ${s}`),
      '',
    ]),
    '### Documentação Obrigatória na Edificação',
    ...REQUIRED_SITE_DOCUMENTS.map((d) => `- ${d}`),
    '',
    '### Casa de Bombas NFPA 20 — Skid Completo (11 Categorias)',
    `> ${NFPA20_GOLDEN_RULE}`,
    '',
    '| # | Categoria | Componentes | Observação Crítica |',
    '|---|---|---|---|',
    ...NFPA20_PUMP_SKID_COMPONENTS.map((c) => `| ${c.num} | ${c.category} | ${c.components} | ${c.criticalNote} |`),
    '',
    '### Checklist de Dados de Estantes / Racks (11 Seções NFPA 13)',
    '| # | Seção | Dados Necessários | Impacto no Projeto |',
    '|---|---|---|---|',
    ...RACK_DATA_CHECKLIST_11.map((r) => `| ${r.num} | ${r.section} | ${r.requiredData} | ${r.impact} |`),
    '',
    '### Dicas Práticas do Projetista',
    ...DESIGNER_TIPS_LIST.map((d) => `- **[${d.tag}] ${d.title}:** ${d.tip}`),
    '',
    '### Manual Passo a Passo — Uso do Software',
    ...STEP_BY_STEP_USER_MANUAL.map((s) => `${s.step}. **${s.module} — ${s.action}:** ${s.details}`),
    '',
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SYGMA_Guia_Auditoria_Manual_OM_${dateStr.replace(/\//g, '-')}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
