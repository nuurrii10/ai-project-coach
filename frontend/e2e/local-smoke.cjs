// Explicitly invoked against a disposable loopback deployment. No API interception.
const { chromium, expect } = require('@playwright/test');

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
        await field('create-story').click();
        await field('new-story-title').fill('Reserve a room');
        await field('new-story-description').fill('As a planner I want to reserve a room for a review.');
        await field('new-story-criterion').fill('A confirmed booking appears in the calendar.');
        await field('add-story-criterion').click();
        await field('new-story-points').fill('5');
        await field('save-story').click();
        await expect(field('backlog-rows')).toContainText('Reserve a room');
        await field('backlog-rows').getByRole('button', { name: /Edit/ }).first().click();
        await field('new-story-title').fill('Reserve a review room');
        await field('save-story').click();
        await expect(field('backlog-rows')).toContainText('Reserve a review room');
        await navigate('sprint-planning');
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
}

(async () => {
    const [phase, name] = process.argv.slice(2);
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
