const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAiStoryWorkflow, generatedStory } = require('../js/ai-story-workflow.js');

const generated = () => ({
    title: 'Reserve a laboratory bench',
    userStory: 'As a student, I want to reserve a laboratory bench so that I can complete an experiment.',
    acceptanceCriteria: [
        'Given an available bench, when I reserve a slot, then it is assigned to me.',
        'Given an occupied slot, when I try to reserve it, then I see a conflict.'
    ],
    priority: 'HIGH', suggestedStoryPoints: 8,
    estimationReason: 'Availability checks and conflicting reservations require coordination.'
});
function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}
function setup(overrides = {}) {
    const calls = { generate: [], save: [], saved: [] };
    const workflow = createAiStoryWorkflow({
        generate: async (...args) => { calls.generate.push(args); return generated(); },
        save: async (projectId, payload) => {
            calls.save.push({ projectId, payload });
            return { ...payload, id: 42, projectId: Number(projectId), status: 'BACKLOG' };
        },
        onSaved: (detail) => calls.saved.push(detail),
        ...overrides
    });
    return { workflow, calls };
}

test('requires a selected project and a bounded nonblank requirement before calling AI', async () => {
    const { workflow, calls } = setup();
    await workflow.generate('Reserve a bench');
    assert.match(workflow.getState().error, /Select a project/);
    workflow.selectProject('7', 'Laboratory');
    for (const input of ['', '   ', 'a'.repeat(2001)]) {
        await workflow.generate(input);
        assert.match(workflow.getState().error, /1–2,000/);
    }
    assert.equal(calls.generate.length, 0);
});

test('uses all generated fields and leaves optional estimates for the human to accept', async () => {
    const { workflow, calls } = setup();
    workflow.selectProject(7, 'Laboratory');
    await workflow.generate('  Reserve a bench  ');
    const state = workflow.getState();
    assert.equal(calls.generate[0][0], 'Reserve a bench');
    assert.equal(state.phase, 'review');
    assert.equal(state.draft.title, generated().title);
    assert.deepEqual(state.draft.acceptanceCriteria, generated().acceptanceCriteria);
    assert.equal(state.draft.priority, 'HIGH');
    assert.equal(state.draft.suggestedStoryPoints, 8);
    assert.equal(state.draft.storyPoints, null);
    assert.equal(calls.save.length, 0);
});

test('accepting persists reviewed text and criteria to the captured project without hardcoded content', async () => {
    const { workflow, calls } = setup();
    workflow.selectProject(7, 'Laboratory');
    await workflow.generate('Reserve a bench');
    await workflow.save({ title: 'Reviewed title', userStory: 'Reviewed description',
        acceptanceCriteria: ['Reviewed first criterion', 'Reviewed second criterion'], priority: 'LOW', storyPoints: 3 });
    assert.deepEqual(calls.save, [{ projectId: '7', payload: {
        title: 'Reviewed title', description: 'Reviewed description',
        acceptanceCriteria: 'Reviewed first criterion\nReviewed second criterion', priority: 'LOW', storyPoints: 3
    } }]);
    assert.equal(workflow.getState().phase, 'saved');
    assert.equal(workflow.getState().draft, null);
    assert.equal(calls.saved[0].projectId, '7');
    assert.equal(calls.saved[0].story.id, 42);
});

test('a user can accept a story without accepting AI points', async () => {
    const { workflow, calls } = setup();
    workflow.selectProject(7);
    await workflow.generate('Reserve a bench');
    await workflow.save({});
    assert.equal(calls.save[0].payload.storyPoints, null);
});

test('rejecting an AI suggestion never persists it', async () => {
    const { workflow, calls } = setup();
    workflow.selectProject(7);
    await workflow.generate('Reserve a bench');
    workflow.reject();
    await workflow.save({ title: 'Must not save' });
    assert.equal(calls.save.length, 0);
    assert.equal(workflow.getState().draft, null);
    assert.match(workflow.getState().notice, /rejected/);
});

