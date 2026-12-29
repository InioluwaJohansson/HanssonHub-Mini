import React, { useEffect, useMemo, useState } from 'react';
import { Globe, Link2, Play } from 'lucide-react';

export interface LinkPreviewData {
  url: string;
  domain: string;
  title?: string;
  description?: string;
  image?: string;
  favicon?: string;
  publisher?: string;
  isVideo?: boolean;
  fetchedAt: number;
}

const CACHE_KEY = 'wa_link_preview_cache_v2';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ERROR_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

const inFlightRequests = new Map<string, Promise<LinkPreviewData | null>>();

const URL_REGEX =
  /((?:https?:\/\/|www\.)[^\s<>"']+|(?:\b[a-zA-Z0-9-]+\.)+(?:com|org|net|io|co|uk|us|edu|gov|dev|app|ai|me|tv|info|biz|gg|ly|ms|xyz|ca|de|fr|jp|in|au|ng)(?:\/[^\s<>"']*)?)/i;

const URL_REGEX_GLOBAL =
  /((?:https?:\/\/|www\.)[^\s<>"']+|(?:\b[a-zA-Z0-9-]+\.)+(?:com|org|net|io|co|uk|us|edu|gov|dev|app|ai|me|tv|info|biz|gg|ly|ms|xyz|ca|de|fr|jp|in|au|ng)(?:\/[^\s<>"']*)?)/gi;

const VIDEO_DOMAIN_RE =
  /(^|\.)(tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com|youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|twitch\.tv|loom\.com)$/i;

const isVideoLink = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    if (VIDEO_DOMAIN_RE.test(parsed.hostname)) return true;
    if (/\/(reel|reels|video|videos|shorts|watch)\b/i.test(parsed.pathname)) return true;
    return false;
  } catch {
    return false;
  }
};

const sanitizeHttpUrl = (raw: string): string | null => {
  if (!raw) return null;
  let cleaned = raw.trim();
  while (cleaned.length > 0 && /[.,!?;:'"\]]$/.test(cleaned)) {
    cleaned = cleaned.slice(0, -1);
  }
  while (
    cleaned.endsWith(')') &&
    (cleaned.match(/\(/g)?.length || 0) < (cleaned.match(/\)/g)?.length || 0)
  ) {
    cleaned = cleaned.slice(0, -1);
  }
  if (!cleaned) return null;
  const candidate = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

export const extractAllUrls = (text?: string | null, limit = 6): string[] => {
  if (!text) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  URL_REGEX_GLOBAL.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_REGEX_GLOBAL.exec(text)) !== null) {
    const startIdx = match.index;
    const raw = match[0];
    if (startIdx > 0 && /[a-zA-Z0-9@.]/.test(text[startIdx - 1]) && !/^https?:\/\//i.test(raw)) {
      continue;
    }
    const clean = sanitizeHttpUrl(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      results.push(clean);
      if (results.length >= limit) break;
    }
  }
  return results;
};

export const extractFirstUrl = (text?: string | null): string | null => {
  const all = extractAllUrls(text, 1);
  return all[0] || null;
};

export const isOnlyLinksText = (text?: string | null): boolean => {
  if (!text) return false;
  const links = extractAllUrls(text);
  if (links.length === 0) return false;
  const stripped = text
    .replace(URL_REGEX_GLOBAL, '')
    .replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
  return stripped.length === 0;
};

const readCache = (): Record<string, LinkPreviewData> => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeCache = (cache: Record<string, LinkPreviewData>) => {
  try {
    const entries = Object.entries(cache)
      .sort((a, b) => (b[1]?.fetchedAt || 0) - (a[1]?.fetchedAt || 0))
      .slice(0, MAX_CACHE_ENTRIES);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
};

const getCachedPreview = (url: string): LinkPreviewData | null => {
  const cache = readCache();
  const entry = cache[url];
  if (!entry) return null;
  const age = Date.now() - (entry.fetchedAt || 0);
  const ttl = entry.title || entry.image ? CACHE_TTL_MS : ERROR_TTL_MS;
  if (age > ttl) return null;
  return entry;
};

const savePreview = (url: string, data: LinkPreviewData) => {
  const cache = readCache();
  cache[url] = data;
  writeCache(cache);
};

const getDomainFromUrl = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
};

const getFallbackTitle = (url: string): string => {
  try {
    const parsed = new URL(url);
    const domain = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    if (!path) return domain;
    const lastSeg = path.split('/').filter(Boolean).pop() || '';
    const readable = decodeURIComponent(lastSeg)
      .replace(/[-_]+/g, ' ')
      .replace(/\.(html?|php|aspx?)$/i, '')
      .trim();
    if (readable && readable.length > 2 && readable.length < 70 && !/^[A-Za-z0-9]{6,14}$/.test(readable)) {
      return readable.charAt(0).toUpperCase() + readable.slice(1);
    }
    return domain;
  } catch {
    return url;
  }
};

const getYouTubeThumbnail = (url: string): string | undefined => {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    let videoId: string | null = null;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || null;
    } else if (host.endsWith('youtube.com')) {
      if (parsed.pathname.startsWith('/watch')) {
        videoId = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/')[2] || null;
      }
    }
    if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    }
  } catch {}
  return undefined;
};

