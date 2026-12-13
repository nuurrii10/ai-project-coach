const navigationLinks = document.querySelectorAll(".nav-link, .project-overview-link");
const pages = document.querySelectorAll(".page");

function showPage(pageId, moveFocus = false) {
    // Ignore unknown hashes and keep the dashboard as the safe default.
    const activePage = Array.from(pages).find((page) => page.id === pageId) || pages[0];

    pages.forEach((page) => {
        page.hidden = page !== activePage;
    });

    // Contextual screens stay within their parent workspace navigation area.
    const navigationPage = activePage.dataset.navParent || activePage.id;
    navigationLinks.forEach((link) => {
        const isActive = link.hash === `#${navigationPage}`;
        link.classList.toggle("is-active", isActive);
        if (isActive) {
            link.setAttribute("aria-current", navigationPage === activePage.id ? "page" : "location");
        } else {
            link.removeAttribute("aria-current");
        }
    });

    const title = activePage.querySelector("h2").textContent;
    const headerTitle = document.querySelector("#app-page-title");
    headerTitle.textContent = title;
    // Dynamic sprint headings can change after navigation or a project switch.
    const subtitles = {
        dashboard: 'Project and sprint overview',
        'sprint-board': 'Track stories in the selected sprint'
    };
    document.querySelector("#app-page-subtitle").textContent =
        subtitles[activePage.id] || activePage.querySelector(".page-heading p:last-child").textContent;
    document.querySelector("#header-sprint-board").hidden = activePage.id !== "dashboard";
    document.querySelectorAll(".header-action").forEach((action) => {
        action.hidden = action.dataset.page !== activePage.id;
    });
    document.querySelector("#demo-feedback").textContent = "";
    document.title = `${title} | AI Project Coach`;
    if (moveFocus) {
        headerTitle.focus({ preventScroll: true });
        window.scrollTo(0, 0);
    }
}

// Hash navigation works with keyboard activation, refresh, and browser history.
window.addEventListener("hashchange", () => {
    if (window.location.hash === "#main-content") return;
    const pageId = window.location.hash.slice(1);
    showPage(pageId, true);
    if (pageId === "dashboard") refreshDashboard();
    if (pageId === "sprint-planning") renderPlanningStory();
    if (pageId === "sprint-board") refreshSprintBoard();
});
window.addEventListener("load", () => window.scrollTo(0, 0));

showPage(window.location.hash.slice(1));

// Saved backlog stories belong to the currently selected backend project.
let currentStoryProjectId = null;
let currentStoryProjectName = '';
let projectContextVersion = 0;
let backlogStories = [];
let storiesLoaded = false;
let storiesLoading = false;
let storySaving = false;
let storyLoadVersion = 0;
let projectSprints = [];
let selectedSprintId = null;
let sprintListError = '';
let sprintsLoading = false;
let sprintLoadVersion = 0;
let dashboardLoadVersion = 0;
let boardLoadVersion = 0;
let sprintCreation = null;

function projectContext() {
    return { id: currentStoryProjectId, name: currentStoryProjectName, version: projectContextVersion };
}

function isCurrentProject(context) {
    return context.version === projectContextVersion && String(context.id) === String(currentStoryProjectId);
}

function projectLabel(context) {
    return context.name || `project ${context.id}`;
}

function selectedSprint() {
    return projectSprints.find((sprint) => String(sprint.id) === String(selectedSprintId));
}

function validSprintStatistics(stats, sprintId) {
    const fields = ['completedStories', 'totalStories', 'remainingStories', 'plannedStoryPoints', 'completedStoryPoints'];
    return fields.every(key => Number.isSafeInteger(stats?.[key]) && stats[key] >= 0)
        && stats.completedStories + stats.remainingStories === stats.totalStories
        && stats.completedStoryPoints <= stats.plannedStoryPoints
        && (stats.sprintId == null || String(stats.sprintId) === String(sprintId));
}

async function readSprintSnapshot(sprint, projectId) {
    const [statistics, stories] = await Promise.all([
        sprintService.statistics(sprint.id),
        sprintService.listStories(sprint.id)
    ]);
    if (!validSprintStatistics(statistics, sprint.id) || !Array.isArray(stories)
        || stories.some(story => !story || typeof story.title !== 'string'
            || (story.projectId != null && String(story.projectId) !== String(projectId))
            || String(story.sprintId) !== String(sprint.id))) {
        throw new Error('Invalid sprint data. Refresh to retry.');
    }
    return { statistics, stories };
}

// Share one read for a refresh, never across project changes or subsequent writes.
function refreshSprintViews() {
    const sprint = selectedSprint();
    const snapshot = sprint && currentStoryProjectId ? readSprintSnapshot(sprint, currentStoryProjectId) : null;
    return Promise.all([renderSprintBoard(snapshot), refreshDashboard(snapshot)]);
}

function renderSnapshot(sprint, stats, stories) {
    const outcome = document.querySelector('#coach-outcome');
    const status = document.querySelector('#dashboard-status');
    outcome.replaceChildren(makeElement('h4', sprint.name));
    if (sprint.goal) outcome.append(makeElement('p', sprint.goal));
    status.replaceChildren();
    if (!stats.totalStories) {
        outcome.append(makeElement('p', 'No stories assigned to this sprint.'));
        status.append(makeElement('li', 'No stories assigned.'));
        return;
    }
    outcome.append(
        makeElement('p', `${stats.completedStories} of ${stats.totalStories} stories complete`),
        makeElement('p', `${stats.completedStoryPoints} of ${stats.plannedStoryPoints} planned points complete`),
        makeElement('p', `${stats.remainingStories} stories remaining`)
    );
    for (const story of stories.slice(0, 5)) {
        status.append(makeElement('li', `${story.title} · ${formatStoryStatus(story.status)}`));
    }
}

function resetDashboard(message, placeholder = '…') {
    document.querySelector('#coach-outcome').textContent = message;
    document.querySelector('#dashboard-status').replaceChildren(makeElement('li', message));
    document.querySelector('#dashboard-sprint-subtitle').textContent = message;
    document.querySelector('#dashboard-progress-value').textContent = placeholder;
    document.querySelector('#dashboard-progress-description').textContent = message;
    document.querySelector('#dashboard-points-value').textContent = placeholder;
    document.querySelector('#dashboard-points-description').textContent = '';
    document.querySelector('#dashboard-open-value').textContent = placeholder;
    document.querySelector('#dashboard-open-description').textContent = 'No sprint stories loaded';
    document.querySelector('#dashboard-current-sprint').textContent = message;
    document.querySelector('#dashboard-sprint-total').textContent = placeholder;
    document.querySelector('#dashboard-target').textContent = '';
    const progress = document.querySelector('#dashboard-sprint-progress');
    progress.value = 0;
    progress.max = 1;
    progress.setAttribute('aria-label', 'No sprint progress data');
    document.querySelector('#dashboard-progress-legend').textContent = '';
    document.querySelector('#dashboard-attention-list').replaceChildren(makeElement('li', message));
    const velocityValue = document.querySelector('#velocity-label').nextElementSibling;
    velocityValue.textContent = placeholder;
    velocityValue.nextElementSibling.textContent = 'Completed points across this project’s sprints';
    updateSidebarSprint();
}

function updateSidebarSprint(sprint, statistics) {
    document.querySelector('#sidebar-sprint-title').textContent = sprint ? sprint.name : 'SELECT A SPRINT';
    const dates = document.querySelector('#sidebar-sprint-dates');
    const progress = document.querySelector('#sidebar-sprint-progress');
    const caption = document.querySelector('#sidebar-sprint-caption');
    if (dates) dates.textContent = sprint ? `${sprint.startDate} – ${sprint.endDate}` : 'No sprint selected';
    if (progress) {
        progress.value = statistics?.completedStoryPoints || 0;
        progress.max = Math.max(statistics?.plannedStoryPoints || 0, 1);
        progress.setAttribute('aria-label', statistics
            ? `${statistics.completedStoryPoints} of ${statistics.plannedStoryPoints} points complete`
            : 'No sprint progress data');
    }
    if (caption) caption.textContent = statistics
        ? `${statistics.completedStories} of ${statistics.totalStories} stories complete`
        : 'Choose a sprint in planning, the board or dashboard';
}

