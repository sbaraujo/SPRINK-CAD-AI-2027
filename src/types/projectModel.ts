export type HazardClass = 'LH' | 'OH1' | 'OH2' | 'OH3' | 'EH1' | 'EH2';

export type NormativeStandardId = 'NFPA13' | 'NFPA20' | 'NBR10897' | 'EN12845' | 'LPC' | 'UNI10779' | 'CUSTOM';

export type SprinklerSystemType = 'WET' | 'DRY' | 'DELUGE' | 'FOAM' | 'PREACTION' | 'MIXED';

export type RoofType = 'FLAT' | 'SINGLE_SLOPE' | 'GABLE';

export type NetworkTopologyType = 'TREE' | 'LOOP' | 'GRID';

export type HydraulicMethod = 'HAZEN_WILLIAMS' | 'DARCY_WEISBACH';

export type SprinklerOrientation = 'PENDENT' | 'UPRIGHT' | 'SIDEWALL' | 'ESFR';

export type PipeMaterialId = 'STEEL_SCH40' | 'STEEL_SCH10' | 'GALVANIZED' | 'CPVC';

export type PipeRole = 'RISER' | 'MAIN' | 'CROSS_MAIN' | 'BRANCH' | 'DROP' | 'HEADER';

export type ElementValidationState = 'PENDING' | 'CONFIRMED' | 'MODIFIED';

export type CadLayerId =
  | 'ARCH_WALLS'
  | 'ARCH_DOORS'
  | 'STRUCT_BEAMS'
  | 'STRUCT_COLUMNS'
  | 'ZONES'
  | 'SPRINKLERS'
  | 'PIPES_MAIN'
  | 'PIPES_BRANCH'
  | 'EQUIPMENT'
  | 'HYDRANTS'
  | 'DIMENSIONS'
  | 'ANNOTATIONS'
  | 'UNDERLAY';

export type UnitSystem = 'SI' | 'IMPERIAL';

export interface Point2D {
  x: number; // meters
  y: number; // meters
}

export interface Point3D {
  x: number;
  y: number;
  z: number; // elevation in meters
}

export interface CadLayer {
  id: CadLayerId;
  name: string;
  color: string;
  lineWidth: number;
  dashed?: boolean;
  visible: boolean;
  locked: boolean;
}

export interface BuildingFloor {
  id: string;
  name: string;
  code: string;
  levelIndex: number;
  elevation: number; // meters above datum
  height: number; // floor-to-slab height (m)
  ceilingHeight: number; // clear ceiling height (m)
  installationDropM?: number; // difference between ceiling height and sprinkler pipe/deflector height (m)
  roofSlopeDeg: number; // roof/ceiling slope degrees
  roofType?: RoofType; // flat, 1-slope (uma água), or 2-slope gable (duas águas)
  roofRidgeAxis?: 'X' | 'Y'; // ridge orientation (or slope axis for SINGLE_SLOPE)
  remoteAreaPolygon?: Point2D[]; // user-drawn remote calculation area on this floor
  underlay?: BlueprintUnderlay;
}

export interface BlueprintUnderlay {
  id: string;
  fileName: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  scaleMetersPerPx: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  opacity: number;
  calibrated: boolean;
  calibrationNote?: string;
}

export interface CompartmentZone {
  id: string;
  floorId: string;
  name: string;
  hazardClass: HazardClass;
  polygon: Point2D[];
  areaM2: number;
  designDensityMmMin: number; // mm/min
  designAreaM2: number; // m²
  hoseAllowanceLmin: number;
  durationMin: number;
  color: string;
  validationState: ElementValidationState;
  recognitionConfidence?: number; // 0..1 when detected from blueprint
  origin: 'MANUAL' | 'IMPORTED' | 'DETECTED';
}

export interface ArchitecturalElement {
  id: string;
  floorId: string;
  type: 'WALL' | 'DOOR' | 'WINDOW' | 'COLUMN' | 'BEAM' | 'OBSTACLE' | 'STAIR';
  layerId: CadLayerId;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number; // thickness or beam flange width (m)
  height: number; // element height or beam depth (m)
  elevationBase: number; // meters relative to floor elevation
  validationState: ElementValidationState;
  recognitionConfidence?: number;
  origin: 'MANUAL' | 'IMPORTED' | 'DETECTED';
}

