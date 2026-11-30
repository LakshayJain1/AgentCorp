import React from 'react';
import { parseBlocks } from '@/lib/messageBlocks';

/**
 * Minimal, safe markdown for chat bubbles: paragraphs, "-"/"*" and "1." lists, **bold** and `code`.
 * It builds React elements only (never raw HTML), so model output cannot inject markup.
 */

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;

function renderInline(text: string): React.ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={i} className="px-1 py-0.5 rounded bg-white/10 font-mono text-[0.85em]">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

export function MessageText({ text, className = '' }: { text: string; className?: string }) {
  const blocks = parseBlocks(text ?? '');
  return (
    <div className={`space-y-1.5 break-words ${className}`}>
      {blocks.map((b, i) => {
        if (b.kind === 'p') return <p key={i} className="whitespace-pre-wrap">{renderInline(b.text)}</p>;
        const Tag = b.kind === 'ul' ? 'ul' : 'ol';
        return (
          <Tag key={i} className={`${b.kind === 'ul' ? 'list-disc' : 'list-decimal'} ml-4 space-y-0.5`}>
            {b.items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}
          </Tag>
        );
      })}
    </div>
  );
}
