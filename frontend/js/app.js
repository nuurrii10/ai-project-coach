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
    document.querySelector("#app-page-subtitle").textContent = activePage.querySelector(".page-heading p:last-child").textContent;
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

// Demo service boundary: replace list/update with real API calls when available.
// Only requests for groups owned by the demo user are included. The future backend
// must enforce ownership and persist decisions; this preview has no authentication.
const joinRequestService = (() => {
    const requests = [
        { id: "jr-1", requesterName: "Alex Morgan", studyGroup: "Software Engineering", status: "pending" },
        { id: "jr-2", requesterName: "Sam Taylor", studyGroup: "Software Engineering", status: "pending" },
        { id: "jr-3", requesterName: "Jordan Lee", studyGroup: "Database Systems", status: "pending" }
    ];

    return {
        async list() {
            return requests.map((request) => ({ ...request }));
        },
        async update(id, status, { simulateFailure = false } = {}) {
            const request = requests.find((item) => item.id === id);
            if (simulateFailure) throw new Error("Simulated demo failure");
            if (!request || request.status !== "pending" || !["approved", "rejected"].includes(status)) {
                throw new Error("Request cannot be updated");
            }
            request.status = status;
            return { ...request };
        }
    };
})();

const requestList = document.querySelector("#request-list");
const requestTemplate = document.querySelector("#request-card-template");
const requestSummary = document.querySelector("#request-summary");
const requestSuccess = document.querySelector("#request-success");
const requestError = document.querySelector("#request-error");
const requestsEmpty = document.querySelector("#requests-empty");
const retryRequests = document.querySelector("#retry-requests");
const failNextRequest = document.querySelector("#fail-next-request");
let joinRequests = [];
const busyRequests = new Set();

function updateRequestSummary() {
    const pending = joinRequests.filter((request) => request.status === "pending").length;
    requestSummary.textContent = `${pending} pending · ${joinRequests.length - pending} reviewed`;
    requestsEmpty.hidden = pending !== 0;
}

function updateRequestCard(card, request) {
    const status = card.querySelector(".request-status");
    const busy = busyRequests.has(request.id);
    status.textContent = request.status[0].toUpperCase() + request.status.slice(1);
    status.dataset.status = request.status;
    card.setAttribute("aria-busy", String(busy));
    card.querySelectorAll("button").forEach((button) => {
        button.disabled = busy || request.status !== "pending";
    });
}

async function decideJoinRequest(card, id, decision) {
    const request = joinRequests.find((item) => item.id === id);
    if (!request || request.status !== "pending" || busyRequests.has(id)) return;

    requestSuccess.textContent = "";
    requestError.textContent = "";
    busyRequests.add(id);
    updateRequestCard(card, request);
    const simulateFailure = failNextRequest.checked;
    failNextRequest.checked = false;

    try {
        const updated = await joinRequestService.update(id, decision, { simulateFailure });
        Object.assign(request, updated);
        updateRequestCard(card, request);
        requestSuccess.textContent = `${request.requesterName}'s request to join ${request.studyGroup} was ${request.status}.`;
        updateRequestSummary();
        // Keep keyboard focus in the reviewed card when its actions become disabled.
        if (document.querySelector("#join-requests").hidden === false) {
            card.querySelector(".request-status").focus({ preventScroll: true });
        }
    } catch {
        const action = decision === "approved" ? "approve" : "reject";
        requestError.textContent = `We couldn't ${action} ${request.requesterName}'s request to join ${request.studyGroup}. The request is still pending. Please try again.`;
    } finally {
        busyRequests.delete(id);
        updateRequestCard(card, request);
    }
}