async function refreshDashboard(snapshot) {
    const version = ++dashboardLoadVersion;
    const context = projectContext();
    const sprint = selectedSprint();
    const isCurrent = () => version === dashboardLoadVersion && isCurrentProject(context)
        && String(selectedSprintId) === String(sprint?.id);
    if (!context.id || !sprint) {
        if (sprintListError) return resetDashboard(sprintListError, 'Unavailable');
        resetDashboard(!context.id ? 'Select a project to view sprint progress'
            : sprintsLoading ? 'Loading sprints…'
                : projectSprints.length ? 'Choose a sprint to view its progress' : 'Create a sprint in Sprint Planning', sprintsLoading ? '…' : '–');
        return;
    }
    resetDashboard(`Loading ${sprint.name}…`);
    try {
        const { statistics, stories } = await (snapshot || readSprintSnapshot(sprint, context.id));
        if (!isCurrent()) return;
        renderSnapshot(sprint, statistics, stories);
        const percent = statistics.plannedStoryPoints > 0
            ? Math.round(statistics.completedStoryPoints / statistics.plannedStoryPoints * 100)
            : 0;
        const remainingPoints = statistics.plannedStoryPoints - statistics.completedStoryPoints;
        const openStories = stories.filter((story) => !['DONE', 'COMPLETED'].includes((story.status || '').toUpperCase()));
        const inProgressOrReview = openStories.filter((story) =>
            ['IN_PROGRESS', 'REVIEW', 'REVIEW / TEST'].includes((story.status || '').toUpperCase()));

        document.querySelector('#dashboard-sprint-subtitle').textContent =
            `${sprint.name} · ${sprint.startDate} – ${sprint.endDate}`;
        document.querySelector('#dashboard-progress-value').textContent = `${percent}%`;
        document.querySelector('#dashboard-progress-description').textContent =
            `${statistics.completedStories} of ${statistics.totalStories} stories complete`;
        document.querySelector('#dashboard-points-value').textContent =
            `${statistics.completedStoryPoints} / ${statistics.plannedStoryPoints}`;
        document.querySelector('#dashboard-points-description').textContent =
            `${remainingPoints} points remaining`;
        document.querySelector('#dashboard-open-value').textContent = String(openStories.length);
        document.querySelector('#dashboard-open-description').textContent =
            `${inProgressOrReview.length} stories in progress or review`;
        document.querySelector('#dashboard-current-sprint').textContent =
            `${sprint.name} · ${sprint.startDate} – ${sprint.endDate}`;
        document.querySelector('#dashboard-sprint-total').textContent =
            String(statistics.completedStoryPoints);
        document.querySelector('#dashboard-target').textContent =
            `Target: ${statistics.plannedStoryPoints} points`;
        const progress = document.querySelector('#dashboard-sprint-progress');
        progress.value = statistics.completedStoryPoints;
        progress.max = Math.max(statistics.plannedStoryPoints, 1);
        progress.setAttribute('aria-label',
            `Sprint progress: ${statistics.completedStoryPoints} of ${statistics.plannedStoryPoints} story points complete`);
        document.querySelector('#dashboard-progress-legend').textContent =
            `■ Completed: ${statistics.completedStoryPoints}  □ Remaining: ${remainingPoints}`;

        const attentionList = document.querySelector('#dashboard-attention-list');
        attentionList.replaceChildren();
        openStories
            .sort((left, right) => (right.storyPoints || 0) - (left.storyPoints || 0))
            .slice(0, 5)
            .forEach((story) => {
                const item = makeElement('li');
                item.append(
                    makeElement('span', `US-${String(story.id).padStart(3, '0')}`),
                    makeElement('span', story.title),
                    makeElement('span', story.storyPoints == null ? 'Unestimated' : `${story.storyPoints} pts`, 'story-points'),
                    makeElement('span', formatStoryStatus(story.status), 'status-badge')
                );
                attentionList.append(item);
            });
        if (!attentionList.children.length) {
            attentionList.append(makeElement('li', stories.length ? 'No open stories.' : 'No stories assigned.'));
        }
        updateSidebarSprint(sprint, statistics);
        const sprintSnapshot = projectSprints.slice();
        const completedSprintStats = await Promise.allSettled(
            sprintSnapshot.map((item) => item.id === sprint.id ? statistics : sprintService.statistics(item.id))
        );
        if (!isCurrent()) return;

        const velocityCard = document.querySelector('#velocity-label').nextElementSibling;
        const velocityDescription = velocityCard.nextElementSibling;
        if (completedSprintStats.some((result, index) =>
            result.status !== 'fulfilled' || !validSprintStatistics(result.value, sprintSnapshot[index].id))) {
            velocityCard.textContent = 'Unavailable';
            return;
        }
        const velocity = completedSprintStats.reduce((sum, item) => sum + item.value.completedStoryPoints, 0);
        velocityCard.textContent = `${velocity} pts`;
        velocityDescription.textContent = `Completed points across ${sprintSnapshot.length} project sprints`;
    } catch (error) {
        if (!isCurrent()) return;
        resetDashboard(`Could not load sprint data: ${error.message}`, 'Unavailable');
    }
}

function formatStoryStatus(status) {
    const normalized = (status || 'BACKLOG').toUpperCase();
    if (normalized === 'BACKLOG') return 'To Do';
    if (normalized === 'IN_PROGRESS') return 'In Progress';
    if (normalized === 'REVIEW') return 'Review / Test';
    if (normalized === 'DONE' || normalized === 'COMPLETED') return 'Done';
    return status;
}
function previewMessage(message) {
    document.querySelector('#demo-feedback').textContent = message;
}

function makeElement(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}

let teamState = null;
const pendingAssigneeChanges = new Set();

function currentTeam() {
    return teamState && isCurrentProject(teamState.context)
        ? teamState : null;
}

async function loadProjectMembers() {
    const context = projectContext();

    const state = {
        context,
        members: [],
        loading: Boolean(context.id),
        loaded: false,
        busy: false,
        error: ''
    };

    teamState = state;
    renderProjectTeam();
    renderBacklog();

    if (!context.id) return;

    try {
        state.members = await projectMemberService.list(context.id);
        state.loaded = true;
    } catch (error) {
        state.error = error.message;
    } finally {
        state.loading = false;

        if (currentTeam() === state) {
            renderProjectTeam();
            renderBacklog();
        }
    }
}

async function changeProjectTeam(operation) {
    const state = currentTeam();

    if (!state || state.busy) return;

    const context = state.context;
    state.busy = true;
    state.error = '';

    renderProjectTeam();
    renderBacklog();

    try {
        await operation();

        if (!isCurrentProject(context)) return;

        await loadProjectStories();

        if (!isCurrentProject(context)) return;

        await loadProjectMembers();

        if (isCurrentProject(context)) {
            await renderSprintBoard();
        }
    } catch (error) {
        state.error = error.message;
    } finally {
        state.busy = false;

        if (currentTeam() === state) {
            renderProjectTeam();
            renderBacklog();
        }
    }
}

