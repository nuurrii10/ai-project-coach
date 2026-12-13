const { test, expect } = require('@playwright/test');
const { installApi } = require('./api-fixture.cjs');

const sprint = {
    projectId: 41, id: 10, name: 'Sprint 10', goal: 'Book a room',
    startDate: '2026-12-01', endDate: '2026-12-14'
};
const story = {
    id: 1, projectId: 41, sprintId: 10, title: 'Reserve a review room',
    status: 'DONE', priority: 'MEDIUM', storyPoints: 5
};

test('a narrow backlog scrolls inside the table and keeps keyboard actions reachable', async ({ page }) => {
    const api = await installApi(page, { stories: [story], sprints: [sprint] });
    await page.goto('/#backlog');
    const edit = page.getByRole('button', { name: 'Edit Reserve a review room' });
    await expect(edit).toBeEnabled();
    const panel = page.locator('#backlog .table-panel');
    for (const width of [390, 320, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        if (width <= 390) {
            expect(await panel.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
        }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.focus();
    await expect(panel).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => panel.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await edit.press('Enter');
    await expect(page.locator('#new-story-title')).toHaveValue(story.title);
    await page.keyboard.press('Escape');
    await expect(page.locator('#story-dialog')).toBeHidden();
    expect(api.pageErrors).toEqual([]);
});

test('retrying a failed sprint refresh restores the selected sprint without stale results', async ({ page }) => {
    const api = await installApi(page, { stories: [story], sprints: [sprint] });
    await page.goto('/#dashboard');
    const select = page.locator('#dashboard-sprint-select');
    const points = page.locator('#dashboard-points-value');
    await select.selectOption('10');
    await expect(points).toHaveText('5 / 5');
    await page.route('**/api/projects/41/sprints', route => route.fulfill({
        status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, json: {}
    }), { times: 1 });
    await page.locator('#dashboard-refresh').click();
    await expect(page.locator('#dashboard-sprint-subtitle')).toContainText('Could not load sprints');
    await expect(points).toHaveText('Unavailable');
    await expect(page.locator('#board-columns')).toBeEmpty();
    await expect(select).toBeDisabled();
    await page.locator('#dashboard-refresh').click();
    await expect(select).toHaveValue('10');
    await expect(points).toHaveText('5 / 5');
    await expect(page.locator('#board-columns')).toContainText(story.title);
    await expect(page.locator('#coach-outcome')).toContainText(sprint.goal);
    expect(api.pageErrors).toEqual([]);
});

test('the dashboard uses the actual project and recovers when a second sprint is incomplete', async ({ page }) => {
    const second = { ...sprint, id: 11, name: 'Sprint 11' };
    const api = await installApi(page, {
        stories: [story, { ...story, id: 2, sprintId: 11, storyPoints: 8 }],
        sprints: [sprint, second]
    });
    await page.route('**/api/sprints/11/statistics', route => route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' }, json: { sprintId: 11 }
    }), { times: 1 });
    await page.goto('/#ai-coach');
    await page.locator('#coach-sprint-select').selectOption('10');
    const total = page.locator('#velocity-label + .card-value');
    await expect(total).toHaveText('Unavailable');
    await expect(page.locator('#coach-outcome')).toContainText('5 of 5');
    await page.locator('#coach-refresh').click();
    await expect(total).toHaveText('13 pts');
    await expect(page.locator('#board-sprint-select')).toHaveValue('10');
    expect(api.pageErrors).toEqual([]);
});

test('project switch clears hidden filters and planning only offers supported estimates', async ({ page }) => {
    const api = await installApi(page, {
        stories: [story, { ...story, id: 2, projectId: 82, sprintId: null, status: 'BACKLOG', title: 'Run lab demo' }],
        sprints: [sprint]
    });
    await page.goto('/#backlog');
    await expect(page.locator('#backlog-rows')).toContainText(story.title);
    await page.locator('#backlog-search').fill('Reserve');
    await page.locator('#backlog-status').selectOption('DONE');
    await page.locator('#current-project').selectOption('82');
    await expect(page.locator('#backlog-search')).toHaveValue('');
    await expect(page.locator('#backlog-status')).toHaveValue('');
    await expect(page.locator('#backlog-rows')).toContainText('Run lab demo');
    await page.locator('.nav-link[href="#sprint-planning"]').click();
    await expect(page.getByText('End Voting')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Estimate 8 points', exact: true })).toBeEnabled();
    expect(api.pageErrors).toEqual([]);
});