export interface SprinklerHead {
  id: string;
  tag: string;
  floorId: string;
  zoneId?: string;
  x: number;
  y: number;
  elevation: number; // absolute Z in meters
  kFactorMetric: number; // L/min / sqrt(bar)
  orientation: SprinklerOrientation;
  temperatureC: number;
  manufacturer: string;
  model: string;
  connectionDn: number; // mm
  coverageAreaM2: number;
  activeInRemoteArea: boolean;
  minPressureBar: number;
  validationState: ElementValidationState;
}

export interface PipeFittingLoss {
  type: 'ELBOW_90' | 'ELBOW_45' | 'TEE_RUN' | 'TEE_BRANCH' | 'GATE_VALVE' | 'CHECK_VALVE' | 'ALARM_VALVE' | 'REDUCER';
  count: number;
}

export interface PipeNode {
  id: string;
  tag: string;
  floorId: string;
  x: number;
  y: number;
  z: number; // absolute elevation (m)
  nodeType: 'JUNCTION' | 'SPRINKLER' | 'SOURCE' | 'PUMP_SUCTION' | 'PUMP_DISCHARGE' | 'RESERVOIR' | 'RISER_BASE' | 'RISER_TOP';
  sprinklerId?: string;
  equipmentId?: string;
  fixedPressureBar?: number; // boundary condition for source/reservoir
  demandLmin?: number; // external demand (e.g., hydrant/hose allowance)
}

export interface PipeSegment {
  id: string;
  tag: string;
  floorId: string;
  startNodeId: string;
  endNodeId: string;
  nominalDiameterMm: number; // DN
  internalDiameterMm: number; // exact ID from catalog
  material: PipeMaterialId;
  role: PipeRole;
  cFactor: number; // Hazen-Williams C
  roughnessMm: number; // Darcy-Weisbach absolute roughness ε (mm)
  lengthM: number; // geometric 3D length
  equivalentLengthM: number; // fittings equivalent length
  fittings: PipeFittingLoss[];
  networkKind?: 'SPRINKLER' | 'HYDRANT'; // default SPRINKLER when omitted
}

export interface FireEquipment {
  id: string;
  tag: string;
  floorId: string;
  type: 'PUMP' | 'RESERVOIR' | 'ALARM_VALVE' | 'HYDRANT' | 'EXTINGUISHER' | 'DETECTOR' | 'RISER_VALVE';
  name: string;
  x: number;
  y: number;
  elevation: number;
  specs: Record<string, string | number>;
}

export interface PumpConfiguration {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  ratedFlowLmin: number;
  ratedHeadM: number; // head at 100% flow (m)
  shutoffHeadM: number; // head at 0% flow (<= 140% rated)
  overloadHeadM: number; // head at 150% flow (>= 65% rated)
  efficiencyPct: number;
  suctionPressureBar: number;
  driverType: 'ELECTRIC' | 'DIESEL';
  jockeyFlowLmin: number;
  jockeyHeadM: number;
  npshRequiredM: number;
  customCurvePoints?: Array<{ flowLmin: number; headM: number; efficiencyPct?: number }>;
  customCurveSource?: string;
}

export interface ReservoirConfiguration {
  id: string;
  name: string;
  type: 'GROUND_TANK' | 'ELEVATED_TANK' | 'UNDERGROUND' | 'CITY_MAIN';
  usableVolumeM3: number;
  waterLevelM: number; // free surface elevation (m)
  bottomElevationM: number;
  durationRequiredMin: number;
  refillRateLmin: number;
  staticPressureBar?: number; // for city main
}

export interface CadAnnotation {
  id: string;
  floorId: string;
  layerId: CadLayerId;
  type: 'TEXT' | 'DIMENSION' | 'LINE' | 'RECTANGLE' | 'CIRCLE';
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  radius?: number;
  text?: string;
}

export interface HydraulicNodeResult {
  nodeId: string;
  tag: string;
  elevationM: number;
  pressureBar: number;
  headM: number;
  demandLmin: number;
  sprinklerFlowLmin: number;
  status: 'OK' | 'LOW_PRESSURE' | 'HIGH_PRESSURE' | 'DISCONNECTED';
}

