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
