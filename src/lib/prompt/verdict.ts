/*
 * Reading a pasted panel verdict (section 11): which checks failed, and the
 * fragments the panel quoted. Panel text has no fixed format, so this looks
 * for the category names and quoted spans.
 */

export type VerdictKind = 'ai' | 'requirements' | 'directive' | 'inferable' | 'necessary' | 'alignment';

export const VERDICT_KINDS: Record<VerdictKind, { label: string; action: string }> = {
  ai: {
    label: 'AI-generated voice (Task Prompt Quality)',
    action:
      'The voice of the whole text scored as machine-written; the quoted span only marks where the window starts. With a last passing text, it goes back to that text and makes the smaller edit. Without one, it makes a plainer draft of the whole body. Your own wording has the best record.',
  },
  requirements: {
    label: 'Too many requirements',
    action:
      "Not a voice problem, so rewording won't help. The report points at lists that could become one rule plus exclusions, and the clauses you might delete.",
  },
  directive: {
    label: 'Step commands (directive_list)',
    action: 'Each command becomes an end state with a fragment edit ("after this change the class lives under X").',
  },
  inferable: {
    label: 'Inferable clause',
    action:
      "The clause restates a default or points at a document the solver can't read. It is deleted, or its one pinned fact folded into another sentence.",
  },
  necessary: {
    label: 'Only necessary information',
    action:
      'The quoted fragments that no test needs are deleted, aiming for 2 or fewer items left. A clause that looks load-bearing is flagged, not silently deleted.',
  },
  alignment: {
    label: 'Problem and tests aligned (warning)',
    action: 'A blanket phrase gets the smallest qualifying insertion (for example "when every element is a number"). Never broadened.',
  },
};

export interface Verdict {
  kinds: VerdictKind[];
  /** Fragments the panel quoted, longest first. */
  quotes: string[];
  fractionAi: number | null;
  /** Necessary-information items with their priority. */
  items: { priority: 'HIGH' | 'MEDIUM' | 'LOW'; text: string }[];
}

const DETECT: [VerdictKind, RegExp][] = [
  ['ai', /ai[_ -]?generated|ai-detection|fractionAi\b|too prescriptive|machine[- ]written/i],
  ['requirements', /requirementCount|too many requirements/i],
  ['directive', /directive_list|presentationOnly|step[- ]by[- ]step/i],
  ['inferable', /\binferable\b/i],
  ['necessary', /necessary info|only necessary|\bunnecessary\b/i],
  ['alignment', /align\w*[^\n]{0,80}\bwarn|\bwarn\w*[^\n]{0,80}align/i],
];

export function parseVerdict(text: string): Verdict {
  const kinds = DETECT.filter(([, re]) => re.test(text)).map(([k]) => k);
  const quotes = new Set<string>();
  for (const m of text.matchAll(/"([^"\n]{6,400})"|“([^”\n]{6,400})”|`([^`\n]{6,400})`/g)) {
    const q = (m[1] ?? m[2] ?? m[3]).trim();
    if (q.split(/\s+/).length >= 2) quotes.add(q);
  }
  const fraction = /fractionAi["'\s:=]+([0-9.]+)/i.exec(text);
  const items: Verdict['items'] = [];
  for (const line of text.split('\n')) {
    const p = /\b(HIGH|MEDIUM|LOW)\b/.exec(line);
    if (p)
      items.push({
        priority: p[1] as 'HIGH' | 'MEDIUM' | 'LOW',
        text: line
          .replace(p[0], '')
          .replace(/^[\s:\-–|]+/, '')
          .trim(),
      });
  }
  if (items.length && !kinds.includes('necessary')) kinds.push('necessary');
  return { kinds, quotes: [...quotes].sort((a, b) => b.length - a.length), fractionAi: fraction ? Number(fraction[1]) : null, items };
}
