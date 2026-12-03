import {
  filterAnnouncement,
  pageAnnouncement,
  pageRangeText,
  TablePaginatorIntl,
} from './paginator-intl';

describe('paginator-intl', () => {
  it('writes the range with the rows and grouped numbers', () => {
    expect(pageRangeText('places', 1, 10, 3181)).toBe('places 11–20');
    expect(pageRangeText('places', 318, 10, 3181)).toBe('places 3,181');
    expect(pageRangeText('places', 1, 10, 1203)).toBe('places 11–20');
    expect(pageRangeText('places', 0, 10, 0)).toBe('no places');
  });

  it('says the page, the page count and the range', () => {
    expect(pageAnnouncement('places', 1, 10, 3181)).toBe('Page 2 of 319: places 11–20');
    expect(pageAnnouncement('points', 0, 10, 0)).toBe('Page 1 of 1: no points');
  });

  it('says how many rows match the filter, or that it was cleared', () => {
    expect(filterAnnouncement('municipalities', ' cluj ', 2, 3181)).toBe(
      '2 of 3,181 municipalities match “cluj”',
    );
    expect(filterAnnouncement('municipalities', '', 3181, 3181)).toBe(
      'Filter cleared: 3,181 municipalities',
    );
  });

  it('names the buttons after the caption and starts the range with a capital', () => {
    const intl = new TablePaginatorIntl();
    let changes = 0;
    intl.changes.subscribe(() => changes++);
    intl.name('Municipalities in Cluj', 'municipalities');
    expect(changes).toBe(1);
    expect(intl.nextPageLabel).toBe('Municipalities in Cluj: next page');
    expect(intl.previousPageLabel).toBe('Municipalities in Cluj: previous page');
    expect(intl.firstPageLabel).toBe('Municipalities in Cluj: first page');
    expect(intl.lastPageLabel).toBe('Municipalities in Cluj: last page');
    expect(intl.getRangeLabel(1, 10, 3181)).toBe('Municipalities 11–20 of 3,181');
    expect(intl.getRangeLabel(0, 10, 0)).toBe('No municipalities');
  });
});