export interface HydraulicPipeResult {
  pipeId: string;
  tag: string;
  startNodeId: string;
  endNodeId: string;
  lengthM: number;
  equivalentLengthM: number;
  internalDiameterMm: number;
  material: PipeMaterialId;
  flowLmin: number; // signed (+ start->end, - end->start)
  velocityMs: number;
  frictionLossBar: number;
  frictionLossPerMeterBar: number;
  elevationDeltaBar: number;
  pressureInBar: number;
  pressureOutBar: number;
  reynoldsNumber: number;
  frictionFactor: number;
  velocityPressureBar?: number;
  status: 'OK' | 'HIGH_VELOCITY' | 'EXCESSIVE_LOSS' | 'ZERO_FLOW';
}

export interface SolverComparisonSummary {
  primarySolver: string;
  referenceSolver: string;
  executed: boolean;
  maxFlowDiffLmin: number;
  maxPressureDiffBar: number;
  loopCount: number;
  maxLoopClosureErrorM: number;
  notes: string;
}

export interface MonteCarloResult {
  samples: number;
  cFactorMean: number;
  cFactorStdDev: number;
  demandFactorStdDev: number;
  pressureP5Bar: number;
  pressureP50Bar: number;
  pressureP95Bar: number;
  flowP5Lmin: number;
  flowP50Lmin: number;
  flowP95Lmin: number;
  probabilityBelowMinPct: number;
  histogram: { binLabel: string; count: number }[];
  limitations: string;
}

export interface HydraulicRunResult {
  version: number;
  calculatedAt: string;
  engineVersion: string;
  method: HydraulicMethod;
  converged: boolean;
  iterations: number;
  maxMassResidualLmin: number;
  maxEnergyResidualM: number;
  disconnectedNodeIds: string[];
  totalDemandLmin: number;
  sprinklerDemandLmin: number;
  hoseAllowanceLmin: number;
  minSprinklerPressureBar: number;
  maxSprinklerPressureBar: number;
  mostRemoteNodeId: string;
  sourcePressureRequiredBar: number;
  maxVelocityMs: number;
  totalFrictionLossBar: number;
  nodeResults: Record<string, HydraulicNodeResult>;
  pipeResults: Record<string, HydraulicPipeResult>;
  criticalPathNodeIds: string[];
  comparison: SolverComparisonSummary;
  pumpCoupled?: boolean;
  pumpOperatingFlowLmin?: number;
  pumpOperatingHeadM?: number;
  pumpCurveExtrapolated?: boolean;
  warnings: string[];
}

export type ComplianceStatus =
  | 'CONFORME'
  | 'NAO_CONFORME'
  | 'PENDENTE'
  | 'NAO_APLICAVEL'
  | 'REVISAO_PROFISSIONAL';

export type CheckCategory = 'MATEMATICA' | 'GEOMETRICA' | 'NORMATIVA' | 'PROFISSIONAL';

export interface ComplianceCheckItem {
  id: string;
  standard: NormativeStandardId;
  edition: string;
  reference: string;
  category: CheckCategory;
  rule: string;
  parameter: string;
  measuredValue: string;
  targetValue: string;
  status: ComplianceStatus;
  evidence: string;
  remediationHint?: string;
  remediationAction?: {
    type: 'UPGRADE_PIPE_DN' | 'SET_PUMP_HEAD' | 'ADJUST_SPRINKLER_MIN_P' | 'INCREASE_RESERVOIR';
    targetId?: string;
    value?: number;
    label: string;
  };
  /** Optional extended traceable requirement fields */
  tableOrFigure?: string;
  conditions?: string;
  unit?: string;
  method?: string;
  exceptions?: string;
}

export interface NormativeRequirement {
  id: string;
  standard: NormativeStandardId;
  edition: string;
  section: string;
  tableOrFigure: string;
  conditions: string;
  parameter: string;
  unit: string;
  valueOrRange: string;
  method: string;
  exceptions: string;
  evidence: string;
  result: ComplianceStatus;
}

export type ComplianceDomainId =
  | 'INTEGRIDADE_GEOMETRICA'
  | 'INTEGRIDADE_HIDRAULICA'
  | 'CONVERGENCIA_MATEMATICA'
  | 'ATENDIMENTO_NORMATIVO'
  | 'ABASTECIMENTO'
  | 'BOMBAS'
  | 'RESERVATORIOS'
  | 'ARMAZENAGEM'
  | 'BIM'
  | 'DOCUMENTACAO';

export type TrafficLightState = 'VERDE' | 'AMARELO' | 'VERMELHO' | 'CINZA';