function renderProjectTeam() {
    const table = document.querySelector('#backlog-rows')
        ?.closest?.('table');

    if (!table) return;

    let panel = document.querySelector('#project-team-panel');

    if (!panel) {
        panel = makeElement('section');
        panel.id = 'project-team-panel';
        panel.style.marginBottom = '1.5rem';
        table.before(panel);
    }

    panel.replaceChildren(makeElement('h3', 'Project Team'));

    const context = projectContext();
    const state = currentTeam();

    if (!context.id) {
        panel.append(makeElement('p', 'Select a project first.'));
        return;
    }

    if (!state || state.loading) {
        panel.append(makeElement('p', 'Loading team members…'));
        return;
    }

    if (state.error) {
        panel.append(makeElement('p', state.error));

        const retryButton = makeElement(
            'button', 'Reload team', 'request-button'
        );

        retryButton.addEventListener('click', loadProjectMembers);
        panel.append(retryButton);
    }

    const form = makeElement('form');
    const input = makeElement('input');
    input.placeholder = 'Team member name';
    input.setAttribute('aria-label', 'Team member name');
    input.required = true;
    input.maxLength = 150;
    input.disabled = state.busy;

    const addButton = makeElement(
        'button', 'Add Member', 'request-button'
    );

    addButton.type = 'submit';
    addButton.disabled = state.busy;

    form.append(input, addButton);

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const name = input.value.trim();
        if (!name) return;

        await changeProjectTeam(() =>
            projectMemberService.add(context.id, name)
        );
    });

    panel.append(form);

    const list = makeElement('ul');

    state.members.forEach((member) => {
        const item = makeElement('li');
        const removeButton = makeElement(
            'button', 'Remove', 'request-button'
        );

        removeButton.type = 'button';
        removeButton.disabled = state.busy;

        removeButton.addEventListener('click', async () => {
            if (!window.confirm(
                `Remove ${member.name} from this project?`
            )) return;

            await changeProjectTeam(() =>
                projectMemberService.remove(context.id, member.id)
            );
        });

        item.append(
            makeElement('span', `${member.name} `),
            removeButton
        );

        list.append(item);
    });

    if (!state.members.length) {
        list.append(makeElement('li', 'No team members yet.'));
    }

    panel.append(list);
}

function makeAssigneeControl(story) {
    const context = projectContext();
    const state = currentTeam();

    const label = makeElement('label');
    const select = makeElement('select');

    label.append(makeElement('span', 'Assignee: '));

    select.setAttribute('aria-label', `Assignee for ${story.title}`);

    const unassigned = makeElement('option', 'Unassigned');
    unassigned.value = '';
    select.append(unassigned);

    const members = state?.members || [];

    members.forEach((member) => {
        const option = makeElement('option', member.name);
        option.value = String(member.id);
        select.append(option);
    });

    if (story.assigneeId != null &&
        !members.some((member) =>
            String(member.id) === String(story.assigneeId))) {

        const option = makeElement(
            'option', story.assigneeName || 'Assigned member'
        );

        option.value = String(story.assigneeId);
        select.append(option);
    }

    select.value = String(story.assigneeId ?? '');

    const key = `${context.version}:${story.id}`;

    select.disabled = !state?.loaded ||
        state.busy || pendingAssigneeChanges.has(key);

    select.addEventListener('change', async () => {
        if (!isCurrentProject(context)) return;

        const memberId = select.value;

        pendingAssigneeChanges.add(key);
        select.disabled = true;

        try {
            if (memberId) {
                await storyAssignmentService.assign(story.id, memberId);
            } else {
                await storyAssignmentService.unassign(story.id);
            }

            if (isCurrentProject(context)) {
                await loadProjectStories();

                if (isCurrentProject(context)) {
                    await renderSprintBoard();
                }
            }
        } catch (error) {
            if (isCurrentProject(context)) {
                document.querySelector('#backlog-error')
                    .textContent = error.message;
            }
        } finally {
            pendingAssigneeChanges.delete(key);

            if (isCurrentProject(context)) {
                renderBacklog();
            }
        }
    });

    label.append(select);
    return label;
}

function renderBacklog() {
    const query = document.querySelector('#backlog-search').value.trim().toLowerCase();
    const priority = document.querySelector('#backlog-priority').value.toUpperCase();
    const status = document.querySelector('#backlog-status').value.toUpperCase();
    const filtered = backlogStories.filter((story) =>
        `US-${String(story.id).padStart(3, '0')} ${story.title}`.toLowerCase().includes(query) &&
        (!priority || story.priority === priority) && (!status || story.status === status)
    );
    const rows = document.querySelector('#backlog-rows');
    rows.replaceChildren();
    filtered.forEach((story) => {
        const row = makeElement('tr');
        const priorityLabel = story.priority ? story.priority[0] + story.priority.slice(1).toLowerCase() : '—';
        [`US-${String(story.id).padStart(3, '0')}`, story.title, priorityLabel, story.storyPoints ?? '—'].forEach((value) => row.append(makeElement('td', value)));
        const statusCell = makeElement('td');
        statusCell.append(makeElement('span', formatStoryStatus(story.status), 'status-badge'));
        const actionsCell = makeElement('td');
        const editButton = makeElement('button', 'Edit', 'request-button');
        editButton.type = 'button';
        editButton.setAttribute('aria-label', `Edit ${story.title}`);
        editButton.addEventListener('click', () => openStoryEditor(story));
        actionsCell.append(editButton, makeAssigneeControl(story));
        row.append(statusCell, actionsCell);
        rows.append(row);
    });
    document.querySelector('#backlog-count').textContent = storiesLoading ? 'Loading stories…' :
        storiesLoaded ? `${filtered.length} stories · ${filtered.reduce((sum, story) => sum + (story.storyPoints || 0), 0)} total points` : 'Stories not loaded';
    const empty = document.querySelector('#backlog-empty');
    empty.hidden = storiesLoading || (storiesLoaded && filtered.length > 0) || (currentStoryProjectId && !storiesLoaded);
    empty.textContent = !currentStoryProjectId ? 'Select a project using View all projects to load its stories.' :
        backlogStories.length ? 'No stories match your filters. Try another search or choose All.' : 'No user stories yet. Choose Create User Story to add the first one.';
    document.querySelector('#create-story').disabled = !currentStoryProjectId || storiesLoading || storySaving;
    document.querySelector('#reload-stories').disabled = !currentStoryProjectId || storiesLoading || storySaving;
    rows.setAttribute('aria-busy', String(storiesLoading));

}

async function loadProjectStories() {
    const version = ++storyLoadVersion;
    const context = projectContext();
    storiesLoading = Boolean(context.id);
    document.querySelector('#backlog-error').textContent = '';
    renderBacklog();
    renderPlanningStory();
    if (!context.id) return;
    try {
        const stories = await userStoryService.list(context.id);
        if (version !== storyLoadVersion || !isCurrentProject(context)) return;
        if (!Array.isArray(stories) || stories.some(item => !item ||
            (item.projectId != null && String(item.projectId) !== String(context.id)))) {
            throw new Error('Invalid project stories.');
        }
        backlogStories = stories;
        storiesLoaded = true;
    } catch (error) {
        if (version !== storyLoadVersion || !isCurrentProject(context)) return;
        document.querySelector('#backlog-error').textContent = `We couldn't load this project's stories. ${error.message} Choose Reload stories to retry.`;
    } finally {
        if (version === storyLoadVersion && isCurrentProject(context)) {
            storiesLoading = false;
            renderBacklog();
            renderPlanningStory();
        }
    }
}
window.addEventListener('project-selected', (event) => {
    projectContextVersion += 1;
    currentStoryProjectId = event.detail.projectId || null;
    currentStoryProjectName = event.detail.projectName || '';
    backlogStories = [];
    storiesLoaded = false;
    projectSprints = [];
    selectedSprintId = null;
    sprintListError = '';
    for (const id of ['backlog-search', 'backlog-priority', 'backlog-status', 'board-priority']) {
        document.querySelector('#' + id).value = '';
    }
    planningStoryId = null;
    lastSavedPoints = null;
    planningStoryFingerprint = '';
    planningMutation = null;
    sprintCreation = null;
    invalidatePlanningEstimate();
    selectVote('?');
    document.querySelector('#planning-story-error').textContent = '';
    document.querySelector('#sprint-create-error').textContent = '';
    document.querySelector('#sprint-form').reset();
    renderSprintSelectors();
    renderSprintBoard();
    refreshDashboard();
    loadProjectStories();
    loadProjectSprints();
    loadProjectMembers();
});
window.addEventListener('user-story-saved', async (event) => {
    const { story, projectId, projectName } = event.detail;
    previewMessage(`US-${String(story.id).padStart(3, '0')} was saved to ${projectName || `project ${projectId}`}.`);
    if (String(projectId) !== String(currentStoryProjectId)) return;
    const context = projectContext();
    await loadProjectStories();
    if (isCurrentProject(context)) await refreshSprintViews();
});
document.querySelector('#reload-stories').addEventListener('click', loadProjectStories);

