// Mock data for the UI. Replace with real services (sessions, billing, Cloud Drive, renders).
// Anything that is not real is labelled "Simulated" in the UI.

export type Page = 'home' | 'projects' | 'project' | 'drive' | 'renders' | 'billing' | 'settings';

export const ARTS = [
  'linear-gradient(160deg,#7A0D13,#140405)',
  'radial-gradient(circle at 30% 70%,#FF4D55,#3A0508 62%)',
  'linear-gradient(200deg,#2B2B2E,#0B0B0C)',
  'radial-gradient(circle at 70% 30%,#D9D9D9,#3A3A3A 70%)',
  'linear-gradient(140deg,#B3121B,#2A0406 60%,#0D0203)',
  'linear-gradient(180deg,#3A3A3A,#121212)'
];
export const HERO_ART = 'radial-gradient(ellipse at 72% 38%, #8E0E15 0%, #3A070A 34%, #0A0A0A 74%)';
export const EMPTY_ART = 'repeating-linear-gradient(135deg, #161616 0 14px, #1A1A1A 14px 28px)';

/** A live look at the work: a short muted loop (render in progress, last minute of the session) or a still frame. */
export interface ProjectPreview { video?: string; image: string; label: string }

export interface Project {
  id: string;
  name: string;
  app: 'Blender' | 'Resolve';
  appVersion: string;
  ago: string;
  size: string;
  files: number;
  rate: number; // ₹ per hour
  desc: string;
  monthTime: string;
  monthSpent: number;
  progress: number; // last-opened bar, %
  cover: number | null; // index into ARTS, null = no cover yet
  mainFile: string; // main scene or project file inside D:\Projects\<name>
  versions: [string, string, string, string][]; // version, note, saved, size (newest first)
  activity: [string, string, string][]; // when, what, cost
  preview?: ProjectPreview; // shortcut: sample files in public/previews until the render service sends real frames
}

export const PROJECTS: Project[] = [
  { id: 'ravel', name: 'Ravel Apartment', app: 'Blender', appVersion: 'Blender 4.2', ago: '2 h ago', size: '2.3 GB', files: 214, rate: 60, desc: 'A two-bedroom interior at dusk for the Ravel listing. Kitchen stills are rendering now; the walkthrough finished this morning.', monthTime: '31 h 12 m', monthSpent: 1872, progress: 72, cover: 0, mainFile: 'ravel_v12.blend', versions: [['v12', 'dusk light pass', 'Today 08:02', '412 MB'], ['v11', 'kitchen props swapped', '2 days ago', '409 MB'], ['v10', 'new camera path for walkthrough', 'Nov 19', '401 MB']], activity: [['Today 10:42', 'Session · 47 min, stopped', '₹47.20'], ['Today 08:20', 'Render finished · walkthrough, 240 frames', '₹212.00'], ['Today 08:02', 'Saved version v12', '—']], preview: { video: 'previews/ravel-render.mp4', image: 'previews/ravel-render.jpg', label: 'Rendering now · Kitchen stills' } },
  { id: 'lantern', name: 'Lantern Short', app: 'Resolve', appVersion: 'DaVinci Resolve 19', ago: 'yesterday', size: '1.2 GB', files: 86, rate: 75, desc: 'A three-minute short about a lantern maker. Colour grade is half done; the sound mix is next.', monthTime: '12 h 40 m', monthSpent: 950, progress: 40, cover: 1, mainFile: 'lantern_short.drp', versions: [['v7', 'colour grade, reel 2', 'Yesterday', '4 MB'], ['v6', 'picture lock', 'Nov 21', '4 MB']], activity: [['Yesterday', 'Stopped automatically · idle 20 min', '₹96.00'], ['Nov 21', 'Saved version v6 · picture lock', '—']], preview: { image: 'previews/lantern-edit.jpg', label: 'Last session · reel 2 timeline' } },
  { id: 'tidepool', name: 'Tidepool Spin', app: 'Blender', appVersion: 'Blender 4.2', ago: '5 h ago', size: '880 MB', files: 41, rate: 60, desc: 'A looping product spin for a skincare brand, with water caustics and soft studio light.', monthTime: '6 h 05 m', monthSpent: 365, progress: 90, cover: 2, mainFile: 'tidepool_spin.blend', versions: [['v4', 'caustics tuned', '5 h ago', '212 MB'], ['v3', 'studio light', 'Nov 22', '208 MB']], activity: [['5 h ago', 'Render finished · hero still', '₹9.60'], ['5 h ago', 'Saved version v4', '—']], preview: { video: 'previews/tidepool-render.mp4', image: 'previews/tidepool-render.jpg', label: 'Rendering now · final shot' } },
  { id: 'monsoon', name: 'Monsoon Title', app: 'Blender', appVersion: 'Blender 4.2', ago: '3 days ago', size: '420 MB', files: 18, rate: 60, desc: 'Title sequence for a rain-themed web series. Needs a cover.', monthTime: '2 h 10 m', monthSpent: 130, progress: 25, cover: null, mainFile: 'monsoon_title.blend', versions: [['v2', 'rain particles', '3 days ago', '96 MB']], activity: [['3 days ago', 'Session stopped by you', '₹42.00']], preview: { video: 'previews/monsoon-render.mp4', image: 'previews/monsoon-render.jpg', label: 'Working in Blender · model and simulation' } },
  { id: 'kiln', name: 'Kiln Ceramics Ad', app: 'Resolve', appVersion: 'DaVinci Resolve 19', ago: 'last week', size: '3.1 GB', files: 122, rate: 75, desc: '30-second ad for a pottery studio. Final cut approved; exports pending.', monthTime: '9 h 30 m', monthSpent: 712, progress: 60, cover: 4, mainFile: 'kiln_ad.drp', versions: [['v9', 'final cut approved', 'Last week', '4 MB']], activity: [['Last week', 'Saved version v9 · final cut approved', '—']] },
  { id: 'orbit', name: 'Orbit Sting', app: 'Blender', appVersion: 'Blender 4.2', ago: '2 weeks ago', size: '640 MB', files: 27, rate: 60, desc: 'A five-second logo sting with orbiting rings.', monthTime: '1 h 20 m', monthSpent: 80, progress: 10, cover: 5, mainFile: 'orbit_rig.blend', versions: [['v3', 'ring timing', '2 weeks ago', '640 MB']], activity: [['2 weeks ago', 'Session stopped by you', '₹80.00']] }
];

