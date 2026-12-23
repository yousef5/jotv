// Decides whether a copied link points at a video, so the app only offers a
// download for links that are worth it (a video page, not a site's home page).

export interface VideoLink {
  url: string;
  /** Site name, matching PLATFORM_COLORS where there is one */
  site: string;
  /** Same video → same key, whatever tracking the link carries */
  key: string;
  thumbnail: string | null;
}

const VIDEO_FILE = /\.(mp4|m4v|mkv|webm|mov)$/i;
const TRACKING = /^(utm_\w+|si|igsh|igshid|fbclid|feature|pp|ref|ref_src|s|t)$/i;

type Match = (path: string, q: URLSearchParams, host: string) => boolean;

// Host (and its subdomains) → does this path look like one video?
const SITES: [name: string, hosts: string[], match: Match][] = [
  ['YouTube', ['youtube.com', 'youtu.be'], (p, q, h) =>
    h === 'youtu.be' ? /^\/[\w-]{6,}/.test(p) : (p === '/watch' && q.has('v')) || /^\/(shorts|live|embed)\/[\w-]+/.test(p)],
  ['Instagram', ['instagram.com'], (p) => /\/(reels?|p|tv)\/[\w-]+/.test(p)],
  ['TikTok', ['tiktok.com'], (p, _q, h) => (/^v[mt]\./.test(h) ? p.length > 1 : /\/(video|t)\/[\w-]+/.test(p))],
  ['Facebook', ['facebook.com', 'fb.watch'], (p, q, h) =>
    h === 'fb.watch' ? p.length > 1 : (/^\/(watch\/?|video\.php)$/.test(p) && q.has('v')) || /\/(reel|videos|share\/[vr])\/[\w.-]+/.test(p)],
  ['Twitter/X', ['twitter.com', 'x.com'], (p) => /\/status\/\d+/.test(p)],
  ['Reddit', ['v.redd.it'], (p) => p.length > 1],
  ['Twitch', ['twitch.tv'], (p, _q, h) => (h.startsWith('clips.') ? p.length > 1 : /^\/videos\/\d+|\/clip\/[\w-]+/.test(p))],
  ['Vimeo', ['vimeo.com'], (p) => /\/\d{6,}/.test(p)],
  ['Dailymotion', ['dailymotion.com', 'dai.ly'], (p, _q, h) => (h === 'dai.ly' ? p.length > 1 : p.startsWith('/video/'))],
  ['Streamable', ['streamable.com'], (p) => /^\/\w{4,}$/.test(p)],
  ['Rumble', ['rumble.com'], (p) => /^\/v\w+-/.test(p)],
  ['OK.ru', ['ok.ru'], (p) => /^\/video\/\d+/.test(p)],
  ['Bilibili', ['bilibili.com'], (p) => p.startsWith('/video/')],
];

function youtubeId(host: string, path: string, q: URLSearchParams): string | null {
  if (host === 'youtu.be') return path.split('/')[1] || null;
  if (path === '/watch') return q.get('v');
  return path.split('/')[2] || null;
}

/** The copied text as a video link, or null when it isn't one. */
export function videoLink(text: string): VideoLink | null {
  const raw = text.trim();
  if (!/^https?:\/\/\S+$/i.test(raw)) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  const path = u.pathname;

  const site = SITES.find(([, hosts]) => hosts.some((d) => host === d || host.endsWith(`.${d}`)));
  if (site) {
    if (!site[2](path, u.searchParams, host)) return null;
    if (site[0] === 'YouTube') {
      const id = youtubeId(host, path, u.searchParams);
      if (!id) return null;
      return { url: raw, site: 'YouTube', key: `youtube:${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` };
    }
  } else if (!VIDEO_FILE.test(path)) {
    return null;
  }

  const kept = [...u.searchParams].filter(([k]) => !TRACKING.test(k)).map(([k, v]) => `${k}=${v}`).sort().join('&');
  const key = `${host}${path.replace(/\/+$/, '')}${kept ? `?${kept}` : ''}`;
  return { url: raw, site: site?.[0] ?? host, key, thumbnail: null };
}

/** Whether two links are the same video (a library link vs a copied one) */
export function sameVideo(a: string, b: string): boolean {
  const ka = videoLink(a)?.key;
  return ka !== undefined && ka === videoLink(b)?.key;
}
