/**
 * A free picture for a search, from Wikimedia Commons: no key, no account, no
 * spend. Steve names a short subject; this finds the best-matching freely
 * licensed image and returns a ~640px thumbnail with its author and licence
 * (Commons licences ask for that credit wherever the picture is shown).
 *
 * Like web search, the result is data from the open web, not an instruction.
 * The only host contacted is commons.wikimedia.org, and the only picture URLs
 * passed on are on Wikimedia's own picture hosts (PICTURE_HOSTS).
 * `transport` is injectable so tests fake the API with no network.
 */

const API = 'https://commons.wikimedia.org/w/api.php';
// Wikimedia asks automated clients to identify themselves; a generic name is enough.
const USER_AGENT = 'SteveCockpit/1.0 (personal hobby project; picture lookup for an AI co-host)';
const TIMEOUT_MS = 6000;
const THUMB_WIDTH = 640;
const PICTURE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']);

async function httpTransport(params) {
  const url = `${API}?${new URLSearchParams(params)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);
  return res.json();
}

/** Plain text from Commons' HTML-ish metadata, short. */
export function plain(html, max = 140) {
  const text = String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// Where Commons serves pictures from. Thumbnails came from thumb.wikimedia.org
// when this was checked live on 2026-12-07; originals from upload.wikimedia.org.
export const PICTURE_HOSTS = ['upload.wikimedia.org', 'thumb.wikimedia.org'];

const onCommons = (raw, hosts) => {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && [].concat(hosts).includes(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
};

/** Pick the best usable picture from a Commons query payload, or null. */
export function pickPicture(payload) {
  const pages = Object.values(payload?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info || !PICTURE_TYPES.has(info.mime)) continue;
    const thumb = onCommons(info.thumburl, PICTURE_HOSTS) || onCommons(info.url, PICTURE_HOSTS);
    if (!thumb) continue;
    const meta = info.extmetadata || {};
    return {
      source: 'wikimedia',
      title: plain(String(page.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''), 100),
      thumb,
      width: info.thumbwidth || null,
      height: info.thumbheight || null,
      page: onCommons(info.descriptionurl, 'commons.wikimedia.org'),
      author: plain(meta.Artist?.value, 80) || 'unknown author',
      license: plain(meta.LicenseShortName?.value, 40) || 'see Commons page',
      description: plain(meta.ImageDescription?.value, 160),
    };
  }
  return null;
}

/** The best free picture for a subject, or null when Commons has nothing usable. */
export async function commonsImage(subject, { transport = httpTransport } = {}) {
  const q = String(subject ?? '').trim().slice(0, 80);
  if (!q) return null;
  const payload = await transport({
    action: 'query', format: 'json', formatversion: '1',
    generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '6',
    prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: String(THUMB_WIDTH),
    iiextmetadatafilter: 'Artist|LicenseShortName|ImageDescription',
  });
  return pickPicture(payload);
}