['#backlog-search', '#backlog-priority', '#backlog-status'].forEach((selector) => {
    document.querySelector(selector).addEventListener('input', renderBacklog);
});
loadProjectMembers();

const storyDialog = document.querySelector('#story-dialog');
const storyForm = document.querySelector('#story-form');
const storyTitle = document.querySelector('#new-story-title');
const storyDescription = document.querySelector('#new-story-description');
const criterionInput = document.querySelector('#new-story-criterion');
const criterionList = document.querySelector('#manual-story-criteria');
const criteriaError = document.querySelector('#story-criteria-error');
let manualCriteria = [];
let editingStoryId = null;
let storyDialogContext = null;

document.querySelector('#create-story').addEventListener('click', () => {
    storyDialogContext = projectContext();
    editingStoryId = null;
    storyForm.reset();
    manualCriteria = [];
    renderManualCriteria();
    document.querySelector('#story-dialog-title').textContent = 'Create User Story';
    document.querySelector('#story-dialog-help').textContent = 'Create a user story in the selected project. It will be saved when the backend confirms success.';
    document.querySelector('#save-story').textContent = 'Create Story';
    document.querySelector('#story-status-field').hidden = true;
    document.querySelector('#story-save-error').textContent = '';
    storyDialog.showModal();
    storyTitle.focus();
});
document.querySelector('#cancel-story').addEventListener('click', () => {
    if (!storySaving) {
        storyDialog.close();
        editingStoryId = null;
    }
});
storyDialog.addEventListener('cancel', (event) => { if (storySaving) event.preventDefault(); });

// The backend sends the statuses a story may move to next (forward one column, back any number).
// Options outside that list are disabled so the user cannot pick a transition the server rejects.
function restrictStatusOptions(select, story) {
    const allowed = Array.isArray(story.allowedStatuses) && story.allowedStatuses.length
        ? story.allowedStatuses
        : null;
    select.querySelectorAll('option').forEach((option) => {
        option.disabled = allowed !== null && !allowed.includes(option.value) && option.value !== select.value;
    });
}

function openStoryEditor(story) {
    storyDialogContext = projectContext();
    editingStoryId = story.id;
    storyForm.reset();
    storyTitle.value = story.title;
    storyDescription.value = story.description || '';
    document.querySelector('#new-story-priority').value = story.priority || 'MEDIUM';
    document.querySelector('#new-story-points').value = story.storyPoints ?? '';
    document.querySelector('#new-story-status').value = story.status || 'BACKLOG';
    restrictStatusOptions(document.querySelector('#new-story-status'), story);
    manualCriteria = (story.acceptanceCriteria || '').split(/\r?\n/).filter(Boolean);
    renderManualCriteria();
    document.querySelector('#story-dialog-title').textContent = 'Edit User Story';
    document.querySelector('#story-dialog-help').textContent = 'Update the story fields and save the changes to the selected project.';
    document.querySelector('#save-story').textContent = 'Save Changes';
    document.querySelector('#story-status-field').hidden = false;
    document.querySelector('#story-save-error').textContent = '';
    storyDialog.showModal();
    storyTitle.focus();
}

function renderManualCriteria() {
    criterionList.replaceChildren();
    manualCriteria.forEach((criterion, index) => {
        const item = makeElement('li');
        const remove = makeElement('button', 'Remove', 'request-button');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Remove acceptance criterion ${index + 1}`);
        remove.addEventListener('click', () => {
            manualCriteria.splice(index, 1);
            renderManualCriteria();
            const nextButton = criterionList.querySelectorAll('button')[index] || criterionList.querySelector('button');
            (nextButton || criterionInput).focus();
        });
        item.append(makeElement('span', criterion), remove);
        criterionList.append(item);
    });
    document.querySelector('#story-criteria-count').textContent = `${manualCriteria.length} ${manualCriteria.length === 1 ? 'criterion' : 'criteria'} added`;
}

function addManualCriterion() {
    const criterion = criterionInput.value.trim();
    if (!criterion) {
        criteriaError.textContent = 'Enter a criterion before choosing Add criterion.';
        criterionInput.setAttribute('aria-invalid', 'true');
        criterionInput.focus();
        return;
    }
    manualCriteria.push(criterion);
    criterionInput.value = '';
    criteriaError.textContent = '';
    criterionInput.removeAttribute('aria-invalid');
    renderManualCriteria();
    criterionInput.focus();
}
document.querySelector('#add-story-criterion').addEventListener('click', addManualCriterion);
criterionInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault();
        addManualCriterion();
    }
});

storyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (storySaving) return;
    const title = storyTitle.value.trim();
    const description = storyDescription.value.trim();
    const pointsInput = document.querySelector('#new-story-points');
    const isEditing = editingStoryId !== null;
    const validPoints = pointsInput.checkValidity();
    document.querySelector('#story-title-error').textContent = title ? '' : 'Please enter a title.';
    document.querySelector('#story-description-error').textContent = description ? '' : 'Please enter a description.';
    criteriaError.textContent = manualCriteria.length || isEditing ? '' : 'Add at least one acceptance criterion using Add criterion.';
    document.querySelector('#story-points-error').textContent = validPoints ? '' : 'Enter a whole number from 0 to 100, or leave story points empty.';
    storyTitle.setAttribute('aria-invalid', String(!title));
    storyDescription.setAttribute('aria-invalid', String(!description));
    criterionInput.setAttribute('aria-invalid', String(!manualCriteria.length && !isEditing));
    pointsInput.setAttribute('aria-invalid', String(!validPoints));
    const saveError = document.querySelector('#story-save-error');
    saveError.textContent = '';
    if (!title || !description || (!manualCriteria.length && !isEditing) || !validPoints) {
        const invalidInput = !title ? storyTitle : !description ? storyDescription :
            (!manualCriteria.length && !isEditing) ? criterionInput : pointsInput;
        invalidInput.focus();
        return;
    }

    if (!currentStoryProjectId) {
        saveError.textContent = 'Select a project before creating a user story.';
        return;
    }
    const context = storyDialogContext || projectContext();
    if (!isCurrentProject(context)) {
        saveError.textContent = `This form belongs to ${projectLabel(context)}. Select that project again or open a new form.`;
        return;
    }
    const projectId = context.id;
    const savedStoryId = editingStoryId;
    storySaving = true;
    storyForm.setAttribute('aria-busy', 'true');
    storyForm.querySelectorAll('input, textarea, select, button').forEach((control) => { control.disabled = true; });
    document.querySelector('#save-story').textContent = 'Saving…';
    renderBacklog();
    let saved = false;
    try {
        const storyPayload = {
            title,
            description,
            // The UI keeps separate criteria; the API stores them as text.
            acceptanceCriteria: manualCriteria.join('\n'),
            priority: document.querySelector('#new-story-priority').value.toUpperCase(),
            storyPoints: pointsInput.value === '' ? null : Number(pointsInput.value)
        };
        if (isEditing) storyPayload.status = document.querySelector('#new-story-status').value;
        let story;
        if (savedStoryId !== null) {
            story = await userStoryService.update(savedStoryId, storyPayload);
            if (isCurrentProject(context)) {
                backlogStories = backlogStories.map((item) => item.id === story.id ? story : item);
            }
        } else {
            story = await userStoryService.create(projectId, storyPayload);
            if (isCurrentProject(context)) {
                backlogStories.unshift(story);
                storiesLoaded = true;
            }
        }
        if (isCurrentProject(context)) {
            document.querySelector('#backlog-search').value = '';
            document.querySelector('#backlog-priority').value = '';
            document.querySelector('#backlog-status').value = '';
        }
        storyForm.reset();
        manualCriteria = [];
        renderManualCriteria();
        storyForm.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
        storyDialog.close();
        editingStoryId = null;
        previewMessage(`US-${String(story.id).padStart(3, '0')} was ${isEditing ? 'updated' : 'created'} and saved to ${projectLabel(context)}.`);
        if (isCurrentProject(context)) {
            renderPlanningStory();
            await refreshSprintViews();
        }
        saved = true;
    } catch (error) {
        saveError.textContent = `We couldn't confirm that your story was saved. Your entries are still here. ${error.message}`;
    } finally {
        storySaving = false;
        storyForm.setAttribute('aria-busy', 'false');
        storyForm.querySelectorAll('input, textarea, select, button').forEach((control) => { control.disabled = false; });
        document.querySelector('#save-story').textContent = editingStoryId === null ? 'Create Story' : 'Save Changes';
        renderBacklog();
        if (saved) document.querySelector('#create-story').focus({ preventScroll: true });
    }
});

