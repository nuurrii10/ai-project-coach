(() => {
    const requirement = document.querySelector('#story-requirement');
    const form = document.querySelector('#ai-requirement-form');
    const review = document.querySelector('#ai-review-form');
    const fields = document.querySelector('#ai-review-fields');
    const generateButton = document.querySelector('#generate-story');
    const saveButton = document.querySelector('#add-draft');
    const title = document.querySelector('#suggested-title');
    const storyText = document.querySelector('#suggested-story');
    const criteria = document.querySelector('#suggested-criteria');
    const priority = document.querySelector('#suggested-priority');
    const points = document.querySelector('#suggested-points');
    let renderedRevision = -1;
    let currentState;

    function render(state) {
        currentState = state;
        const busy = ['generating', 'saving'].includes(state.phase);
        generateButton.disabled = !state.projectId || busy;
        generateButton.textContent = state.phase === 'generating' ? 'Generating with Gemini…'
            : state.draft ? 'Generate new draft' : 'Generate User Story';
        requirement.disabled = busy;
        form.setAttribute('aria-busy', String(state.phase === 'generating'));
        review.setAttribute('aria-busy', String(state.phase === 'saving'));
        fields.disabled = busy || !state.draft;
        review.hidden = !state.draft;
        document.querySelector('#ai-review-empty').hidden = Boolean(state.draft);
        document.querySelector('#ai-review-empty').textContent = state.phase === 'generating'
            ? 'Gemini is preparing your draft…' : 'Generate a story to review its title, wording, criteria and estimate.';
        saveButton.textContent = state.phase === 'saving' ? 'Saving to backlog…' : 'Accept and save to backlog';
        document.querySelector('#assistant-error').textContent = state.error;
        document.querySelector('#assistant-status').textContent = state.notice;
        document.querySelector('#assistant-project-name').textContent = state.projectId
            ? state.projectName || `Project ${state.projectId}` : 'No project selected';
        document.querySelector('#assistant-project-help').textContent = state.projectId
            ? 'Accepted stories will be saved to this project. Changing projects clears the unsaved draft.'
            : 'Choose or create a project before generating a story.';
        if (state.draft && renderedRevision !== state.draftRevision) {
            const draft = state.draft;
            title.value = draft.title;
            storyText.value = draft.userStory;
            criteria.value = draft.acceptanceCriteria.join('\n');
            priority.value = draft.priority;
            points.value = draft.storyPoints == null ? '' : String(draft.storyPoints);
            document.querySelector('#ai-suggested-points').textContent = draft.suggestedStoryPoints == null
                ? 'No AI estimate supplied' : `${draft.suggestedStoryPoints} story points suggested`;
            document.querySelector('#ai-estimation-reason').textContent = draft.estimationReason;
            document.querySelector('#apply-draft-estimate').hidden = draft.suggestedStoryPoints == null;
        }
        renderedRevision = state.draftRevision;
    }

    const workflow = createAiStoryWorkflow({
        generate: (input, options) => aiStoryService.generate(input, options),
        save: (projectId, draft) => userStoryService.create(projectId, draft),
        onChange: render,
        onSaved: (detail) => window.dispatchEvent(new CustomEvent('user-story-saved', { detail }))
    });
    render(workflow.getState());

    window.addEventListener('project-selected', (event) => {
        workflow.selectProject(event.detail.projectId, event.detail.projectName);
    });
    function updateRequirementCount() {
        document.querySelector('#requirement-count').textContent = `${requirement.value.length} / 2,000`;
    }
    requirement.addEventListener('input', updateRequirementCount);
    updateRequirementCount();
    function reviewedDraft() {
        return {
            title: title.value, userStory: storyText.value,
            acceptanceCriteria: criteria.value.split(/\r?\n/),
            priority: priority.value, storyPoints: points.value
        };
    }
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        await workflow.generate(requirement.value, currentState.draft ? reviewedDraft() : undefined);
        if (currentState.draft && !document.querySelector('#story-assistant').hidden) title.focus();
    });
    review.addEventListener('submit', async (event) => {
        event.preventDefault();
        await workflow.save(reviewedDraft());
    });
    document.querySelector('#reject-draft').addEventListener('click', () => {
        workflow.reject();
        requirement.focus();
    });
    document.querySelector('#apply-draft-estimate').addEventListener('click', () => {
        if (currentState.draft?.suggestedStoryPoints != null) {
            points.value = String(currentState.draft.suggestedStoryPoints);
            points.focus();
        }
    });
})();
