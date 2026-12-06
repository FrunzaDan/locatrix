import {
  EXCEL_MAX_ROWS,
  csvParts,
  csvSize,
  downloadCsv,
  partFilename,
  partNote,
  slug,
  toCsv,
} from './export';

describe('Excel row limit', () => {
  it('is the worksheet row limit Microsoft publishes', () => {
    expect(EXCEL_MAX_ROWS).toBe(1_048_576);
  });

  it('counts the header, the data and the notes', () => {
    expect(csvSize(3, 2, 6)).toEqual({ rows: 6, limit: 6, fitsExcel: true });
    expect(csvSize(4, 2, 6)).toEqual({ rows: 7, limit: 6, fitsExcel: false });
    expect(csvSize(1_048_574, 1).fitsExcel).toBe(true);
    expect(csvSize(1_048_575, 1).fitsExcel).toBe(false);
  });

  it('splits a long table into parts that each fit with the header, a part note and the notes', () => {
    // limit 7, 2 notes: header + part note + notes leave 3 data rows a part.
    const parts = csvParts(8, 2, 7);
    expect(parts.map((p) => [p.part, p.parts, p.from, p.to])).toEqual([
      [1, 3, 0, 3],
      [2, 3, 3, 6],
      [3, 3, 6, 8],
    ]);
    for (const p of parts) {
      expect(csvSize(p.to - p.from, 2 + 1, 7).fitsExcel).toBe(true);
    }
    expect(csvParts(4, 2, 7)).toEqual([{ part: 1, parts: 1, from: 0, to: 4, total: 4 }]);
    expect(() => csvParts(9, 5, 7)).toThrow();
  });

  it('names and notes each part', () => {
    const p = { part: 2, parts: 3, from: 3, to: 6, total: 8 };
    expect(partFilename('ro-x-1.csv', p)).toBe('ro-x-1-part-2-of-3.csv');
    expect(partNote(p, 7)).toContain('Part 2 of 3: data rows 4–6 of 8. Excel opens at most 7 rows');
  });
});

describe('downloadCsv', () => {
  async function capture(
    run: () => unknown,
  ): Promise<{ result: unknown; files: [string, string][] }> {
    const blobs: Blob[] = [];
    const names: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    try {
      const result = run();
      const texts = await Promise.all(blobs.map((b) => b.text()));
      return {
        result,
        files: names.map((n, i) => [n, texts[i].replace('﻿', '')] as [string, string]),
      };
    } finally {
      vi.restoreAllMocks();
    }
  }

  const rows = [[1], [2], [3], [4], [5]];

  it('writes one file with the notes last when it fits Excel', async () => {
    const { result, files } = await capture(() =>
      downloadCsv('t.csv', ['v'], rows, ['Source: X'], { limit: 7 }),
    );
    expect(result).toEqual({ rows: 7, limit: 7, fitsExcel: true, files: ['t.csv'] });
    expect(files[0][1].split('\r\n')).toEqual(['v', '1', '2', '3', '4', '5', '#,Source: X']);
  });

  it('splits a table Excel cannot open into parts that each keep the header and all the notes', async () => {
    const { result, files } = await capture(() =>
      downloadCsv('t.csv', ['v'], rows, ['Source: X', 'Licence: Y'], { limit: 6 }),
    );
    expect(result).toEqual({
      rows: 8,
      limit: 6,
      fitsExcel: false,
      files: ['t-part-1-of-3.csv', 't-part-2-of-3.csv', 't-part-3-of-3.csv'],
    });
    const lines = files.map(([, text]) => text.split('\r\n'));
    expect(lines.map((l) => l.length <= 6)).toEqual([true, true, true]);
    expect(lines.map((l) => l[0])).toEqual(['v', 'v', 'v']);
    expect(lines.flatMap((l) => l.filter((x) => !x.startsWith('#') && x !== 'v'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    for (const l of lines) {
      expect(l.at(-2)).toBe('#,Source: X');
      expect(l.at(-1)).toBe('#,Licence: Y');
      expect(l.at(-3)).toMatch(/^#,"?Part \d of 3/);
    }
  });

  it('writes the whole table in one file when asked, and says it does not fit', async () => {
    const { result, files } = await capture(() =>
      downloadCsv('t.csv', ['v'], rows, ['Source: X'], { limit: 6, split: false }),
    );
    expect(result).toEqual({ rows: 7, limit: 6, fitsExcel: false, files: ['t.csv'] });
    expect(files).toHaveLength(1);
  });
});

describe('export', () => {
  it('escapes CSV fields', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          ['x,y', 'say "hi"'],
          [1, null],
        ],
      ),
    ).toBe('a,b\r\n"x,y","say ""hi"""\r\n1,');
  });

  it('appends notes after the table as "#" rows as wide as the table', () => {
    expect(toCsv(['a', 'b', 'c'], [[1, 2, 3]], ['Source: X', 'r = 0.5; n = 3'])).toBe(
      'a,b,c\r\n1,2,3\r\n#,Source: X,\r\n#,"r = 0.5; n = 3",',
    );
    expect(toCsv(['a'], [[1]], ['note'])).toBe('a\r\n1\r\n#,note');
  });

  it('slugifies Romanian names', () => {
    expect(slug('Bistrița-Năsăud 2024')).toBe('bistrita-nasaud-2024');
  });
});