let selectedVote = '?';
let planningStoryId = null;
let planningStoryFingerprint = '';
let lastSavedPoints = null;
let planningMutation = null;
let estimateVersion = 0;
let estimateController = null;
let estimateBusy = false;
let estimateSuggestion = null;
const pendingBoardMutations = new Map();
const fibonacciEstimates = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

function planningStory() {
    return backlogStories.find((story) => String(story.id) === String(planningStoryId) && !story.sprintId);
}

function renderPlanningControls() {
    const story = planningStory();
    const busy = Boolean(planningMutation) || storiesLoading;
    document.querySelector('#planning-story-select').disabled = !story || busy;
    document.querySelector('#use-estimate').disabled = !story || busy || selectedVote === '?';
    document.querySelector('#use-estimate').textContent = planningMutation?.kind === 'estimate' ? 'Saving…' : 'Save Estimate';
    const addButton = document.querySelector('#add-to-sprint');
    addButton.disabled = !story || !selectedSprint() || busy || sprintsLoading;
    addButton.textContent = planningMutation?.kind === 'assign' ? 'Adding…'
        : selectedSprint() ? `Add to ${selectedSprint().name}` : 'Add to selected sprint';
    document.querySelectorAll('.vote-button').forEach((button) => {
        button.disabled = !story || busy;
    });
    document.querySelector('#request-estimate').disabled = !story || busy || estimateBusy;
    document.querySelector('#apply-ai-estimate').disabled = !story || busy || estimateBusy
        || !estimateSuggestion;
}

function selectVote(value) {
    selectedVote = String(value);
    document.querySelectorAll('.vote-button').forEach((button) =>
        button.setAttribute('aria-pressed', String(button.textContent === selectedVote)));
    document.querySelector('#selected-estimate').textContent = selectedVote === '?'
        ? 'Choose an estimate, or leave the story unestimated.'
        : `Selected: ${selectedVote} points · choose Save Estimate to persist`;
    renderPlanningControls();
}

[...fibonacciEstimates.map(String), '?'].forEach((value) => {
    const button = makeElement('button', value, 'request-button vote-button');
    button.type = 'button';
    button.setAttribute('aria-label', value === '?' ? 'Unsure of estimate' : `Estimate ${value} points`);
    button.addEventListener('click', () => selectVote(value));
    document.querySelector('#vote-options').append(button);
});

function renderPlanningEstimate() {
    document.querySelector('#ai-estimate-value').textContent = estimateSuggestion
        ? String(estimateSuggestion.suggestedStoryPoints) : '—';
    document.querySelector('#ai-estimate-reason').textContent = estimateSuggestion
        ? estimateSuggestion.estimationReason : 'No estimate requested for this story.';
    document.querySelector('#ai-estimate-status').textContent = estimateBusy ? 'Asking AI for an estimate…'
        : estimateSuggestion ? 'Review the suggestion. Your team chooses the final estimate.' : '';
    document.querySelector('#request-estimate').textContent = estimateBusy ? 'Estimating…' : 'Suggest estimate with AI';
    renderPlanningControls();
}

function invalidatePlanningEstimate() {
    estimateVersion += 1;
    estimateController?.abort();
    estimateController = null;
    estimateBusy = false;
    estimateSuggestion = null;
    document.querySelector('#ai-estimate-error').textContent = '';
    renderPlanningEstimate();
}

function renderPlanningStory() {
    const select = document.querySelector('#planning-story-select');
    const details = document.querySelector('#planning-story-details');
    const eligibleStories = backlogStories.filter((story) => !story.sprintId);
    const previousStoryId = planningStoryId;
    select.replaceChildren();

    if (!eligibleStories.length) {
        planningStoryId = null;
        lastSavedPoints = null;
        if (planningStoryFingerprint) invalidatePlanningEstimate();
        planningStoryFingerprint = '';
        select.disabled = true;
        const option = makeElement('option', storiesLoading ? 'Loading stories…' : 'No unassigned stories available');
        option.value = '';
        select.append(option);
        details.replaceChildren(makeElement('p', !currentStoryProjectId ? 'Select a project first.'
            : storiesLoading ? 'Loading the project backlog…'
                : storiesLoaded ? 'No unassigned stories are available for sprint planning.'
                    : 'Load this project’s backlog before planning a story.'));
        selectVote('?');
        return;
    }

    eligibleStories.forEach((story) => {
        const option = makeElement('option', `US-${String(story.id).padStart(3, '0')} — ${story.title}`);
        option.value = String(story.id);
        select.append(option);
    });
    planningStoryId = eligibleStories.some((story) => String(story.id) === String(planningStoryId))
        ? planningStoryId : eligibleStories[0].id;
    select.value = String(planningStoryId);
    const story = planningStory();
    const fingerprint = JSON.stringify([story.id, story.title, story.description, story.acceptanceCriteria]);
    if (fingerprint !== planningStoryFingerprint) {
        invalidatePlanningEstimate();
        planningStoryFingerprint = fingerprint;
    }
    const savedPoints = story.storyPoints ?? null;
    if (String(previousStoryId) !== String(planningStoryId) || lastSavedPoints !== savedPoints) {
        lastSavedPoints = savedPoints;
        selectVote(savedPoints ?? '?');
    }
    const left = makeElement('div');
    left.append(
        makeElement('p', `US-${String(story.id).padStart(3, '0')}`),
        makeElement('h4', story.title),
        makeElement('p', story.description || 'No description'),
        makeElement('p', story.storyPoints == null ? 'Saved estimate: not estimated'
            : `Saved estimate: ${story.storyPoints} points`, 'field-help')
    );
    const right = makeElement('div');
    right.append(makeElement('h4', 'Acceptance criteria'));
    const criteria = (story.acceptanceCriteria || '').split(/\r?\n/).filter(Boolean);
    const list = makeElement('ul', undefined, 'criteria-list compact');
    criteria.forEach((criterion) => list.append(makeElement('li', criterion)));
    right.append(criteria.length ? list : makeElement('p', 'No acceptance criteria saved.'));
    details.replaceChildren(left, right);
    renderPlanningControls();
}

