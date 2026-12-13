const { test, expect } = require('@playwright/test');
const { installApi, deferred, generatedStory } = require('./api-fixture.cjs');

async function openAssistant(page) {
    await page.goto('/#story-assistant');
    await expect(page.locator('#current-project')).toHaveValue('41');
    await expect(page.locator('#generate-story')).toBeEnabled();
    await expect(page.locator('#assistant-project-name')).toHaveText('Study teams');
}

async function generate(page, requirement = 'Allow my study group to reserve a telescope without overlapping reservations.') {
    await page.locator('#story-requirement').fill(requirement);
    await page.locator('#generate-story').click();
    await expect(page.locator('#suggested-title')).toHaveValue(generatedStory.title);
    await expect(page.locator('#ai-review-form')).toBeVisible();
}

function expectNoApplicationErrors(api) {
    expect(api.pageErrors).toEqual([]);
    expect(api.unhandled).toEqual([]);
}

test('real DOM renders the API draft, saves reviewed fields and reloads the selected project backlog', async ({ page }) => {
    const api = await installApi(page);
    await openAssistant(page);
    await generate(page);
    await expect(page.locator('#suggested-points')).toHaveValue('');
    await expect(page.locator('#ai-estimation-reason')).toHaveText(generatedStory.estimationReason);
    expect(api.saveRequests).toHaveLength(0);

    const title = 'Reviewed telescope booking';
    const criteria = [...generatedStory.acceptanceCriteria,
        'Given a cancelled booking, when another group selects the slot, then it becomes available.'];
    await page.locator('#suggested-title').fill(title);
    await page.locator('#suggested-criteria').fill(criteria.join('\n'));
    await page.locator('#suggested-priority').selectOption('HIGH');
    await page.locator('#apply-draft-estimate').click();
    await expect(page.locator('#suggested-points')).toHaveValue('8');
    await page.locator('#add-draft').click();
    await expect(page.locator('#assistant-status')).toContainText('saved to Study teams');
    expect(api.saveRequests).toEqual([{ projectId: 41, body: {
        title, description: generatedStory.userStory, acceptanceCriteria: criteria.join('\n'),
        priority: 'HIGH', storyPoints: 8
    } }]);

    await page.locator('#story-assistant a[href="#backlog"]').click();
    await expect(page.locator('#backlog-rows')).toContainText(title);
    await page.reload();
    await expect(page.locator('#backlog-rows')).toContainText(title);
    expect(api.stories).toHaveLength(1);
    expectNoApplicationErrors(api);
});

test('rejecting a generated story does not create a backlog record', async ({ page }) => {
    const api = await installApi(page);
    await openAssistant(page);
    await generate(page);
    await page.locator('#reject-draft').click();
    await expect(page.locator('#ai-review-form')).toBeHidden();
    await expect(page.locator('#assistant-status')).toContainText('Nothing was saved');
    expect(api.saveRequests).toHaveLength(0);
    expect(api.stories).toHaveLength(0);
    expectNoApplicationErrors(api);
});

test('generation failure preserves the requirement and retry displays a real response', async ({ page }) => {
    const api = await installApi(page);
    api.failGeneration = 1;
    await openAssistant(page);
    const requirement = 'Let students reserve a telescope and detect conflicts.';
    await page.locator('#story-requirement').fill(requirement);
    await page.locator('#generate-story').click();
    await expect(page.locator('#assistant-error')).toContainText('HTTP 502');
    await expect(page.locator('#story-requirement')).toHaveValue(requirement);
    await expect(page.locator('#ai-review-form')).toBeHidden();
    await expect(page.locator('#generate-story')).toBeEnabled();
    await page.locator('#generate-story').click();
    await expect(page.locator('#suggested-title')).toHaveValue(generatedStory.title);
    expect(api.generationRequests).toHaveLength(2);
    expectNoApplicationErrors(api);
});

