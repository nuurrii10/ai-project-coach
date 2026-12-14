const test = require('node:test');
const assert = require('node:assert/strict');
const { createRefinementWorkflow, reviewedPayload } = require('../js/story-refinement.js');
const original = { title: 'Book lab', description: 'Book a lab', acceptanceCriteria: null };
const proposal = { title: 'Reserve a lab', description: 'As a student, I want to reserve a lab so that I can run an experiment.',
    acceptanceCriteria: 'Given availability, when selected, then reserve.\nGiven a conflict, when selected, then refuse.' };
function fixture(projectId, storyId, mode) {
    return { projectId, storyId, mode, original, proposal: mode === 'CRITERIA' ? { ...original, acceptanceCriteria: proposal.acceptanceCriteria } : proposal,
        improvementReason: 'Makes the criteria testable.' };
}
function setup(overrides = {}) {
    const writes = [];
    const flow = createRefinementWorkflow({
        list: async id => [{ id: 8, projectId: id, title: 'Book lab' }],
        preview: async (...args) => fixture(...args),
        save: async (projectId, id, payload) => { writes.push({ projectId, id, payload }); return { id, projectId, title: payload.reviewed.title }; },
        ...overrides
    });
    return { flow, writes };
}
async function select(flow, projectId = 1) { await flow.selectProject(projectId); flow.selectStory(8); }
test('preview and rejection never write; accepting updates the selected existing story only', async () => {
    const { flow, writes } = setup(); await select(flow);
    await flow.generate('STORY'); assert.equal(writes.length, 0);
    flow.reject(); assert.equal(writes.length, 0);
    await flow.generate('STORY'); await flow.accept({ ...proposal, title: 'Reviewed title' });
    assert.equal(writes.length, 1); assert.equal(writes[0].id, '8');
    assert.equal(writes[0].projectId, '1'); assert.equal(writes[0].payload.reviewed.title, 'Reviewed title');
    assert.deepEqual(Object.keys(writes[0].payload.reviewed).sort(), ['acceptanceCriteria', 'description', 'title']);
});
test('criteria-only refinement preserves original title and description even if edited values differ', () => {
    const payload = reviewedPayload(fixture(1, 8, 'CRITERIA'), { ...proposal, title: 'wrong', description: 'wrong' });
    assert.equal(payload.reviewed.title, original.title); assert.equal(payload.reviewed.description, original.description);
});
test('switching project aborts and discards a late preview', async () => {
    let resolve; let signal;
    const { flow } = setup({ preview: (p, s, m, options) => { signal = options.signal; return new Promise(r => { resolve = () => r(fixture(p, s, m)); }); } });
    await select(flow); const pending = flow.generate('STORY');
    await flow.selectProject(2); assert.equal(signal.aborted, true);
    resolve(); await pending; assert.equal(flow.getState().projectId, '2'); assert.equal(flow.getState().draft, null);
});
test('a failed save keeps the draft for retry', async () => {
    const { flow } = setup({ save: async () => { throw new Error('conflict'); } });
    await select(flow); await flow.generate('STORY'); await flow.accept(proposal);
    assert.equal(flow.getState().phase, 'review'); assert.ok(flow.getState().draft); assert.match(flow.getState().error, /conflict/);
});
test('mismatched project preview is never reviewable', async () => {
    const { flow } = setup({ preview: async () => fixture(3, 8, 'STORY') });
    await select(flow); await flow.generate('STORY'); assert.equal(flow.getState().draft, null); assert.ok(flow.getState().error);
});
test('double accept produces one save; late save reports its original project', async () => {
    let resolve, calls = 0, savedDetail;
    const { flow } = setup({ save: (projectId, id) => { calls++; return new Promise(r => { resolve = () => r({ projectId, id }); }); },
        onSaved: detail => { savedDetail = detail; } });
    await select(flow); await flow.generate('STORY');
    const pending = flow.accept(proposal); await flow.accept(proposal); assert.equal(calls, 1);
    await flow.selectProject(2); resolve(); await pending;
    assert.equal(savedDetail.projectId, '1'); assert.equal(flow.getState().projectId, '2'); assert.equal(flow.getState().draft, null);
});
