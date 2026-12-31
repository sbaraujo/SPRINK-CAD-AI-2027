import React from 'react';
import type { CompletePumpRoomResult } from '../engines/fireProtectionExtras';

interface Props {
  pumpRoom: CompletePumpRoomResult;
  hoseLengthM: number;
  hoseDiameterMm: number;
  cabinetDims: string;
}

/**
 * Technical vector installation details derived from attached Brazilian engineering drawings:
 * - hidrantes_71f8bf8f.pdf (armário para mangueira embutir, extintor parede/suporte)
 * - spk_grid_ece06384.pdf (VGA / posto de controle)
 * - deteccao_0ded1a53.pdf (detalhe de suporte / passagem sob viga)
 * - Memorial_descritivo_2016 (CMI / casa de bombas 2 motores + jockey + escorva)
 */
export const InstallationDetailsPanel: React.FC<Props> = ({ pumpRoom, hoseLengthM, hoseDiameterMm, cabinetDims }) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">Detalhes Típicos de Instalação (Padrão Projetos em Anexo)</h3>
        <span className="text-[11px] text-[#94A3B8]">Baseado em ABNT NBR 13714, NBR 10897, NBR 12693 e COSCIP-RJ / CBMERJ</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* 1. Casa de Bombas Completa (2 Motores + Jockey + Barrilete) */}
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
          <div className="text-xs font-semibold text-white">1. Esquema da Casa de Bombas (CMI) — 2 Bombas Principais + Jockey</div>
          <svg viewBox="0 0 560 220" className="w-full h-auto rounded bg-[#090D14] border border-[#1E293B]">
            {/* Room outline */}
            <rect x="14" y="16" width="532" height="188" fill="none" stroke="#475569" strokeWidth="1.5" strokeDasharray="6 3" />
            <text x="24" y="31" fill="#94A3B8" fontSize="9" fontFamily="monospace">CASA DE MÁQUINAS DE INCÊNDIO — Alvenaria 15 cm · PCF 0,60×1,80 m · Ralo 10×10 cm</text>

            {/* Reservoir */}
            <rect x="26" y="72" width="74" height="114" fill="rgba(37,99,235,0.18)" stroke="#38BDF8" strokeWidth="1.5" />
            <path d="M26 105 L100 105" stroke="#38BDF8" strokeWidth="1" strokeDasharray="3 2" />
            <text x="63" y="135" fill="#BAE6FD" fontSize="9" textAnchor="middle" fontFamily="monospace">RTI</text>
            <text x="63" y="148" fill="#BAE6FD" fontSize="8" textAnchor="middle" fontFamily="monospace">{pumpRoom.totalCombinedReserveM3} m³</text>

            {/* Suction header */}
            <line x1="100" y1="158" x2="178" y2="158" stroke="#38BDF8" strokeWidth="4" />
            <line x1="178" y1="84" x2="178" y2="178" stroke="#38BDF8" strokeWidth="4" />
            <line x1="178" y1="84" x2="232" y2="84" stroke="#38BDF8" strokeWidth="3.5" />
            <line x1="178" y1="132" x2="232" y2="132" stroke="#38BDF8" strokeWidth="3.5" />
            <line x1="178" y1="178" x2="232" y2="178" stroke="#38BDF8" strokeWidth="2.5" />

            {/* OS&Y Gate Valves on Suction */}
            {[84, 132].map((y) => (
              <g key={`gs-${y}`}>
                <polygon points={`194,${y - 6} 206,${y} 194,${y + 6}`} fill="#F59E0B" />
                <polygon points={`218,${y - 6} 206,${y} 218,${y + 6}`} fill="#F59E0B" />
              </g>
            ))}

            {/* Pump 1 (Electric) */}
            <circle cx="252" cy="84" r="14" fill="#1E293B" stroke="#10B981" strokeWidth="2" />
            <rect x="272" y="72" width="52" height="24" rx="3" fill="#064E3B" stroke="#10B981" strokeWidth="1.5" />
            <text x="298" y="87" fill="#D1FAE5" fontSize="8" textAnchor="middle" fontFamily="monospace">BP-01</text>
            <text x="298" y="65" fill="#6EE7B7" fontSize="7.5" textAnchor="middle" fontFamily="monospace">{pumpRoom.recommendedMotorHp} HP (Elétr.)</text>

            {/* Pump 2 (Backup Diesel/Gen) */}
            <circle cx="252" cy="132" r="14" fill="#1E293B" stroke="#F59E0B" strokeWidth="2" />
            <rect x="272" y="120" width="52" height="24" rx="3" fill="#78350F" stroke="#F59E0B" strokeWidth="1.5" />
            <text x="298" y="135" fill="#FEF3C7" fontSize="8" textAnchor="middle" fontFamily="monospace">BP-02</text>
            <text x="298" y="113" fill="#FCD34D" fontSize="7.5" textAnchor="middle" fontFamily="monospace">{pumpRoom.recommendedMotorHp} HP (Res.)</text>

            {/* Jockey Pump */}
            <circle cx="248" cy="178" r="9" fill="#1E293B" stroke="#A78BFA" strokeWidth="1.8" />
            <rect x="262" y="170" width="44" height="16" rx="2" fill="#2E1065" stroke="#A78BFA" strokeWidth="1.2" />
            <text x="284" y="181" fill="#DDD6FE" fontSize="7" textAnchor="middle" fontFamily="monospace">JOCKEY</text>

            {/* Discharge manifold */}
            <line x1="252" y1="70" x2="252" y2="54" stroke="#EF4444" strokeWidth="3.5" />
            <line x1="252" y1="54" x2="395" y2="54" stroke="#EF4444" strokeWidth="4" />
            <line x1="252" y1="118" x2="252" y2="104" stroke="#EF4444" strokeWidth="3.5" />
            <line x1="252" y1="104" x2="395" y2="104" stroke="#EF4444" strokeWidth="3.5" />
            <line x1="248" y1="169" x2="248" y2="156" stroke="#A78BFA" strokeWidth="2" />
            <line x1="248" y1="156" x2="395" y2="156" stroke="#A78BFA" strokeWidth="2" />
            <line x1="395" y1="54" x2="395" y2="156" stroke="#EF4444" strokeWidth="4" />
            <line x1="395" y1="88" x2="482" y2="88" stroke="#EF4444" strokeWidth="4" />

            {/* Check valves + Gate valves on discharge */}
            {[54, 104].map((y) => (
              <g key={`cv-${y}`}>
                <rect x="336" y={y - 6} width="16" height="12" fill="#1E293B" stroke="#F87171" strokeWidth="1.2" />
                <line x1="338" y1={y + 4} x2="350" y2={y - 4} stroke="#F87171" strokeWidth="1.5" />
                <circle cx="372" cy={y} r="5" fill="#F59E0B" />
              </g>
            ))}

            {/* Flow meter + Relief */}
            <rect x="415" y="79" width="28" height="18" rx="2" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.3" />
            <text x="429" y="91" fill="#BAE6FD" fontSize="7" textAnchor="middle" fontFamily="monospace">FM</text>
            <text x="462" y="78" fill="#FCA5A5" fontSize="7.5" fontFamily="monospace">REDE →</text>
            <text x="462" y="102" fill="#FCA5A5" fontSize="7" fontFamily="monospace">SPK+HID</text>

            {/* Control Panels */}
            <rect x="454" y="124" width="76" height="62" fill="#111824" stroke="#64748B" strokeWidth="1.4" />
            <text x="492" y="141" fill="#E2E8F0" fontSize="7.5" textAnchor="middle" fontFamily="monospace">QUADROS</text>
            <text x="492" y="153" fill="#94A3B8" fontSize="7" textAnchor="middle" fontFamily="monospace">NFPA 20</text>
            <text x="492" y="165" fill="#34D399" fontSize="7" textAnchor="middle" fontFamily="monospace">BP1 / BP2 / JK</text>
            {pumpRoom.generatorRequired && (
              <text x="492" y="178" fill="#FCD34D" fontSize="7" textAnchor="middle" fontFamily="monospace">QTA {pumpRoom.generatorRecommendedKva} kVA</text>
            )}

            {/* Priming tank note */}
            <rect x="114" y="42" width="44" height="24" fill="rgba(56,189,248,0.12)" stroke="#38BDF8" strokeWidth="1" />
            <text x="136" y="57" fill="#BAE6FD" fontSize="6.8" textAnchor="middle" fontFamily="monospace">ESCORVA</text>
            <line x1="136" y1="66" x2="136" y2="158" stroke="#38BDF8" strokeWidth="1" strokeDasharray="3 2" />
          </svg>
        </div>

        {/* 2. Posto de Controle — VGA (Válvula de Governo e Alarme) */}
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
          <div className="text-xs font-semibold text-white">2. Posto de Controle — VGA ({pumpRoom.controlStation.tag} · DN{pumpRoom.controlStation.nominalDiameterMm})</div>
          <svg viewBox="0 0 560 220" className="w-full h-auto rounded bg-[#090D14] border border-[#1E293B]">
            <text x="20" y="24" fill="#94A3B8" fontSize="9" fontFamily="monospace">
              ΔP VGA = {pumpRoom.controlStation.headLossMca.toFixed(2)} mca ({pumpRoom.controlStation.headLossBar.toFixed(3)} bar / {pumpRoom.controlStation.headLossKpa.toFixed(1)} kPa) · Leq = {pumpRoom.controlStation.equivalentLengthM.toFixed(1)} m
            </text>
            {/* Main riser pipe */}
            <line x1="210" y1="195" x2="210" y2="36" stroke="#EF4444" strokeWidth="8" />
            <text x="225" y="48" fill="#FCA5A5" fontSize="8" fontFamily="monospace">ALIMENTAÇÃO REDE SPK ↑</text>
            <text x="225" y="190" fill="#94A3B8" fontSize="8" fontFamily="monospace">VEM DA CASA DE BOMBAS ↑</text>

            {/* Butterfly / OS&Y */}
            <rect x="194" y="150" width="32" height="18" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1" />
            <text x="184" y="162" fill="#FCD34D" fontSize="7.5" textAnchor="end" fontFamily="monospace">Registro Borboleta / OS&Y</text>

            {/* VGA Valve Body */}
            <circle cx="210" cy="112" r="24" fill="#7F1D1D" stroke="#F87171" strokeWidth="2" />
            <text x="210" y="115" fill="#FFFFFF" fontSize="9" textAnchor="middle" fontFamily="monospace" fontWeight="bold">VGA</text>
            <text x="176" y="115" fill="#E2E8F0" fontSize="7.5" textAnchor="end" fontFamily="monospace">Válvula Governo & Alarme</text>

            {/* Gauges */}
            <line x1="210" y1="80" x2="262" y2="80" stroke="#94A3B8" strokeWidth="1.5" />
            <circle cx="272" cy="80" r="10" fill="#0F1623" stroke="#38BDF8" strokeWidth="1.5" />
            <text x="272" y="83" fill="#38BDF8" fontSize="7" textAnchor="middle" fontFamily="monospace">M2</text>
            <text x="288" y="83" fill="#CBD5E1" fontSize="7.5" fontFamily="monospace">Manômetro Jusante</text>

            <line x1="210" y1="140" x2="262" y2="140" stroke="#94A3B8" strokeWidth="1.5" />
            <circle cx="272" cy="140" r="10" fill="#0F1623" stroke="#38BDF8" strokeWidth="1.5" />
            <text x="272" y="143" fill="#38BDF8" fontSize="7" textAnchor="middle" fontFamily="monospace">M1</text>
            <text x="288" y="143" fill="#CBD5E1" fontSize="7.5" fontFamily="monospace">Manômetro Montante</text>

            {/* Flow switch */}
            <rect x="200" y="56" width="20" height="14" fill="#2563EB" stroke="#93C5FD" strokeWidth="1" />
            <text x="184" y="66" fill="#93C5FD" fontSize="7.5" textAnchor="end" fontFamily="monospace">Chave de Fluxo + MMSU</text>

            {/* Retard chamber & Gong */}
            <line x1="234" y1="112" x2="352" y2="112" stroke="#94A3B8" strokeWidth="1.8" />
            <rect x="352" y="92" width="44" height="40" rx="6" fill="#1E293B" stroke="#F59E0B" strokeWidth="1.4" />
            <text x="374" y="110" fill="#FCD34D" fontSize="7" textAnchor="middle" fontFamily="monospace">CÂMARA</text>
            <text x="374" y="121" fill="#FCD34D" fontSize="7" textAnchor="middle" fontFamily="monospace">RETARDO</text>
            <line x1="396" y1="104" x2="452" y2="104" stroke="#94A3B8" strokeWidth="1.5" />
            <circle cx="468" cy="104" r="15" fill="#1E293B" stroke="#EF4444" strokeWidth="1.8" />
            <text x="468" y="107" fill="#FECACA" fontSize="7" textAnchor="middle" fontFamily="monospace">GONGO</text>

            {/* Main drain 2" */}
            <line x1="234" y1="126" x2="310" y2="168" stroke="#38BDF8" strokeWidth="2.5" />
            <line x1="310" y1="168" x2="440" y2="168" stroke="#38BDF8" strokeWidth="2.5" />
            <text x="375" y="182" fill="#7DD3FC" fontSize="7.5" textAnchor="middle" fontFamily="monospace">DRENO PRINCIPAL 2" (DN50) + TESTE</text>
          </svg>
        </div>

        {/* 3. Armário / Abrigo para Mangueira (Embutir) — conforme hidrantes_71f8bf8f.pdf */}
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
          <div className="text-xs font-semibold text-white">3. Abrigo de Hidrante (Tipo de Embutir) — {cabinetDims}</div>
          <svg viewBox="0 0 560 190" className="w-full h-auto rounded bg-[#090D14] border border-[#1E293B]">
            {/* Front view */}
            <rect x="44" y="34" width="96" height="122" fill="#450A0A" stroke="#EF4444" strokeWidth="2" />
            <rect x="54" y="44" width="76" height="72" fill="#1E293B" stroke="#FCA5A5" strokeWidth="1" />
            <text x="92" y="83" fill="#EF4444" fontSize="10" textAnchor="middle" fontFamily="monospace" fontWeight="bold">INCÊNDIO</text>
            <text x="92" y="138" fill="#FCA5A5" fontSize="7.5" textAnchor="middle" fontFamily="monospace">Vidro 3 mm · Venez.</text>
            <text x="92" y="172" fill="#94A3B8" fontSize="8" textAnchor="middle" fontFamily="monospace">VISTA FRONTAL</text>

            {/* Internal view */}
            <rect x="200" y="34" width="110" height="122" fill="#0F1623" stroke="#EF4444" strokeWidth="2" />
            {/* Angular valve + pipe */}
            <line x1="218" y1="34" x2="218" y2="76" stroke="#EF4444" strokeWidth="4" />
            <circle cx="218" cy="78" r="8" fill="#F59E0B" />
            {/* Coiled hoses */}
            <circle cx="248" cy="116" r="18" fill="none" stroke="#E2E8F0" strokeWidth="3" />
            <circle cx="248" cy="116" r="10" fill="none" stroke="#CBD5E1" strokeWidth="2" />
            <circle cx="286" cy="116" r="18" fill="none" stroke="#E2E8F0" strokeWidth="3" />
            <circle cx="286" cy="116" r="10" fill="none" stroke="#CBD5E1" strokeWidth="2" />
            {/* Nozzle */}
            <polygon points="266,54 294,59 294,64 266,69" fill="#F59E0B" />
            <text x="255" y="172" fill="#94A3B8" fontSize="8" textAnchor="middle" fontFamily="monospace">VISTA INTERNA ({hoseLengthM} m Ø{hoseDiameterMm})</text>

            {/* Specs legend */}
            <g fontSize="8.5" fill="#CBD5E1" fontFamily="monospace">
              <text x="336" y="48" fill="#FFFFFF" fontWeight="bold">COMPONENTES OBRIGATÓRIOS:</text>
              <text x="336" y="68">• 01 Válv. globo angular 45° 2.1/2"</text>
              <text x="336" y="86">• 01 Adaptador Storz 2.1/2" × 1.1/2"</text>
              <text x="336" y="104">• 02 lances mang. 15 m Ø{hoseDiameterMm} mm</text>
              <text x="336" y="122">• 01 Esguicho regulável / cônico</text>
              <text x="336" y="140">• 01 Chave Storz dupla</text>
              <text x="336" y="158" fill="#FCD34D">• Teste hidrostático: 15 kgf/cm² (2h)</text>
            </g>
          </svg>
        </div>

        {/* 4. Extintor + Suporte Tubulação (conforme hidrantes_71f8bf8f.pdf e deteccao_0ded1a53.pdf) */}
        <div className="p-3.5 rounded-lg bg-[#0F1623] border border-[#1E293B] space-y-2">
          <div className="text-xs font-semibold text-white">4. Extintor (h ≤ 1,60 m) & Sustentação de Tubulação (máx. 2,0 m)</div>
          <svg viewBox="0 0 560 190" className="w-full h-auto rounded bg-[#090D14] border border-[#1E293B]">
            {/* Wall & floor */}
            <line x1="20" y1="158" x2="250" y2="158" stroke="#64748B" strokeWidth="2" />
            <rect x="44" y="34" width="12" height="124" fill="#334155" />
            {/* Sign */}
            <rect x="78" y="32" width="32" height="32" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1" />
            <text x="94" y="51" fill="#FFFFFF" fontSize="8" textAnchor="middle" fontFamily="monospace">EXT</text>
            {/* Extinguisher */}
            <rect x="82" y="76" width="24" height="54" rx="5" fill="#EF4444" stroke="#FCA5A5" strokeWidth="1.2" />
            <rect x="88" y="68" width="12" height="8" fill="#1E293B" />
            {/* Height arrow */}
            <line x1="132" y1="68" x2="132" y2="158" stroke="#38BDF8" strokeWidth="1" strokeDasharray="3 2" />
            <text x="140" y="114" fill="#7DD3FC" fontSize="8" fontFamily="monospace">h máx = 1,60 m</text>
            <text x="140" y="128" fill="#94A3B8" fontSize="7" fontFamily="monospace">Área 1 m² livre</text>
            <text x="140" y="142" fill="#94A3B8" fontSize="7" fontFamily="monospace">Selo INMETRO</text>
            <text x="130" y="176" fill="#94A3B8" fontSize="8" textAnchor="middle" fontFamily="monospace">EXTINTOR NA PAREDE</text>

            {/* Divider */}
            <line x1="274" y1="20" x2="274" y2="178" stroke="#1E293B" strokeWidth="1.5" />

            {/* Pipe hanger under slab */}
            <rect x="296" y="30" width="240" height="18" fill="#334155" stroke="#64748B" strokeWidth="1" />
            <text x="416" y="42" fill="#CBD5E1" fontSize="7.5" textAnchor="middle" fontFamily="monospace">LAJE DE CONCRETO</text>
            {/* Two threaded rods */}
            <line x1="348" y1="48" x2="348" y2="108" stroke="#E2E8F0" strokeWidth="2.5" />
            <line x1="484" y1="48" x2="484" y2="108" stroke="#E2E8F0" strokeWidth="2.5" />
            {/* Clevis clamps */}
            <circle cx="348" cy="116" r="11" fill="none" stroke="#EF4444" strokeWidth="3.5" />
            <circle cx="484" cy="116" r="11" fill="none" stroke="#EF4444" strokeWidth="3.5" />
            <line x1="304" y1="116" x2="528" y2="116" stroke="#EF4444" strokeWidth="5" />
            {/* Spacing arrow */}
            <line x1="348" y1="142" x2="484" y2="142" stroke="#10B981" strokeWidth="1.2" />
            <text x="416" y="156" fill="#6EE7B7" fontSize="8" textAnchor="middle" fontFamily="monospace">Espaç. máx. 2,00 m (abraçadeira)</text>
            <text x="416" y="176" fill="#94A3B8" fontSize="8" textAnchor="middle" fontFamily="monospace">SUSTENTAÇÃO (DIN 2440 / TUPY)</text>
          </svg>
        </div>
      </div>
    </div>
  );
};
