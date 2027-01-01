import { DAILY_SPEND, DRIVE_FILES, DRIVE_FOLDERS, RENDERS, RULES, TRANSACTIONS, formatINR, hm, minutesOf, projectName } from '../data';
import { useStore } from '../store';
import { PageHead } from '../components/Shell';
import { Bar, Chip, Panel, Sim, Switch, Tiles, pressable, statusTone } from '../components/ui';

export function CloudDrive() {
  const { s, dispatch } = useStore();
  const folder = DRIVE_FOLDERS[s.driveFolder];
  const items = DRIVE_FILES.filter((f) => f.in === folder.name);
  return (
    <>
      <PageHead kicker="Cloud Drive · D:" title="Cloud Drive" sub="Shows on your PC as drive D:. 9.8 GB of 50 GB used."
        actions={<><button className="btn btn-ghost">New folder</button><button className="btn btn-primary">Upload</button></>} />
      <div className="grid">
        <Panel span={3} title="Folders">
          <table className="table"><tbody>
            {DRIVE_FOLDERS.map((f, i) => (
              <tr key={f.name} className={'clickable' + (s.driveFolder === i ? ' selected' : '')} aria-current={s.driveFolder === i ? 'true' : undefined} {...pressable(() => dispatch({ type: 'driveFolder', index: i }))}>
                <td><strong>{f.name}</strong></td><td className="num mono">{f.size}</td>
              </tr>
            ))}
          </tbody></table>
          <Bar pct={20} />
          <span className="mono">9.8 of 50 GB</span>
        </Panel>
        <Panel span={9} title={`D:\\${folder.name}`} note={`${items.length} items`}>
          <table className="table">
            <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Modified</th><th /></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={5} style={{ color: 'var(--muted)' }}>This folder is empty.</td></tr>}
              {items.map((f) => (
                <tr key={f.name}><td>{f.folder ? <strong>{f.name}</strong> : f.name}</td><td className="mono">{f.type}</td><td className="mono">{f.size}</td><td className="mono">{f.modified}</td><td className="num"><button className="btn btn-ghost btn-sm">{f.folder ? 'Open' : 'Download'}</button></td></tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel span={12} title="Transfers">
          <table className="table">
            <thead><tr><th>File</th><th style={{ width: 260 }}>Progress</th><th>Status</th><th /></tr></thead>
            <tbody>
              <tr><td><strong>lantern_cut4.mp4</strong></td><td><Bar pct={64} red /></td><td><Chip tone="live">Uploading 64%</Chip></td><td className="num"><button className="btn btn-ghost btn-sm">Pause</button></td></tr>
              <tr><td><strong>kitchen_0031.exr</strong></td><td><Bar pct={100} /></td><td><Chip tone="ok">Downloaded</Chip></td><td className="num"><button className="btn btn-ghost btn-sm">Show</button></td></tr>
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}

export function Renders() {
  return (
    <>
      <PageHead kicker="Renders" title="Render queue" sub="Renders run on cloud GPUs, even when no app is open." actions={<button className="btn btn-primary">+ New render</button>} />
      <div className="grid">
        <section className="span-12"><Tiles cols={4} items={[{ label: 'Rendering', value: '1', sub: 'Kitchen stills · 62%' }, { label: 'Queued', value: '1', sub: 'Balcony loop' }, { label: 'Finished today', value: '2', sub: '₹221.60' }, { label: 'Spent on renders', value: '₹1,140', sub: 'this month' }]} /></section>
        <Panel span={12} title="Queue">
          <table className="table">
            <thead><tr><th>Render</th><th>Project</th><th>Frames</th><th style={{ width: 180 }}>Progress</th><th>Status</th><th>Cost</th><th /></tr></thead>
            <tbody>
              {RENDERS.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.name}</strong></td><td className="mono">{projectName(r.projectId)}</td><td className="mono">{r.frames}</td>
                  <td><Bar pct={r.progress} red={r.status === 'Rendering'} /></td>
                  <td><Chip tone={statusTone(r.status)}>{r.status === 'Failed' ? 'Failed · GPU lost' : r.status}</Chip></td>
                  <td className="mono">{r.cost}</td>
                  <td className="num"><button className="btn btn-ghost btn-sm">{r.status === 'Done' ? 'Download' : r.status === 'Failed' ? 'Re-run' : r.status === 'Queued' ? 'Cancel' : 'View'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}

export function Billing() {
  const { s, openDialog } = useStore();
  const max = Math.max(...DAILY_SPEND);
  return (
    <>
      <PageHead kicker="Wallet" title="Credits & billing" sub="Prepaid in ₹. Apps are billed per minute while they run."
        actions={<><button className="btn btn-ghost">Download statement</button><button className="btn btn-primary" onClick={() => openDialog({ kind: 'credits' })}>Add credits</button></>} />
      <div className="grid">
        <Panel span={5} title="Balance">
          <Tiles items={[
            { label: 'Credits left', value: formatINR(s.balance), sub: '≈ ' + hm(minutesOf(s.balance, 60)) + ' of Blender' },
            { label: 'This month', value: formatINR(Math.round(s.monthSpent * 100) / 100), sub: `of ${formatINR(RULES.monthlyLimit)} limit` },
            { label: 'Low-credit warning', value: `${RULES.minCreditMinutes} min`, sub: 'before ₹0' },
            { label: 'Billing', value: 'Per minute', sub: 'while an app runs' }
          ]} />
        </Panel>
        <Panel span={7} title="Spend, last 14 days">
          <div className="chart" role="img" aria-label={`Daily spend over the last 14 days, highest ₹${max}`}>
            {DAILY_SPEND.map((d, i) => (
              <div key={i} className={'col' + (i === DAILY_SPEND.length - 1 ? ' today' : '')}>
                <small>{d ? '₹' + d : ''}</small>
                <i style={{ height: Math.max(2, Math.round((d / max) * 130)) }} />
                <small>{11 + i}</small>
              </div>
            ))}
          </div>
        </Panel>
        <Panel span={12} title="Transactions" note="Billed per minute">
          <table className="table">
            <thead><tr><th>Date</th><th>What</th><th className="num">Amount</th><th className="num">Balance</th></tr></thead>
            <tbody>
              {TRANSACTIONS.map((t) => (
                <tr key={t.date + t.what}><td className="mono">{t.date}</td><td>{t.what}</td><td className="num mono">{t.simulated ? <Sim /> : t.amount}</td><td className="num mono">{t.balance}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}

type Row = { label: string; sub?: string; toggle?: string; value?: string; chip?: string; button?: string };
const SECTIONS: Record<string, Row[]> = {
  'General': [
    { label: 'Language', value: 'English' },
    { label: 'Appearance', sub: 'Follows your Windows light or dark setting', value: 'Dark (from Windows)' },
    { label: 'Opening animation', sub: 'Plays when you open Crean yourself', toggle: 'intro' },
    { label: 'Opening sound', sub: 'Never plays when Crean starts with Windows', toggle: 'sound' }
  ],
  'Startup & tray': [
    { label: 'Start Crean with Windows', sub: 'Starts quietly in the system tray', toggle: 'boot' },
    { label: 'Closing the window keeps Crean in the tray', sub: 'Sessions and renders keep running', toggle: 'tray' },
    { label: 'Floating overlay during sessions', sub: 'Small always-on-top timer and cost. Off by default', toggle: 'overlay' }
  ],
  'Sessions & auto-stop': [
    { label: 'Stop at ₹0', sub: 'Can’t be turned off', chip: 'Always on' },
    { label: `Stop after ${RULES.idleStopMinutes} min idle`, sub: 'You get a warning 2 minutes before', toggle: 'idle' },
    { label: 'Monthly spending limit', sub: 'Sessions stop when you reach it', value: formatINR(RULES.monthlyLimit) },
    { label: 'Stop when offline', sub: `After ${RULES.offlineStopMinutes} minutes without a connection`, chip: 'Always on' },
    { label: `Warn when ${RULES.minCreditMinutes} min of credit is left`, toggle: 'warn' }
  ],
  'Stream quality': [
    { label: 'Resolution', value: '2560 × 1440' },
    { label: 'Frame rate', value: '60 fps' },
    { label: 'Quality', sub: 'Lowers itself on a slow connection', value: 'Auto' },
    { label: 'Region', sub: 'Closest data centre', value: 'Mumbai' }
  ],
  'Cloud Drive': [
    { label: 'Drive letter', sub: 'How Cloud Drive shows on your PC', value: 'D:' },
    { label: 'Connect drive when Crean starts', toggle: 'sync' },
    { label: 'Keep offline copies of open projects', sub: 'Uses space on your PC', toggle: 'offline' },
    { label: 'Storage plan', sub: '9.8 GB of 50 GB used', button: 'Change' }
  ],
  'Notifications': [
    { label: 'Render finished', toggle: 'n1' },
    { label: 'Session stopped automatically', toggle: 'n2' },
    { label: 'Low credit', toggle: 'n3' },
    { label: 'Product news', toggle: 'n4' }
  ],
  'Account': [
    { label: 'Name', value: 'Murali' },
    { label: 'Email', value: 'murali@…' },
    { label: 'Sign out', sub: 'Running sessions stop first', button: 'Sign out' },
    { label: 'Delete account', sub: 'Removes your projects and Cloud Drive files', button: 'Delete…' }
  ]
};

export function Settings() {
  const { s, dispatch } = useStore();
  return (
    <>
      <PageHead kicker="Settings" title="Settings" sub="Murali · murali@…" />
      <div className="grid">
        <Panel span={3}>
          <table className="table"><tbody>
            {Object.keys(SECTIONS).map((n) => (
              <tr key={n} className={'clickable' + (s.settingsSection === n ? ' selected' : '')} aria-current={s.settingsSection === n ? 'true' : undefined} {...pressable(() => dispatch({ type: 'settingsSection', name: n }))}>
                <td style={{ fontWeight: s.settingsSection === n ? 800 : 600, color: s.settingsSection === n ? 'var(--text)' : 'var(--muted)' }}>{n}</td>
              </tr>
            ))}
          </tbody></table>
        </Panel>
        <Panel span={9} title={s.settingsSection}>
          <table className="table"><tbody>
            {SECTIONS[s.settingsSection].map((r) => (
              <tr key={r.label} className={r.toggle ? 'clickable' : ''} onClick={r.toggle ? () => dispatch({ type: 'toggle', key: r.toggle! }) : undefined}>
                <td><strong>{r.label}</strong>{r.sub && <span className="sub">{r.sub}</span>}</td>
                <td className="num" onClick={(e) => r.toggle && e.stopPropagation()}>
                  {r.toggle && <Switch on={!!s.toggles[r.toggle]} onChange={() => dispatch({ type: 'toggle', key: r.toggle! })} label={r.label} />}
                  {r.value && <span className="mono" style={{ color: 'var(--cell)' }}>{r.value}</span>}
                  {r.chip && <Chip tone="grey">{r.chip}</Chip>}
                  {r.button && <button className="btn btn-ghost btn-sm">{r.button}</button>}
                </td>
              </tr>
            ))}
          </tbody></table>
        </Panel>
      </div>
    </>
  );
}