const sprintRefreshButtons = ['coach-refresh', 'dashboard-refresh', 'board-refresh'];

function renderSprintSelectors() {
    for (const id of sprintRefreshButtons) {
        document.querySelector('#' + id).disabled = !currentStoryProjectId || sprintsLoading;
    }
    const sprint = selectedSprint();
    sprintSelectors.forEach((selector) => {
        const select = document.querySelector(selector);
        select.replaceChildren();
        const placeholder = makeElement('option', !currentStoryProjectId ? 'Select a project first'
            : sprintsLoading ? 'Loading sprints…'
                : sprintListError ? 'Sprints unavailable' : projectSprints.length ? 'Choose a sprint' : 'No sprint available');
        placeholder.value = '';
        select.append(placeholder);
        projectSprints.forEach((item) => {
            const option = makeElement('option', item.name);
            option.value = String(item.id);
            select.append(option);
        });
        select.value = sprint ? String(sprint.id) : '';
        select.disabled = !currentStoryProjectId || sprintsLoading || !projectSprints.length;
    });
    document.querySelector('#planning-sprint-summary').textContent = sprint
        ? `${sprint.startDate} – ${sprint.endDate} · Goal: ${sprint.goal || 'No goal provided'}`
        : 'Choose the sprint that should receive the story, or create a sprint below.';
    document.querySelector('#sprint-form').querySelectorAll('input, textarea, button').forEach((control) => {
        control.disabled = !currentStoryProjectId || Boolean(sprintCreation);
    });
    document.querySelector('#create-sprint').textContent = sprintCreation ? 'Creating…' : 'Create sprint';
    renderPlanningControls();
}

async function loadProjectSprints() {
    const version = ++sprintLoadVersion;
    const context = projectContext();
    sprintListError = '';
    sprintsLoading = Boolean(context.id);
    renderSprintSelectors();
    if (!context.id) return;
    ++dashboardLoadVersion;
    ++boardLoadVersion;
    document.querySelector('#board-columns').replaceChildren();
    document.querySelector('#board-columns').setAttribute('aria-busy', 'true');
    document.querySelector('#board-count').textContent = 'Loading sprints…';
    document.querySelector('#board-title-subtitle').textContent = 'Loading sprints…';
    resetDashboard('Loading sprints…');
    try {
        const sprints = await sprintService.list(context.id);
        if (version !== sprintLoadVersion || !isCurrentProject(context)) return;
        if (!Array.isArray(sprints) || sprints.some(item => item?.id == null ||
            (item.projectId != null && String(item.projectId) !== String(context.id)))) {
            throw new Error('Invalid project sprints.');
        }
        projectSprints = sprints;
        if (!selectedSprint()) selectedSprintId = null;
        document.querySelector('#planning-story-error').textContent = '';
    } catch (error) {
        if (version !== sprintLoadVersion || !isCurrentProject(context)) return;
        projectSprints = [];
        sprintListError = `Could not load sprints. ${error.message}`;
        document.querySelector('#planning-story-error').textContent = sprintListError;
    } finally {
        if (version === sprintLoadVersion && isCurrentProject(context)) {
            sprintsLoading = false;
            renderSprintSelectors();
        }
    }
    if (version === sprintLoadVersion && isCurrentProject(context)) {
        await refreshSprintViews();
    }
}

async function chooseSprint(value) {
    selectedSprintId = projectSprints.some((sprint) => String(sprint.id) === String(value)) ? String(value) : null;
    renderSprintSelectors();
    await refreshSprintViews();
}

const sprintSelectors = ['#planning-sprint-select', '#board-sprint-select', '#dashboard-sprint-select', '#coach-sprint-select'];
sprintSelectors.forEach((selector) => {
    document.querySelector(selector).addEventListener('change', (event) => chooseSprint(event.target.value));
});

document.querySelector('#planning-story-select').addEventListener('change', (event) => {
    const previousId = planningStoryId;
    planningStoryId = event.target.value || null;
    document.querySelector('#planning-story-error').textContent = '';
    if (String(previousId) !== String(planningStoryId)) {
        invalidatePlanningEstimate();
        const story = planningStory();
        selectVote(story?.storyPoints == null ? '?' : story.storyPoints);
    }
    renderPlanningStory();
});

async function requestPlanningEstimate() {
    const story = planningStory();
    if (!story || storiesLoading || planningMutation || estimateBusy) return;
    const context = projectContext();
    const storyId = story.id;
    const version = ++estimateVersion;
    const controller = new AbortController();
    estimateController?.abort();
    estimateController = controller;
    estimateBusy = true;
    estimateSuggestion = null;
    document.querySelector('#ai-estimate-error').textContent = '';
    renderPlanningEstimate();
    const isCurrent = () => version === estimateVersion && isCurrentProject(context)
        && String(storyId) === String(planningStoryId);
    try {
        const suggestion = await aiStoryService.estimate({ ...story }, { signal: controller.signal });
        if (!isCurrent()) return;
        if (!fibonacciEstimates.includes(suggestion?.suggestedStoryPoints)
            || typeof suggestion.estimationReason !== 'string' || !suggestion.estimationReason.trim()) {
            throw new Error('The AI returned an invalid estimate. Please try again.');
        }
        estimateSuggestion = suggestion;
    } catch (error) {
        if (isCurrent() && error.name !== 'AbortError') {
            document.querySelector('#ai-estimate-error').textContent = `Could not estimate this story. ${error.message}`;
        }
    } finally {
        if (isCurrent()) {
            estimateBusy = false;
            estimateController = null;
            renderPlanningEstimate();
        }
    }
}

document.querySelector('#request-estimate').addEventListener('click', requestPlanningEstimate);
document.querySelector('#apply-ai-estimate').addEventListener('click', () => {
    if (!estimateSuggestion || !planningStory() || planningMutation) return;
    selectVote(estimateSuggestion.suggestedStoryPoints);
    document.querySelector('#ai-estimate-status').textContent = 'Suggestion selected locally. Choose Save Estimate to persist your decision.';
});

function updateCachedStory(story, context) {
    if (!isCurrentProject(context)) return;
    backlogStories = backlogStories.map((item) => String(item.id) === String(story.id) ? { ...item, ...story } : item);
    renderBacklog();
    renderPlanningStory();
}

function planningFailure(context, message) {
    if (isCurrentProject(context)) document.querySelector('#planning-story-error').textContent = message;
    else previewMessage(`${projectLabel(context)}: ${message}`);
}

async function savePlanningEstimate() {
    const story = planningStory();
    if (!story || planningMutation || storiesLoading) return;
    if (selectedVote === '?') return previewMessage('Choose a numeric estimate before saving story points.');
    const context = projectContext();
    const points = Number(selectedVote);
    const operation = { context, storyId: story.id, kind: 'estimate' };
    planningMutation = operation;
    document.querySelector('#planning-story-error').textContent = '';
    renderPlanningControls();
    try {
        const updated = await userStoryService.updateStoryPoints(story.id, points);
        updateCachedStory(updated, context);
        previewMessage(`US-${String(story.id).padStart(3, '0')} estimate saved as ${updated.storyPoints} points in ${projectLabel(context)}.`);
        if (isCurrentProject(context)) {
            await loadProjectStories();
            if (isCurrentProject(context)) await refreshSprintViews();
        }
    } catch (error) {
        planningFailure(context, `Could not save the estimate. Your selection has been kept. ${error.message}`);
    } finally {
        if (planningMutation === operation) {
            planningMutation = null;
            renderPlanningStory();
        }
    }
}

document.querySelector('#use-estimate').addEventListener('click', savePlanningEstimate);

