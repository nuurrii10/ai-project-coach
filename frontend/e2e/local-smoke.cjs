// Explicitly invoked against a disposable loopback deployment. No API interception.
const { chromium, expect } = require('@playwright/test');

// Exercise the configured server only when explicitly enabled for a disposable project.
async function checkAssistant(page, mode) {
    await page.locator('.header-action[href="#story-assistant"]').click();
    const requirement = 'Let a planner reserve a review room and reject overlapping bookings.';
    await page.locator('#story-requirement').fill(requirement);
    await page.locator('#generate-story').click();
    if (mode === 'live') {
        await expect(page.locator('#suggested-title')).toHaveValue(/\S/, { timeout: 65000 });
        await expect(page.locator('#suggested-criteria')).toHaveValue(/\S/);
        await page.locator('#reject-draft').click();
    } else {
        await expect(page.locator('#assistant-error')).toContainText('HTTP 503');
        await expect(page.locator('#story-requirement')).toHaveValue(requirement);
    }
    await expect(page.locator('#ai-review-form')).toBeHidden();
    await page.locator('.nav-link[href="#backlog"]').click();
    await expect(page.locator('#backlog-rows tr')).toHaveCount(0);
}

async function run(page, phase, name) {
    // The deployed frontend uses the localhost origin allowed by Spring through Nginx.
    await page.goto(`http://localhost:${process.env.SMOKE_PORT}/index.html#projects`);
    const field = id => page.locator('#' + id);
    const navigate = id => page.locator(`.nav-link[href="#${id}"]`).click();
    if (phase === 'create') {
        await page.locator('.project-create-trigger').first().click();
        await field('project-name').fill(name);
        await field('save-project').click();
    }
    await page.getByRole('button', { name: `Select ${name} and view project details`, exact: true }).click();
    await expect(field('workspace-project-context')).toContainText(name);
    if (phase === 'create') {
        await navigate('backlog');
        const aiMode = process.env.SMOKE_GEMINI;
        if (aiMode) await checkAssistant(page, aiMode);
        await page.getByRole('textbox', { name: 'Team member name' }).fill('Test Planner');
        await page.getByRole('button', { name: 'Add Member' }).click();
        await expect(field('project-team-panel')).toContainText('Test Planner');
        await field('create-story').click();
        await field('new-story-title').fill('Reserve a room');
        await field('new-story-description').fill('As a planner I want to reserve a room for a review.');
        await field('new-story-criterion').fill('A confirmed booking appears in the calendar.');
        await field('add-story-criterion').click();
        await field('new-story-points').fill('');
        await field('save-story').click();
        await expect(field('backlog-rows')).toContainText('Reserve a room');
        await field('backlog-rows').getByRole('button', { name: /Edit/ }).first().click();
        await field('new-story-title').fill('Reserve a review room');
        await field('save-story').click();
        await expect(field('backlog-rows')).toContainText('Reserve a review room');
        const assignee = page.getByRole('combobox', { name: 'Assignee for Reserve a review room' });
        await assignee.selectOption({ label: 'Test Planner' });
        await expect(assignee).toBeEnabled();
        await expect(assignee.locator('option:checked')).toHaveText('Test Planner');
        await navigate('sprint-planning');
        if (aiMode) {
            await field('request-estimate').click();
            if (aiMode === 'live') {
                await expect(field('ai-estimate-value')).toHaveText(/^\d+$/, { timeout: 65000 });
                await expect(field('ai-estimate-reason')).toHaveText(/\S/);
            } else {
                await expect(field('ai-estimate-error')).toContainText('HTTP 503');
            }
            await expect(field('planning-story-details')).toContainText('Saved estimate: not estimated');
        }
        await page.getByRole('button', { name: 'Estimate 5 points', exact: true }).click();
        await field('use-estimate').click();
        await expect(field('planning-story-details')).toContainText('Saved estimate: 5 points');
        await page.locator('#sprint-planning details > summary').click();
        await field('sprint-name').fill('Review sprint');
        await field('sprint-goal').fill('Schedule the review');
        await field('sprint-start-date').fill('2026-12-13');
        await field('sprint-end-date').fill('2026-12-24');
        await field('create-sprint').click();
        await field('add-to-sprint').click();
        await expect(field('planning-story-select')).toBeDisabled();
        await navigate('sprint-board');
        const status = page.getByRole('combobox', { name: 'Status for Reserve a review room' });
        for (const value of ['IN_PROGRESS', 'REVIEW', 'DONE']) {
            await status.selectOption(value);
            await expect(field('board-columns')).toHaveAttribute('aria-busy', 'false');
            await expect(status).toHaveValue(value);
            await expect(status).toBeEnabled();
        }
        await expect(field('board-title-subtitle')).toContainText('5 of 5');
    }
    await navigate('ai-coach');
    await field('coach-sprint-select').selectOption({ label: 'Review sprint' });
    await expect(field('coach-outcome')).toContainText('5 of 5 planned points');
    await expect(field('dashboard-points-value')).toHaveText('5 / 5');
    await expect(field('board-columns')).toContainText('Reserve a review room');
    await expect(field('board-columns')).toContainText('Assignee: Test Planner');
    await expect(field('coach-outcome')).toContainText('Schedule the review');
}

(async () => {
    const [phase, name] = process.argv.slice(2);
    if (process.env.SMOKE_GEMINI && !['live', 'disabled'].includes(process.env.SMOKE_GEMINI)) {
        throw new Error('Use SMOKE_GEMINI=live or disabled, or leave it unset.');
    }
    if (!['create', 'verify'].includes(phase) || !name || !/^\d+$/.test(process.env.SMOKE_PORT)) {
        throw new Error('Provide SMOKE_PORT, create or verify, and a unique project name.');
    }
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
    try {
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        await run(page, phase, name);
        console.log(phase, 'passed');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
