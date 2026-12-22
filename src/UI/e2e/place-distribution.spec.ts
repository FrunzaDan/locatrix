import { audit } from './axe';
import { expect, published, test } from './fixtures';

// "Among all places" on a place's Overview (UX wave 6, ADR-0080): every place of the level as a dot on the value the
// map shows. Written in the wave that built it; not run there (the owner skipped e2e).

test('a county’s Overview draws one dot per place with a value, names the place and opens another on a click', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  await expect(page.getByTestId('place-overview')).toBeVisible();

  const section = page.getByTestId('place-distribution');
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator('h2')).toContainText(/Among all places/);
  const dots = section.locator('svg circle.dot');
  await expect(dots.first()).toBeAttached();

  // The hint counts the places with a dot: as many circles as that count.
  const hint = (await section.locator('.lx-card-subtitle').innerText()).replace(/\s+/g, ' ');
  const count = Number(/each of ([\d,. ]+) counties/.exec(hint)?.[1]?.replace(/\D/g, ''));
  expect(count).toBeGreaterThan(2);
  await expect(dots).toHaveCount(count);

  // The place is ringed and named; the drawing is hidden from assistive technology and the keyboard path is not.
  await expect(section.locator('svg.strip')).toHaveAttribute('aria-hidden', 'true');
  await expect(section.locator('.me-label')).toContainText(county.name);
  await expect(section.getByTestId('place-distribution-position')).toContainText(/than/);
  const near = section.locator('[data-testid="place-distribution-near"] a');
  await expect(near.first()).toHaveAttribute('href', /\/places\//);
  await expect(section.locator('lx-source-chip')).toBeVisible();
  await audit(page, section);

  // A hover names the nearest place; a click on a dot other than the place's own opens that place's page.
  const box = await section.locator('svg.strip').boundingBox();
  expect(box).not.toBeNull();
  const other = await dots.evaluateAll((circles) => {
    const el = circles.find((c) => !c.classList.contains('place')) as SVGCircleElement;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(other.x, other.y);
  await expect(section.locator('.tip')).toBeVisible();
  await page.mouse.click(other.x, other.y);
  await expect(page).toHaveURL(/\/places\//);
  await expect(page).not.toHaveURL(new RegExp(`/places/${county.id}(\\?|$)`));
});
