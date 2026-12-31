import React, { useState } from 'react';
import { BookOpen, Download, CheckCircle2, AlertTriangle, Info, Layers, Compass, Gauge } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { generateIllustratedManualPdf } from '../engines/cadIoEngine';

const IMG_CAD_IMPORT = '/src/assets/images/manual_cad_import_scale_1798712015606.jpg';
const IMG_HYDRAULICS = '/src/assets/images/manual_hydraulics_curves_1798712014929.jpg';
const IMG_MULTIFLOOR = '/src/assets/images/manual_multifloor_bim_1798712014935.jpg';

export const ManualView: React.FC = () => {
  const { project, setToast } = useProjectStore();
  const [exporting, setExporting] = useState(false);

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      await generateIllustratedManualPdf(project, {
        cadImport: IMG_CAD_IMPORT,
        hydraulics: IMG_HYDRAULICS,
        multifloor: IMG_MULTIFLOOR,
      });
      setToast({ text: 'Manual Técnico Ilustrado (PDF) exportado com sucesso.', tone: 'success' });
    } catch {
      setToast({ text: 'Não foi possível gerar o manual PDF.', tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0B0F17] p-5">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#1E293B]">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#38BDF8] text-xs font-mono">
              <BookOpen className="w-4 h-4" />
              MANUAL TÉCNICO OFICIAL · EDIÇÃO 2027
            </div>
            <h1 className="text-xl font-bold text-white">SYGMA SprinkCAD AI — Guia Completo de Engenharia</h1>
            <p className="text-xs text-[#94A3B8]">
              SYGMA AIS — ARTIFICIAL INTELLIGENCE SYSTEMS · Direção Técnica: Prof. Sérgio Araújo · Motor Hidráulico 2027.1-NR-HC
            </p>
          </div>
          <button
            onClick={handleExportPdf}
            disabled={exporting}
            className="flex items-center gap-2 px-4 py-2 rounded bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'A gerar PDF...' : 'Exportar Manual PDF Ilustrado'}
          </button>
        </div>

        {/* Chapter 1 */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-white">1. Importação de Planta CAD, Calibração por 2 Pontos e Zonas Poligonais</h2>
          </div>
          <figure className="rounded-lg overflow-hidden border border-[#1E293B] bg-[#0F1623]">
            <img src={IMG_CAD_IMPORT} alt="Diagrama de importação CAD, calibração por 2 pontos e zona poligonal" className="w-full h-auto block" />
            <figcaption className="px-4 py-2.5 text-[11px] text-[#94A3B8] border-t border-[#1E293B]">
              Figura 1 — Planta importada com calibração de escala por 2 pontos (12,50 m), região de implantação poligonal e rede ortogonal estritamente a 90°.
            </figcaption>
          </figure>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#CBD5E1] leading-relaxed">
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
              <h3 className="font-semibold text-white">1.1 Início sem Exemplo & Escala</h3>
              <p>O software inicia propositadamente em branco na aba <strong>Arquitetura</strong>. Importe ficheiros <strong>DXF</strong> (<code className="font-mono text-[#38BDF8]">LINE / LWPOLYLINE</code>) com seleção de unidade (<code className="font-mono">m / cm / mm</code>) ou imagens base <strong>PNG / JPEG</strong>.</p>
              <p>Para escalar com precisão, clique em <strong>Calibrar 2 Pontos no CAD</strong>, marque dois pontos de dimensão conhecida na planta e informe a distância real em metros. O método funciona tanto para imagens quanto para DXF vetorial.</p>
            </div>
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
              <h3 className="font-semibold text-white">1.2 Zona Retangular ou Poligonal</h3>
              <p>Use a ferramenta <strong>Zona</strong> para retângulos rápidos ou <strong>Zona Poligonal</strong> para contornos irregulares (múltiplos cliques fechando com duplo-clique, <kbd className="px-1 rounded bg-[#1E293B]">Enter</kbd> ou clique próximo do 1.º vértice).</p>
              <p>A distribuição automática de sprinklers respeita estritamente o interior do polígono (<code className="font-mono">pointInPolygon</code>) e realiza afastamento lateral automático de vigas estruturais.</p>
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#064E3B]/25 border border-[#10B981]/40 text-xs text-[#A7F3D0] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Regra Estrita de 90° Ortogonal:</strong> Toda tubagem criada (automática, manual, desvios de colisões ou exportação DXF) mantém exclusivamente alinhamentos a 0°, 90° (plano XY) ou vertical pura (eixo Z). Trechos desenhados na diagonal são convertidos automaticamente em dois trechos ortogonais ligados por joelho 90°.
            </div>
          </div>
        </section>

        {/* Chapter 2 */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-white">2. Sobreposição de Níveis, Plantas Diferentes e Telhados Inclinados</h2>
          </div>
          <figure className="rounded-lg overflow-hidden border border-[#1E293B] bg-[#0F1623]">
            <img src={IMG_MULTIFLOOR} alt="Vista isométrica de torre apoiada sobre pódio comercial com cobertura duas águas" className="w-full h-auto block" />
            <figcaption className="px-4 py-2.5 text-[11px] text-[#94A3B8] border-t border-[#1E293B]">
              Figura 2 — Modelo multipavimentos com formatos de planta distintos (pódio comercial largo + torre estreita), risers verticais alinhados e cobertura em duas águas.
            </figcaption>
          </figure>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#CBD5E1] leading-relaxed">
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
              <h3 className="font-semibold text-white">Plantas Diferentes por Nível</h3>
              <p>Cada pavimento possui geometria, cota <code className="font-mono">z</code>, pé-direito, planta base e zonas independentes. No CAD 2D, use o seletor <strong>Sobreposição</strong> para projetar outro piso tracejado atrás do atual (mostrando o desnível Δz).</p>
            </div>
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
              <h3 className="font-semibold text-white">Telhado 1 Água / 2 Águas</h3>
              <p>Na aba <strong>Sprinklers</strong>, configure <em>Plana</em>, <em>1 Água</em> ou <em>2 Águas</em>, inclinação em graus e eixo da cumeeira (X ou Y). Cada bico recebe a sua cota <code className="font-mono">z(x,y)</code> real acompanhando o forro, refletida no BIM 3D.</p>
            </div>
            <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-1.5">
              <h3 className="font-semibold text-white">Área Remota & Regra +30%</h3>
              <p>Utilize a ferramenta <strong>Área Remota</strong> no CAD 2D. O sistema compara a área desenhada com o requisito normativo e aplica automaticamente <strong>+30%</strong> quando a inclinação supera <code className="font-mono">9.46° (2:12)</code> conforme NFPA 13, emitindo avisos claros se subdimensionada.</p>
            </div>
          </div>
        </section>

        {/* Chapter 3 */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-white">3. Hidráulica, Curvas Características, FDT, NPSH e Dimensionamento NFPA 13</h2>
          </div>
          <figure className="rounded-lg overflow-hidden border border-[#1E293B] bg-[#0F1623]">
            <img src={IMG_HYDRAULICS} alt="Curva característica da bomba vs curva do sistema e perfil de pressões" className="w-full h-auto block" />
            <figcaption className="px-4 py-2.5 text-[11px] text-[#94A3B8] border-t border-[#1E293B]">
              Figura 3 — Curva bomba × sistema (ponto de operação), perfil de pressão residual nos sprinklers e linha limite de velocidade.
            </figcaption>
          </figure>
          <div className="p-4 rounded-lg bg-[#0F1623] border border-[#1E293B] text-xs text-[#CBD5E1] space-y-2 leading-relaxed">
            <p><strong>Solver Newton-Raphson Nodal + Hardy-Cross:</strong> Suporta redes em árvore (Tree), anel (Loop) e grelha (Grid) com equações <strong>Hazen-Williams (SI)</strong> e <strong>Darcy-Weisbach (Colebrook-White)</strong>. Calcula pressão dinâmica (<code className="font-mono">Pv = ρ·v²/2</code>), tempo estimado de chegada de água (<strong>FDT</strong> para sistemas Secos/Pré-Ação) e margem de cavitação (<strong>NPSHa vs. NPSHr</strong>).</p>
            <p><strong>Fórmulas Nucleares:</strong> Descarga do sprinkler <code className="font-mono text-[#38BDF8]">Q = K·√P</code>; perda Hazen-Williams SI <code className="font-mono text-[#38BDF8]">hf = 10.674·L·Q^1.852 / (C^1.852·D^4.8704)</code>; Darcy-Weisbach <code className="font-mono text-[#38BDF8]">hf = f·(L/D)·v²/(2g)</code>; pressão dinâmica <code className="font-mono text-[#38BDF8]">Pv = ρ·v²/2</code>.</p>
          </div>

          <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2 font-medium">Classe de Risco</th>
                  <th className="px-3 py-2 font-medium text-right">Densidade (mm/min)</th>
                  <th className="px-3 py-2 font-medium text-right">Área Base (m²)</th>
                  <th className="px-3 py-2 font-medium text-right">Espaç. Máx. (m)</th>
                  <th className="px-3 py-2 font-medium text-right">Área/Bico Máx. (m²)</th>
                  <th className="px-3 py-2 font-medium text-right">Duração</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] font-mono">
                {[
                  ['LH — Leve', '4.1', '139', '4.6', '20.9', '30 min'],
                  ['OH1 — Ordinário 1', '6.1', '139', '4.6', '12.1', '60 min'],
                  ['OH2 — Ordinário 2', '8.1', '139', '4.6', '12.1', '60–90 min'],
                  ['EH1 — Extra 1', '12.2', '232', '3.7', '9.3', '90 min'],
                  ['EH2 — Extra 2', '16.3', '232', '3.7', '9.3', '120 min'],
                ].map(([cls, d, a, s, apb, dur]) => (
                  <tr key={cls}>
                    <td className="px-3 py-2 font-sans text-white">{cls}</td>
                    <td className="px-3 py-2 text-right text-[#38BDF8]">{d}</td>
                    <td className="px-3 py-2 text-right text-white">{a}</td>
                    <td className="px-3 py-2 text-right text-white">{s}</td>
                    <td className="px-3 py-2 text-right text-white">{apb}</td>
                    <td className="px-3 py-2 text-right text-[#94A3B8]">{dur}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Chapter 4: Honesty Matrix */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#F59E0B]" />
            <h2 className="text-base font-semibold text-white">4. Matriz de Capacidades Reais vs. Integrações Desktop Externas</h2>
          </div>
          <div className="rounded-lg border border-[#1E293B] overflow-x-auto bg-[#0F1623]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111824] text-[#94A3B8] border-b border-[#1E293B]">
                <tr>
                  <th className="px-3 py-2 font-medium">Funcionalidade</th>
                  <th className="px-3 py-2 font-medium">Execução</th>
                  <th className="px-3 py-2 font-medium">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {[
                  ['CAD 2D (polígono, área remota, overlay pisos, 90°)', 'Completa no Browser', 'Sem plugins necessários'],
                  ['BIM 3D Three.js + coberturas inclinadas + IFC 2x3/4', 'Completa no Browser', 'Exportação IFC real'],
                  ['Solver Newton-Raphson + Hardy-Cross (HW / DW)', 'Completa no Browser', '4 benchmarks analíticos aprovados'],
                  ['Auto-sizing NFPA 13, FDT, NPSH, Pv', 'Completa no Browser', 'Cálculos determinísticos'],
                  ['Stocklisting 6 m FFD + Sísmico + Excel (.xls) / CSV', 'Completa no Browser', 'Cálculo real de sobra %'],
                  ['Relatórios PDF executivos com gráficos vetoriais', 'Completa no Browser', 'Inclui manual ilustrado'],
                  ['Plugins nativos AutoCAD / Revit / Navisworks / DWG SDK', 'Requer Desktop/SDK', 'Interoperabilidade via DXF e IFC'],
                ].map(([fn, st, note]) => (
                  <tr key={fn}>
                    <td className="px-3 py-2 text-white">{fn}</td>
                    <td className={`px-3 py-2 font-mono text-[11px] ${st.includes('Completa') ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>{st}</td>
                    <td className="px-3 py-2 text-[#94A3B8]">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-3 rounded bg-[#271D0D]/50 border border-[#F59E0B]/40 text-[11px] text-[#FDE68A] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Aviso de Responsabilidade: Todos os cálculos normativos, FDT simplificado, estimativas sísmicas e custos BOQ têm caráter técnico indicativo e requerem revisão e assinatura por engenheiro habilitado e aprovação pela autoridade competente (AHJ).</span>
          </div>
        </section>
      </div>
    </div>
  );
};