export interface ComplianceIndicator {
  domain: ComplianceDomainId;
  label: string;
  state: TrafficLightState;
  summary: string;
  blockers: string[];
  checkedCount: number;
  failedCount: number;
}

export interface ClashItem {
  id: string;
  floorId: string;
  pipeId: string;
  pipeTag: string;
  elementId: string;
  elementName: string;
  elementType: ArchitecturalElement['type'];
  classification: 'INTERFERENCIA_FISICA' | 'PROXIMIDADE' | 'CONFLITO_POTENCIAL' | 'MANUTENCAO';
  severity: 'CRITICA' | 'MEDIA' | 'AVISO';
  clearanceMm: number;
  location: Point3D;
  proposedElevationOffsetM: number;
  description: string;
}

export interface ChangeLogEntry {
  id: string;
  timestamp: string;
  author: string;
  objectType: string;
  objectId: string;
  field: string;
  previousValue: string;
  newValue: string;
  reason?: string;
  invalidatedHydraulics: boolean;
}

export interface ProjectVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  author: string;
  summary: string;
  modelDigest: string;
  sprinklerCount: number;
  pipeCount: number;
  totalDemandLmin?: number;
  serializedState: string;
}

export interface AiRecommendation {
  id: string;
  createdAt: string;
  prompt: string;
  response: string;
  classification: 'DADOS_PROJETO' | 'CALCULO' | 'RECOMENDACAO' | 'AVISO';
  status: 'PENDENTE' | 'APROVADA' | 'REVERTIDA' | 'REJEITADA';
  proposedAction?: {
    type: 'OPTIMIZE_PIPES' | 'AUTO_SPRINKLERS' | 'RESOLVE_CLASHES' | 'RUN_HYDRAULICS' | 'SET_METHOD';
    label: string;
    payload?: Record<string, string | number>;
  };
}

export interface SygmaProjectMetadata {
  id: string;
  name: string;
  code: string;
  client: string;
  company: string;
  engineerName: string;
  engineerLicense: string;
  location: string;
  revision: string;
  updatedAt: string;
  createdAt: string;
  standard: NormativeStandardId;
  jurisdiction: string;
  unitSystem: UnitSystem;
  currency: 'EUR' | 'BRL' | 'USD';
  eurToBrlRate?: number; // daily FX rate EUR -> BRL
  fxRateDate?: string;
  fxRateSource?: string;
  wasteFactorPct: number;
  laborCostPct: number;
  hydraulicMethod: HydraulicMethod;
  fluidTempC: number;
  altitudeM?: number; // site elevation above sea level (m) for Patm / NPSHa
  minSprinklerPressureBar: number;
  maxVelocityMs: number;
  hoseAllowanceLmin: number;
  topologyType: NetworkTopologyType;
  systemType?: SprinklerSystemType;
  commodityClass?: string;
  notes: string;
}

export type BrazilianHydrantRiskClass =
  | 'LEVE_1'
  | 'MEDIO_2'
  | 'MEDIO_3'
  | 'ELEVADO_4'
  | 'CLASSE_A_RJ'
  | 'CLASSE_B_RJ'
  | 'CLASSE_C_RJ';

export type ControlStationType = 'VGA_WET' | 'DRY_PIPE' | 'PREACTION' | 'DELUGE';

export type PumpDriverOption = 'ELECTRIC_GRID' | 'ELECTRIC_GENERATOR' | 'DIESEL';

export interface ControlStationConfig {
  enabled: boolean;
  tag: string;
  type: ControlStationType;
  nominalDiameterMm: number; // 65, 80, 100, 150, 200
  hasButterflyValve: boolean;
  hasFlowSwitch: boolean;
  hasRetardChamber: boolean;
  hasMainDrain50mm: boolean;
  hasTestDrain: boolean;
  hasCheckValve: boolean;
  equivalentLengthOverrideM?: number; // optional manual override
  notes?: string;
}

