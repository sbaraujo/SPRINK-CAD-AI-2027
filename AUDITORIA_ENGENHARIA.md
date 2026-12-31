# Auditoria Técnica e Reengenharia — SYGMA SprinkCAD AI (Advanced Engineering Pro 2027)

**Publicador:** SYGMA AIS — Artificial Intelligence Systems  
**Direção Técnica:** Prof. Sérgio Araújo  
**Arquitetura preservada:** React 19 + TypeScript + Zustand (fonte única de verdade) + Three.js + Express (`server.ts`)  

---

## 1. Escopo Inspecionado

Foram inventariados **36 ficheiros** no projeto (`server.ts`, 15 motores em `src/engines/`, 11 componentes em `src/components/`, `src/store/useProjectStore.ts`, `src/types/projectModel.ts`, `src/App.tsx`, `src/main.tsx`, `src/index.css`, 3 imagens técnicas do manual em `src/assets/images/` e a suíte `tests/engineering.test.ts`).

---

## 2. Correções Reais e Expansões Implementadas

1. **Correção de referência normativa (`src/engines/normativeEngine.ts`)**: substituídas duas referências remanescentes a `STANDARD_EDITIONS.NFPA20` por `getNormativeEditionLabel('NFPA20')`, eliminando erro de compilação e acoplamento ao mapa antigo.
2. **Biblioteca normativa desacoplada (`src/engines/normativeLibrary.ts`)**: centraliza edições, limites default e cláusulas de `NFPA 13 (2022)`, `NFPA 20 (2022)`, `ABNT NBR 10897 (2020)`, `EN 12845:2015+A1:2019`, `UNI 10779:2021`, `CUSTOM` e metadados `ABNT NBR 13714`, além do inventário auditável `SYSTEM_AUDIT_INVENTORY`.
3. **Curva de bomba do fabricante via CSV (`src/engines/pumpAndReservoir.ts` e `src/components/PumpAndNormativeView.tsx`)**: parser validado (`parsePumpCurveCsv`), interpolação linear por partes (`evaluatePumpHeadM`), fallback automático para ajuste quadrático nominal, badge de origem (`FABRICANTE_CSV` / `AJUSTE_QUADRATICO_NOMINAL`) e botão de limpeza.
4. **Roundtrip BIM IFC2x3 / IFC4 (`src/engines/bimIfcEngine.ts`, `src/store/useProjectStore.ts` e `src/components/BimViewer3D.tsx`)**: exportação estendida com hidrantes (`FIREHYDRANT`) e zonas (`IFCSPACE`); importador `importProjectFromIfc` com validação de cabeçalho `ISO-10303-21` / seção `DATA`, aviso explícito para sólidos/B-Rep não suportados e integração via botão **Importar IFC** no visualizador 3D (com invalidação hidráulica e histórico Undo/Redo).
5. **Spools e Fabricação (`src/engines/materialsEngine.ts` e `src/components/ClashAndBoqView.tsx`)**: agrupamento real em spools/bundles (`generateFabricationSpools`, máx. 6 trechos ou 12 m) derivado do modelo geométrico, tabela na aba de materiais e exportação **Exportar Spools CSV**.
6. **Validação de ficheiros importados (`src/engines/cadIoEngine.ts`, `src/store/useProjectStore.ts` e `src/components/DesignToolsViews.tsx`)**: `validateImportFile` aplicado antes do parse em DXF, JSON, IFC e CSV (tamanho máximo 20 MB, integridade de cabeçalho/sintaxe).
7. **Alinhamento empírico prévio de alcance de hidrantes (`src/engines/fireProtectionExtras.ts`)**: mantido fator de arrasto aerodinâmico empírico (`0.467`) compatível com os memoriais brasileiros anexos (`Leader`: 25,1 m/s → 30,0 m; `Renner`: 41,4 m/s → 81,8 m).
8. **Painel de Auditoria Técnica (`ManagementView` em `src/components/DesignToolsViews.tsx`)**: exibe a classificação factual de 6 níveis para todos os 18 subsistemas.

---

## 3. Classificação Factual de Funcionalidades (6 Níveis)