test('a failed save keeps reviewed edits and lets the user retry', async ({ page }) => {
    const api = await installApi(page);
    api.failSave = 1;
    await openAssistant(page);
    await generate(page);
    await page.locator('#suggested-title').fill('My reviewed draft survives a failed save');
    await page.locator('#suggested-points').selectOption('5');
    await page.locator('#add-draft').click();
    await expect(page.locator('#assistant-error')).toContainText("couldn't confirm the save");
    await expect(page.locator('#suggested-title')).toHaveValue('My reviewed draft survives a failed save');
    await expect(page.locator('#suggested-points')).toHaveValue('5');
    await expect(page.locator('#add-draft')).toBeEnabled();
    await page.locator('#add-draft').click();
    await expect(page.locator('#assistant-status')).toContainText('saved to Study teams');
    expect(api.stories).toHaveLength(1);
    expect(api.stories[0].storyPoints).toBe(5);
    expectNoApplicationErrors(api);
});

test('double clicks start one generation and one save while controls show loading states', async ({ page }) => {
    const api = await installApi(page);
    api.generationGate = deferred();
    api.saveGate = deferred();
    await openAssistant(page);
    await page.locator('#story-requirement').fill('Reserve telescopes for study groups.');
    await page.locator('#generate-story').dblclick();
    await expect(page.locator('#generate-story')).toBeDisabled();
    await expect(page.locator('#ai-requirement-form')).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => api.generationRequests.length).toBe(1);
    api.generationGate.resolve();
    await expect(page.locator('#suggested-title')).toHaveValue(generatedStory.title);
    await page.locator('#add-draft').dblclick();
    await expect(page.locator('#add-draft')).toBeDisabled();
    await expect(page.locator('#ai-review-form')).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => api.saveRequests.length).toBe(1);
    api.saveGate.resolve();
    await expect(page.locator('#assistant-status')).toContainText('saved to Study teams');
    expect(api.stories).toHaveLength(1);
    expectNoApplicationErrors(api);
});

test('switching projects during generation discards the previous project response', async ({ page }) => {
    const api = await installApi(page);
    api.generationGate = deferred();
    await openAssistant(page);
    await page.locator('#story-requirement').fill('Reserve telescopes for study groups.');
    await page.locator('#generate-story').click();
    await expect(page.locator('#generate-story')).toBeDisabled();
    await page.locator('#current-project').selectOption('82');
    await expect(page.locator('#assistant-project-name')).toHaveText('Robotics lab');
    api.generationGate.resolve();
    await expect(page.locator('#ai-review-form')).toBeHidden();
    await expect(page.locator('#generate-story')).toBeEnabled();
    expect(api.saveRequests).toHaveLength(0);
    await page.locator('#generate-story').click();
    await expect(page.locator('#ai-review-form')).toBeVisible();
    await page.locator('#add-draft').click();
    await expect(page.locator('#assistant-status')).toContainText('saved to Robotics lab');
    expect(api.saveRequests[0].projectId).toBe(82);
    expectNoApplicationErrors(api);
});

test('an accepted write finishes in its captured project after the selection changes', async ({ page }) => {
    const api = await installApi(page);
    api.saveGate = deferred();
    await openAssistant(page);
    await generate(page);
    await page.locator('#add-draft').click();
    await expect(page.locator('#add-draft')).toBeDisabled();
    await page.locator('#current-project').selectOption('82');
    await expect(page.locator('#assistant-project-name')).toHaveText('Robotics lab');
    api.saveGate.resolve();
    await expect.poll(() => api.stories.length).toBe(1);
    expect(api.stories[0].projectId).toBe(41);
    expect(api.stories[0].storyPoints).toBeNull();
    await page.locator('#story-assistant a[href="#backlog"]').click();
    await expect(page.locator('#backlog-rows')).not.toContainText(generatedStory.title);
    await page.locator('#current-project').selectOption('41');
    await expect(page.locator('#backlog-rows')).toContainText(generatedStory.title);
    expectNoApplicationErrors(api);
});