test('a failed generation presents the error without a sample fallback and can be retried', async () => {
    let attempts = 0;
    const { workflow } = setup({ generate: async () => {
        if (++attempts === 1) throw new Error('AI quota exceeded');
        return generated();
    } });
    workflow.selectProject(7);
    await workflow.generate('Reserve a bench');
    assert.equal(workflow.getState().draft, null);
    assert.equal(workflow.getState().phase, 'idle');
    assert.match(workflow.getState().error, /quota exceeded/);
    await workflow.generate('Reserve a bench');
    assert.equal(workflow.getState().draft.title, generated().title);
    assert.equal(workflow.getState().error, '');
});

test('malformed or unsafe-to-render response shapes never become a reviewable draft', async () => {
    for (const invalid of [null, {}, { ...generated(), title: '' },
        { ...generated(), acceptanceCriteria: 'not an array' },
        { ...generated(), acceptanceCriteria: ['one'] },
        { ...generated(), acceptanceCriteria: ['', 'second'] },
        { ...generated(), priority: 'URGENT' },
        { ...generated(), suggestedStoryPoints: 4 },
        { ...generated(), estimationReason: '' }]) {
        const { workflow } = setup({ generate: async () => invalid });
        workflow.selectProject(7);
        await workflow.generate('Reserve a bench');
        assert.equal(workflow.getState().draft, null);
        assert.ok(workflow.getState().error);
    }
});

test('a backend without optional estimation fields does not get a fabricated estimate', () => {
    const { suggestedStoryPoints, estimationReason, ...legacy } = generated();
    assert.equal(generatedStory(legacy).suggestedStoryPoints, null);
    assert.equal(generatedStory(legacy).storyPoints, null);
});

test('invalid reviewed input cannot be sent to persistence', async () => {
    const { workflow, calls } = setup();
    workflow.selectProject(7);
    await workflow.generate('Reserve a bench');
    for (const invalid of [{ title: ' ' }, { title: 'a'.repeat(201) }, { userStory: '' },
        { acceptanceCriteria: [] }, { priority: 'Unknown' }, { storyPoints: 4 }]) {
        await workflow.save(invalid);
        assert.ok(workflow.getState().error);
    }
    assert.equal(calls.save.length, 0);
});

test('save failure retains reviewed edits and permits an explicit retry', async () => {
    let attempts = 0;
    const { workflow, calls } = setup({ save: async (projectId, payload) => {
        if (++attempts === 1) throw new Error('Database unavailable');
        return { ...payload, id: 44, projectId: Number(projectId) };
    } });
    workflow.selectProject(7);
    await workflow.generate('Reserve a bench');
    await workflow.save({ title: 'My reviewed title', storyPoints: 13 });
    assert.equal(workflow.getState().phase, 'review');
    assert.equal(workflow.getState().draft.title, 'My reviewed title');
    assert.equal(workflow.getState().draft.storyPoints, 13);
    assert.match(workflow.getState().error, /Check the backlog before retrying/);
    assert.equal(calls.saved.length, 0);
    await workflow.save({});
    assert.equal(workflow.getState().phase, 'saved');
    assert.equal(calls.saved.length, 1);
});

test('double generation and double accept clicks produce one request each', async () => {
    const generation = deferred(), persistence = deferred();
    let generations = 0, saves = 0;
    const { workflow } = setup({ generate: () => { generations++; return generation.promise; },
        save: () => { saves++; return persistence.promise; } });
    workflow.selectProject(7);
    const pendingGeneration = workflow.generate('Reserve a bench');
    await workflow.generate('Duplicate');
    assert.equal(generations, 1);
    generation.resolve(generated());
    await pendingGeneration;
    const pendingSave = workflow.save({});
    await workflow.save({});
    assert.equal(saves, 1);
    persistence.resolve({ id: 44, projectId: 7 });
    await pendingSave;
    await workflow.save({});
    assert.equal(saves, 1);
});

