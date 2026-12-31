import type { SygmaProjectModel } from '../types/projectModel';
import { FITTING_UNIT_PRICE_EUR, getPipeSpec, PIPE_MATERIALS, SPRINKLER_CATALOG } from './catalog';

export interface BoqLineItem {
  category: 'TUBAGEM' | 'SPRINKLER' | 'ACESSORIO' | 'EQUIPAMENTO' | 'SUPORTE';
  code: string;
  description: string;
  unit: string;
  quantityNet: number;
  wastePct: number;
  quantityTotal: number;
  unitPrice: number;
  subtotal: number;
  origin: string;
  floorBreakdown: Record<string, number>;
}

export interface BarCutPlan {
  material: string;
  dn: number;
  barLengthM: number;
  barsNeeded: number;
  totalUsedM: number;
  totalScrapM: number;
  scrapPct: number;
  bars: Array<{ barIndex: number; cutsM: number[]; scrapM: number }>;
}

export interface BoqReport {
  currency: string;
  priceDate: string;
  items: BoqLineItem[];
  materialSubtotal: number;
  laborEstimate: number;
  totalEstimate: number;
  totalPipeLengthM: number;
  totalPipeWeightKg: number;
  totalHangers: number;
  seismicBracesCount: number;
  riserLengthM: number;
  dropCount: number;
  cutList: Array<{ tag: string; floor: string; material: string; dn: number; lengthM: number; role: string }>;
  optimizedBars6m: BarCutPlan[];
  totalBars6m: number;
  totalScrapM: number;
  scrapPct: number;
}

const STANDARD_BAR_LENGTH_M = 6.0;

/**
 * First-Fit Decreasing (FFD) 1D bin packing for stocklisting commercial 6.0 m pipe bars.
 * Segments longer than 6.0 m are split into 6.0 m full lengths + remainder before packing.
 */
export function packPipesInto6mBars(
  cutList: BoqReport['cutList'],
  barLengthM = STANDARD_BAR_LENGTH_M
): BarCutPlan[] {
  const groups = new Map<string, { material: string; dn: number; cuts: number[] }>();
  for (const c of cutList) {
    const key = `${c.material}|${c.dn}`;
    if (!groups.has(key)) groups.set(key, { material: c.material, dn: c.dn, cuts: [] });
    let rem = Math.max(0.05, c.lengthM);
    while (rem > barLengthM + 1e-4) {
      groups.get(key)!.cuts.push(barLengthM);
      rem -= barLengthM;
    }
    groups.get(key)!.cuts.push(Number(rem.toFixed(3)));
  }

  const plans: BarCutPlan[] = [];
  for (const g of groups.values()) {
    const sorted = [...g.cuts].sort((a, b) => b - a);
    const bars: Array<{ barIndex: number; cutsM: number[]; scrapM: number }> = [];
    for (const cut of sorted) {
      let placed = false;
      for (const bar of bars) {
        if (bar.scrapM >= cut - 1e-4) {
          bar.cutsM.push(cut);
          bar.scrapM = Math.max(0, Number((bar.scrapM - cut).toFixed(3)));
          placed = true;
          break;
        }
      }
      if (!placed) {
        bars.push({
          barIndex: bars.length + 1,
          cutsM: [cut],
          scrapM: Math.max(0, Number((barLengthM - cut).toFixed(3))),
        });
      }
    }
    const totalUsedM = Number(g.cuts.reduce((s, v) => s + v, 0).toFixed(2));
    const totalStockM = bars.length * barLengthM;
    const totalScrapM = Number(Math.max(0, totalStockM - totalUsedM).toFixed(2));
    plans.push({
      material: g.material,
      dn: g.dn,
      barLengthM,
      barsNeeded: bars.length,
      totalUsedM,
      totalScrapM,
      scrapPct: totalStockM > 0 ? Number(((totalScrapM / totalStockM) * 100).toFixed(1)) : 0,
      bars,
    });
  }
  return plans.sort((a, b) => b.dn - a.dn);
}

