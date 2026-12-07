import React from 'react';

const ALLOWED_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'sub',
  'sup',
  'blockquote',
  'code',
  'pre',
  'br',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'img',
  'span',
  'div',
]);

function isSafeHref(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw, 'https://example.invalid');
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

function isSafeImageSrc(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith('data:image/')) return raw;
  return null;
}

function renderDomNode(node: Node, key: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (!ALLOWED_TAGS.has(tag)) {
    // Unwrap unknown/unsafe containers cleanly or drop script/style/iframe completely
    if (['script', 'style', 'iframe', 'object', 'embed', 'svg'].includes(tag)) {
      return null;
    }
    return Array.from(el.childNodes).map((child, idx) =>
      renderDomNode(child, `${key}-${idx}`)
    );
  }

  const children = Array.from(el.childNodes).map((child, idx) =>
    renderDomNode(child, `${key}-${idx}`)
  );

  switch (tag) {
    case 'h1':
      return (
        <h1 key={key} className="text-xl font-bold text-slate-900 mt-5 mb-2.5 first:mt-0">
          {children}
        </h1>
      );
    case 'h2':
      return (
        <h2 key={key} className="text-lg font-bold text-slate-900 mt-4 mb-2 first:mt-0">
          {children}
        </h2>
      );
    case 'h3':
      return (
        <h3 key={key} className="text-base font-semibold text-slate-900 mt-3.5 mb-1.5">
          {children}
        </h3>
      );
    case 'h4':
    case 'h5':
    case 'h6':
      return (
        <h4 key={key} className="text-sm font-semibold text-slate-900 mt-3 mb-1">
          {children}
        </h4>
      );
    case 'p':
      return (
        <p key={key} className="text-sm text-slate-800 leading-relaxed mb-3">
          {children}
        </p>
      );
    case 'ul':
      return (
        <ul key={key} className="list-disc pl-6 space-y-1 text-sm text-slate-800 mb-3">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="list-decimal pl-6 space-y-1 text-sm text-slate-800 mb-3">
          {children}
        </ol>
      );
    case 'li':
      return (
        <li key={key} className="leading-relaxed">
          {children}
        </li>
      );
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 italic mb-3"
        >
          {children}
        </blockquote>
      );
    case 'table':
      return (
        <div key={key} className="overflow-x-auto mb-4 border border-slate-300 rounded-lg">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            {children}
          </table>
        </div>
      );
    case 'thead':
      return (
        <thead key={key} className="bg-slate-100 border-b border-slate-300">
          {children}
        </thead>
      );
    case 'tbody':
      return (
        <tbody key={key} className="divide-y divide-slate-200">
          {children}
        </tbody>
      );
    case 'tr':
      return <tr key={key}>{children}</tr>;
    case 'th':
      return (
        <th
          key={key}
          className="py-2 px-3 font-semibold text-slate-900 border-r last:border-r-0 border-slate-200"
        >
          {children}
        </th>
      );
    case 'td':
      return (
        <td
          key={key}
          className="py-2 px-3 text-slate-800 border-r last:border-r-0 border-slate-200 align-top"
        >
          {children}
        </td>
      );
    case 'a': {
      const safeHref = isSafeHref(el.getAttribute('href'));
      if (!safeHref) return <span key={key}>{children}</span>;
      return (
        <a
          key={key}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 underline underline-offset-2 hover:text-blue-900"
        >
          {children}
        </a>
      );
    }
    case 'img': {
      const safeSrc = isSafeImageSrc(el.getAttribute('src'));
      if (!safeSrc) return null;
      return (
        <img
          key={key}
          src={safeSrc}
          alt={el.getAttribute('alt') || 'Gambar Dokumen'}
          className="max-w-full h-auto my-3 rounded border border-slate-200"
        />
      );
    }
    case 'br':
      return <br key={key} />;
    case 'hr':
      return <hr key={key} className="my-4 border-slate-200" />;
    case 'strong':
    case 'b':
      return (
        <strong key={key} className="font-semibold text-slate-900">
          {children}
        </strong>
      );
    case 'em':
    case 'i':
      return (
        <em key={key} className="italic">
          {children}
        </em>
      );
    case 'u':
      return (
        <u key={key} className="underline">
          {children}
        </u>
      );
    case 'code':
      return (
        <code key={key} className="px-1 py-0.5 bg-slate-100 rounded text-xs font-mono">
          {children}
        </code>
      );
    case 'pre':
      return (
        <pre
          key={key}
          className="p-3 bg-slate-100 rounded-lg text-xs font-mono overflow-x-auto mb-3"
        >
          {children}
        </pre>
      );
    default:
      return <span key={key}>{children}</span>;
  }
}

/**
 * Safely parses Mammoth HTML output using DOMParser into allowlisted React JSX elements.
 * Zero dangerouslySetInnerHTML is used.
 */
export function renderSafeHtmlToReact(html: string): React.ReactNode {
  if (typeof DOMParser === 'undefined') return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return Array.from(doc.body.childNodes).map((node, idx) =>
    renderDomNode(node, `doc-${idx}`)
  );
}
