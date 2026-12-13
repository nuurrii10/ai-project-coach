// Exercise the production workspace controller with controllable API promises.
// Run: node --test frontend/tests/sprint-workspace.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const app = readFileSync(join(__dirname, '../js/app.js'), 'utf8');
const workspaceSource = app.slice(app.indexOf('// Saved backlog stories'));
const html = readFileSync(join(__dirname, '../index.html'), 'utf8');

class Element {
    constructor(tagName, id = '') {
        this.tagName = tagName.toLowerCase();
        this.id = id;
        this.value = '';
        this.disabled = false;
        this.hidden = false;
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.listeners = new Map();
        this.className = '';
        this._text = '';
    }
    get textContent() { return this._text + this.children.map((child) => child.textContent).join(''); }
    set textContent(value) { this.replaceChildren(); this._text = String(value); }
    get isConnected() { return Boolean(this.root || this.parentElement?.isConnected); }
    get nextElementSibling() {
        const siblings = this.parentElement?.children || [];
        return siblings[siblings.indexOf(this) + 1];
    }
    append(...children) {
        children.forEach((child) => {
            if (child.parentElement) child.parentElement.children = child.parentElement.children.filter((item) => item !== child);
            child.parentElement = this;
            this.children.push(child);
        });
    }
    replaceChildren(...children) {
        this.children.forEach((child) => { child.parentElement = null; });
        this.children = [];
        this._text = '';
        this.append(...children);
    }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    removeAttribute(name) { delete this.attributes[name]; }
    matches(selector) {
        if (selector.startsWith('#')) return this.id === selector.slice(1);
        if (selector.startsWith('.')) return this.className.split(' ').includes(selector.slice(1));
        if (selector === '[aria-invalid]') return 'aria-invalid' in this.attributes;
        const storyAttribute = selector.match(/^\[data-board-story="([^"]+)"\]$/);
        if (storyAttribute) return this.dataset.boardStory === storyAttribute[1];
        return this.tagName === selector;
    }
    querySelectorAll(selectors) {
        const choices = selectors.split(',').map((item) => item.trim());
        const found = [];
        const visit = (element) => element.children.forEach((child) => {
            if (choices.some((selector) => child.matches(selector))) found.push(child);
            visit(child);
        });
        visit(this);
        return found;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener(name, listener) {
        if (!this.listeners.has(name)) this.listeners.set(name, []);
        this.listeners.get(name).push(listener);
    }
    async emit(name) {
        const event = { target: this, preventDefault() {} };
        await Promise.all((this.listeners.get(name) || []).map((listener) => listener(event)));
    }
    checkValidity() { return this.valid !== false; }
    reportValidity() { return this.checkValidity(); }
    reset() { this.querySelectorAll('input, textarea, select').forEach((input) => { input.value = ''; }); }
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
}

function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const sprint = (id, name = `Sprint ${id}`) => ({ id, name, goal: `Goal ${id}`, startDate: '2026-11-29', endDate: '2026-12-13' });
const story = (id, extra = {}) => ({ id, title: `Story ${id}`, description: `Description ${id}`, acceptanceCriteria: 'Criterion', priority: 'MEDIUM', status: 'BACKLOG', storyPoints: null, sprintId: null, ...extra });
const statistics = (extra = {}) => ({ totalStories: 1, completedStories: 0, remainingStories: 1, plannedStoryPoints: 8, completedStoryPoints: 0, ...extra });

function workspace(overrides = {}) {
    const root = new Element('body');
    root.root = true;
    const elements = new Map();
    for (const [, tag, id] of html.matchAll(/<(\w+)[^>]*\sid="([^"]+)"[^>]*>/g)) {
        const element = new Element(tag, id);
        elements.set(id, element);
        root.append(element);
    }
    const get = (id) => {
        const element = elements.get(id.replace(/^#/, ''));
        assert.ok(element, `Expected markup element ${id}`);
        return element;
    };
    const velocityPanel = new Element('article');
    root.append(velocityPanel);
    velocityPanel.append(get('velocity-label'), new Element('p'), new Element('p'));
    get('sprint-form').append(...['sprint-name', 'sprint-goal', 'sprint-start-date', 'sprint-end-date', 'create-sprint'].map(get));
    const document = {
        querySelector: (selector) => selector.startsWith('#') ? get(selector) : root.querySelector(selector),
        querySelectorAll: (selector) => root.querySelectorAll(selector),
        createElement: (tag) => new Element(tag)
    };
    const listeners = new Map();
    const window = {
        addEventListener(name, listener) {
            if (!listeners.has(name)) listeners.set(name, []);
            listeners.get(name).push(listener);
        },
        async emit(name, detail) {
            await Promise.all((listeners.get(name) || []).map((listener) => listener({ detail })));
        }
    };
    const services = {
        userStoryService: { list: async () => [], ...overrides.userStoryService },
        sprintService: {
            list: async () => [], listStories: async () => [], statistics: async () => statistics(),
            ...overrides.sprintService
        },
        aiStoryService: { estimate: async () => { throw new Error('Unexpected AI request'); }, ...overrides.aiStoryService }
    };
    const context = vm.createContext({ document, window, AbortController, console, ...services });
    vm.runInContext(workspaceSource, context);
    const evaluate = (expression) => vm.runInContext(expression, context);
    async function selectProject(id, name = `Project ${id}`) {
        await window.emit('project-selected', { projectId: String(id), projectName: name });
        await tick();
    }
    return { get, root, window, evaluate, selectProject, services };
}

test('requires an explicit sprint selection and shares it across planning, board and dashboard', async () => {
    const reads = [];
    const ui = workspace({
        userStoryService: { list: async () => [story(1)] },
        sprintService: {
            list: async () => [sprint(10), sprint(20)],
            listStories: async (id) => { reads.push(String(id)); return []; },
            statistics: async (id) => { reads.push(String(id)); return statistics(); }
        }
    });
    await ui.selectProject(1);
    assert.equal(ui.evaluate('selectedSprintId'), null);
    assert.equal(ui.get('add-to-sprint').disabled, true);
    assert.deepEqual(reads, []);
    ui.get('planning-sprint-select').value = '20';
    await ui.get('planning-sprint-select').emit('change');
    assert.equal(ui.evaluate('selectedSprintId'), '20');
    for (const id of ['planning-sprint-select', 'board-sprint-select', 'dashboard-sprint-select']) assert.equal(ui.get(id).value, '20');
    assert.match(ui.get('planning-sprint-summary').textContent, /Goal 20/);
    assert.match(ui.get('board-title-subtitle').textContent, /Sprint 20/);
    assert.match(ui.get('add-to-sprint').textContent, /Sprint 20/);
});

test('late project story and sprint lists cannot replace a new project context', async () => {
    const oldStories = deferred();
    const oldSprints = deferred();
    const ui = workspace({
        userStoryService: { list: (id) => String(id) === '1' ? oldStories.promise : Promise.resolve([story(200)]) },
        sprintService: { list: (id) => String(id) === '1' ? oldSprints.promise : Promise.resolve([sprint(20)]) }
    });
    await ui.selectProject(1);
    await ui.selectProject(2);
    oldStories.resolve([story(100)]);
    oldSprints.resolve([sprint(10)]);
    await tick();
    assert.equal(ui.evaluate('backlogStories[0].id'), 200);
    assert.equal(ui.evaluate('projectSprints[0].id'), 20);
    assert.equal(ui.evaluate('selectedSprintId'), null);
    assert.doesNotMatch(ui.get('planning-story-details').textContent, /Story 100/);
});

test('late board and dashboard responses cannot leak into a different project', async () => {
    const oldStories = deferred();
    const oldStatistics = deferred();
    const ui = workspace({
        sprintService: {
            list: async (id) => [sprint(Number(id) * 10)],
            listStories: (id) => Number(id) === 10 ? oldStories.promise : Promise.resolve([story(200, { sprintId: 20 })]),
            statistics: (id) => Number(id) === 10 ? oldStatistics.promise : Promise.resolve(statistics({ plannedStoryPoints: 13 }))
        }
    });
    await ui.selectProject(1);
    const oldRender = ui.evaluate("chooseSprint('10')");
    await ui.selectProject(2);
    await ui.evaluate("chooseSprint('20')");
    oldStories.resolve([story(100, { sprintId: 10 })]);
    oldStatistics.resolve(statistics({ plannedStoryPoints: 89 }));
    await oldRender;
    assert.match(ui.get('coach-outcome').textContent, /Sprint 20.*0 of 13 planned points/);
    assert.equal(ui.get('coach-sprint-select').value, '20');
    assert.match(ui.get('dashboard-status').textContent, /Story 200/);
    assert.match(ui.get('board-columns').textContent, /Story 200/);
    assert.doesNotMatch(ui.get('board-columns').textContent, /Story 100/);
    assert.match(ui.get('dashboard-current-sprint').textContent, /Sprint 20/);
    assert.equal(ui.get('dashboard-points-value').textContent, '0 / 13');
});

test('a late response from another sprint cannot replace the current sprint in the same project', async () => {
    const oldStories = deferred();
    const ui = workspace({
        sprintService: {
            list: async () => [sprint(10), sprint(20)],
            listStories: (id) => Number(id) === 10 ? oldStories.promise : Promise.resolve([story(200, { sprintId: 20 })])
        }
    });
    await ui.selectProject(1);
    const first = ui.evaluate("chooseSprint('10')");
    await ui.evaluate("chooseSprint('20')");
    oldStories.resolve([story(100, { sprintId: 10 })]);
    await first;
    assert.match(ui.get('board-columns').textContent, /Story 200/);
    assert.doesNotMatch(ui.get('board-columns').textContent, /Story 100/);
    assert.match(ui.get('dashboard-current-sprint').textContent, /Sprint 20/);
});

test('a save event for the previous project reports its origin without reloading the new project', async () => {
    let listCalls = 0;
    const ui = workspace({ userStoryService: { list: async () => { listCalls += 1; return [story(200)]; } } });
    await ui.selectProject(2, 'Current project');
    const previousCalls = listCalls;
    await ui.window.emit('user-story-saved', { story: story(100), projectId: 1, projectName: 'Original project' });
    assert.equal(listCalls, previousCalls);
    assert.equal(ui.evaluate('backlogStories[0].id'), 200);
    assert.match(ui.get('demo-feedback').textContent, /Original project/);
});

test('AI estimates are cancelled and ignored when the selected saved story changes', async () => {
    const aiResult = deferred();
    let signal;
    let estimatedId;
    const ui = workspace({
        userStoryService: { list: async () => [story(1), story(2)] },
        aiStoryService: { estimate: (input, options) => { estimatedId = input.id; signal = options.signal; return aiResult.promise; } }
    });
    await ui.selectProject(1);
    const request = ui.get('request-estimate').emit('click');
    assert.equal(estimatedId, 1);
    ui.get('planning-story-select').value = '2';
    await ui.get('planning-story-select').emit('change');
    assert.equal(signal.aborted, true);
    aiResult.resolve({ suggestedStoryPoints: 13, estimationReason: 'Old story estimate' });
    await request;
    assert.equal(ui.get('ai-estimate-value').textContent, '—');
    assert.equal(ui.get('apply-ai-estimate').disabled, true);
    assert.equal(ui.evaluate('selectedVote'), '?');
});

test('applying an AI suggestion changes only the local vote until Save Estimate is clicked', async () => {
    let savedStory = story(1);
    const writes = [];
    const ui = workspace({
        userStoryService: {
            list: async () => [{ ...savedStory }],
            updateStoryPoints: async (id, points) => { writes.push([id, points]); savedStory = { ...savedStory, storyPoints: points }; return { ...savedStory }; }
        },
        aiStoryService: { estimate: async () => ({ suggestedStoryPoints: 8, estimationReason: 'Several acceptance criteria require integration.' }) }
    });
    await ui.selectProject(1);
    await ui.get('request-estimate').emit('click');
    assert.match(ui.get('ai-estimate-reason').textContent, /integration/);
    assert.equal(ui.evaluate('selectedVote'), '?');
    await ui.get('apply-ai-estimate').emit('click');
    assert.equal(ui.evaluate('selectedVote'), '8');
    assert.equal(writes.length, 0);
    await ui.get('use-estimate').emit('click');
    assert.deepEqual(writes, [[1, 8]]);
    assert.equal(ui.evaluate('backlogStories[0].storyPoints'), 8);
});

test('assignment uses the chosen sprint and never silently creates a sprint or saves an estimate', async () => {
    let savedStory = story(1, { storyPoints: 3 });
    const assignments = [];
    let hiddenWrites = 0;
    const ui = workspace({
        userStoryService: { list: async () => [{ ...savedStory }], updateStoryPoints: async () => { hiddenWrites += 1; } },
        sprintService: {
            list: async () => [sprint(10), sprint(20)],
            assign: async (sprintId, storyId) => { assignments.push([sprintId, storyId]); savedStory = { ...savedStory, sprintId }; return { ...savedStory }; },
            create: async () => { hiddenWrites += 1; }
        }
    });
    await ui.selectProject(1);
    await ui.evaluate('addPlanningStoryToSprint()');
    assert.equal(assignments.length, 0);
    await ui.evaluate("chooseSprint('20')");
    await ui.get('add-to-sprint').emit('click');
    assert.deepEqual(assignments, [[20, 1]]);
    assert.equal(hiddenWrites, 0);
});

test('a point save keeps its original story and project when the user switches project', async () => {
    const saved = deferred();
    const writes = [];
    const ui = workspace({
        userStoryService: {
            list: async (id) => [story(Number(id) * 10, { storyPoints: Number(id) === 1 ? 3 : 13 })],
            updateStoryPoints: (id, points) => { writes.push([id, points]); return saved.promise; }
        }
    });
    await ui.selectProject(1, 'Original project');
    ui.evaluate("selectVote('8')");
    const saving = ui.get('use-estimate').emit('click');
    await ui.selectProject(2, 'New project');
    saved.resolve(story(10, { storyPoints: 8 }));
    await saving;
    assert.deepEqual(writes, [[10, 8]]);
    assert.equal(ui.evaluate('backlogStories[0].id'), 20);
    assert.equal(ui.evaluate('backlogStories[0].storyPoints'), 13);
    assert.equal(ui.evaluate('selectedVote'), '13');
    assert.match(ui.get('demo-feedback').textContent, /Original project/);
});

test('sprint creation sends user-entered goal and dates and refuses an invalid date range', async () => {
    const sprints = [];
    const writes = [];
    const ui = workspace({
        sprintService: {
            list: async () => [...sprints],
            create: async (projectId, input) => { writes.push({ projectId, input: JSON.parse(JSON.stringify(input)) }); const created = { id: 30, ...input }; sprints.push(created); return created; }
        }
    });
    await ui.selectProject(1);
    ui.get('sprint-name').value = '  Sprint real  ';
    ui.get('sprint-goal').value = '  Deliver the story workflow  ';
    ui.get('sprint-start-date').value = '2026-12-01';
    ui.get('sprint-end-date').value = '2026-11-30';
    await ui.get('sprint-form').emit('submit');
    assert.equal(writes.length, 0);
    assert.match(ui.get('sprint-create-error').textContent, /on or after/);
    ui.get('sprint-end-date').value = '2026-12-15';
    await ui.get('sprint-form').emit('submit');
    assert.deepEqual(writes, [{ projectId: '1', input: { name: 'Sprint real', goal: 'Deliver the story workflow', startDate: '2026-12-01', endDate: '2026-12-15' } }]);
    assert.equal(ui.evaluate('selectedSprintId'), 30);
});

test('failed board status writes restore the persisted value and permit a retry', async () => {
    let savedStory = story(1, { sprintId: 10 });
    let calls = 0;
    const ui = workspace({
        userStoryService: {
            list: async () => [{ ...savedStory }],
            updateStatus: async (_id, status) => {
                if (++calls === 1) throw new Error('Temporary failure');
                savedStory = { ...savedStory, status };
                return { ...savedStory };
            }
        },
        sprintService: { list: async () => [sprint(10)], listStories: async () => [{ ...savedStory }] }
    });
    await ui.selectProject(1);
    await ui.evaluate("chooseSprint('10')");
    const select = ui.get('board-columns').querySelector('select');
    select.value = 'DONE';
    await select.emit('change');
    assert.equal(select.value, 'BACKLOG');
    assert.equal(select.disabled, false);
    assert.match(ui.get('board-count').textContent, /Temporary failure/);
    select.value = 'DONE';
    await select.emit('change');
    assert.equal(calls, 2);
    assert.equal(ui.evaluate('backlogStories[0].status'), 'DONE');
});

test('keeps unknown legacy statuses visible in an Other statuses board column', async () => {
    const legacyStory = story(1, { sprintId: 10, status: 'BLOCKED', storyPoints: 5 });
    const ui = workspace({
        userStoryService: { list: async () => [{ ...legacyStory }] },
        sprintService: {
            list: async () => [sprint(10)],
            listStories: async () => [{ ...legacyStory }],
            statistics: async () => statistics({ plannedStoryPoints: 5 })
        }
    });
    await ui.selectProject(1);
    await ui.evaluate("chooseSprint('10')");
    const columns = ui.get('board-columns').children;
    assert.equal(columns.length, 5);
    assert.match(columns[4].textContent, /Other statuses/);
    const statusSelect = columns[4].querySelector('select');
    assert.equal(statusSelect.value, 'BLOCKED');
    assert.match(statusSelect.children[0].textContent, /BLOCKED/);
    assert.match(columns[4].textContent, /Story 1/);
});

test('coach clears stale results on timeout and rejects incomplete statistics', async () => {
    let result = statistics();
    const ui = workspace({ sprintService: {
        list: async () => [sprint(10)],
        statistics: async () => {
            if (!result) throw new Error('The request took too long.');
            return result;
        }
    } });
    await ui.selectProject(1);
    await ui.evaluate("chooseSprint('10')");
    assert.match(ui.get('coach-outcome').textContent, /Sprint 10/);
    result = null;
    await ui.evaluate('refreshDashboard()');
    assert.match(ui.get('coach-outcome').textContent, /too long/);
    assert.doesNotMatch(ui.get('coach-outcome').textContent, /Sprint 10/);
    result = {};
    await ui.evaluate('refreshDashboard()');
    assert.match(ui.get('coach-outcome').textContent, /Invalid sprint data/);
    result = statistics({ totalStories: 0, remainingStories: 0, plannedStoryPoints: 0 });
    await ui.evaluate('refreshDashboard()');
    assert.match(ui.get('coach-outcome').textContent, /No stories assigned/);
});

test('invalid statistics from another sprint affect only the project total', async () => {
    const completed = (sprintId, points) => statistics({
        sprintId, completedStories: 1, remainingStories: 0,
        plannedStoryPoints: points, completedStoryPoints: points
    });
    let other = completed(20, 3);
    const ui = workspace({ sprintService: {
        list: async () => [sprint(10), sprint(20)],
        listStories: async () => [story(1, { sprintId: 10, status: 'DONE', storyPoints: 8 })],
        statistics: async id => Number(id) === 10 ? completed(10, 8) : other
    } });
    await ui.selectProject(1);
    await ui.evaluate("chooseSprint('10')");
    const total = ui.get('velocity-label').nextElementSibling;
    assert.equal(total.textContent, '11 pts');

    for (other of [{}, null, completed(99, 3), completed(20, -1), completed(20, '3')]) {
        await ui.evaluate('refreshDashboard()');
        assert.equal(total.textContent, 'Unavailable');
        assert.equal(ui.get('dashboard-points-value').textContent, '8 / 8');
        assert.match(ui.get('coach-outcome').textContent, /8 of 8 planned points/);
    }

    other = completed(20, 5);
    await ui.evaluate('refreshDashboard()');
    assert.equal(total.textContent, '13 pts');
});

test('switching projects clears backlog and board filters that would hide the next project', async () => {
    const ui = workspace({ userStoryService: { list: async id => [story(Number(id))] } });
    await ui.selectProject(1);
    const filters = ['backlog-search', 'backlog-priority', 'backlog-status', 'board-priority'];
    for (const id of filters) ui.get(id).value = 'HIGH';
    await ui.selectProject(2);
    for (const id of filters) assert.equal(ui.get(id).value, '');
    assert.match(ui.get('backlog-rows').textContent, /Story 2/);
});

test('one snapshot drives the board, coach and dashboard and includes the actual sprint goal', async () => {
    let reads = 0;
    const ui = workspace({ sprintService: {
        list: async () => [sprint(10)],
        listStories: async () => [story(1, { projectId: 1, sprintId: 10, storyPoints: 8 })],
        statistics: async () => { reads++; return statistics(); }
    } });
    await ui.selectProject(1);
    await ui.evaluate("chooseSprint('10')");
    assert.equal(reads, 1);
    assert.match(ui.get('coach-outcome').textContent, /Goal 10/);
    assert.match(ui.get('board-title-subtitle').textContent, /0 of 8/);
    assert.equal(ui.get('dashboard-points-value').textContent, '0 / 8');
});

test('inconsistent counts and foreign stories cannot populate sprint views', async () => {
    let result = statistics();
    let item = story(1, { projectId: 1, sprintId: 10, storyPoints: 8 });
    const ui = workspace({ sprintService: {
        list: async () => [sprint(10)],
        listStories: async () => [item],
        statistics: async () => result
    } });
    await ui.selectProject(1);
    for (const [stats, fields] of [
        [statistics({ completedStoryPoints: 9 }), {}],
        [statistics({ remainingStories: 2 }), {}],
        [statistics(), { projectId: 2 }],
        [statistics(), { sprintId: 20 }]
    ]) {
        result = stats;
        item = story(1, { projectId: 1, sprintId: 10, ...fields });
        await ui.evaluate("chooseSprint('10')");
        assert.match(ui.get('coach-outcome').textContent, /Invalid sprint data/);
        assert.equal(ui.get('dashboard-points-value').textContent, 'Unavailable');
        assert.equal(ui.get('board-columns').children.length, 0);
        assert.match(ui.get('board-count').textContent, /Invalid sprint data/);
    }
});

test('failed sprint reload clears stale board data and retry restores the previous sprint', async () => {
    let unavailable = false;
    const ui = workspace({ sprintService: {
        list: async () => {
            if (unavailable) throw new Error('Try again.');
            return [sprint(10)];
        },
        listStories: async () => [story(1, { sprintId: 10 })]
    } });
    await ui.selectProject(1);
    await ui.evaluate("chooseSprint('10')");
    assert.match(ui.get('board-columns').textContent, /Story 1/);
    unavailable = true;
    await ui.get('coach-refresh').emit('click');
    assert.equal(ui.get('board-columns').children.length, 0);
    assert.match(ui.get('board-count').textContent, /Could not load sprints/);
    assert.equal(ui.get('planning-sprint-select').disabled, true);
    assert.equal(ui.get('dashboard-refresh').disabled, false);
    unavailable = false;
    await ui.get('dashboard-refresh').emit('click');
    assert.equal(ui.get('coach-sprint-select').value, '10');
    assert.match(ui.get('board-columns').textContent, /Story 1/);
    assert.match(ui.get('coach-outcome').textContent, /Sprint 10/);
});

test('planning preserves a draft until the saved estimate changes in the backlog', async () => {
    let saved = 3;
    const ui = workspace({ userStoryService: { list: async () => [story(1, { storyPoints: saved })] } });
    await ui.selectProject(1);
    ui.evaluate("selectVote('8')");
    await ui.get('reload-stories').emit('click');
    assert.equal(ui.evaluate('selectedVote'), '8');
    saved = 5;
    await ui.get('reload-stories').emit('click');
    assert.equal(ui.evaluate('selectedVote'), '5');
    assert.match(ui.get('planning-story-details').textContent, /Saved estimate: 5 points/);
});