async function loadJoinRequests() {
    retryRequests.hidden = true;
    requestError.textContent = "";
    requestSummary.textContent = "Loading requests…";
    requestList.setAttribute("aria-busy", "true");
    try {
        joinRequests = await joinRequestService.list();
        requestList.replaceChildren();
        joinRequests.forEach((request) => {
            const card = requestTemplate.content.firstElementChild.cloneNode(true);
            card.querySelector(".requester-name").textContent = request.requesterName;
            card.querySelector(".request-group").textContent = request.studyGroup;
            card.querySelectorAll("button").forEach((button) => {
                const action = button.dataset.decision === "approved" ? "Approve" : "Reject";
                button.setAttribute("aria-label", `${action} ${request.requesterName}'s request to join ${request.studyGroup}`);
                button.addEventListener("click", () => decideJoinRequest(card, request.id, button.dataset.decision));
            });
            updateRequestCard(card, request);
            requestList.append(card);
        });
        updateRequestSummary();
    } catch {
        requestSummary.textContent = "Requests unavailable";
        requestError.textContent = "We couldn't load the study group requests. Please try loading them again.";
        retryRequests.hidden = false;
    } finally {
        requestList.setAttribute("aria-busy", "false");
    }
}

retryRequests.addEventListener("click", loadJoinRequests);
loadJoinRequests();

// Saved backlog stories belong to the currently selected backend project.
let currentStoryProjectId = null;
let backlogStories = [];
let storiesLoaded = false;
let storiesLoading = false;
let storySaving = false;
let storyLoadVersion = 0;