test('switching projects cancels generation and ignores a late response', async () => {
    const pending = deferred();
    let signal;
    const { workflow } = setup({ generate: (_text, options) => { signal = options.signal; return pending.promise; } });
    workflow.selectProject(7);
    const request = workflow.generate('Reserve a bench');
    workflow.selectProject(8);
    assert.equal(signal.aborted, true);
    pending.resolve(generated());
    await request;
    assert.equal(workflow.getState().projectId, '8');
    assert.equal(workflow.getState().draft, null);
    assert.equal(workflow.getState().phase, 'idle');
});

test('a late response for the old project cannot replace a new project draft', async () => {
    const first = deferred();
    let requests = 0;
    const { workflow } = setup({ generate: () => ++requests === 1 ? first.promise
        : Promise.resolve({ ...generated(), title: 'New project result' }) });
    workflow.selectProject(7);
    const oldRequest = workflow.generate('Old requirement');
    workflow.selectProject(8);
    await workflow.generate('New requirement');
    first.resolve(generated());
    await oldRequest;
    assert.equal(workflow.getState().draft.title, 'New project result');
});

test('a save completing after project switch reports its original destination without overwriting new state', async () => {
    const pending = deferred();
    const { workflow, calls } = setup({ save: () => pending.promise });
    workflow.selectProject(7, 'Original project');
    await workflow.generate('Reserve a bench');
    const saving = workflow.save({});
    workflow.selectProject(8, 'Other project');
    await workflow.generate('Another requirement');
    pending.resolve({ id: 44, projectId: 7 });
    await saving;
    assert.equal(workflow.getState().projectId, '8');
    assert.equal(workflow.getState().phase, 'review');
    assert.equal(calls.saved[0].projectId, '7');
    assert.equal(calls.saved[0].projectName, 'Original project');
});

test('an invalid save confirmation never reports success', async () => {
    const { workflow, calls } = setup({ save: async () => ({ id: 9, projectId: 99 }) });
    workflow.selectProject(7);
    await workflow.generate('Reserve a bench');
    await workflow.save({});
    assert.equal(workflow.getState().phase, 'review');
    assert.equal(calls.saved.length, 0);
    assert.match(workflow.getState().error, /unexpected save confirmation/);
});

test('failed regeneration retains the previous draft including unsaved review edits', async () => {
    let attempts = 0;
    const { workflow, calls } = setup({ generate: async () => {
        if (++attempts > 1) throw new Error('Gemini quota exceeded');
        return generated();
    } });
    workflow.selectProject(7);
    await workflow.generate('Initial requirement');
    await workflow.generate('A replacement requirement', {
        title: 'My edited title', userStory: 'My edited story', acceptanceCriteria: ['Edited criterion'],
        priority: 'LOW', storyPoints: '13'
    });
    assert.equal(workflow.getState().phase, 'review');
    assert.equal(workflow.getState().draft.title, 'My edited title');
    assert.deepEqual(workflow.getState().draft.acceptanceCriteria, ['Edited criterion']);
    assert.match(workflow.getState().error, /quota/);
    await workflow.save({});
    assert.equal(calls.save[0].payload.title, 'My edited title');
    assert.equal(calls.save[0].payload.storyPoints, 13);
});

test('multiline Given/When/Then output remains one editable line per criterion', () => {
    const draft = generatedStory({ ...generated(), acceptanceCriteria: [
        'Given an available bench,\nwhen I reserve it,\nthen I own the slot.',
        'Given a full lab,\r\nwhen I request a bench,\r\nthen I see a conflict.'
    ] });
    assert.equal(draft.acceptanceCriteria.length, 2);
    assert.ok(draft.acceptanceCriteria.every((criterion) => !/[\r\n]/.test(criterion)));
});
