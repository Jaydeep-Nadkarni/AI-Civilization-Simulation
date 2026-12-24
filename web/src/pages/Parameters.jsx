import { PARAMS } from '@fourtowns/engine';
import { session } from '../lib/session.js';
import { ORDER, useRun } from '../lib/hooks.js';
import { Page, Panel } from '../components/ui.jsx';
import ParameterTable from '../components/ParameterTable.jsx';

export default function Parameters() { useRun(); return <Page title="Parameters" note={`All ${PARAMS.length} values the simulation keeps for each town, with their history, limits and links to each other.`} right={<a className="text-soft underline underline-offset-2 hover:text-ink" href={`/api/runs/${session.id}/export/daily.csv`} download>Download every daily value (CSV)</a>}>{session.day < 0 ? <Panel>The towns are still being founded.</Panel> : <ParameterTable towns={ORDER} />}</Page>; }
