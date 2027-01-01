import { PROJECTS } from '../data';
import { useStore } from '../store';
import { CoverCard } from '../components/Cards';
import { PageHead } from '../components/Shell';

const FILTERS = ['All', 'Blender', 'Resolve'] as const;

export default function Projects() {
  const { s, dispatch } = useStore();
  const list = PROJECTS.filter((p) => s.filter === 'All' || p.app === s.filter);
  return (
    <>
      <PageHead
        kicker="Projects"
        title="Projects"
        sub={`${PROJECTS.length} projects · 8.5 GB in Cloud Drive`}
        actions={<><button className="btn btn-ghost">Import from D:</button><button className="btn btn-primary">+ New project</button></>}
      />
      <div className="chips" role="group" aria-label="Filter projects">
        {FILTERS.map((f) => <button key={f} className="filter" aria-pressed={s.filter === f} onClick={() => dispatch({ type: 'filter', filter: f })}>{f}</button>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16, padding: '26px var(--pad-x) 40px var(--pad-l)' }}>
        {list.map((p) => <CoverCard key={p.id} p={p} w="100%" h={200} showProgress={false} />)}
      </div>
    </>
  );
}
