/** Block parser behind MessageText: paragraphs and "-"/"*"/"1." lists. Pure, so it is unit-testable. */

export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'ul' | 'ol'; items: string[] };

const UL = /^\s*[-*•]\s+(.*)$/;
const OL = /^\s*\d+[.)]\s+(.*)$/;

export function parseBlocks(input: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  for (const line of input.replace(/\r\n/g, '\n').split('\n')) {
    const ul = UL.exec(line);
    const ol = ul ? null : OL.exec(line);
    const m = ul ?? ol;
    if (m) {
      flush();
      const kind = ul ? 'ul' : 'ol';
      const last = blocks[blocks.length - 1];
      if (last && last.kind === kind) last.items.push(m[1]);
      else blocks.push({ kind, items: [m[1]] });
    } else if (line.trim() === '') {
      flush();
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}
