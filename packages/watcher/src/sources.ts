import { z } from 'zod';
import {
  classify,
  dateOnly,
  discoverySchema,
  normalizeKey,
  officialUrl,
  type Authority,
  type Discovery,
} from './model';

export type SourceReader = {
  authority: Authority;
  url: string;
  parse: (html: string, url: string) => Discovery[];
};

function candidate(
  input: Omit<Discovery, 'sourceUrl'>,
  href: string,
  base: string,
) {
  try {
    const sourceUrl = officialUrl(
      input.authority,
      new URL(href, base).href,
      true,
    ).href;
    return discoverySchema.safeParse({ ...input, sourceUrl }).data;
  } catch {
    return undefined;
  }
}

function ibpsKey(title: string) {
  const matches = [
    ...title.matchAll(
      /\b(PO\s*\/\s*MTs?|SPL|CSA|RRBs?)\s*[-– ]*([IVXLCDM]+)\b/giu,
    ),
  ];
  if (matches.length !== 1) return undefined;
  return (
    'ibps-' +
    normalizeKey(
      matches[0][1]
        .replace(/\s/gu, '')
        .replace(/MTs/iu, 'MT')
        .replace(/RRBs/iu, 'RRB') +
        '-' +
        matches[0][2],
    )
  );
}

export function parseIbps(html: string, base: string) {
  const entries: Discovery[] = [];
  let date = '';
  let title = '';
  let href = '';
  new HTMLRewriter()
    .on('a', {
      element(element) {
        date = title = '';
        href = element.getAttribute('href') ?? '';
        element.onEndTag(() => {
          const label = title.replace(/\s+/gu, ' ').trim();
          if (!label || !href) return;
          const entry = candidate(
            {
              authority: 'IBPS',
              title: label,
              publicationDate: dateOnly(date),
              classification: classify(label),
              examKey: ibpsKey(label),
            },
            href,
            base,
          );
          if (entry) entries.push(entry);
        });
      },
    })
    .on('a .detail-first-heading', {
      text(chunk) {
        date += chunk.text;
      },
    })
    .on('a .detail-second-heading', {
      text(chunk) {
        title += chunk.text;
      },
    })
    .transform(html);
  return entries;
}

const upscRows = z.array(
  z.object({
    title: z.string(),
    slug: z.string(),
    notificationDate: z.string().optional(),
    notifications: z
      .array(z.object({ title: z.string(), urlEnglish: z.string().optional() }))
      .optional(),
  }),
);

// The public Next.js page contains JSON-encoded flight data. Decode strings without evaluating scripts.
function jsonArrayAt(text: string, start: number): unknown {
  let depth = 0;
  let string = false;
  let escaped = false;
  for (let end = start; end < text.length; end++) {
    const char = text[end];
    if (string) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') string = false;
    } else if (char === '"') string = true;
    else if (char === '[') depth++;
    else if (char === ']' && --depth === 0)
      return JSON.parse(text.slice(start, end + 1));
  }
}

export function parseUpsc(html: string, base: string) {
  const sections: string[] = [];
  let script = '';
  new HTMLRewriter()
    .on('script', {
      element(element) {
        script = '';
        element.onEndTag(() => {
          sections.push(script);
        });
      },
      text(chunk) {
        script += chunk.text;
      },
    })
    .transform(html);
  const entries: Discovery[] = [];
  const wire = sections.join('\n');
  const payload = [
    ...wire.matchAll(
      /self\.__next_f\.push\(\[1,("(?:\\[\s\S]|[^"\\])*")\]\)/gu,
    ),
  ]
    .map((match) => JSON.parse(match[1]) as string)
    .join('');
  for (const match of payload.matchAll(/"notifications"\s*:\s*\[/gu)) {
    let rows: z.infer<typeof upscRows> | undefined;
    try {
      rows = upscRows.safeParse(
        jsonArrayAt(payload, match.index + match[0].length - 1),
      ).data;
    } catch {
      continue;
    }
    for (const row of rows ?? []) {
      const examKey = /(?:19|20)\d{2}$/u.test(row.slug)
        ? 'upsc-' + normalizeKey(row.slug)
        : undefined;
      for (const doc of row.notifications ?? []) {
        if (!doc.urlEnglish) continue;
        const classification =
          /^\s*(?:notification|examination notice)\s*$/iu.test(doc.title)
            ? 'notice'
            : classify(doc.title);
        const entry = candidate(
          {
            authority: 'UPSC',
            title: `${row.title} — ${doc.title}`,
            examKey,
            classification,
            publicationDate:
              classification === 'notice' && row.notificationDate
                ? dateOnly(row.notificationDate)
                : undefined,
          },
          doc.urlEnglish,
          base,
        );
        if (entry) entries.push(entry);
      }
    }
  }
  return entries;
}

export const readers: SourceReader[] = [
  {
    authority: 'IBPS',
    url: 'https://www.ibps.in/index.php/crp-updates/',
    parse: parseIbps,
  },
  {
    authority: 'UPSC',
    url: 'https://www.upsc.gov.in/exam-notification/',
    parse: parseUpsc,
  },
];