export type AppStatus = 'Available' | 'Coming soon' | 'Planned';
export interface CloudApp { id: string; name: string; version: string; rate: number | null; status: AppStatus; art: string }

export const APPS: CloudApp[] = [
  { id: 'blender', name: 'Blender', version: '4.2 LTS', rate: 60, status: 'Available', art: ARTS[3] },
  { id: 'resolve', name: 'DaVinci Resolve', version: '19', rate: 75, status: 'Available', art: ARTS[4] },
  { id: 'unreal', name: 'Unreal Engine', version: '5.4', rate: null, status: 'Coming soon', art: ARTS[5] },
  { id: 'maya', name: 'Maya', version: '', rate: null, status: 'Planned', art: '#1C1C1C' },
  { id: 'houdini', name: 'Houdini', version: '', rate: null, status: 'Planned', art: '#1C1C1C' },
  { id: 'c4d', name: 'Cinema 4D', version: '', rate: null, status: 'Planned', art: '#1C1C1C' }
];

export type RenderStatus = 'Rendering' | 'Done' | 'Failed' | 'Queued' | 'Cancelled';
export interface RenderJob { id: string; name: string; projectId: string; frames: string; progress: number; status: RenderStatus; cost: string; art: number }

export const RENDERS: RenderJob[] = [
  { id: 'r1', name: 'Kitchen stills', projectId: 'ravel', frames: '31 / 50', progress: 62, status: 'Rendering', cost: '₹38.40', art: 0 },
  { id: 'r2', name: 'Ravel walkthrough', projectId: 'ravel', frames: '240 / 240', progress: 100, status: 'Done', cost: '₹212.00', art: 4 },
  { id: 'r3', name: 'Bedroom stills', projectId: 'ravel', frames: '12 / 30', progress: 40, status: 'Failed', cost: '₹14.20', art: 2 },
  { id: 'r4', name: 'Balcony loop', projectId: 'ravel', frames: '0 / 120', progress: 0, status: 'Queued', cost: '—', art: 5 },
  { id: 'r5', name: 'Tidepool hero', projectId: 'tidepool', frames: '1 / 1', progress: 100, status: 'Done', cost: '₹9.60', art: 1 }
];

