import {
  finishEntry,
  followsInPlace,
  identPart,
  leafRoute,
  MORPH_CLASS,
  NAME_ATTRIBUTE,
  nameElement,
  RouteNode,
  routePath,
  samePageName,
  titleName,
  transitionKind,
  treePath,
  UrlGroup,
} from './view-transition';

const PLACE = { path: 'places/:id' };
const DATASET = { path: 'datasets/:id' };
const DASHBOARD = { path: 'dashboard' };

/** A root snapshot with one page route under it (as the router builds it). */
function route(config: unknown, ...path: string[]): RouteNode {
  return {
    url: [],
    routeConfig: null,
    firstChild: { url: path.map((p) => ({ path: p })), routeConfig: config, firstChild: null },
  };
}

function tree(...path: string[]): UrlGroup {
  return {
    segments: [],
    children: { primary: { segments: path.map((p) => ({ path: p })), children: {} } },
  };
}

describe('view transition rule', () => {
  it('reads the path and the leaf route of a snapshot', () => {
    const r = route(PLACE, 'places', 'RO_1');
    expect(routePath(r)).toEqual(['places', 'RO_1']);
    expect(leafRoute(r)).toBe(PLACE);
  });

  it('keeps a query-only change (a tab, a map move) without a transition', () => {
    // The same place with another `?tab=`: the snapshots' paths are the same.
    expect(
      transitionKind(route(PLACE, 'places', 'RO_1'), route(PLACE, 'places', 'RO_1'), false),
    ).toBe('none');
  });

  it('animates one place to another as the same kind of page', () => {
    expect(
      transitionKind(route(PLACE, 'places', 'RO_1'), route(PLACE, 'places', 'RO_2'), false),
    ).toBe('same-route');
  });

  it('animates a change of page', () => {
    expect(
      transitionKind(route(DASHBOARD, 'dashboard'), route(PLACE, 'places', 'RO_1'), false),
    ).toBe('page');
    expect(
      transitionKind(route(PLACE, 'places', 'X'), route(DATASET, 'datasets', 'X'), false),
    ).toBe('page');
  });

  it('never animates under reduced motion', () => {
    expect(
      transitionKind(route(DASHBOARD, 'dashboard'), route(PLACE, 'places', 'RO_1'), true),
    ).toBe('none');
    expect(
      transitionKind(route(PLACE, 'places', 'RO_1'), route(PLACE, 'places', 'RO_2'), true),
    ).toBe('none');
  });
});

describe('view transition names', () => {
  it('reads the primary path of a URL tree', () => {
    expect(treePath(tree('places', 'RO_1'))).toEqual(['places', 'RO_1']);
    expect(treePath({ segments: [], children: {} })).toEqual([]);
  });

  it('names a page title for its path, as a CSS ident', () => {
    expect(titleName(['places', 'RO_1'])).toBe('lx-title-places-RO_1');
    expect(titleName(['datasets', 'ro-pop.v2'])).toBe('lx-title-datasets-ro-pop_2ev2');
    expect(titleName([])).toBe('lx-title-home');
    expect(identPart('Ș a')).toBe('_218_20a');
    expect(samePageName('place-map')).toBe('lx-same-place-map');
  });

  it('gives different paths different names', () => {
    expect(titleName(['a.b'])).not.toBe(titleName(['a-b']));
    expect(titleName(['places', 'RO_1'])).not.toBe(titleName(['places', 'RO_12']));
  });

  it('sets and clears a name on an element, mirrored in an attribute', () => {
    const el = document.createElement('a');
    nameElement(el, 'lx-title-places-RO_1');
    expect(el.getAttribute(NAME_ATTRIBUTE)).toBe('lx-title-places-RO_1');
    nameElement(el, null);
    expect(el.hasAttribute(NAME_ATTRIBUTE)).toBe(false);
    expect(el.style.getPropertyValue('view-transition-name')).toBe('');
    expect(MORPH_CLASS).toBe('lx-morph');
  });

  it('follows only a plain main-button click', () => {
    const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
    expect(followsInPlace(click)).toBe(true);
    expect(followsInPlace({ ...click, metaKey: true })).toBe(false);
    expect(followsInPlace({ ...click, ctrlKey: true })).toBe(false);
    expect(followsInPlace({ ...click, button: 1 })).toBe(false);
  });

  it('finishes an element’s own entry animations, and does nothing without the API', () => {
    const finish = vi.fn();
    finishEntry({ getAnimations: () => [{ finish } as unknown as Animation] });
    expect(finish).toHaveBeenCalledTimes(1);
    expect(() => finishEntry({} as Pick<Element, 'getAnimations'>)).not.toThrow();
  });
});
