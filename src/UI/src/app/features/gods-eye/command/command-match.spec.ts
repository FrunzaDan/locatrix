import { CommandPlace, measuredPlaces } from './command-match';

const county = (name: string): CommandPlace => ({
  id: `C-${name}`,
  name,
  label: name,
  detail: 'County',
  coarse: true,
});
const town = (name: string, bare: string): CommandPlace => ({
  id: `T-${name}`,
  name,
  label: name,
  detail: 'Sibiu',
  coarse: false,
  town: bare,
});

describe('measuredPlaces', () => {
  it('puts a town before the county of its name, and says which one is the county', () => {
    const found = measuredPlaces([
      county('Sibiu'),
      town('Oraș Ocna Sibiului', 'ocna sibiului'),
      town('Municipiul Sibiu', 'sibiu'),
    ]);
    expect(found.map((p) => p.label)).toEqual([
      'Municipiul Sibiu',
      'Sibiu (county)',
      'Oraș Ocna Sibiului',
    ]);
  });

  it('keeps the order where no town has the county’s name', () => {
    const found = measuredPlaces([county('Alba'), town('Municipiul Alba Iulia', 'alba iulia')]);
    expect(found.map((p) => p.label)).toEqual(['Alba (county)', 'Municipiul Alba Iulia']);
  });
});