const fetchWithTimeout = async (url: string, ms = 6000): Promise<Response> => {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
};

const fetchPreviewMetadata = async (url: string): Promise<LinkPreviewData | null> => {
  const cached = getCachedPreview(url);
  if (cached) return cached;

  const existing = inFlightRequests.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<LinkPreviewData | null> => {
    const domain = getDomainFromUrl(url);
    const videoFlag = isVideoLink(url);
    const defaultFavicon = `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(domain)}`;
    let title: string | undefined;
    let description: string | undefined;
    let image: string | undefined = getYouTubeThumbnail(url);
    let favicon: string | undefined = defaultFavicon;
    let publisher: string | undefined;

    // 1. Primary metadata lookup: Microlink (handles OG title, description, image, logo)
    try {
      const apiUrl = `https://api.microlink.io/?url=${encodeURIComponent(url)}&palette=false&audio=false&video=false&iframe=false`;
      const res = await fetchWithTimeout(apiUrl, 6500);
      if (res.ok) {
        const json = await res.json();
        const d = json?.data || {};
        if (typeof d?.title === 'string' && d.title.trim()) title = d.title.trim();
        if (typeof d?.description === 'string' && d.description.trim()) description = d.description.trim();
        if (d?.image?.url) image = sanitizeHttpUrl(d.image.url) || image;
        if (d?.logo?.url) favicon = sanitizeHttpUrl(d.logo.url) || favicon;
        if (typeof d?.publisher === 'string' && d.publisher.trim()) publisher = d.publisher.trim();
      }
    } catch {}

    // 2. Fallback oEmbed lookup: Noembed (great for TikTok, YouTube, Vimeo, X/Twitter, SoundCloud, Reddit, etc.)
    if (!image || !title) {
      try {
        const noembedRes = await fetchWithTimeout(
          `https://noembed.com/embed?url=${encodeURIComponent(url)}`,
          5000
        );
        if (noembedRes.ok) {
          const ne = await noembedRes.json();
          if (!ne?.error) {
            if (!title && typeof ne?.title === 'string' && ne.title.trim()) title = ne.title.trim();
            if (!publisher && typeof ne?.provider_name === 'string' && ne.provider_name.trim()) {
              publisher = ne.provider_name.trim();
            }
            if (!description && typeof ne?.author_name === 'string' && ne.author_name.trim()) {
              description = ne.author_name.trim();
            }
            if (!image && typeof ne?.thumbnail_url === 'string' && ne.thumbnail_url.trim()) {
              image = sanitizeHttpUrl(ne.thumbnail_url) || image;
            }
          }
        }
      } catch {}
    }

    const preview: LinkPreviewData = {
      url,
      domain,
      title: title || getFallbackTitle(url),
      description,
      image,
      favicon,
      publisher,
      isVideo: videoFlag,
      fetchedAt: Date.now(),
    };
    savePreview(url, preview);
    inFlightRequests.delete(url);
    return preview;
  })();

  inFlightRequests.set(url, promise);
  return promise;
};

interface LinkPreviewCardProps {
  url: string;
  isLightBg?: boolean;
  flushTop?: boolean;
  className?: string;
}