const CURRENCY_RATE: Record<'EUR' | 'BRL' | 'USD', number> = {
  EUR: 1,
  BRL: 6.1,
  USD: 1.08,
};

export function generateProjectBoq(project: SygmaProjectModel): BoqReport {
  const cur = project.metadata.currency;
  const fx = CURRENCY_RATE[cur] ?? 1;
  const wastePct = project.metadata.wasteFactorPct ?? 7;
  const laborPct = project.metadata.laborCostPct ?? 28;
  const floorName = (id: string) => project.floors.find((f) => f.id === id)?.code ?? id;

  const pipeGroups = new Map<string, { mat: string; dn: number; matId: SygmaProjectModel['pipes'][number]['material']; len: number; weight: number; byFloor: Record<string, number>; unitPriceEur: number }>();
  const fittingCounts = new Map<string, { type: keyof typeof FITTING_UNIT_PRICE_EUR; dn: number; count: number; byFloor: Record<string, number> }>();
  const cutList: BoqReport['cutList'] = [];

  let totalPipeLengthM = 0;
  let totalPipeWeightKg = 0;

  for (const p of project.pipes) {
    const spec = getPipeSpec(p.material, p.nominalDiameterMm);
    const matInfo = PIPE_MATERIALS[p.material];
    const key = `${p.material}-DN${p.nominalDiameterMm}`;
    const g = pipeGroups.get(key) ?? {
      mat: matInfo.name,
      dn: p.nominalDiameterMm,
      matId: p.material,
      len: 0,
      weight: 0,
      byFloor: {},
      unitPriceEur: spec.pricePerMeterEur,
    };
    g.len += p.lengthM;
    g.weight += p.lengthM * spec.weightKgPerM;
    const fc = floorName(p.floorId);
    g.byFloor[fc] = (g.byFloor[fc] ?? 0) + p.lengthM;
    pipeGroups.set(key, g);

    totalPipeLengthM += p.lengthM;
    totalPipeWeightKg += p.lengthM * spec.weightKgPerM;

    cutList.push({
      tag: p.tag,
      floor: fc,
      material: p.material,
      dn: p.nominalDiameterMm,
      lengthM: p.lengthM,
      role: p.role,
    });

    for (const f of p.fittings) {
      const fKey = `${f.type}-DN${p.nominalDiameterMm}`;
      const fg = fittingCounts.get(fKey) ?? { type: f.type, dn: p.nominalDiameterMm, count: 0, byFloor: {} };
      fg.count += f.count;
      fg.byFloor[fc] = (fg.byFloor[fc] ?? 0) + f.count;
      fittingCounts.set(fKey, fg);
    }
  }

  const items: BoqLineItem[] = [];

  for (const [key, g] of Array.from(pipeGroups.entries()).sort((a, b) => a[1].dn - b[1].dn)) {
    const qtyTotal = g.len * (1 + wastePct / 100);
    const unitPrice = g.unitPriceEur * fx;
    items.push({
      category: 'TUBAGEM',
      code: key,
      description: `${g.mat} — DN${g.dn}`,
      unit: 'm',
      quantityNet: Number(g.len.toFixed(2)),
      wastePct,
      quantityTotal: Number(qtyTotal.toFixed(2)),
      unitPrice: Number(unitPrice.toFixed(2)),
      subtotal: Number((qtyTotal * unitPrice).toFixed(2)),
      origin: 'Tabela base configurável SYGMA (2026-01)',
      floorBreakdown: g.byFloor,
    });
  }

  // Sprinklers grouped by model
  const sprGroups = new Map<string, { model: string; k: number; ori: string; count: number; byFloor: Record<string, number>; priceEur: number }>();
  for (const s of project.sprinklers) {
    const cat = SPRINKLER_CATALOG.find((c) => c.model === s.model);
    const g = sprGroups.get(s.model) ?? {
      model: s.model,
      k: s.kFactorMetric,
      ori: s.orientation,
      count: 0,
      byFloor: {},
      priceEur: cat?.unitPriceEur ?? 18,
    };
    g.count += 1;
    const fc = floorName(s.floorId);
    g.byFloor[fc] = (g.byFloor[fc] ?? 0) + 1;
    sprGroups.set(s.model, g);
  }
  for (const g of sprGroups.values()) {
    const unitPrice = g.priceEur * fx;
    items.push({
      category: 'SPRINKLER',
      code: g.model,
      description: `Sprinkler ${g.model} (K${g.k} metric, ${g.ori})`,
      unit: 'un',
      quantityNet: g.count,
      wastePct: 2,
      quantityTotal: Math.ceil(g.count * 1.02),
      unitPrice: Number(unitPrice.toFixed(2)),
      subtotal: Number((Math.ceil(g.count * 1.02) * unitPrice).toFixed(2)),
      origin: 'Catálogo base SYGMA Fire',
      floorBreakdown: g.byFloor,
    });
  }

  // Fittings
  for (const [key, g] of fittingCounts.entries()) {
    const base = FITTING_UNIT_PRICE_EUR[g.type] ?? 10;
    const sizeMult = g.dn >= 150 ? 2.4 : g.dn >= 100 ? 1.8 : g.dn >= 80 ? 1.4 : g.dn >= 50 ? 1.15 : 1.0;
    const unitPrice = base * sizeMult * fx;
    items.push({
      category: 'ACESSORIO',
      code: key,
      description: `Acessório ${g.type.replace(/_/g, ' ')} — DN${g.dn}`,
      unit: 'un',
      quantityNet: g.count,
      wastePct: 0,
      quantityTotal: g.count,
      unitPrice: Number(unitPrice.toFixed(2)),
      subtotal: Number((g.count * unitPrice).toFixed(2)),
      origin: 'Tabela base acessórios',
      floorBreakdown: g.byFloor,
    });
  }

  // Pipe hangers (1 every 3.5m) + seismic bracing (mains/risers >= DN65)
  const totalHangers = totalPipeLengthM > 0 ? Math.max(project.pipes.length, Math.ceil(totalPipeLengthM / 3.5)) : 0;
  const mainsLen = project.pipes.filter((p) => p.nominalDiameterMm >= 65).reduce((s, p) => s + p.lengthM, 0);
  const seismicBracesCount = mainsLen > 0 ? Math.max(2, Math.ceil(mainsLen / 12) + Math.ceil(mainsLen / 24)) : 0;
  const riserLengthM = Number(project.pipes.filter((p) => p.role === 'RISER').reduce((s, p) => s + p.lengthM, 0).toFixed(2));
  const dropCount = project.pipes.filter((p) => p.role === 'DROP').length;

  const hangerPrice = 11.5 * fx;
  if (totalHangers > 0) {
    items.push({
      category: 'SUPORTE',
      code: 'SUP-ISO-3.5',
      description: 'Suporte / abraçadeira com varão roscado (1 / 3.5 m)',
      unit: 'un',
      quantityNet: totalHangers,
      wastePct: 0,
      quantityTotal: totalHangers,
      unitPrice: Number(hangerPrice.toFixed(2)),
      subtotal: Number((totalHangers * hangerPrice).toFixed(2)),
      origin: 'Estimativa geométrica',
      floorBreakdown: {},
    });
  }
  if (seismicBracesCount > 0) {
    const bracePrice = 44 * fx;
    items.push({
      category: 'SUPORTE',
      code: 'SUP-SISM-DN65',
      description: 'Contraventamento sísmico lateral/longitudinal (condutas ≥ DN65)',
      unit: 'un',
      quantityNet: seismicBracesCount,
      wastePct: 0,
      quantityTotal: seismicBracesCount,
      unitPrice: Number(bracePrice.toFixed(2)),
      subtotal: Number((seismicBracesCount * bracePrice).toFixed(2)),
      origin: 'Estimativa indicativa NFPA 13 §18',
      floorBreakdown: {},
    });
  }

  // Main equipment: Pump + Reservoir
  const pumpUnit = (project.pump.driverType === 'DIESEL' ? 19500 : 12800) * fx;
  items.push({
    category: 'EQUIPAMENTO',
    code: 'EQ-PUMP',
    description: `Conjunto Bomba Incêndio ${project.pump.model} (${project.pump.ratedFlowLmin} L/min @ ${project.pump.ratedHeadM} m)`,
    unit: 'cj',
    quantityNet: 1,
    wastePct: 0,
    quantityTotal: 1,
    unitPrice: Number(pumpUnit.toFixed(2)),
    subtotal: Number(pumpUnit.toFixed(2)),
    origin: 'Referência indicativa (não cotação vinculativa)',
    floorBreakdown: {},
  });

  const tankUnit = Math.max(6500, project.reservoir.usableVolumeM3 * 220) * fx;
  items.push({
    category: 'EQUIPAMENTO',
    code: 'EQ-TANK',
    description: `Reservatório Reserva de Incêndio (${project.reservoir.usableVolumeM3.toFixed(0)} m³ úteis)`,
    unit: 'un',
    quantityNet: 1,
    wastePct: 0,
    quantityTotal: 1,
    unitPrice: Number(tankUnit.toFixed(2)),
    subtotal: Number(tankUnit.toFixed(2)),
    origin: 'Referência indicativa (não cotação vinculativa)',
    floorBreakdown: {},
  });

  const optimizedBars6m = packPipesInto6mBars(cutList, STANDARD_BAR_LENGTH_M);
  const totalBars6m = optimizedBars6m.reduce((s, p) => s + p.barsNeeded, 0);
  const totalScrapM = Number(optimizedBars6m.reduce((s, p) => s + p.totalScrapM, 0).toFixed(2));
  const totalStockM = totalBars6m * STANDARD_BAR_LENGTH_M;
  const scrapPct = totalStockM > 0 ? Number(((totalScrapM / totalStockM) * 100).toFixed(1)) : 0;

  const materialSubtotal = items.reduce((acc, it) => acc + it.subtotal, 0);
  const laborEstimate = (materialSubtotal * laborPct) / 100;

  return {
    currency: cur,
    priceDate: '2026-01 (preços configuráveis de referência)',
    items,
    materialSubtotal: Number(materialSubtotal.toFixed(2)),
    laborEstimate: Number(laborEstimate.toFixed(2)),
    totalEstimate: Number((materialSubtotal + laborEstimate).toFixed(2)),
    totalPipeLengthM: Number(totalPipeLengthM.toFixed(2)),
    totalPipeWeightKg: Number(totalPipeWeightKg.toFixed(1)),
    totalHangers,
    seismicBracesCount,
    riserLengthM,
    dropCount,
    cutList,
    optimizedBars6m,
    totalBars6m,
    totalScrapM,
    scrapPct,
  };
}

