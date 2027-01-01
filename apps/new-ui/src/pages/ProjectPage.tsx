import { ARTS, EMPTY_ART, MACHINE, PROJECTS, RENDERS, RULES, appIdOf, formatINR } from '../data';
import { useStore } from '../store';
import { CoverCard, Row } from '../components/Cards';
import { Bar, Chip, Icon, Panel, Sim, Switch, Tiles, statusTone } from '../components/ui';
import { Preview } from '../components/Preview';

const TABS = ['Overview', 'Files', 'Setup', 'Versions', 'Renders', 'People & activity'];

export default function ProjectPage() {
  const { s, setTab, launch, openDialog, go } = useStore();
  const p = PROJECTS.find((x) => x.id === s.projectId)!;
  const cover = s.covers[p.id];
  const appId = appIdOf(p.app);
  const renders = RENDERS.filter((r) => r.projectId === p.id);
  const latest = renders[0];
  const running = s.session?.appId === appId;
  const counts: Record<string, string> = { Files: String(p.files), Versions: String(p.versions.length), Renders: String(renders.length) };
  const limitPct = Math.round((p.monthSpent / RULES.monthlyLimit) * 100);

  return (
    <>
      <section className="hero" aria-label="Project cover" style={{ minHeight: 660 }}>
        <div className="hero-art" style={{ background: cover == null ? EMPTY_ART : ARTS[cover] }}>{p.preview && <Preview preview={p.preview} playing />}</div>
        <div className="hero-shade" />
        <div className="hero-fade" />
        <div className="hero-text" style={{ paddingBottom: 124, width: 700 }}>
          <span className="kicker">Projects / {p.app}</span>
          {p.preview && <span className="preview-label"><span className="dot" />{p.preview.label}<Sim /></span>}
          <h1 className="hero-title poster" style={p.name.length > 14 ? { fontSize: 88 } : undefined}>{p.name}</h1>
          <div className="facts"><span className="tag">{p.appVersion}</span><span>{p.size}</span><span>·</span><span>Opened {p.ago}</span><span>·</span><span>₹{p.rate}/h</span><span>·</span><span>{p.files} files</span></div>
          <p className="hero-desc">{p.desc}</p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => launch(appId, p.id)}><Icon name="play" size={14} />{running ? `Show ${p.app} window` : `Open in ${p.app}`}</button>
            <button className="btn btn-grey btn-lg" onClick={() => openDialog({ kind: 'cover', projectId: p.id })}><Icon name="image" size={16} />{cover == null ? 'Add cover' : 'Change cover'}</button>
            <button className="btn btn-round" aria-label="New render" title="New render" onClick={() => go('renders')}><Icon name="render" size={18} /></button>
            <button className="btn btn-round" aria-label="More actions" title="Rename, duplicate, archive, delete"><Icon name="more" size={18} /></button>
          </div>
        </div>
        <aside className="stats-card" aria-label="This month">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div><div className="label">This month</div><div className="big">{p.monthTime}</div></div>
            <div><div className="label">Spent</div><div className="big">{formatINR(p.monthSpent)}</div></div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--muted)' }}><span>Project spending limit</span><span className="mono">{formatINR(p.monthSpent)} / {formatINR(RULES.monthlyLimit)}</span></div>
            <Bar pct={limitPct} />
          </div>
        </aside>
      </section>

      <nav className="tabs" role="tablist" aria-label="Project sections">
        {TABS.map((t) => (
          <button key={t} role="tab" className="tab" aria-selected={s.tab === t} onClick={() => setTab(t)}>
            {t}{counts[t] && <span className="count">{counts[t]}</span>}
          </button>
        ))}
      </nav>

      <div className="grid" role="tabpanel">
        {s.tab === 'Overview' && <>
          <Panel span={8} title="Latest render" action={<button className="link-btn" onClick={() => go('renders')}>Render queue ›</button>}>
            {latest ? (
            <div className="render-preview" style={{ background: ARTS[latest.art] }}>
              {p.preview && <Preview preview={p.preview} playing />}
              <div className="shade" />
              <Chip tone={statusTone(latest.status)}>{latest.status}{latest.status === 'Rendering' ? ` · ${latest.progress}%` : ''}</Chip>
              <div className="info">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}><strong style={{ fontSize: 22 }}>{latest.name}</strong><span className="mono" style={{ color: 'var(--soft)' }}>frames {latest.frames} · {latest.cost}</span></div>
                <Bar pct={latest.progress} red={latest.status === 'Rendering'} />
              </div>
            </div>
            ) : <p style={{ margin: 0, color: 'var(--muted)' }}>No renders yet. Start one from the render queue.</p>}
          </Panel>
          <Panel span={4} title="This project"><Tiles items={[{ label: 'Time this month', value: p.monthTime }, { label: 'Spent this month', value: formatINR(p.monthSpent) }, { label: 'Renders', value: String(renders.length) }, { label: 'Versions', value: String(p.versions.length) }]} /></Panel>
          <Panel span={7} title="Recent activity">
            <table className="table"><tbody>
              {p.activity.map(([d, w, c]) => <tr key={d + w}><td className="mono">{d}</td><td>{w}</td><td className="num mono">{c}</td></tr>)}
            </tbody></table>
          </Panel>
          <Panel span={5} title="Storage on D:" note={p.size + ' total'}>
            <table className="table"><tbody>
              {[['Scenes', 18], ['Textures', 46], ['Renders', 30], ['Other', 6]].map(([n, pct]) => (
                <tr key={n as string}><td style={{ width: 90 }}><strong>{n}</strong></td><td><Bar pct={pct as number} /></td><td className="num mono" style={{ width: 80 }}>{pct}%</td></tr>
              ))}
            </tbody></table>
          </Panel>
        </>}

        {s.tab === 'Files' && (
          <Panel span={12} title={`D:\\Projects\\${p.name}`} note={`${p.files} items`} action={<button className="btn btn-primary btn-sm">Upload files</button>}>
            <table className="table">
              <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Modified</th><th /></tr></thead>
              <tbody>
                <tr><td><strong>{p.mainFile}</strong></td><td><Chip tone="brand">Main file</Chip></td><td className="mono">{p.versions[0]?.[3] ?? '—'}</td><td className="mono">{p.versions[0]?.[2] ?? p.ago}</td><td className="num"><button className="btn btn-primary btn-sm" onClick={() => launch(appId, p.id)}>Open</button></td></tr>
                <tr><td><strong>{p.app === 'Blender' ? 'textures' : 'media'}</strong></td><td className="mono">Folder</td><td className="mono">—</td><td className="mono">—</td><td className="num"><button className="btn btn-ghost btn-sm">Open</button></td></tr>
                <tr><td><strong>renders</strong></td><td className="mono">Folder</td><td className="mono">—</td><td className="mono">—</td><td className="num"><button className="btn btn-ghost btn-sm">Open</button></td></tr>
              </tbody>
            </table>
          </Panel>
        )}

        {s.tab === 'Setup' && <>
          <Panel span={7} title="App and machine" action={<button className="btn btn-ghost btn-sm">Edit</button>}>
            <table className="table"><tbody>
              <tr><td>Opens with</td><td className="num mono">{p.appVersion}</td></tr>
              <tr><td>GPU</td><td className="num mono">{MACHINE}</td></tr>
              <tr><td>Screen resolution</td><td className="num mono">2560 × 1440</td></tr>
              <tr><td>Stream quality</td><td className="num mono">Auto, up to 60 fps</td></tr>
              <tr><td>Region</td><td className="num mono">Mumbai</td></tr>
            </tbody></table>
          </Panel>
          <Panel span={5} title="Automatic stops">
            <table className="table"><tbody>
              <tr><td>Credits reach ₹0</td><td className="num"><Chip tone="grey">Always on</Chip></td></tr>
              <tr><td>Idle for {RULES.idleStopMinutes} min</td><td className="num"><Chip tone="grey">{s.toggles.idle ? 'On' : 'Off'}</Chip></td></tr>
              <tr><td>Project limit {formatINR(RULES.monthlyLimit)} / month</td><td className="num"><Chip tone="grey">On</Chip></td></tr>
              <tr><td>Offline for {RULES.offlineStopMinutes} min</td><td className="num"><Chip tone="grey">Always on</Chip></td></tr>
            </tbody></table>
          </Panel>
          {p.app === 'Blender' && <Panel span={12} title="Plugins" note="Loaded when the app starts" action={<button className="btn btn-ghost btn-sm">Add plugin</button>}>
            <table className="table">
              <thead><tr><th>Add-on</th><th>Version</th><th>Source</th><th className="num">On</th></tr></thead>
              <tbody>
                {[['Node Wrangler', '1.0.4', 'Built in', true], ['BlenderKit', '3.12', 'Uploaded by you', true], ['Photographer', '5.4', 'Uploaded by you', true], ['Sapling Tree Gen', '0.3.5', 'Built in', false]].map(([n, v, src, on]) => (
                  <tr key={n as string}><td><strong>{n}</strong></td><td className="mono">{v}</td><td className="mono">{src}</td><td className="num"><Switch on={on as boolean} onChange={() => {}} label={`${n} on or off`} /></td></tr>
                ))}
              </tbody>
            </table>
          </Panel>}
        </>}

        {s.tab === 'Versions' && (
          <Panel span={12} title="Saved versions" action={<button className="btn btn-primary btn-sm">Save version now</button>}>
            <table className="table">
              <thead><tr><th>Version</th><th>Note</th><th>Saved</th><th>Size</th><th /></tr></thead>
              <tbody>
                {p.versions.map(([v, n, d, sz], i) => (
                  <tr key={v}><td><strong>{v}</strong></td><td>{n}</td><td className="mono">{d}</td><td className="mono">{sz}</td><td className="num">{i === 0 ? <Chip tone="grey">Current</Chip> : <button className="btn btn-ghost btn-sm">Restore</button>}</td></tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}

        {s.tab === 'Renders' && (
          <Panel span={12} title="Renders of this project" action={<button className="btn btn-primary btn-sm" onClick={() => go('renders')}>New render</button>}>
            <table className="table">
              <thead><tr><th>Render</th><th>Frames</th><th style={{ width: 180 }}>Progress</th><th>Status</th><th>Cost</th></tr></thead>
              <tbody>
                {renders.length === 0 && <tr><td colSpan={5} style={{ color: 'var(--muted)' }}>No renders for this project yet.</td></tr>}
                {renders.map((r) => (
                  <tr key={r.id}><td><strong>{r.name}</strong></td><td className="mono">{r.frames}</td><td><Bar pct={r.progress} red={r.status === 'Rendering'} /></td><td><Chip tone={statusTone(r.status)}>{r.status}</Chip></td><td className="mono">{r.cost}</td></tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}

        {s.tab === 'People & activity' && <>
          <Panel span={5} title="People" note="Simulated" action={<button className="btn btn-ghost btn-sm">Invite</button>}>
            <table className="table"><tbody>
              <tr><td><strong>Murali (you)</strong><span className="sub">murali@…</span></td><td className="num"><Chip tone="grey">Owner</Chip></td></tr>
              <tr><td><strong>Anika</strong><span className="sub">anika@…</span></td><td className="num"><Chip tone="grey">Can edit</Chip></td></tr>
            </tbody></table>
          </Panel>
          <Panel span={7} title="Activity">
            <table className="table"><tbody>
              {p.activity.map(([d, w, c]) => <tr key={d + w}><td className="mono">{d}</td><td>{w}</td><td className="num mono">{c}</td></tr>)}
            </tbody></table>
          </Panel>
        </>}
      </div>

      <div style={{ padding: '0 0 40px var(--pad-l)' }}>
        <Row title="More projects">
          {PROJECTS.filter((x) => x.id !== p.id).map((x) => <CoverCard key={x.id} p={x} showProgress={false} />)}
        </Row>
      </div>
    </>
  );
}