export function LinkPreviewCard({
  url,
  isLightBg = true,
  flushTop = false,
  className = '',
}: LinkPreviewCardProps) {
  const safeUrl = useMemo(() => sanitizeHttpUrl(url), [url]);
  const domain = useMemo(() => (safeUrl ? getDomainFromUrl(safeUrl) : ''), [safeUrl]);

  const [data, setData] = useState<LinkPreviewData | null>(() =>
    safeUrl ? getCachedPreview(safeUrl) : null
  );
  const [imageBroken, setImageBroken] = useState(false);
  const [faviconBroken, setFaviconBroken] = useState(false);

  useEffect(() => {
    setImageBroken(false);
    setFaviconBroken(false);
    if (!safeUrl) {
      setData(null);
      return;
    }
    const cached = getCachedPreview(safeUrl);
    if (cached) {
      setData(cached);
      return;
    }
    let cancelled = false;
    fetchPreviewMetadata(safeUrl).then((result) => {
      if (!cancelled && result) {
        setData(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [safeUrl]);

  if (!safeUrl) return null;

  const title = data?.title || getFallbackTitle(safeUrl);
  const description = data?.description;
  const imageUrl = !imageBroken && data?.image ? data.image : undefined;
  const faviconUrl =
    !faviconBroken && (data?.favicon || domain)
      ? data?.favicon || `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(domain)}`
      : undefined;
  const showVideoBadge = Boolean(data?.isVideo || isVideoLink(safeUrl));

  // Rich WhatsApp surface tones layered over bubble background
  const metaBg = isLightBg ? 'rgba(0, 0, 0, 0.06)' : 'rgba(0, 0, 0, 0.22)';
  const titleColor = isLightBg ? '#111B21' : '#FFFFFF';
  const descColor = isLightBg ? '#54656F' : 'rgba(255, 255, 255, 0.8)';
  const domainColor = isLightBg ? '#667781' : 'rgba(255, 255, 255, 0.72)';

  // Scenario 1: Full-width rich edge-to-edge preview card WITH thumbnail image (matching WhatsApp screenshots 2 & 3)
  if (imageUrl) {
    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className={`block overflow-hidden w-full max-w-[290px] sm:max-w-[310px] no-underline transition-opacity hover:opacity-95 active:opacity-90 ${
          flushTop ? 'rounded-t-[13px]' : 'rounded-xl mb-1.5'
        } ${className}`}
      >
        <div className="relative w-full aspect-[4/3] max-h-[215px] bg-black/20 overflow-hidden">
          <img
            src={imageUrl}
            alt={title}
            loading="lazy"
            onError={() => setImageBroken(true)}
            className="w-full h-full object-cover"
          />
          {showVideoBadge && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-14 h-14 rounded-full bg-black/50 backdrop-blur-[2px] flex items-center justify-center shadow-lg">
                <Play size={28} fill="white" className="text-white ml-1" strokeWidth={0} />
              </div>
            </div>
          )}
        </div>

        <div style={{ backgroundColor: metaBg }} className="px-3 py-2 flex flex-col gap-1">
          <p
            style={{ color: titleColor }}
            className="text-[14px] font-bold leading-[1.28] line-clamp-2 break-words"
          >
            {title}
          </p>
          {(description || data?.publisher) && (
            <p
              style={{ color: descColor }}
              className="text-[12.5px] font-medium leading-[1.3] line-clamp-1 break-words"
            >
              {data?.publisher && description
                ? `${data.publisher} · ${description}`
                : data?.publisher || description}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 pt-0.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Link2 size={14} style={{ color: domainColor }} className="shrink-0 -rotate-45" />
              <span
                style={{ color: domainColor }}
                className="text-[12.5px] font-medium truncate"
              >
                {domain}
              </span>
            </div>
            {faviconUrl && (
              <img
                src={faviconUrl}
                alt=""
                onError={() => setFaviconBroken(true)}
                className="w-[18px] h-[18px] rounded-[4px] shrink-0 object-contain bg-black/20"
              />
            )}
          </div>
        </div>
      </a>
    );
  }

  // Scenario 2: Compact link preview without thumbnail image (clean favicon + title/domain strip)
  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      style={{ backgroundColor: metaBg }}
      className={`flex items-center gap-2.5 px-2.5 py-2 overflow-hidden w-full max-w-[290px] sm:max-w-[310px] no-underline transition-opacity hover:opacity-90 active:opacity-80 ${
        flushTop ? 'rounded-t-[13px]' : 'rounded-xl mb-1.5'
      } ${className}`}
    >
      <div
        className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center overflow-hidden"
        style={{ backgroundColor: isLightBg ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.12)' }}
      >
        {faviconUrl ? (
          <img
            src={faviconUrl}
            alt={domain}
            onError={() => setFaviconBroken(true)}
            className="w-5 h-5 object-contain rounded-sm"
          />
        ) : (
          <Globe size={18} style={{ color: domainColor }} />
        )}
      </div>

      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        <p
          style={{ color: titleColor }}
          className="text-[13px] font-semibold leading-snug line-clamp-1 break-words"
        >
          {title}
        </p>
        {description && (
          <p
            style={{ color: descColor }}
            className="text-[11.5px] leading-snug line-clamp-1 break-words"
          >
            {description}
          </p>
        )}
        <div className="flex items-center gap-1 min-w-0">
          <Link2 size={12} style={{ color: domainColor }} className="shrink-0 -rotate-45" />
          <span
            style={{ color: domainColor }}
            className="text-[11px] font-medium truncate"
          >
            {domain}
          </span>
        </div>
      </div>
    </a>
  );
}
