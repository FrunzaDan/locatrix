import { findCsv, FindColumn, FindRow } from './find-table';

describe('findCsv', () => {
  it('writes one value and one flag column per condition, and the parent value for a parent test', () => {
    const columns: FindColumn[] = [
      {
        datasetId: 'xx-a',
        indicatorId: 'rate',
        label: 'Rate above 5',
        name: 'Rate',
        period: '2024',
        unit: '%',
        parent: false,
        format: String,
      },
      {
        datasetId: 'xx-b',
        indicatorId: 'pop',
        label: 'Population above the value of its region',
        name: 'Population',
        period: '2023',
        unit: 'persons',
        parent: true,
        format: String,
      },
    ];
    const rows: FindRow[] = [
      {
        id: 'XX1',
        name: 'North',
        parentId: 'XX',
        parentName: 'Testland',
        values: [6.5, 100],
        flags: [{ code: 'p', label: 'provisional', described: true }, null],
        parentValues: [undefined, 300],
      },
    ];
    expect(findCsv(rows, columns)).toEqual({
      header: [
        'id',
        'name',
        'parent_id',
        'parent',
        'xx-a/rate 2024 (%)',
        'xx-a/rate 2024 flag',
        'xx-b/pop 2023 (persons)',
        'xx-b/pop 2023 flag',
        'xx-b/pop 2023 parent value',
      ],
      rows: [['XX1', 'North', 'XX', 'Testland', 6.5, 'p', 100, null, 300]],
    });
  });
});