export interface PumpRoomConfig {
  mainPump1Driver: 'ELECTRIC_GRID' | 'ELECTRIC_GENERATOR';
  mainPump2Driver: PumpDriverOption; // standby / backup pump
  generatorEnabled: boolean;
  generatorPowerFactor: number; // e.g. 0.8
  generatorReservePct: number; // e.g. 25%
  generatorStartingFactor: number; // e.g. 1.6 (soft-starter/star-delta) to 2.5 (DOL)
  suctionType: 'FLOODED' | 'NEGATIVE_LIFT';
  suctionDiameterMm: number;
  suctionLengthM: number;
  suctionLiftM: number; // positive lift height if NEGATIVE_LIFT
  dischargeDiameterMm: number;
  dischargeLengthM: number;
  primingTankLiters: number;
  primingTankHeightM: number;
  hasFlowMeter: boolean;
  hasReliefValve: boolean;
  hasCirculationRelief: boolean;
  hasFireDoorPcf: boolean;
  hasFloorDrain: boolean;
  hasCo2Extinguisher: boolean;
  jockeyEnabled: boolean;
  jockeyFlowPct: number; // % of main flow (default 2%)
  jockeyStartDeltaBar: number; // above main start
  jockeyStopDeltaBar: number; // above jockey start
  mainStartDeltaBar: number; // above required operating pressure
  backupStartDeltaBar: number; // below main start
  roomWidthM: number;
  roomLengthM: number;
  roomHeightM: number;
}

export interface HydrantPoint {
  id: string;
  tag: string;
  floorId: string;
  x: number;
  y: number;
  z: number;
  kind: 'SIMPLES' | 'DUPLO' | 'RECALQUE';
  activeInCalc: boolean;
  cabinetSpec: string;
  validationState: ElementValidationState;
}

export interface HydrantSystemConfig {
  enabled: boolean;
  riskClass: BrazilianHydrantRiskClass;
  standardRef: 'NBR13714' | 'COSCIP_RJ' | 'IT22_SP';
  simultaneousCount: number; // usually 2
  flowPerHydrantLmin: number;
  hoseDiameterMm: number; // 38 or 63
  hoseLengthM: number; // e.g. 30 (2x15m)
  hoseCFactor: number; // 140 typical lined hose
  nozzleDiameterMm: number; // 13, 16, 19, 25
  nozzleType: 'CONICO' | 'REGULAVEL';
  minNozzlePressureMca: number;
  distributionPipeDnMm: number; // 65, 80, 100
  distributionLengthM: number;
  pipeCFactor: number; // 120
  topology?: NetworkTopologyType; // TREE (Árvore), LOOP (Anel - recomendado), GRID (Malha)
  includeWithSprinklers: boolean;
  simultaneousMode: 'COMBINADO_SIMULTANEO' | 'MAIOR_DEMANDA';
  hydrantReserveL: number;
}

export type StorageCommodityClass =
  | 'CLASSE_I'
  | 'CLASSE_II'
  | 'CLASSE_III'
  | 'CLASSE_IV'
  | 'PLASTICO_A_NAO_EXPANDIDO'
  | 'PLASTICO_A_EXPANDIDO'
  | 'PLASTICO_B'
  | 'PLASTICO_C';

export type StorageArrangementType =
  | 'SOLID_PILED'
  | 'PALLETIZED'
  | 'BIN_BOX_SHELF'
  | 'SINGLE_ROW_RACK'
  | 'DOUBLE_ROW_RACK'
  | 'MULTIPLE_ROW_RACK'
  | 'DRIVE_IN_THROUGH'
  | 'PUSH_BACK_FLOW'
  | 'CANTILEVER'
  | 'PORTABLE_RACK'
  | 'OPEN_TOP_CONTAINERS';