async function addPlanningStoryToSprint() {
    const story = planningStory();
    const sprint = selectedSprint();
    if (!story || !sprint || planningMutation || storiesLoading || sprintsLoading) return;
    if (selectedVote !== '?' && Number(selectedVote) !== story.storyPoints) {
        document.querySelector('#planning-story-error').textContent = 'Save your selected estimate before adding this story to the sprint.';
        return;
    }
    const context = projectContext();
    const operation = { context, storyId: story.id, kind: 'assign' };
    planningMutation = operation;
    document.querySelector('#planning-story-error').textContent = '';
    renderPlanningControls();
    try {
        const updated = await sprintService.assign(sprint.id, story.id);
        updateCachedStory(updated, context);
        previewMessage(`US-${String(story.id).padStart(3, '0')} was assigned to ${sprint.name} in ${projectLabel(context)}.`);
        if (isCurrentProject(context)) {
            await loadProjectStories();
            if (isCurrentProject(context)) await refreshSprintViews();
        }
    } catch (error) {
        planningFailure(context, `Could not add the story to ${sprint.name}. ${error.message}`);
    } finally {
        if (planningMutation === operation) {
            planningMutation = null;
            renderPlanningStory();
        }
    }
}

document.querySelector('#add-to-sprint').addEventListener('click', addPlanningStoryToSprint);

document.querySelector('#sprint-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sprintCreation || !currentStoryProjectId) return;
    const form = event.target;
    const error = document.querySelector('#sprint-create-error');
    error.textContent = '';
    const name = document.querySelector('#sprint-name').value.trim();
    const goal = document.querySelector('#sprint-goal').value.trim();
    const startDate = document.querySelector('#sprint-start-date').value;
    const endDate = document.querySelector('#sprint-end-date').value;
    if (!name || !startDate || !endDate || !form.checkValidity()) {
        error.textContent = 'Enter a sprint name and valid start and end dates.';
        form.reportValidity();
        return;
    }
    if (endDate < startDate) {
        error.textContent = 'The end date must be on or after the start date.';
        document.querySelector('#sprint-end-date').focus();
        return;
    }
    const context = projectContext();
    const operation = { context };
    sprintCreation = operation;
    renderSprintSelectors();
    try {
        const sprint = await sprintService.create(context.id, { name, goal, startDate, endDate });
        previewMessage(`${sprint.name} was created in ${projectLabel(context)}.`);
        if (isCurrentProject(context)) {
            form.reset();
            projectSprints = [...projectSprints.filter((item) => String(item.id) !== String(sprint.id)), sprint];
            selectedSprintId = sprint.id;
            await loadProjectSprints();
        }
    } catch (failure) {
        if (isCurrentProject(context)) error.textContent = `Could not create the sprint. Your entries have been kept. ${failure.message}`;
        else previewMessage(`Could not create ${name} in ${projectLabel(context)}. ${failure.message}`);
    } finally {
        if (sprintCreation === operation) {
            sprintCreation = null;
            renderSprintSelectors();
        }
    }
});

async function refreshSprintBoard() {
    if (!currentStoryProjectId) return renderSprintBoard();
    return loadProjectSprints();
}

async function changeBoardStory(story, sprint, context, operation, status) {
    const mutationKey = `${context.version}:${story.id}`;
    if (pendingBoardMutations.has(mutationKey)) return;
    const currentBoard = () => isCurrentProject(context) && String(selectedSprintId) === String(sprint.id);
    const mutation = { operation };
    pendingBoardMutations.set(mutationKey, mutation);
    try {
        const updated = operation === 'remove'
            ? await sprintService.remove(sprint.id, story.id)
            : await userStoryService.updateStatus(story.id, status);
        updateCachedStory(updated || { ...story, sprintId: null }, context);
        if (isCurrentProject(context)) {
            await loadProjectStories();
            if (isCurrentProject(context)) {
                if (currentBoard()) await refreshSprintViews();
                else await refreshDashboard();
            }
        }
        previewMessage(operation === 'remove'
            ? `US-${String(story.id).padStart(3, '0')} was removed from ${sprint.name} in ${projectLabel(context)}.`
            : `US-${String(story.id).padStart(3, '0')} was moved to ${formatStoryStatus(status)} in ${projectLabel(context)}.`);
    } catch (error) {
        const message = `Could not ${operation === 'remove' ? 'remove the story' : 'update story status'}. ${error.message}`;
        if (currentBoard()) {
            document.querySelector('#board-count').textContent = message;
        } else previewMessage(`${projectLabel(context)}: ${message}`);
    } finally {
        if (pendingBoardMutations.get(mutationKey) === mutation) pendingBoardMutations.delete(mutationKey);
        if (currentBoard()) {
            document.querySelectorAll(`[data-board-story="${story.id}"]`).forEach((control) => { control.disabled = false; });
        }
    }
}

async function renderSprintBoard(snapshot) {
    const version = ++boardLoadVersion;
    const context = projectContext();
    const sprint = selectedSprint();
    const priority = document.querySelector('#board-priority').value.toUpperCase();
    const board = document.querySelector('#board-columns');
    const isCurrent = () => version === boardLoadVersion && isCurrentProject(context)
        && String(selectedSprintId) === String(sprint?.id);
    board.replaceChildren();
    board.setAttribute('aria-busy', 'false');
    if (!context.id || !sprint) {
        if (sprintListError || sprintsLoading) {
            document.querySelector('#board-title-subtitle').textContent = sprintListError || 'Loading sprints…';
            document.querySelector('#board-count').textContent = sprintListError || 'Loading sprints…';
            return;
        }
        document.querySelector('#board-title-subtitle').textContent = !context.id ? 'Select a project and sprint'
            : projectSprints.length ? 'Choose a sprint to view its stories' : 'No sprint yet. Use “Create Sprint” to plan the first one.';
        document.querySelector('#board-count').textContent = !context.id ? 'No project selected' : 'No sprint selected';
        return;
    }
    board.setAttribute('aria-busy', 'true');
    document.querySelector('#board-title-subtitle').textContent = `${sprint.name} · ${sprint.startDate} – ${sprint.endDate}`;
    document.querySelector('#board-count').textContent = 'Loading sprint stories…';
    try {
        const { stories, statistics } = await (snapshot || readSprintSnapshot(sprint, context.id));
        if (!isCurrent()) return;
        const filtered = stories.filter((story) => !priority || story.priority === priority);
        const statusColumns = [['BACKLOG', 'To Do'], ['IN_PROGRESS', 'In Progress'], ['REVIEW', 'Review / Test'], ['DONE', 'Done']];
        const hasUnknownStatus = filtered.some((story) => {
            const normalized = (story.status || 'BACKLOG').toUpperCase();
            return !statusColumns.some(([value]) => value === normalized || (value === 'DONE' && normalized === 'COMPLETED'));
        });
        const boardColumns = hasUnknownStatus ? [...statusColumns, ['OTHER', 'Other statuses']] : statusColumns;
        boardColumns.forEach(([status, label], index) => {
            const column = makeElement('section', undefined, 'board-column');
            const matching = filtered.filter((story) => {
                const normalized = (story.status || 'BACKLOG').toUpperCase();
                return status === 'OTHER'
                    ? !statusColumns.some(([value]) => value === normalized || (value === 'DONE' && normalized === 'COMPLETED'))
                    : normalized === status || (status === 'DONE' && normalized === 'COMPLETED');
            });
            const heading = makeElement('h3', `${label} `);
            heading.id = `board-column-${index}`;
            heading.append(makeElement('span', matching.length, 'column-count'));
            column.setAttribute('aria-labelledby', heading.id);
            column.append(heading);
            matching.forEach((story) => {
                const card = makeElement('article', undefined, 'board-card');
                const top = makeElement('div', undefined, 'board-card-meta');
                top.append(makeElement('span', `US-${String(story.id).padStart(3, '0')}`),
                    makeElement('span', story.priority ? story.priority[0] + story.priority.slice(1).toLowerCase() : '—'));
                const statusSelect = makeElement('select');
                statusSelect.setAttribute('aria-label', `Status for ${story.title}`);
                statusSelect.dataset.boardStory = String(story.id);
                const originalStatus = story.status === 'COMPLETED' ? 'DONE' : story.status || 'BACKLOG';
                const options = status === 'OTHER'
                    ? [[originalStatus, formatStoryStatus(story.status)], ...statusColumns]
                    : statusColumns;
                options.forEach(([value, statusLabel]) => {
                    const option = makeElement('option', statusLabel);
                    option.value = value;
                    statusSelect.append(option);
                });
                statusSelect.value = originalStatus;
                restrictStatusOptions(statusSelect, story);
                const removeButton = makeElement('button', 'Remove from sprint', 'request-button');
                removeButton.type = 'button';
                removeButton.dataset.boardStory = String(story.id);
                removeButton.setAttribute('aria-label', `Remove ${story.title} from ${sprint.name}`);
                const busy = pendingBoardMutations.has(`${context.version}:${story.id}`);
                statusSelect.disabled = busy;
                removeButton.disabled = busy;
                statusSelect.addEventListener('change', async () => {
                    const nextStatus = statusSelect.value;
                    statusSelect.disabled = true;
                    removeButton.disabled = true;
                    await changeBoardStory(story, sprint, context, 'status', nextStatus);
                    // If the request failed, retain the server-backed original selection.
                    if (statusSelect.isConnected) {
                        const saved = backlogStories.find((item) => String(item.id) === String(story.id));
                        statusSelect.value = isCurrentProject(context) ? saved?.status || originalStatus : originalStatus;
                    }
                });
                removeButton.addEventListener('click', async () => {
                    statusSelect.disabled = true;
                    removeButton.disabled = true;
                    await changeBoardStory(story, sprint, context, 'remove');
                });
                card.append(
    top,
    makeElement('h4', story.title),
    makeElement('span',
        story.storyPoints == null ? 'Not estimated' : `${story.storyPoints} pts`,
        'field-help'),
    makeElement('span',
        `Assignee: ${story.assigneeName || 'Unassigned'}`,
        'field-help'),
    statusSelect,
    removeButton
);
                column.append(card);
            });
            if (!matching.length) column.append(makeElement('p', 'No matching stories.', 'field-help'));
            board.append(column);
        });
        document.querySelector('#board-title-subtitle').textContent = `${sprint.name} · ${statistics.completedStoryPoints} of ${statistics.plannedStoryPoints} story points complete`;
        document.querySelector('#board-count').textContent = `${filtered.length} shown · ${statistics.totalStories} total · ${statistics.completedStories} complete`;
    } catch (error) {
        if (isCurrent()) document.querySelector('#board-count').textContent = `Could not load the sprint board. ${error.message}`;
    } finally {
        if (isCurrent()) board.setAttribute('aria-busy', 'false');
    }
}