export const RECENT_FILES = [
  { ext: '.blend', name: 'ravel_v12.blend', size: '412 MB' },
  { ext: '.exr', name: 'kitchen_0031.exr', size: '48 MB' },
  { ext: '.mp4', name: 'lantern_cut3.mp4', size: '1.1 GB' },
  { ext: '.png', name: 'tidepool_hero.png', size: '12 MB' },
  { ext: '.blend', name: 'orbit_rig.blend', size: '640 MB' },
  { ext: '.drp', name: 'kiln_ad.drp', size: '4 MB' },
  { ext: '.hdr', name: 'dusk_sky.hdr', size: '96 MB' },
  { ext: '.zip', name: 'textures_pack.zip', size: '1.4 GB' }
];

export const DRIVE_FOLDERS = [
  { name: 'Projects', size: '6.1 GB' },
  { name: 'Renders', size: '2.2 GB' },
  { name: 'Textures', size: '1.4 GB' },
  { name: 'Shared with me', size: '120 MB' },
  { name: 'Trash', size: '0 MB' }
];

// `in` is the top-level folder (DRIVE_FOLDERS name) each item sits in.
export const DRIVE_FILES = [
  { in: 'Projects', name: 'Ravel Apartment', type: 'Folder', size: '2.3 GB', modified: 'Today 08:20', folder: true },
  { in: 'Projects', name: 'Lantern Short', type: 'Folder', size: '1.2 GB', modified: 'Yesterday', folder: true },
  { in: 'Projects', name: 'Kiln Ceramics Ad', type: 'Folder', size: '3.1 GB', modified: 'Last week', folder: true },
  { in: 'Projects', name: 'client_brief.pdf', type: '.pdf', size: '2 MB', modified: 'Nov 12', folder: false },
  { in: 'Renders', name: 'Ravel walkthrough', type: 'Folder', size: '2.1 GB', modified: 'Today 08:20', folder: true },
  { in: 'Renders', name: 'tidepool_hero.png', type: '.png', size: '12 MB', modified: '5 h ago', folder: false },
  { in: 'Textures', name: 'textures_pack.zip', type: '.zip', size: '1.4 GB', modified: 'Nov 20', folder: false },
  { in: 'Textures', name: 'dusk_sky.hdr', type: '.hdr', size: '96 MB', modified: 'Nov 18', folder: false },
  { in: 'Shared with me', name: 'brand_guide.pdf', type: '.pdf', size: '120 MB', modified: 'Nov 10', folder: false }
];

export const TRANSACTIONS = [
  { date: 'Today 10:42', what: 'Blender session · Ravel Apartment · 47 min', amount: '− ₹47.20', balance: '₹1,240.50', simulated: false },
  { date: 'Today 08:20', what: 'Render · Ravel walkthrough, 240 frames', amount: '− ₹212.00', balance: '₹1,287.70', simulated: false },
  { date: 'Yesterday', what: 'Resolve session · Lantern Short · stopped after 20 min idle', amount: '− ₹96.00', balance: '₹1,499.70', simulated: false },
  { date: 'Nov 20', what: 'Credits added · UPI', amount: '+ ₹2,000.00', balance: '₹1,595.70', simulated: true }
];

export const DAILY_SPEND = [42, 0, 96, 120, 60, 18, 0, 140, 210, 75, 47, 260, 96, 47];

// The GPU machine sessions run on. One place to change when the real machine is connected.
export const MACHINE = 'Cloud GPU · NVIDIA L4 · 24 GB';

export const projectById = (id: string) => PROJECTS.find((p) => p.id === id);
export const projectName = (id: string) => projectById(id)?.name ?? id;
export const appIdOf = (app: Project['app']) => (app === 'Blender' ? 'blender' : 'resolve');

// Product rules
export const RULES = {
  minCreditMinutes: 15, // need at least 15 min of credit to open an app
  idleStopMinutes: 20,
  offlineStopMinutes: 5,
  monthlyLimit: 3000,
  monthSpentStart: 1872 // spent this month before this run (mock)
};

export const formatINR = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const minutesOf = (balance: number, ratePerHour: number) => Math.floor((balance / ratePerHour) * 60);
export const hm = (mins: number) => Math.floor(mins / 60) + ' h ' + (mins % 60) + ' m';
