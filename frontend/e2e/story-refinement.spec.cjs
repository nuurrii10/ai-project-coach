const { test, expect } = require('@playwright/test');
const { installApi } = require('./api-fixture.cjs');

test('AI refinement previews, rejects, accepts reviewed criteria and preserves story metadata', async ({ page }) => {
    const api = await installApi(page, { stories: [{
        id: 501, projectId: 41, sprintId: null, title: 'Book lab', description: 'Book a lab',
        acceptanceCriteria: 'A lab can be booked', priority: 'HIGH', storyPoints: 8, status: 'BACKLOG'
    }] });
    const saves = [];
    await page.route('http://localhost:8080/api/ai/projects/41/user-stories/501/refine', async route => {
        const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
        if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
        const { mode } = route.request().postDataJSON();
        const { title, description, acceptanceCriteria } = api.stories[0];
        const original = { title, description, acceptanceCriteria };
        const proposal = { title: mode === 'CRITERIA' ? title : 'Reserve lab',
            description: mode === 'CRITERIA' ? description : 'As a student, I want to reserve a lab so that I can experiment.',
            acceptanceCriteria: 'Given availability, when selected, then reserve.\nGiven a conflict, when selected, then refuse.' };
        await route.fulfill({ json: { projectId: 41, storyId: 501, mode, original, proposal, improvementReason: 'Testable outcomes.' },
            headers });
    });
    await page.route('http://localhost:8080/api/projects/41/user-stories/501/content', async route => {
        const request = route.request();
        const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'PATCH, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
        if (request.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return; }
        const body = request.postDataJSON(); saves.push(body);
        Object.assign(api.stories[0], body.reviewed);
        await route.fulfill({ json: api.stories[0], headers });
    });
    await page.goto('/#story-assistant');
    await expect(page.locator('#current-project')).toHaveValue('41');
    await expect(page.locator('#refinement-story option[value="501"]')).toBeAttached();
    await page.locator('#refinement-story').selectOption('501');
    await page.locator('#refinement-improve').click();
    await expect(page.locator('#refinement-original-title')).toHaveValue('Book lab');
    await expect(page.locator('#refinement-title')).toHaveValue('Reserve lab');
    await page.locator('#refinement-reject').click();
    expect(saves).toHaveLength(0);
    expect(api.stories[0].title).toBe('Book lab');
    await page.locator('#refinement-criteria-only').click();
    await expect(page.locator('#refinement-title')).toHaveValue('Book lab');
    await expect(page.locator('#refinement-title')).not.toBeEditable();
    await page.locator('#refinement-criteria').fill('Given availability, when selected, then show confirmation.');
    await page.locator('#refinement-save').click();
    await expect.poll(() => saves.length).toBe(1);
    await expect(page.locator('#refinement-review')).toBeHidden();
    expect(saves[0].reviewed).toEqual({ title: 'Book lab', description: 'Book a lab',
        acceptanceCriteria: 'Given availability, when selected, then show confirmation.' });
    expect(api.stories).toHaveLength(1);
    expect(api.stories[0].storyPoints).toBe(8);
    expect(api.stories[0].priority).toBe('HIGH');
    await page.reload();
    await expect(page.locator('#refinement-story option[value="501"]')).toBeAttached();
    await page.locator('#refinement-story').selectOption('501');
    await page.locator('#refinement-improve').click();
    await expect(page.locator('#refinement-original-criteria')).toHaveValue(saves[0].reviewed.acceptanceCriteria);
    expect(api.pageErrors).toEqual([]);
});