test('sprint creation, explicit destination, AI estimation and board status survive reload', async ({ page }) => {
    const story = { id: 301, projectId: 41, sprintId: null, title: 'Existing laboratory booking',
        description: 'As a student, I want to book a lab so that I can run my experiment.',
        acceptanceCriteria: 'Given an open lab, when I book it, then my booking is saved.',
        priority: 'HIGH', storyPoints: 3, status: 'BACKLOG' };
    const api = await installApi(page, { stories: [story], sprints: [
        { id: 10, projectId: 41, name: 'Earlier sprint', goal: 'Not the chosen destination',
            startDate: '2026-11-01', endDate: '2026-11-14' }
    ] });
    await page.goto('/#sprint-planning');
    await expect(page.locator('#planning-story-select')).toHaveValue('301');
    await page.locator('#sprint-planning details > summary').click();
    await page.locator('#sprint-name').fill('Explicit destination sprint');
    await page.locator('#sprint-goal').fill('Finish the real workflow');
    await page.locator('#sprint-start-date').fill('2026-11-29');
    await page.locator('#sprint-end-date').fill('2026-12-13');
    await page.locator('#create-sprint').click();
    await expect(page.locator('#planning-sprint-select')).toHaveValue('71');
    expect(api.sprintRequests).toHaveLength(1);

    await page.locator('#request-estimate').click();
    await expect(page.locator('#ai-estimate-value')).toHaveText('13');
    expect(api.stories[0].storyPoints).toBe(3);
    await page.locator('#apply-ai-estimate').click();
    await page.locator('#use-estimate').click();
    await expect.poll(() => api.stories[0].storyPoints).toBe(13);
    await page.locator('#add-to-sprint').click();
    await expect.poll(() => api.stories[0].sprintId).toBe(71);
    await page.locator('.nav-link[href="#sprint-board"]').click();
    await page.locator('#board-sprint-select').selectOption('71');
    await expect(page.locator('#board-columns')).toContainText(story.title);
    await page.getByRole('combobox', { name: `Status for ${story.title}` }).selectOption('IN_PROGRESS');
    await expect(page.getByRole('combobox', { name: `Status for ${story.title}` })).toHaveValue('IN_PROGRESS');
    // Status workflow: forward one column at a time (IN_PROGRESS -> REVIEW -> DONE)
    await page.getByRole('combobox', { name: `Status for ${story.title}` }).selectOption('REVIEW');
    await expect(page.getByRole('combobox', { name: `Status for ${story.title}` })).toHaveValue('REVIEW');
    await page.getByRole('combobox', { name: `Status for ${story.title}` }).selectOption('DONE');
    await expect(page.locator('#board-title-subtitle')).toContainText('13 of 13');
    await page.reload();
    await expect(page.locator('#board-sprint-select')).toBeEnabled();
    await page.locator('#board-sprint-select').selectOption('71');
    await expect(page.getByRole('combobox', { name: `Status for ${story.title}` })).toHaveValue('DONE');
    await expect(page.locator('#board-title-subtitle')).toContainText('13 of 13');
    await page.getByRole('button', { name: `Remove ${story.title} from Explicit destination sprint` }).click();
    await expect(page.locator('#board-columns')).not.toContainText(story.title);
    await expect(page.locator('#board-title-subtitle')).toContainText('0 of 0');
    expect(api.stories[0].sprintId).toBeNull();
    await page.locator('.nav-link[href="#backlog"]').click();
    await expect(page.locator('#backlog-rows')).toContainText(story.title);
    expectNoApplicationErrors(api);
});

test('editing a title preserves the backend priority enum', async ({ page }) => {
    const api = await installApi(page, { stories: [{
        id: 21, projectId: 41, title: 'Book a room', description: 'Schedule a review',
        acceptanceCriteria: 'Room is available', priority: 'HIGH', status: 'BACKLOG', storyPoints: 5
    }] });
    await page.goto('/#backlog');
    await page.getByRole('button', { name: 'Edit Book a room' }).click();
    await expect(page.locator('#new-story-priority')).toHaveValue('HIGH');
    await page.locator('#new-story-title').fill('Book a review room');
    await page.locator('#save-story').click();
    await expect(page.locator('#backlog-rows')).toContainText('Book a review room');
    expect(api.stories[0].priority).toBe('HIGH');
    expectNoApplicationErrors(api);
});