| Subsistema | Capacidade | Classificação | Evidência / Limite |
| :--- | :--- | :--- | :--- |
| Modelo Central | Fonte única React + Zustand + Undo/Redo + histórico | `IMPLEMENTADA_TESTADA` | `src/store/useProjectStore.ts` |
| CAD 2D | Paredes, vigas, pilares, zonas ret./polig., SPK, HID, tubos 90°, snaps, calibração 2 pts | `IMPLEMENTADA_TESTADA` | `src/components/CadCanvas2D.tsx` |
| CAD 2D/DXF | Importação DXF (`LINE`/`LWPOLYLINE`) e exportação 100% ortogonal 90° | `IMPLEMENTADA_TESTADA` | `src/engines/cadIoEngine.ts` |
| CAD / DWG / PDF Vetor | Importação nativa DWG e parser vetorial PDF | `SDK_EXTERNO` | Requer SDK licenciado (ODA/AutoCAD) ou parser vetorial dedicado |
| BIM 3D / Three.js | Render 3D, pisos dinâmicos, telhados 1/2 águas, abrigos hidrantes, colisões, raycast | `IMPLEMENTADA_TESTADA` | `src/components/BimViewer3D.tsx` |
| BIM / IFC | Exportação IFC2x3/IFC4 e importação IFC (roundtrip) | `IMPLEMENTADA_TESTADA` | `src/engines/bimIfcEngine.ts` |
| Plugins Nativos | Add-ins diretos AutoCAD, BricsCAD, Revit, Navisworks | `SDK_EXTERNO` | Interoperabilidade atual via DXF e IFC abertos |
| Motor Hidráulico | Newton-Raphson + Hardy-Cross, HW & Darcy-Weisbach | `IMPLEMENTADA_TESTADA` | `src/engines/hydraulicEngine.ts` |
| Auto Size Pipes | Dimensionamento iterativo NFPA 13 (velocidade + perda) | `IMPLEMENTADA_TESTADA` | `src/engines/pipeRouting.ts` |
| Sistemas Especiais | FDT (Dry/Preaction) analítico | `IMPLEMENTADA_PARCIAL` | Estimativa indicativa; não substitui FDT certificado UL/FM |
| Hidrantes (BR) | NBR 13714 / COSCIP-RJ, cálculo SPM/CBMERJ e combinado SPK+HID | `IMPLEMENTADA_TESTADA` | `src/engines/fireProtectionExtras.ts` |
| VGA & Casa de Bombas | VGA com ΔP, 2 motores, gerador kVA, Jockey, pressostatos, curva CSV | `IMPLEMENTADA_TESTADA` | `fireProtectionExtras.ts` / `pumpAndReservoir.ts` |
| Normas | Biblioteca estruturada (NFPA 13/20, NBR 10897/13714, EN 12845, UNI 10779) | `IMPLEMENTADA_TESTADA` | `normativeLibrary.ts` / `normativeEngine.ts` |
| Interferências 3D | Deteção AABB 3D contínua + desvio ortogonal 90° | `IMPLEMENTADA_TESTADA` | `src/engines/interferenceEngine.ts` |
| Materiais & Fabricação | BOQ EUR/BRL (câmbio do dia), FFD 6 m, suportes, sísmicos, Spools CSV | `IMPLEMENTADA_TESTADA` | `src/engines/materialsEngine.ts` |
| Documentação PDF | PDF Executivo completo + Manual técnico ilustrado | `IMPLEMENTADA_TESTADA` | `src/engines/cadIoEngine.ts` |
| Web Workers | Thread separada para redes > 5.000 bicos | `NAO_IMPLEMENTADA` | Execução principal síncrona |
| Copiloto IA | Assistente opcional supervisionado via `/api/ai` | `IMPLEMENTADA_PARCIAL` | Requer `GEMINI_API_KEY` no servidor |

---

## 4. Resultados da Suíte de Testes Automatizados (`tests/engineering.test.ts`)

Executada com `npx tsx tests/engineering.test.ts`: **13/13 grupos aprovados** (código de saída `0`).

- Validação de ficheiros importados (DXF, JSON, IFC, CSV e limite de tamanho).
- Projeto em branco sem geometria exemplo.
- Ortogonalidade estrita 90° (`countNonOrthogonalPipes === 0`) em `MULTIFLOOR`, `LOOP` e `TOWER_PODIUM`.
- Colebrook-White e resistência Hazen-Williams SI.
- Benchmarks hidráulicos internos e convergência cruzada Hazen-Williams vs Darcy-Weisbach.
- `autoSizePipesNfpa13` mantendo 0 trechos inclinados.
- `parsePumpCurveCsv` + interpolação linear por partes + análise NPSH.
- `computeFluidDeliveryTime` em sistema seco.
- Roundtrip `exportProjectToIfc` (IFC4) → `importProjectFromIfc` preservando pisos, tubos, sprinklers e hidrantes.
- Deteção de interferências 3D (`detectInterferences`).
- Razão cambial BRL/EUR no BOQ (`6.25`) + soma de comprimento dos spools (`generateFabricationSpools`) e formato `spoolsToCsv`.
- Rastreabilidade da biblioteca normativa (`NORMATIVE_LIBRARY` + `runNormativeAudit` com edições `NFPA 20`).
- Benchmarks memoriais brasileiros (`Leader`: `v = 25,1 m/s`, `reach = 30,0 m`, `pTip = 34,14 mca`, `K = 34,23`; `Renner`: `v = 41,4 m/s`, `reach = 81,8 m`), VGA e Casa de Bombas.

---

## 5. Limites e Responsabilidade Profissional

- A auditoria automática e as verificações normativas têm caráter indicativo e não substituem a revisão, validação e assinatura (ART/TRT) de engenheiro legalmente habilitado junto à autoridade competente (AHJ / Corpo de Bombeiros).
- Formatos proprietários DWG e plugins nativos AutoCAD, BricsCAD, Revit e Navisworks dependem de SDKs externos licenciados e permanecem explicitamente classificados como `SDK_EXTERNO`.
