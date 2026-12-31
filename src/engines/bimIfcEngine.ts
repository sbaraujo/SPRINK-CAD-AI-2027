import type { SygmaProjectModel } from '../types/projectModel';

function ifcGuid(seed: string): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let out = '';
  let val = Math.abs(hash) + 1234567;
  for (let i = 0; i < 22; i++) {
    out += chars[Math.abs(val + i * 31) % chars.length];
    val = (val * 1103515245 + 12345) & 0x7fffffff;
  }
  return out;
}

export function exportProjectToIfc(project: SygmaProjectModel, schema: 'IFC2X3' | 'IFC4' = 'IFC4'): string {
  const lines: string[] = [];
  let id = 1;
  const nextId = () => `#${id++}`;
  const push = (entity: string): string => {
    const ref = nextId();
    lines.push(`${ref}=${entity};`);
    return ref;
  };

  const nowIso = new Date().toISOString().slice(0, 19);
  const projectRef = push(
    `IFCPROJECT('${ifcGuid(project.metadata.id)}',$,'${project.metadata.name.replace(/'/g, '')}','${project.metadata.code}',$,$,$,$,$)`
  );
  const siteRef = push(`IFCSITE('${ifcGuid('SITE')}',$,'Local',$,$,$,$,$,.ELEMENT.,$,$,$,$,$)`);
  const buildingRef = push(`IFCBUILDING('${ifcGuid('BLDG')}',$,'${project.metadata.name.replace(/'/g, '')}',$,$,$,$,$,.ELEMENT.,$,$,$)`);

  push(`IFCRELAGGREGATES('${ifcGuid('REL-SITE')}',$,$,$,${projectRef},(${siteRef}))`);
  push(`IFCRELAGGREGATES('${ifcGuid('REL-BLDG')}',$,$,$,${siteRef},(${buildingRef}))`);

  const storeyRefs = new Map<string, string>();
  const storeyElements = new Map<string, string[]>();

  for (const fl of project.floors) {
    const ref = push(
      `IFCBUILDINGSTOREY('${ifcGuid(fl.id)}',$,'${fl.name.replace(/'/g, '')}','${fl.code}',$,$,$,$,.ELEMENT.,${fl.elevation.toFixed(3)})`
    );
    storeyRefs.set(fl.id, ref);
    storeyElements.set(fl.id, []);
  }
  if (storeyRefs.size > 0) {
    push(`IFCRELAGGREGATES('${ifcGuid('REL-STOREYS')}',$,$,$,${buildingRef},(${Array.from(storeyRefs.values()).join(',')}))`);
  }

  const addPropSet = (targetRef: string, psetName: string, props: Array<[string, string, string | number]>) => {
    const propRefs = props.map(([k, type, v]) => {
      const formatted = typeof v === 'number' ? `${v}` : `'${String(v).replace(/'/g, '')}'`;
      return push(`IFCPROPERTYSINGLEVALUE('${k}',$,${type}(${formatted}),$)`);
    });
    const pset = push(`IFCPROPERTYSET('${ifcGuid(targetRef + psetName)}',$,'${psetName}',$,(${propRefs.join(',')}))`);
    push(`IFCRELDEFINESBYPROPERTIES('${ifcGuid('REL-' + targetRef + psetName)}',$,$,$,(${targetRef}),${pset})`);
  };

  // Architectural elements
  for (const el of project.archElements) {
    const ifcClass =
      el.type === 'WALL'
        ? 'IFCWALLSTANDARDCASE'
        : el.type === 'BEAM'
          ? 'IFCBEAM'
          : el.type === 'COLUMN'
            ? 'IFCCOLUMN'
            : el.type === 'DOOR'
              ? 'IFCDOOR'
              : 'IFCBUILDINGELEMENTPROXY';
    const ref = push(`${ifcClass}('${ifcGuid(el.id)}',$,'${el.name.replace(/'/g, '')}','${el.type}',$,$,$,'${el.id}')`);
    storeyElements.get(el.floorId)?.push(ref);
    addPropSet(ref, 'Pset_SygmaGeometry', [
      ['WidthM', 'IFCREAL', Number(el.width.toFixed(3))],
      ['HeightM', 'IFCREAL', Number(el.height.toFixed(3))],
      ['ElevationBaseM', 'IFCREAL', Number(el.elevationBase.toFixed(3))],
      ['ValidationState', 'IFCTEXT', el.validationState],
    ]);
  }

  // Pipes
  const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
  for (const pipe of project.pipes) {
    const n1 = nodesById.get(pipe.startNodeId);
    const n2 = nodesById.get(pipe.endNodeId);
    const hRes = project.hydraulicResults?.pipeResults[pipe.id];
    const ifcType = schema === 'IFC4' ? 'IFCPIPESEGMENT' : 'IFCFLOWSEGMENT';
    const ref = push(`${ifcType}('${ifcGuid(pipe.id)}',$,'${pipe.tag}','${pipe.role}',$,$,$,'${pipe.id}'${schema === 'IFC4' ? ',.RIGIDSEGMENT.' : ''})`);
    storeyElements.get(pipe.floorId)?.push(ref);
    addPropSet(ref, 'Pset_PipeSegmentTypeCommon', [
      ['NominalDiameterMm', 'IFCREAL', pipe.nominalDiameterMm],
      ['InternalDiameterMm', 'IFCREAL', pipe.internalDiameterMm],
      ['Material', 'IFCTEXT', pipe.material],
      ['LengthM', 'IFCREAL', pipe.lengthM],
      ['StartCoord', 'IFCTEXT', n1 ? `${n1.x},${n1.y},${n1.z}` : ''],
      ['EndCoord', 'IFCTEXT', n2 ? `${n2.x},${n2.y},${n2.z}` : ''],
    ]);
    if (hRes) {
      addPropSet(ref, 'Sygma_Hydraulics', [
        ['FlowLmin', 'IFCREAL', Number(hRes.flowLmin.toFixed(2))],
        ['VelocityMs', 'IFCREAL', Number(hRes.velocityMs.toFixed(2))],
        ['FrictionLossBar', 'IFCREAL', Number(hRes.frictionLossBar.toFixed(4))],
        ['HydraulicValid', 'IFCBOOLEAN', project.hydraulicResultsValid ? '.T.' : '.F.'],
      ]);
    }
  }

  // Sprinklers
  for (const spr of project.sprinklers) {
    const ifcType = schema === 'IFC4' ? 'IFCFIRESUPPRESSIONTERMINAL' : 'IFCFLOWTERMINAL';
    const ref = push(
      `${ifcType}('${ifcGuid(spr.id)}',$,'${spr.tag}','${spr.model}',$,$,$,'${spr.id}'${schema === 'IFC4' ? ',.SPRINKLER.' : ''})`
    );
    storeyElements.get(spr.floorId)?.push(ref);
    addPropSet(ref, 'Pset_FireSuppressionTerminalTypeCommon', [
      ['KFactorMetric', 'IFCREAL', spr.kFactorMetric],
      ['Orientation', 'IFCTEXT', spr.orientation],
      ['TempRatingC', 'IFCREAL', spr.temperatureC],
      ['CoordXYZ', 'IFCTEXT', `${spr.x},${spr.y},${spr.elevation}`],
    ]);
  }

  // Hydrants (Brazilian recessed cabinets & recalque)
  for (const hy of project.hydrants ?? []) {
    const ifcType = schema === 'IFC4' ? 'IFCFIRESUPPRESSIONTERMINAL' : 'IFCFLOWTERMINAL';
    const ref = push(
      `${ifcType}('${ifcGuid(hy.id)}',$,'${hy.tag}','${hy.cabinetSpec.replace(/'/g, '')}',$,$,$,'${hy.id}'${schema === 'IFC4' ? ',.FIREHYDRANT.' : ''})`
    );
    storeyElements.get(hy.floorId)?.push(ref);
    addPropSet(ref, 'Pset_SygmaHydrant', [
      ['Kind', 'IFCTEXT', hy.kind],
      ['CoordXYZ', 'IFCTEXT', `${hy.x},${hy.y},${hy.z}`],
      ['CabinetSpec', 'IFCTEXT', hy.cabinetSpec],
    ]);
  }

  // Zones (IFCSPACE)
  for (const z of project.zones) {
    const ref = push(`IFCSPACE('${ifcGuid(z.id)}',$,'${z.name.replace(/'/g, '')}','${z.hazardClass}',$,$,$,'${z.id}',.ELEMENT.,.INTERNAL.,$)`);
    storeyElements.get(z.floorId)?.push(ref);
    addPropSet(ref, 'Pset_SygmaZone', [
      ['HazardClass', 'IFCTEXT', z.hazardClass],
      ['AreaM2', 'IFCREAL', Number(z.areaM2.toFixed(2))],
      ['DesignDensityMmMin', 'IFCREAL', z.designDensityMmMin],
      ['DesignAreaM2', 'IFCREAL', z.designAreaM2],
    ]);
  }

  // Containment relations
  for (const [flId, refs] of storeyElements.entries()) {
    const sRef = storeyRefs.get(flId);
    if (sRef && refs.length > 0) {
      push(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${ifcGuid('CONTAIN-' + flId)}',$,$,$,(${refs.join(',')}),${sRef})`);
    }
  }

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('SYGMA SprinkCAD AI BIM Export — ${schema}'),'2;1');`,
    `FILE_NAME('${project.metadata.code}.ifc','${nowIso}',('${project.metadata.engineerName.replace(/'/g, '')}'),('${project.metadata.company.replace(/'/g, '')}'),'SYGMA-SPRINKCAD-2027','SYGMA-BIM-ENGINE','');`,
    `FILE_SCHEMA(('${schema}'));`,
    'ENDSEC;',
    'DATA;',
  ];

  return [...header, ...lines, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
}

export interface IfcImportResult {
  ok: boolean;
  schema: string;
  floorsImported: number;
  pipesImported: number;
  sprinklersImported: number;
  hydrantsImported: number;
  archImported: number;
  warnings: string[];
  error?: string;
  floors: SygmaProjectModel['floors'];
  archElements: SygmaProjectModel['archElements'];
  nodes: SygmaProjectModel['nodes'];
  pipes: SygmaProjectModel['pipes'];
  sprinklers: SygmaProjectModel['sprinklers'];
  hydrants: NonNullable<SygmaProjectModel['hydrants']>;
}

/**
 * Validates and imports an IFC2X3 / IFC4 STEP file back into structured engineering entities.
 * Preserves storeys, pipes, sprinklers, hydrants and architectural elements exported by SYGMA
 * (or compatible Pset properties), reporting explicit warnings for unsupported solid geometry.
 */
export function importProjectFromIfc(ifcText: string, maxBytes = 20 * 1024 * 1024): IfcImportResult {
  const empty = (error: string): IfcImportResult => ({
    ok: false,
    schema: 'UNKNOWN',
    floorsImported: 0,
    pipesImported: 0,
    sprinklersImported: 0,
    hydrantsImported: 0,
    archImported: 0,
    warnings: [],
    error,
    floors: [],
    archElements: [],
    nodes: [],
    pipes: [],
    sprinklers: [],
    hydrants: [],
  });

  if (!ifcText || !ifcText.trim()) return empty('Ficheiro IFC vazio.');
  if (ifcText.length > maxBytes) return empty(`Ficheiro IFC excede o limite de ${(maxBytes / 1024 / 1024).toFixed(0)} MB.`);
  if (!ifcText.includes('ISO-10303-21') || !ifcText.includes('DATA;')) {
    return empty('Formato IFC inválido: cabeçalho ISO-10303-21 / seção DATA não encontrados.');
  }

  const schemaMatch = ifcText.match(/FILE_SCHEMA\s*\(\(\s*'([^']+)'/i);
  const schema = schemaMatch?.[1] ?? 'IFC4';

  const entities = new Map<string, { type: string; rawArgs: string }>();
  const singleVals = new Map<string, { name: string; val: string }>();
  const psets = new Map<string, { name: string; props: Record<string, string> }>();
  const relProps = new Map<string, Record<string, string>>(); // elementRef -> merged props
  const relContained = new Map<string, string>(); // elementRef -> storeyRef

  const lineRe = /^\s*(#\d+)\s*=\s*([A-Z0-9_]+)\s*\((.*)\)\s*;\s*$/;
  for (const line of ifcText.split(/\r?\n/)) {
    const m = line.match(lineRe);
    if (!m) continue;
    const [, ref, type, rawArgs] = m;
    entities.set(ref, { type, rawArgs });
    if (type === 'IFCPROPERTYSINGLEVALUE') {
      const pm = rawArgs.match(/^'([^']*)'\s*,\s*[^,]*,\s*[A-Z0-9_]+\(([^)]*)\)/);
      if (pm) {
        singleVals.set(ref, { name: pm[1], val: pm[2].replace(/^'|'$/g, '') });
      }
    }
  }

  // Second pass: PropertySets
  for (const [ref, ent] of entities.entries()) {
    if (ent.type === 'IFCPROPERTYSET') {
      const nm = ent.rawArgs.match(/^'[^']*'\s*,\s*[^,]*,\s*'([^']*)'\s*,\s*[^,]*,\s*\(([^)]*)\)/);
      if (nm) {
        const props: Record<string, string> = {};
        for (const pr of nm[2].split(',').map((s) => s.trim())) {
          const sv = singleVals.get(pr);
          if (sv) props[sv.name] = sv.val;
        }
        psets.set(ref, { name: nm[1], props });
      }
    }
  }

  // Third pass: Relations
  for (const [, ent] of entities.entries()) {
    if (ent.type === 'IFCRELDEFINESBYPROPERTIES') {
      const rm = ent.rawArgs.match(/\(([^)]*)\)\s*,\s*(#\d+)/);
      if (rm) {
        const ps = psets.get(rm[2]);
        if (ps) {
          for (const elRef of rm[1].split(',').map((s) => s.trim())) {
            relProps.set(elRef, { ...(relProps.get(elRef) ?? {}), ...ps.props });
          }
        }
      }
    } else if (ent.type === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') {
      const cm = ent.rawArgs.match(/\(([^)]*)\)\s*,\s*(#\d+)\s*$/);
      if (cm) {
        for (const elRef of cm[1].split(',').map((s) => s.trim())) {
          relContained.set(elRef, cm[2]);
        }
      }
    }
  }

  const floors: SygmaProjectModel['floors'] = [];
  const floorIdByRef = new Map<string, string>();
  let lvl = 0;
  for (const [ref, ent] of entities.entries()) {
    if (ent.type === 'IFCBUILDINGSTOREY') {
      const args = ent.rawArgs.split(',');
      const name = (args[2] ?? `'Piso ${lvl}'`).trim().replace(/^'|'$/g, '');
      const code = (args[3] ?? `'P${lvl}'`).trim().replace(/^'|'$/g, '');
      const elev = parseFloat(args[9] ?? '0') || 0;
      const fid = `FL-IFC-${lvl}`;
      floorIdByRef.set(ref, fid);
      floors.push({
        id: fid,
        name,
        code: code === '$' ? `P${lvl}` : code,
        levelIndex: lvl,
        elevation: elev,
        height: 3.6,
        ceilingHeight: 3.2,
        roofSlopeDeg: 0,
        roofType: 'FLAT',
        roofRidgeAxis: 'X',
      });
      lvl++;
    }
  }
  const defaultFloorId = floors[0]?.id ?? 'FL-00';

  const nodes: SygmaProjectModel['nodes'] = [];
  const nodeByKey = new Map<string, string>();
  const getOrMakeNode = (x: number, y: number, z: number, floorId: string, nodeType: SygmaProjectModel['nodes'][number]['nodeType'] = 'JUNCTION') => {
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    const existing = nodeByKey.get(key);
    if (existing) return existing;
    const id = `N-IFC-${nodes.length + 1}`;
    nodeByKey.set(key, id);
    nodes.push({ id, tag: `N-${nodes.length + 1}`, floorId, x, y, z, nodeType });
    return id;
  };

  const pipes: SygmaProjectModel['pipes'] = [];
  const sprinklers: SygmaProjectModel['sprinklers'] = [];
  const hydrants: NonNullable<SygmaProjectModel['hydrants']> = [];
  const archElements: SygmaProjectModel['archElements'] = [];
  const warnings: string[] = [];
  let unsupportedSolids = 0;

  for (const [ref, ent] of entities.entries()) {
    const props = relProps.get(ref) ?? {};
    const sRef = relContained.get(ref);
    const floorId = (sRef && floorIdByRef.get(sRef)) || defaultFloorId;

    if (ent.type === 'IFCPIPESEGMENT' || ent.type === 'IFCFLOWSEGMENT') {
      const m = ent.rawArgs.match(/^'[^']*'\s*,\s*[^,]*,\s*'([^']*)'\s*,\s*'([^']*)'/);
      const tag = m?.[1] ?? `T-IFC-${pipes.length + 1}`;
      const role = (m?.[2] ?? 'BRANCH') as SygmaProjectModel['pipes'][number]['role'];
      const sc = (props.StartCoord ?? '').split(',').map(Number);
      const ec = (props.EndCoord ?? '').split(',').map(Number);
      if (sc.length === 3 && ec.length === 3 && sc.every(Number.isFinite) && ec.every(Number.isFinite)) {
        const n1 = getOrMakeNode(sc[0], sc[1], sc[2], floorId);
        const n2 = getOrMakeNode(ec[0], ec[1], ec[2], floorId);
        const len = Math.max(0.1, Number(props.LengthM) || Math.hypot(ec[0] - sc[0], ec[1] - sc[1], ec[2] - sc[2]));
        pipes.push({
          id: `P-IFC-${pipes.length + 1}`,
          tag,
          floorId,
          startNodeId: n1,
          endNodeId: n2,
          nominalDiameterMm: Number(props.NominalDiameterMm) || 50,
          internalDiameterMm: Number(props.InternalDiameterMm) || 52.5,
          material: (props.Material || 'STEEL_SCH40') as SygmaProjectModel['pipes'][number]['material'],
          role: ['RISER', 'MAIN', 'CROSS_MAIN', 'BRANCH', 'DROP', 'HEADER'].includes(role) ? role : 'BRANCH',
          cFactor: 120,
          roughnessMm: 0.045,
          lengthM: Number(len.toFixed(2)),
          equivalentLengthM: 0,
          fittings: [],
        });
      } else {
        unsupportedSolids++;
      }
    } else if (ent.type === 'IFCFIRESUPPRESSIONTERMINAL' || ent.type === 'IFCFLOWTERMINAL') {
      const m = ent.rawArgs.match(/^'[^']*'\s*,\s*[^,]*,\s*'([^']*)'/);
      const tag = m?.[1] ?? `SPK-IFC-${sprinklers.length + 1}`;
      const coords = (props.CoordXYZ ?? '').split(',').map(Number);
      if (coords.length === 3 && coords.every(Number.isFinite)) {
        if (props.Kind) {
          hydrants.push({
            id: `HYD-IFC-${hydrants.length + 1}`,
            tag,
            floorId,
            x: coords[0],
            y: coords[1],
            z: coords[2],
            kind: (props.Kind as 'SIMPLES' | 'DUPLO' | 'RECALQUE') || 'SIMPLES',
            activeInCalc: false,
            cabinetSpec: props.CabinetSpec || 'Abrigo importado IFC',
            validationState: 'PENDING',
          });
        } else {
          sprinklers.push({
            id: `SPK-IFC-${sprinklers.length + 1}`,
            tag,
            floorId,
            x: coords[0],
            y: coords[1],
            elevation: coords[2],
            kFactorMetric: Number(props.KFactorMetric) || 80,
            orientation: (props.Orientation as SygmaProjectModel['sprinklers'][number]['orientation']) || 'UPRIGHT',
            temperatureC: Number(props.TempRatingC) || 68,
            manufacturer: 'IFC',
            model: 'Importado',
            connectionDn: 15,
            coverageAreaM2: 12,
            activeInRemoteArea: false,
            minPressureBar: 0.5,
            validationState: 'PENDING',
          });
        }
      } else {
        unsupportedSolids++;
      }
    } else if (ent.type === 'IFCEXTRUDEDAREASOLID' || ent.type === 'IFCFACETEDBREP') {
      unsupportedSolids++;
    } else if (ent.type === 'IFCWALLSTANDARDCASE' || ent.type === 'IFCBEAM' || ent.type === 'IFCCOLUMN') {
      const m = ent.rawArgs.match(/^'[^']*'\s*,\s*[^,]*,\s*'([^']*)'/);
      archElements.push({
        id: `ARC-IFC-${archElements.length + 1}`,
        floorId,
        type: ent.type === 'IFCBEAM' ? 'BEAM' : ent.type === 'IFCCOLUMN' ? 'COLUMN' : 'WALL',
        layerId: ent.type === 'IFCBEAM' ? 'STRUCT_BEAMS' : ent.type === 'IFCCOLUMN' ? 'STRUCT_COLUMNS' : 'ARCH_WALLS',
        name: m?.[1] ?? 'Elemento IFC',
        x1: 0,
        y1: 0,
        x2: ent.type === 'IFCCOLUMN' ? 0 : 4,
        y2: 0,
        width: Number(props.WidthM) || 0.25,
        height: Number(props.HeightM) || 3.0,
        elevationBase: Number(props.ElevationBaseM) || 0,
        validationState: 'PENDING',
        origin: 'IMPORTED',
      });
    }
  }

  if (unsupportedSolids > 0) {
    warnings.push(`${unsupportedSolids} entidade(s) geométrica(s) sólida(s)/B-Rep sem coordenadas Pset foram ignoradas (validação manual necessária em visualizador IFC externo).`);
  }

  return {
    ok: true,
    schema,
    floorsImported: floors.length,
    pipesImported: pipes.length,
    sprinklersImported: sprinklers.length,
    hydrantsImported: hydrants.length,
    archImported: archElements.length,
    warnings,
    floors,
    archElements,
    nodes,
    pipes,
    sprinklers,
    hydrants,
  };
}
