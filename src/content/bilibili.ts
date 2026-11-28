import { parseSourceUrl } from '../lib/parser';

type TargetPayload = {
  source: ReturnType<typeof parseSourceUrl> | null;
};

function getAttr(el: Element | null, attrs: string[]): string | undefined {
  if (!(el instanceof HTMLElement)) return undefined;
  for (const attr of attrs) {
    const val = el.getAttribute(attr);
    if (val) return val;
  }
  return undefined;
}

function detectTargetSource(target: Element | null, pageUrl: string): TargetPayload {
  const linkHost = target?.closest('[href], [data-href], [data-url], [data-target-url]') || null;
  if (linkHost) {
    const href =
      linkHost instanceof HTMLAnchorElement
        ? linkHost.href
        : getAttr(linkHost, ['href', 'data-href', 'data-url', 'data-target-url']);
    if (href) {
      const parsed = parseSourceUrl(href, window.location.origin);
      if (parsed) return { source: parsed };
    }
  }

  const favHost = target?.closest('.fav-sidebar-item[id], [data-fid], [data-fid-value], [data-media-id]');
  if (favHost) {
    const fid = getAttr(favHost, ['data-fid', 'data-fid-value', 'data-media-id', 'id']);
    if (fid && /^\d+$/.test(fid)) {
      return { source: { type: 'fav', mid: fid } };
    }
  }

  const pageParsed = parseSourceUrl(pageUrl, window.location.origin);
  return { source: pageParsed || null };
}

document.addEventListener(
  'contextmenu',
  (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const payload = detectTargetSource(target, window.location.href);
    try {
      chrome.runtime.sendMessage(
        {
          target: 'background',
          source: 'content',
          type: 'CONTEXT_TARGET_CHANGE',
          data: payload,
        },
        () => {
          void chrome.runtime.lastError;
        },
      );
    } catch {
      // ignore if extension context reloaded
    }
  },
  true,
);