export interface StorageRackConfig {
  enabled: boolean;
  // 1. Commodity Classification
  commodityClass: StorageCommodityClass;
  plasticPercent: number; // % by weight or volume
  packaging: 'PAPELAO' | 'PLASTICO' | 'MADEIRA' | 'ENCAPSULADO' | 'MISTA';
  palletType: 'MADEIRA' | 'PLASTICO' | 'METAL';
  palletWidthM: number;
  palletDepthM: number;
  palletOrientation: 'LONGITUDINAL' | 'TRANSVERSAL';
  // 2. Storage & Ceiling Heights
  maxStorageHeightM: number; // floor to top of commodity
  rackStructureHeightM: number;
  ceilingHeightM: number;
  installationDropM: number; // ceiling minus sprinkler deflector height
  // 3. Rack Dimensions & Arrangement
  arrangement: StorageArrangementType;
  rackDepthM: number;
  rackWidthM: number;
  tierCount: number; // number of storage levels
  tierSpacingM: number; // height between beams
  firstTierHeightM: number;
  // 4. Aisles
  mainAisleWidthM: number;
  crossAisleWidthM: number;
  minRackGapM: number;
  // 5. Flue Spaces
  hasLongitudinalFlue: boolean;
  longitudinalFlueMm: number;
  hasTransverseFlue: boolean;
  transverseFlueMm: number;
  transverseFlueSpacingM: number;
  fluesVerticallyAligned: boolean;
  // 6. Shelf Type
  shelfType: 'OPEN' | 'SOLID';
  solidShelfAreaM2: number;
  shelfMaterial: 'METAL' | 'MADEIRA' | 'GRADE' | 'DECKING';
  hasIntermediateDecking: boolean;
  // 7. Encapsulation
  encapsulation: 'NONE' | 'PARTIAL' | 'FULL';
  encapsulationMaterial: 'FILME_PLASTICO' | 'PAPEL' | 'OUTRO';
  // 8. System Selection & Hydraulics
  protectionSystem: 'CMDA' | 'CMSA' | 'ESFR' | 'CMDA_IN_RACK';
  pipeSystemType: 'WET' | 'DRY' | 'PREACTION';
  designDensityMmMin: number;
  designAreaM2: number;
  simultaneousHeads: number;
  minOperatingPressureBar: number;
  kFactorMetric: number;
  activationTempC: number;
  responseType: 'STANDARD' | 'QUICK' | 'ESFR';
  // 9. In-Rack Sprinklers
  inRackRequired: boolean;
  inRackLevels: number;
  inRackHorizontalSpacingM: number;
  inRackVerticalSpacingM: number;
  hasHorizontalBarriers: boolean;
  inRackRemoteHeads: number; // typically 8
  // 10. Water Supply & Hose Stream
  hoseStreamGpm: number; // 250-500 gpm typical NFPA 13
  durationMin: number; // 60-120 min
  // 11. Obstructions & Special Hazards
  hasObstructions: boolean;
  obstructionNotes: string;
  hasMezzanines: boolean;
  specialCommodities: string; // pneus, aerossóis, líquidos inflamáveis, bobinas de papel
  roofSlopeDeg: number;
  hasSmokeVenting: boolean;
  ahjNotes: string;
}

export interface SygmaProjectModel {
  schemaVersion: string;
  metadata: SygmaProjectMetadata;
  layers: CadLayer[];
  floors: BuildingFloor[];
  zones: CompartmentZone[];
  archElements: ArchitecturalElement[];
  sprinklers: SprinklerHead[];
  nodes: PipeNode[];
  pipes: PipeSegment[];
  equipment: FireEquipment[];
  annotations: CadAnnotation[];
  pump: PumpConfiguration;
  reservoir: ReservoirConfiguration;
  controlStation?: ControlStationConfig;
  pumpRoom?: PumpRoomConfig;
  hydrantConfig?: HydrantSystemConfig;
  hydrants?: HydrantPoint[];
  storageConfig?: StorageRackConfig;
  modelRevision: number;
  hydraulicResults: HydraulicRunResult | null;
  hydraulicResultsRevision: number; // matches modelRevision when valid
  hydraulicResultsValid: boolean;
  changeLog: ChangeLogEntry[];
  snapshots: ProjectVersionSnapshot[];
  aiHistory: AiRecommendation[];
}

export type ActiveWorkspaceTab =
  | 'PROJETO'
  | 'CAD'
  | 'VISTAS'
  | 'ARQUITETURA'
  | 'SPRINKLERS'
  | 'HIDRANTES'
  | 'TUBAGENS'
  | 'HIDRAULICA'
  | 'BOMBAS'
  | 'NORMAS'
  | 'BIM3D'
  | 'INTERFERENCIAS'
  | 'MATERIAIS'
  | 'RELATORIOS'
  | 'IA'
  | 'GESTAO'
  | 'MANUAL';

export type CadTool =
  | 'SELECT'
  | 'PAN'
  | 'ZOOM_WINDOW'
  | 'WALL'
  | 'BEAM'
  | 'COLUMN'
  | 'DOOR'
  | 'ZONE'
  | 'ZONE_POLY'
  | 'REMOTE_AREA'
  | 'SPRINKLER'
  | 'HYDRANT'
  | 'PIPE'
  | 'DIMENSION'
  | 'TEXT'
  | 'CALIBRATE'
  | 'DELETE';