export function boqToCsv(boq: BoqReport): string {
  const header = ['Categoria', 'Código', 'Descrição', 'Un', 'Qtd Líq.', 'Desp.%', 'Qtd Total', `Preço Un. (${boq.currency})`, `Subtotal (${boq.currency})`, 'Origem'];
  const rows = boq.items.map((it) => [
    it.category,
    it.code,
    `"${it.description.replace(/"/g, '""')}"`,
    it.unit,
    it.quantityNet,
    it.wastePct,
    it.quantityTotal,
    it.unitPrice,
    it.subtotal,
    `"${it.origin}"`,
  ]);
  return [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
}

function escapeXml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Generates a real Excel-compatible SpreadsheetML (.xls) workbook with two worksheets:
 * 1) Mapa de Quantidades (BOQ)
 * 2) Plano de Corte 6m (Stocklisting FFD)
 */
export function boqToExcelSpreadsheet(boq: BoqReport, projectName = 'SYGMA'): string {
  const boqRows = boq.items
    .map(
      (i) =>
        `<Row>` +
        `<Cell><Data ss:Type="String">${escapeXml(i.category)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(i.code)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(i.description)}</Data></Cell>` +
        `<Cell><Data ss:Type="String">${escapeXml(i.unit)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${i.quantityNet.toFixed(2)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${i.wastePct.toFixed(1)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${i.quantityTotal.toFixed(2)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${i.unitPrice.toFixed(2)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${i.subtotal.toFixed(2)}</Data></Cell>` +
        `</Row>`
    )
    .join('');

  const cutRows = boq.optimizedBars6m
    .map(
      (p) =>
        `<Row>` +
        `<Cell><Data ss:Type="String">${escapeXml(p.material)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${p.dn}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${p.barLengthM.toFixed(2)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${p.barsNeeded}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${p.totalUsedM.toFixed(2)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${p.totalScrapM.toFixed(2)}</Data></Cell>` +
        `<Cell><Data ss:Type="Number">${p.scrapPct.toFixed(1)}</Data></Cell>` +
        `</Row>`
    )
    .join('');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/></Style>
    <Style ss:ID="tot"><Font ss:Bold="1"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/></Style>
  </Styles>
  <Worksheet ss:Name="BOQ - ${escapeXml(projectName.replace(/[:\\/?*[\]]/g, '').slice(0, 20))}">
    <Table>
      <Row ss:StyleID="hdr">
        <Cell><Data ss:Type="String">Categoria</Data></Cell>
        <Cell><Data ss:Type="String">Codigo</Data></Cell>
        <Cell><Data ss:Type="String">Descricao</Data></Cell>
        <Cell><Data ss:Type="String">Un</Data></Cell>
        <Cell><Data ss:Type="String">Qtd Liq.</Data></Cell>
        <Cell><Data ss:Type="String">Desp. (%)</Data></Cell>
        <Cell><Data ss:Type="String">Qtd Total</Data></Cell>
        <Cell><Data ss:Type="String">Preco Un. (${boq.currency})</Data></Cell>
        <Cell><Data ss:Type="String">Subtotal (${boq.currency})</Data></Cell>
      </Row>
      ${boqRows}
      <Row ss:StyleID="tot">
        <Cell><Data ss:Type="String">TOTAL</Data></Cell><Cell/><Cell><Data ss:Type="String">Subtotal Materiais</Data></Cell><Cell/><Cell/><Cell/><Cell/><Cell/>
        <Cell><Data ss:Type="Number">${boq.materialSubtotal.toFixed(2)}</Data></Cell>
      </Row>
      <Row ss:StyleID="tot">
        <Cell><Data ss:Type="String">MO</Data></Cell><Cell/><Cell><Data ss:Type="String">Mao de Obra Estimada</Data></Cell><Cell/><Cell/><Cell/><Cell/><Cell/>
        <Cell><Data ss:Type="Number">${boq.laborEstimate.toFixed(2)}</Data></Cell>
      </Row>
      <Row ss:StyleID="tot">
        <Cell><Data ss:Type="String">GERAL</Data></Cell><Cell/><Cell><Data ss:Type="String">TOTAL ESTIMADO (${boq.currency})</Data></Cell><Cell/><Cell/><Cell/><Cell/><Cell/>
        <Cell><Data ss:Type="Number">${boq.totalEstimate.toFixed(2)}</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Plano Corte 6m">
    <Table>
      <Row ss:StyleID="hdr">
        <Cell><Data ss:Type="String">Material</Data></Cell>
        <Cell><Data ss:Type="String">DN (mm)</Data></Cell>
        <Cell><Data ss:Type="String">Barra (m)</Data></Cell>
        <Cell><Data ss:Type="String">Barras 6m</Data></Cell>
        <Cell><Data ss:Type="String">Comp. Util (m)</Data></Cell>
        <Cell><Data ss:Type="String">Sobra (m)</Data></Cell>
        <Cell><Data ss:Type="String">Perda (%)</Data></Cell>
      </Row>
      ${cutRows}
    </Table>
  </Worksheet>
</Workbook>`;
}