document.querySelector('#board-priority').addEventListener('change', () => renderSprintBoard());
renderPlanningStory();
renderSprintSelectors();
renderPlanningEstimate();
resetDashboard('Select a project to view sprint progress');

// Create Sprint dialog: validates locally, saves via the API and keeps all entries if saving fails.
const sprintDialog = document.querySelector('#sprint-dialog');
const sprintForm = document.querySelector('#sprint-dialog-form');
const sprintFields = {
    name: document.querySelector('#sprint-dialog-name'),
    goal: document.querySelector('#sprint-dialog-goal'),
    startDate: document.querySelector('#sprint-dialog-start'),
    endDate: document.querySelector('#sprint-dialog-end')
};
let sprintSaving = false;

function setSprintFieldError(field, message) {
    const errorElement = document.querySelector(`#sprint-dialog-${field}-error`);
    if (errorElement) errorElement.textContent = message || '';
    if (sprintFields[field]) {
        if (message) sprintFields[field].setAttribute('aria-invalid', 'true');
        else sprintFields[field].removeAttribute('aria-invalid');
    }
}

function clearSprintErrors() {
    Object.keys(sprintFields).forEach((field) => setSprintFieldError(field, ''));
    document.querySelector('#sprint-dialog-form-error').textContent = '';
}

function validateSprintForm() {
    const errors = {};
    const name = sprintFields.name.value.trim();
    if (!name) errors.name = 'Enter a sprint name.';
    else if (name.length > 100) errors.name = 'The sprint name must be at most 100 characters.';
    if (sprintFields.goal.value.length > 500) errors.goal = 'The sprint goal must be at most 500 characters.';
    if (!sprintFields.startDate.value) errors.startDate = 'Choose a start date.';
    if (!sprintFields.endDate.value) errors.endDate = 'Choose an end date.';
    if (sprintFields.startDate.value && sprintFields.endDate.value
        && sprintFields.endDate.value < sprintFields.startDate.value) {
        errors.endDate = 'The end date must not be before the start date.';
    }
    return errors;
}

document.querySelector('#open-sprint-dialog').addEventListener('click', () => {
    if (!currentStoryProjectId) {
        document.querySelector('#board-count').textContent = 'Select a project before creating a sprint.';
        return;
    }
    // Keep entries from an earlier failed attempt; only prefill an empty form.
    if (!sprintFields.name.value && !sprintFields.startDate.value) {
        const today = new Date();
        sprintFields.startDate.value = today.toISOString().slice(0, 10);
        sprintFields.endDate.value = new Date(today.getTime() + 13 * 86400000).toISOString().slice(0, 10);
    }
    clearSprintErrors();
    sprintDialog.showModal();
    sprintFields.name.focus();
});

document.querySelector('#cancel-sprint').addEventListener('click', () => {
    if (!sprintSaving) sprintDialog.close();
});
sprintDialog.addEventListener('cancel', (event) => { if (sprintSaving) event.preventDefault(); });

sprintForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sprintSaving) return;
    clearSprintErrors();

    const errors = validateSprintForm();
    if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([field, message]) => setSprintFieldError(field, message));
        sprintFields[Object.keys(errors)[0]].focus();
        return;
    }

    const context = projectContext();
    const saveButton = document.querySelector('#save-sprint');
    sprintSaving = true;
    sprintForm.setAttribute('aria-busy', 'true');
    document.querySelector('#sprint-dialog-form-fields').disabled = true;
    saveButton.textContent = 'Saving…';
    try {
        const sprint = await sprintService.create(context.id, {
            name: sprintFields.name.value.trim(),
            goal: sprintFields.goal.value.trim() || null,
            startDate: sprintFields.startDate.value,
            endDate: sprintFields.endDate.value
        });
        sprintForm.reset();
        sprintDialog.close();
        previewMessage(`${sprint.name} was created in ${projectLabel(context)}.`);
        // Select the new sprint and reload sprints, board and dashboard (same flow as the Sprint Planning form).
        if (isCurrentProject(context)) {
            projectSprints = [...projectSprints.filter((item) => String(item.id) !== String(sprint.id)), sprint];
            selectedSprintId = sprint.id;
            await loadProjectSprints();
        }
    } catch (error) {
        // Map backend field errors (e.g. {"name": "..."}) onto the matching inputs.
        Object.entries(error.fieldErrors || {}).forEach(([field, message]) => setSprintFieldError(field, message));
        document.querySelector('#sprint-dialog-form-error').textContent =
            `The sprint could not be saved. Your entries are still here. ${error.message}`;
    } finally {
        sprintSaving = false;
        sprintForm.setAttribute('aria-busy', 'false');
        document.querySelector('#sprint-dialog-form-fields').disabled = false;
        saveButton.textContent = 'Create Sprint';
    }
});

for (const id of sprintRefreshButtons) {
    document.querySelector('#' + id).addEventListener('click', loadProjectSprints);
}
