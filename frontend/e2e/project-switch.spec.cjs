const { test, expect } = require('@playwright/test');
const { installApi, deferred } = require('./api-fixture.cjs');

test('late sprint responses cannot overwrite the selected project across workspaces', async ({ page }) => {
    const sprints = [41, 82].map(projectId => ({
        id: projectId + 1, projectId, name: `Sprint ${projectId}`,
        startDate: '2026-12-01', endDate: '2026-12-14'
    }));
    const stories = sprints.flatMap(({ id, projectId }) => [true, false].map(assigned => ({
        id: projectId * 10 + Number(assigned), projectId, sprintId: assigned ? id : null,
        title: `${assigned ? 'Delivered' : 'Planned'} ${projectId}`, description: 'Synthetic test',
        priority: 'HIGH', storyPoints: projectId === 41 ? 3 : 8, status: assigned ? 'DONE' : 'BACKLOG'
    })));
    const api = await installApi(page, { stories, sprints });
    const release = deferred();
    const started = deferred();
    await page.route('**/api/sprints/42/statistics', async route => {
        started.resolve();
        await release.promise;
        await route.fallback();
    });
    await page.goto('/#ai-coach');
    const coach = page.locator('#coach-sprint-select');
    await coach.selectOption('42');
    await started.promise;
    await expect(page.locator('#coach-outcome')).toContainText('Loading');
    await page.locator('#current-project').selectOption('82');
    await expect(coach).toHaveValue('');
    await coach.selectOption('83');
    await expect(page.locator('#coach-outcome')).toContainText('8 of 8');
    const late = page.waitForResponse('**/api/sprints/42/statistics');
    release.resolve();
    await (await late).finished();
    await page.waitForLoadState('networkidle');
    for (const prefix of ['coach', 'dashboard', 'board', 'planning']) {
        await expect(page.locator(`#${prefix}-sprint-select`)).toHaveValue('83');
    }
    await expect(page.locator('#coach-outcome')).toContainText('Sprint 82');
    await expect(page.locator('#dashboard-points-value')).toHaveText('8 / 8');
    await expect(page.locator('#planning-story-details')).toContainText('Planned 82');
    await expect(page.locator('#board-columns')).toContainText('Delivered 82');
    await expect(page.locator('#backlog-rows')).toContainText('Planned 82');
    await expect(page.locator('#backlog-rows')).not.toContainText('Planned 41');
    expect(api.pageErrors).toEqual([]);
    expect(api.unhandled).toEqual([]);
});