async function refreshDashboard() {
    if (!currentStoryProjectId) {
        document.querySelector('#dashboard-sprint-subtitle').textContent = 'Select a project to view sprint progress';
        document.querySelector('#dashboard-progress-value').textContent = '0%';
        document.querySelector('#dashboard-progress-description').textContent = 'No project selected';
        document.querySelector('#dashboard-points-value').textContent = '0 / 0';
        document.querySelector('#dashboard-points-description').textContent = '0 points remaining';
        document.querySelector('#dashboard-open-value').textContent = '0';
        document.querySelector('#dashboard-open-description').textContent = 'No open stories';
        document.querySelector('#dashboard-current-sprint').textContent = 'No sprint selected';
        document.querySelector('#dashboard-sprint-total').textContent = '0';
        document.querySelector('#dashboard-target').textContent = 'Target: 0 points';
        document.querySelector('#dashboard-sprint-progress').value = 0;
        document.querySelector('#dashboard-sprint-progress').max = 1;
        document.querySelector('#dashboard-progress-legend').textContent = '■ Completed: 0  □ Remaining: 0';
        document.querySelector('#dashboard-attention-list').replaceChildren(makeElement('li', 'No sprint stories available.'));
        return;
    }

    try {
        const sprints = await sprintService.list(currentStoryProjectId);
        if (!sprints.length) {
            document.querySelector('#dashboard-sprint-subtitle').textContent = 'No sprint created for this project';
            document.querySelector('#dashboard-progress-value').textContent = '0%';
            document.querySelector('#dashboard-progress-description').textContent = '0 of 0 stories complete';
            document.querySelector('#dashboard-points-value').textContent = '0 / 0';
            document.querySelector('#dashboard-points-description').textContent = '0 points remaining';
            document.querySelector('#dashboard-open-value').textContent = '0';
            document.querySelector('#dashboard-open-description').textContent = 'No open stories';
            document.querySelector('#dashboard-attention-list').replaceChildren(makeElement('li', 'No sprint stories available.'));
            return;
        }

        const sprint = sprints[sprints.length - 1];
        const [statistics, stories] = await Promise.all([
            sprintService.statistics(sprint.id),
            sprintService.listStories(sprint.id)
        ]);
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
                    makeElement('span', `${story.storyPoints || 0} pts`, 'story-points'),
                    makeElement('span', formatStoryStatus(story.status), 'status-badge')
                );
                attentionList.append(item);
            });
        if (!attentionList.children.length) {
            attentionList.append(makeElement('li', 'No open stories. All sprint work is complete.'));
        }

        const completedSprintStats = await Promise.all(
            sprints.map((item) => sprintService.statistics(item.id))
        );
        const velocity = completedSprintStats.reduce((sum, item) => sum + item.completedStoryPoints, 0);
        const velocityCard = document.querySelector('#velocity-label').nextElementSibling;
        const velocityDescription = velocityCard.nextElementSibling;
        velocityCard.textContent = `${velocity} pts`;
        velocityDescription.textContent = `${sprints.length}-sprint completed points`;
    } catch (error) {
        document.querySelector('#dashboard-progress-description').textContent =
            `Could not load sprint data: ${error.message}`;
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
// The AI assistant remains a local preview; these are never server fallback data.
const previewStories = [];
let nextPreviewStoryId = 1;

function previewMessage(message) {
    document.querySelector('#demo-feedback').textContent = message;
}

function makeElement(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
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
        actionsCell.append(editButton);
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

    const drafts = document.querySelector('#ai-draft-list');
    drafts.replaceChildren();
    previewStories.forEach((story) => drafts.append(makeElement('li', `${story.id} · ${story.title} · ${story.priority} · ${story.points} points`)));
    document.querySelector('#ai-draft-previews').hidden = previewStories.length === 0;
}

async function loadProjectStories() {
    const version = ++storyLoadVersion;
    const projectId = currentStoryProjectId;
    backlogStories = [];
    storiesLoaded = false;
    storiesLoading = Boolean(projectId);
    document.querySelector('#backlog-error').textContent = '';
    renderBacklog();
    if (!projectId) return;
    try {
        const stories = await userStoryService.list(projectId);
        if (version !== storyLoadVersion) return;
        backlogStories = stories;
        storiesLoaded = true;
    } catch (error) {
        if (version !== storyLoadVersion) return;
        document.querySelector('#backlog-error').textContent = `We couldn't load this project's stories. ${error.message} Choose Reload stories to retry.`;
    } finally {
        if (version === storyLoadVersion) {
            storiesLoading = false;
            renderBacklog();
            renderPlanningStory();
            refreshSprintBoard();
        }
    }
}
window.addEventListener('project-selected', (event) => {
    currentStoryProjectId = event.detail.projectId;
    loadProjectStories();
    refreshDashboard();
});
document.querySelector('#reload-stories').addEventListener('click', loadProjectStories);

['#backlog-search', '#backlog-priority', '#backlog-status'].forEach((selector) => {
    document.querySelector(selector).addEventListener('input', renderBacklog);
});
renderBacklog();

const storyDialog = document.querySelector('#story-dialog');
const storyForm = document.querySelector('#story-form');
const storyTitle = document.querySelector('#new-story-title');
const storyDescription = document.querySelector('#new-story-description');
const criterionInput = document.querySelector('#new-story-criterion');
const criterionList = document.querySelector('#manual-story-criteria');
const criteriaError = document.querySelector('#story-criteria-error');
let manualCriteria = [];
let editingStoryId = null;

document.querySelector('#create-story').addEventListener('click', () => {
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
    Array.from(select.options).forEach((option) => {
        option.disabled = allowed !== null && !allowed.includes(option.value) && option.value !== select.value;
    });
}

function openStoryEditor(story) {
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

function addPreviewStory(title, priority, points, description = '', acceptanceCriteria = []) {
    const id = `AI-DRAFT-${nextPreviewStoryId++}`;
    previewStories.unshift({ id, title, description, acceptanceCriteria: [...acceptanceCriteria], priority, points, status: 'Draft' });
    renderBacklog();
    return id;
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
    const projectId = currentStoryProjectId;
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
        if (editingStoryId !== null) {
            story = await userStoryService.update(editingStoryId, storyPayload);
            backlogStories = backlogStories.map((item) => item.id === story.id ? story : item);
        } else {
            story = await userStoryService.create(projectId, storyPayload);
            if (projectId === currentStoryProjectId) {
                backlogStories.unshift(story);
                storiesLoaded = true;
            }
        }
        if (projectId === currentStoryProjectId) {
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
        previewMessage(`US-${String(story.id).padStart(3, '0')} was ${isEditing ? 'updated' : 'created'} and saved.`);
        renderPlanningStory();
        await Promise.all([refreshSprintBoard(), refreshDashboard()]);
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

const requirement = document.querySelector('#story-requirement');
function updateRequirementCount() {
    document.querySelector('#requirement-count').textContent = `${requirement.value.length} / 1,000`;
}
requirement.addEventListener('input', updateRequirementCount);
updateRequirementCount();
document.querySelector('#generate-story').addEventListener('click', () => {
    previewMessage(requirement.value.trim()
        ? 'Sample study-group draft is ready to review and edit. This demo does not generate new AI content.'
        : 'Describe the requirement first, then review the sample draft.');
});
document.querySelector('#add-draft').addEventListener('click', async () => {
    const title = document.querySelector('#suggested-story').value.trim();
    if (!title) return previewMessage('Enter a user story before adding the draft to the backlog.');
    if (!currentStoryProjectId) return previewMessage('Select a project before saving the generated story.');
    const button = document.querySelector('#add-draft');
    button.disabled = true;
    try {
        const story = await userStoryService.create(currentStoryProjectId, {
            title,
            description: title,
            acceptanceCriteria: [
                'A student can send a join request',
                'The student sees a Pending status',
                'Duplicate pending requests are prevented',
                'Private posts stay hidden until approval'
            ].join('\n'),
            priority: 'MEDIUM',
            storyPoints: 5
        });
        backlogStories.unshift(story);
        renderBacklog();
        window.location.hash = 'backlog';
        showPage('backlog', true);
        window.setTimeout(() => previewMessage(`US-${String(story.id).padStart(3, '0')} was saved to the project backlog.`), 0);
    } catch (error) {
        previewMessage(`Could not save the generated story. ${error.message}`);
    } finally {
        button.disabled = false;
    }
});

let selectedVote = '5';
let votingClosed = false;
function selectVote(value) {
    selectedVote = value;
    document.querySelectorAll('.vote-button').forEach((button) => button.setAttribute('aria-pressed', String(button.textContent === value)));
    document.querySelector('#selected-estimate').textContent = value === '?' ? 'Selected: unsure' : `Selected: ${value} points`;
}
['1', '2', '3', '5', '8', '13', '?'].forEach((value) => {
    const button = makeElement('button', value, 'request-button vote-button');
    button.type = 'button';
    button.setAttribute('aria-label', value === '?' ? 'Unsure of estimate' : `Estimate ${value} points`);
    button.addEventListener('click', () => selectVote(value));
    document.querySelector('#vote-options').append(button);
});
selectVote(selectedVote);
let planningStoryId = null;

function renderPlanningStory() {
    const select = document.querySelector('#planning-story-select');
    const details = document.querySelector('#planning-story-details');
    const eligibleStories = backlogStories.filter((story) => !story.sprintId);
    select.replaceChildren();

    if (!eligibleStories.length) {
        planningStoryId = null;
        select.disabled = true;
        select.append(makeElement('option', 'No unassigned stories available'));
        details.replaceChildren(makeElement('p', currentStoryProjectId
            ? 'No backlog stories are available for sprint planning.'
            : 'Select a project first.'));
        document.querySelector('#use-estimate').disabled = true;
        document.querySelector('#add-to-sprint').disabled = true;
        return;
    }

    eligibleStories.forEach((story) => {
        const option = makeElement('option', `US-${String(story.id).padStart(3, '0')} - ${story.title}`, undefined);
        option.value = String(story.id);
        select.append(option);
    });
    select.disabled = false;
    planningStoryId = planningStoryId && eligibleStories.some((story) => String(story.id) === String(planningStoryId))
        ? planningStoryId
        : eligibleStories[0].id;
    select.value = String(planningStoryId);

    const story = eligibleStories.find((item) => String(item.id) === String(planningStoryId));
    const left = makeElement('div');
    left.append(
        makeElement('p', `US-${String(story.id).padStart(3, '0')} `),
        makeElement('h4', story.title),
        makeElement('p', story.description || 'No description')
    );
    const right = makeElement('div');
    right.append(makeElement('h4', 'Acceptance criteria'));
    const criteria = (story.acceptanceCriteria || '').split(/\r?\n/).filter(Boolean);
    const list = makeElement('ul', undefined, 'criteria-list compact');
    criteria.forEach((criterion) => list.append(makeElement('li', criterion)));
    right.append(list);
    details.replaceChildren(left, right);
    document.querySelector('#use-estimate').disabled = false;
    document.querySelector('#add-to-sprint').disabled = false;
}

document.querySelector('#planning-story-select').addEventListener('change', (event) => {
    planningStoryId = Number(event.target.value);
    renderPlanningStory();
});

document.querySelector('#use-estimate').addEventListener('click', async () => {
    if (!planningStoryId) return;
    if (selectedVote === '?') return previewMessage('Choose a numeric estimate before saving story points.');
    const button = document.querySelector('#use-estimate');
    button.disabled = true;
    try {
        const updated = await userStoryService.updateStoryPoints(planningStoryId, Number(selectedVote));
        const story = backlogStories.find((item) => item.id === planningStoryId);
        if (story) story.storyPoints = updated.storyPoints;
        renderBacklog();
        previewMessage(`US-${String(planningStoryId).padStart(3, '0')} final estimate saved as ${selectedVote} story points.`);
    } catch (error) {
        document.querySelector('#planning-story-error').textContent = `Could not save the estimate. ${error.message}`;
    } finally {
        button.disabled = false;
    }
});
document.querySelector('#end-voting').addEventListener('click', (event) => {
    votingClosed = !votingClosed;
    event.target.textContent = votingClosed ? 'Reopen Voting' : 'End Voting';
    document.querySelectorAll('.vote-button').forEach((button) => { button.disabled = votingClosed; });
    document.querySelector('#voting-description').textContent = votingClosed ? 'Voting is closed. Discuss the revealed sample votes and agree on a final estimate.' : 'Votes are revealed. Discuss the difference before agreeing a final estimate.';
});
document.querySelector('#add-to-sprint').addEventListener('click', (event) => {
    if (selectedVote === '?') return previewMessage('Choose a numeric estimate before adding the story to Sprint 5.');
    if (!planningStoryId || !currentStoryProjectId) return previewMessage('Select a project and backlog story first.');

    const button = event.target;
    button.disabled = true;
    button.textContent = 'Adding…';
    document.querySelector('#planning-story-error').textContent = '';
    (async () => {
        try {
            await userStoryService.updateStoryPoints(planningStoryId, Number(selectedVote));
            let sprints = await sprintService.list(currentStoryProjectId);
            let sprint = sprints[0];
            if (!sprint) {
                const today = new Date();
                const startDate = today.toISOString().slice(0, 10);
                const endDate = new Date(today.getTime() + 14 * 86400000).toISOString().slice(0, 10);
                sprint = await sprintService.create(currentStoryProjectId, {
                    name: 'Sprint 1',
                    goal: 'Deliver committed backlog stories',
                    startDate,
                    endDate
                });
            }
            const updated = await sprintService.assign(sprint.id, planningStoryId);
            const story = backlogStories.find((item) => item.id === planningStoryId);
            if (story) {
                story.storyPoints = updated.storyPoints;
                story.sprintId = sprint.id;
            }
            button.textContent = 'Added to Sprint';
            previewMessage(`US-${String(planningStoryId).padStart(3, '0')} was assigned to ${sprint.name} with ${selectedVote} story points.`);
            renderPlanningStory();
            await refreshSprintBoard();
        } catch (error) {
            button.textContent = 'Add to Sprint';
            document.querySelector('#planning-story-error').textContent = `Could not add the story to a sprint. ${error.message}`;
        } finally {
            if (button.textContent !== 'Added to Sprint') button.disabled = false;
        }
    })();
});

let boardSprintId = null;

async function refreshSprintBoard() {
    const select = document.querySelector('#board-sprint-select');
    const board = document.querySelector('#board-columns');
    board.replaceChildren();
    if (!currentStoryProjectId) {
        select.replaceChildren(makeElement('option', 'Select a project'));
        select.disabled = true;
        document.querySelector('#board-count').textContent = 'No project selected';
        return;
    }

    try {
        const sprints = await sprintService.list(currentStoryProjectId);
        select.disabled = sprints.length === 0;
        select.replaceChildren();
        if (!sprints.length) {
            select.append(makeElement('option', 'No sprint available'));
            document.querySelector('#board-title-subtitle').textContent = 'No sprint yet. Use “Create Sprint” to plan the first one.';
            document.querySelector('#board-count').textContent = '0 stories';
            return;
        }
        sprints.forEach((sprint) => {
            const option = makeElement('option', sprint.name);
            option.value = String(sprint.id);
            select.append(option);
        });
        boardSprintId = boardSprintId && sprints.some((sprint) => String(sprint.id) === String(boardSprintId))
            ? boardSprintId
            : sprints[0].id;
        select.value = String(boardSprintId);
        await renderSprintBoard();
    } catch (error) {
        document.querySelector('#board-count').textContent = `Could not load sprints: ${error.message}`;
    }
}

async function renderSprintBoard() {
    const priority = document.querySelector('#board-priority').value.toUpperCase();
    const board = document.querySelector('#board-columns');
    board.replaceChildren();
    if (!boardSprintId) return;

    try {
        const [stories, statistics] = await Promise.all([
            sprintService.listStories(boardSprintId),
            sprintService.statistics(boardSprintId)
        ]);
        const filtered = stories.filter((story) => !priority || story.priority === priority);
        const statusColumns = [
            ['BACKLOG', 'To Do'],
            ['IN_PROGRESS', 'In Progress'],
            ['REVIEW', 'Review / Test'],
            ['DONE', 'Done']
        ];
        statusColumns.forEach(([status, label], index) => {
            const column = makeElement('section', undefined, 'board-column');
            const matching = filtered.filter((story) => {
                const normalized = (story.status || 'BACKLOG').toUpperCase();
                return normalized === status || (status === 'DONE' && normalized === 'COMPLETED');
            });
            const heading = makeElement('h3', `${label} `);
            heading.id = `board-column-${index}`;
            heading.append(makeElement('span', matching.length, 'column-count'));
            column.setAttribute('aria-labelledby', heading.id);
            column.append(heading);
            matching.forEach((story) => {
                const card = makeElement('article', undefined, 'board-card');
                const top = makeElement('div', undefined, 'board-card-meta');
                top.append(
                    makeElement('span', `US-${String(story.id).padStart(3, '0')}`),
                    makeElement('span', story.priority ? story.priority[0] + story.priority.slice(1).toLowerCase() : '—')
                );
                const statusSelect = document.createElement('select');
                statusSelect.setAttribute('aria-label', `Status for ${story.title}`);
                [
                    ['BACKLOG', 'To Do'],
                    ['IN_PROGRESS', 'In Progress'],
                    ['REVIEW', 'Review / Test'],
                    ['DONE', 'Done']
                ].forEach(([value, label]) => {
                    const option = makeElement('option', label);
                    option.value = value;
                    statusSelect.append(option);
                });
                statusSelect.value = ['COMPLETED'].includes((story.status || '').toUpperCase())
                    ? 'DONE'
                    : story.status || 'BACKLOG';
                restrictStatusOptions(statusSelect, story);
                statusSelect.addEventListener('change', async () => {
                    statusSelect.disabled = true;
                    try {
                        await userStoryService.updateStatus(story.id, statusSelect.value);
                        await Promise.all([renderSprintBoard(), refreshDashboard()]);
                    } catch (error) {
                        statusSelect.value = story.status || 'BACKLOG';
                        document.querySelector('#board-count').textContent =
                            `Could not update story status: ${error.message}`;
                        statusSelect.disabled = false;
                    }
                });
                card.append(top, makeElement('h4', story.title), makeElement('span', `${story.storyPoints ?? 0} pts`, 'field-help'), statusSelect);
                column.append(card);
            });
            if (!matching.length) column.append(makeElement('p', 'No matching stories.', 'field-help'));
            board.append(column);
        });
        document.querySelector('#board-title-subtitle').textContent =
            `${statistics.completedStoryPoints} of ${statistics.plannedStoryPoints} story points completed`;
        document.querySelector('#board-count').textContent =
            `${filtered.length} stories · ${statistics.completedStories} completed`;
    } catch (error) {
        document.querySelector('#board-count').textContent = `Could not load the sprint board: ${error.message}`;
    }
}

document.querySelector('#board-sprint-select').addEventListener('change', (event) => {
    boardSprintId = Number(event.target.value);
    renderSprintBoard();
});
document.querySelector('#board-priority').addEventListener('change', renderSprintBoard);

// Create Sprint dialog: validates locally, saves via the API and keeps all entries if saving fails.
const sprintDialog = document.querySelector('#sprint-dialog');
const sprintForm = document.querySelector('#sprint-form');
const sprintFields = {
    name: document.querySelector('#sprint-name'),
    goal: document.querySelector('#sprint-goal'),
    startDate: document.querySelector('#sprint-start'),
    endDate: document.querySelector('#sprint-end')
};
let sprintSaving = false;

function setSprintFieldError(field, message) {
    const errorElement = document.querySelector(`#sprint-${field}-error`);
    if (errorElement) errorElement.textContent = message || '';
    if (sprintFields[field]) {
        if (message) sprintFields[field].setAttribute('aria-invalid', 'true');
        else sprintFields[field].removeAttribute('aria-invalid');
    }
}

function clearSprintErrors() {
    Object.keys(sprintFields).forEach((field) => setSprintFieldError(field, ''));
    document.querySelector('#sprint-form-error').textContent = '';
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

document.querySelector('#create-sprint').addEventListener('click', () => {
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

    const projectId = currentStoryProjectId;
    const saveButton = document.querySelector('#save-sprint');
    sprintSaving = true;
    sprintForm.setAttribute('aria-busy', 'true');
    document.querySelector('#sprint-form-fields').disabled = true;
    saveButton.textContent = 'Saving…';
    try {
        const sprint = await sprintService.create(projectId, {
            name: sprintFields.name.value.trim(),
            goal: sprintFields.goal.value.trim() || null,
            startDate: sprintFields.startDate.value,
            endDate: sprintFields.endDate.value
        });
        sprintForm.reset();
        sprintDialog.close();
        boardSprintId = sprint.id;
        previewMessage(`${sprint.name} was created and saved.`);
        await Promise.all([refreshSprintBoard(), refreshDashboard()]);
    } catch (error) {
        // Map backend field errors (e.g. {"name": "..."}) onto the matching inputs.
        Object.entries(error.fieldErrors || {}).forEach(([field, message]) => setSprintFieldError(field, message));
        document.querySelector('#sprint-form-error').textContent =
            `The sprint could not be saved. Your entries are still here. ${error.message}`;
    } finally {
        sprintSaving = false;
        sprintForm.setAttribute('aria-busy', 'false');
        document.querySelector('#sprint-form-fields').disabled = false;
        saveButton.textContent = 'Create Sprint';
    }
});

document.querySelector('#start-retro').addEventListener('click', () => {
    document.querySelector('#team-retrospective').hidden = false;
    document.querySelector('#retro-notes').focus();
});
document.querySelector('#ask-coach').addEventListener('click', () => {
    document.querySelector('#coach-followup').hidden = false;
    document.querySelector('#coach-question').focus();
});
document.querySelector('#create-actions').addEventListener('click', (event) => {
    event.target.disabled = true;
    event.target.textContent = '3 Demo Action Items Created';
    previewMessage('The three suggested improvements are marked as Sprint 5 demo action items. They reset on refresh.');
});
document.querySelector('#export-summary').addEventListener('click', () => {
    const text = 'AI Project Coach — Sprint 4 demo retrospective\nPlanned: 34 points. Completed: 21 points (8/13 stories). Carry-over: 13 points.\n\nSuggested actions:\n1. Confirm authentication API ownership and test data.\n2. Set a daily review handoff.\n3. Protect sprint scope.\n\nTeam notes:\n' + document.querySelector('#retro-notes').value;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = makeElement('a');
    link.href = url;
    link.download = 'sprint-4-demo-retrospective.txt';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    previewMessage('Demo retrospective summary exported as a text file.');
});
