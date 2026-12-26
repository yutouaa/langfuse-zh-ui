"use strict";

(() => {
  if (globalThis.langfuseZhUI) return;
  const dictionary = globalThis.langfuseZhDictionary;
  const originals = new Map();
  let enabled = false;
  let scheduled = false;
  const pending = new Set();

  // Translate controls, never scan free-form page text for word replacements.
  // v4.98.0 SidebarNavigation.NavigationGroup (features/app-shell/components/
  // SidebarNavigation.tsx) renders its caption as a plain <span> inside
  // <div id={useId()}> within <div role="group" aria-labelledby={headingId}>.
  // The span selector is only a candidate filter; allowed() additionally
  // verifies the exact DOM relationship before translating (isGroupHeading).
  // v4.98.0 Home/curated dashboard cards render template descriptions as <p>
  // (design-system/DataCard/DataCard.tsx:232 and markdown note paragraphs).
  // p is only a candidate here; allowed() admits it solely inside curated tiles.
  const controls = 'button,[role="combobox"],label,th,[role="columnheader"],[role="tab"],[role="menuitem"],[data-sidebar="group-label"],[role="group"] > div > span,p,h1,h2,h3,div.font-mono.truncate';
  const protectedContent = 'script,style,code,pre,[contenteditable]:not([contenteditable="false"]),[translate="no"],[data-no-translate],td,[role="cell"],[role="gridcell"],.cm-editor,.monaco-editor,.prose,.markdown,.react-json-view,.json-view,.font-mono,.whitespace-pre-wrap';
  const excluded = protectedContent + ',textarea,input';
  // Static UI headings only: h1-h3 (and their matching attributes) translate
  // only when the exact text is listed here AND present in the dictionary.
  // Everything below was checked against langfuse-web v4.98.0 (commit 9daae4bb).
  const headings = new Set([
    // Existing 4.70.0 entries.
    "Sign in to your account", "Create an account", "Reset password", "Organizations", "Projects",
    "Traces", "Observations", "Sessions", "Users", "Scores", "Prompts", "Datasets", "Experiments",
    "Evaluators", "Evaluation", "Dashboards", "Overview", "Settings", "General", "Members",
    "API Keys", "LLM Connections", "Models", "Integrations", "Profile", "Danger Zone", "Home", "Langfuse Home", "Tracing", "Public sharing",
    // v4.98.0 static page titles (ContainerPage headerProps.title or <Page headerProps={{ title }}>):
    // features/projects/ProjectSettingsPage.tsx:384,397 -> Project Settings
    // features/v4-migration/V4MigrationStatusPage.tsx:612 -> Migration status
    // features/setup/components/SetupPage.tsx:32 -> Setup
    // features/organizations/components/NoOrganizationPage.tsx:19 -> Welcome to Langfuse
    // features/organizations/components/OrganizationProjectOverview.tsx:393 -> Demo Organization, Projects
    // features/web-callouts/WebCalloutsPage.tsx:20 -> Web Callouts
    // features/slack/SlackIntegrationPage.tsx:87 -> Slack Integration
    // features/posthog-integration/PostHogIntegrationPage.tsx:127 -> PostHog Integration
    // features/mixpanel-integration/MixpanelIntegrationPage.tsx:68 -> Mixpanel Integration
    // features/blobstorage-integration/BlobStorageIntegrationPage.tsx:29 -> Blob Storage Integration
    // features/topics/TopicsPage.tsx:120 -> Topics
    // features/skills/components/SkillsPage.tsx:100 -> Skills
    // features/annotation-queues/pages/AnnotationQueues.tsx:55 -> Annotation Queues
    // features/monitors/pages/ListMonitorsPage.tsx:19 -> Alerts
    // features/automations/components/AutomationsPage.tsx:391 -> Automations
    // features/background-migrations/components/BackgroundMigrationsTable.tsx:93 -> Background migrations
    // features/monitors/pages/NewMonitorPage.tsx:45 -> New Alert
    // features/dashboard/NewDashboardPage.tsx -> Create Dashboard
    // features/widgets/WidgetsPage.tsx:23 -> Widgets
    "Project Settings", "Migration status", "Setup", "Welcome to Langfuse", "Demo Organization",
    "Web Callouts", "Slack Integration", "PostHog Integration", "Mixpanel Integration", "Blob Storage Integration",
    "Topics", "Skills", "Annotation Queues", "Alerts", "Automations", "Background migrations",
    "New Alert", "Create Dashboard", "Widgets",
    // v4.98.0 section headers rendered by components/layouts/header.tsx (<Header title> -> <h3>):
    // features/models/components/ModelsSettings.tsx:10 -> Model definitions
    // features/models/components/OrganizationModelsSettings.tsx:11 -> Organization models
    // features/public-api/components/ApiKeyList.tsx:59 (startCase) -> Project API Keys / Organization API Keys
    // features/projects/ProjectSettingsPage.tsx:443,452 -> Project Members, Membership Invites
    // features/organizations/OrganizationSettingsPage.tsx:403,412,273,243,171,331 -> Organization Members, Membership Invites, Organization LLM Connections, Organization API Keys, Debug Information, Usage
    // features/public-api/components/LlmApiKeyList.tsx:80,101 -> Organization connections, Project connections
    // features/groups/components/ProjectGroupsSettings.tsx -> Project groups; features/groups/components/GroupsSettings.tsx -> Groups
    // features/notifications/components/PersonalNotificationSettings.tsx:49,63 -> Personal Notifications
    // features/notifications/components/ProjectNotificationChannels.tsx -> Project Notifications
    // features/developer-tools/components/DeveloperToolsSettings.tsx -> MCP & CLI
    // features/prompts/components/ProtectedLabelsSettings.tsx -> Protected Labels
    // features/score-configs/components/ScoreConfigSettings.tsx -> Score Configs
    // features/batch-exports/components/BatchExportsSettingsPage.tsx -> Exports
    // features/batch-actions/components/BatchActionsSettingsPage.tsx -> Batch Actions
    // features/setup/components/SetupPage.tsx -> New Organization, New Project
    // features/projects/components/ConfigureRetention.tsx -> Data Retention
    // features/projects/components/HostNameProject.tsx -> Host Name
    // features/projects/components/RenameProject.tsx -> Project Name
    // features/organizations/components/RenameOrganization.tsx -> Organization Name
    // features/account/AccountSettingsPage.tsx:75,328,337 -> Display Name, Email, Password
    // features/feature-flags/components/OrganizationFeaturePreviewsSettings.tsx -> Feature Previews
    "Model definitions", "Organization models", "Project API Keys", "Organization API Keys",
    "Project Members", "Organization Members", "Membership Invites", "Personal Notifications",
    "Organization LLM Connections", "Debug Information", "Usage", "Project connections", "Organization connections",
    "Project groups", "Groups", "Project Notifications", "MCP & CLI", "Protected Labels",
    "Score Configs", "Exports", "Batch Actions", "New Organization", "New Project",
    "Data Retention", "Host Name", "Project Name", "Organization Name", "Display Name", "Email", "Password", "Feature Previews",
    // v4.98.0 dialog titles are <h2> via Radix Dialog.Title (components/design-system/Dialog/Dialog.tsx:243):
    // features/public-api/components/ApiKeyCreateDialogContent.tsx:141 -> Create API key
    // features/public-api/components/CreateLLMApiKeyDialog.tsx:62 -> New LLM Connection
    // features/public-api/components/ApiKeySettingsTable/ConnectedApiKeySettingsTable.tsx:73 -> Delete API key
    // features/models/components/UpsertModelFormDialog/UpsertModelFormDialogContent.tsx:34 -> Create Model, Clone Model, Edit Model
    // features/models/components/UpsertModelFormDialog/ModelFormDialogContent.tsx:205 -> Discard unsaved changes?
    // features/models/ModelDefinitionsTable/ConnectedModelDefinitionsTable.tsx:120 -> Delete model?
    // features/models/components/test-match/TestModelMatchDialogContent.tsx:83 -> Test Model Match
    "Create API key", "New LLM Connection", "Delete API key", "Create Model", "Clone Model", "Edit Model",
    "Discard unsaved changes?", "Delete model?", "Test Model Match",
    // v4.98 source-based heading audit (lead-reviewed additions from
    // .work/headings-additions.json: 295 page/section/dialog titles with
    // dictionary-agent source evidence; overly generic single words removed).
    "Access granted through", "Add a comment", "Add an evaluator", "Add Callout Endpoint",
    "Add category", "Add custom model", "Add inline prompt reference", "Add item to datasets",
    "Add items to dataset", "Add items to your dataset", "Add to Annotation Queue", "Add tracing to your app",
    "Add widget", "AI Features", "AI Gateway", "AI Gateway isn’t deployed",
    "AI Gateway isn’t set up yet", "Alert Conditions", "Alert Configuration", "Alert could not be edited",
    "Alert not found", "All queue items processed", "Analyzing your traces", "Apply filters with no matching observations?",
    "Ask your organization admin to enable AI features", "Authentication Error", "Automation unavailable", "Baseline details",
    "Budgets", "Building first topics", "Building your snapshot", "Cannot open widget",
    "Catch issues before they impact your users", "Choose a date range", "Choose where alerts should go", "Clone dashboard",
    "Clone evaluator", "Compare skill versions", "Confirm AI Features Change", "Confirm Severity 1 (Critical Business Impact)",
    "Confusion Matrix", "Connect to the AI Gateway", "Connections & Models", "Context management",
    "Continue your draft?", "Conversion unavailable", "Convert to a project view and pin by default?", "Convert widget",
    "Cost estimate", "Create custom evaluator", "Create dataset item", "Create evaluator without a model?",
    "Create from scratch", "Create Halo automation", "Create LLM Schema", "Create LLM Tool",
    "Create new account", "Create new dataset", "Create new dataset item", "Create new evaluator",
    "Create new prompt", "Create new version", "Create skill", "Create your gateway key",
    "CSV Columns", "Customize session view", "Dashboard", "Data Regions",
    "Dataset item preview", "Dataset Selection", "Decide what to monitor", "Default evaluation model",
    "Default Evaluation Model", "Delete Account", "Delete alert", "Delete dashboard",
    "Delete evaluator?", "Delete LLM Connection", "Delete Organization", "Delete Project",
    "Delete queue items", "Delete skill", "Delete widget", "Discard draft?",
    "Discard this alert?", "Disconnect Slack?", "Distribution", "Duplicate dataset?",
    "Duplicate prompt", "Duplicate view", "Edit API key name", "Edit automation",
    "Edit Callout Endpoint", "Edit configuration", "Edit Dashboard", "Edit Dataset Item",
    "Edit evaluator", "Edit guardrail", "Edit Home card", "Edit LLM Schema",
    "Edit LLM Tool", "Edit map", "Edit view", "Edit widget",
    "Edit your copy of this widget", "Editing unavailable", "Email Notifications", "Enable AI features",
    "Error", "Error Loading Scores", "Evaluation rule", "Evaluator saved",
    "Evaluator versions", "Evaluators (Optional)", "Expected Output", "Experiment Run Details",
    "Explore source records", "Export prompts", "Failed to load onboarding", "Failed to load session",
    "Feature preview", "File changes", "File usage", "Filter observations",
    "Filter preview", "Filter traces", "Finishing setup", "Gateway ingestion",
    "Gateway key created", "Gateway keys", "Gateway requests aren’t recorded", "Get Started",
    "Get Started with Annotation Queues", "Get Started with Datasets & Experiments", "Get started with evaluations", "Get Started with LLM-as-a-Judge Evaluations",
    "Get Started with Prompt Management", "Get Started with Scores", "Get Started with Skills", "Getting your workspace ready",
    "Group not found", "Guardrails", "Halo automations", "How should your maps switch?",
    "Idle time", "Import prompts", "Import skills", "Infrastructure",
    "Install in your project", "Integration saved with exports disabled", "Invalid widget configuration", "Invite your team",
    "Keyboard shortcuts", "Langfuse on Hugging Face", "Let's trace what your agents are doing", "Live Preview",
    "Loading topics", "Looks like this trace didn't receive an input or output.", "Manage views", "Map to Dataset Items",
    "Matched Model", "Matched Pricing Tier", "Matching observations", "Metric Definition",
    "Model configuration", "Model costs", "Model observations", "My views",
    "New annotation queue", "New dashboard", "New group", "New live map",
    "New rule", "New session view", "New snapshot", "No access to this organization",
    "No gateway keys yet", "No Scores Available", "No virtual models yet", "Not available",
    "Not enough analyzed traces yet", "Not found", "Notifications", "Observability",
    "Opening widget", "Organization not found", "Organizational settings", "Other scores",
    "Output Correction Diff", "Output corrections", "Playground", "Please confirm",
    "Pricing", "Project cannot be deleted", "Project Not Found", "Prompt & Model Configuration",
    "Prompt labels", "Prompt versions", "Queue settings", "Quick presets",
    "Quick Start", "Redesigned Session View", "Redirecting to your identity provider...", "Rename group",
    "Reset PostHog integration?", "Reset your password", "Retry Background Migration", "Review & Run",
    "Review Prompt Changes", "Rules", "Run Experiment", "Run Halo automation now?",
    "Run history", "Run remote dataset run", "Run transcript", "Sampling rate",
    "Save as new view", "Save Current Table View", "Save your signing secret", "Score Comparison",
    "Score configs", "Scores analytics", "Search session", "See what your traces are about",
    "Select a Score", "Select an automation", "Select dashboard to add widget to", "Select facets to update",
    "Select models for analysis", "Selected Evaluator", "Send your first request", "Session not found",
    "Session Timeline", "Set applies to", "Set project default model", "Set up evaluator",
    "Set up Langfuse AI Gateway", "Set up with your coding agent", "Set your password", "Setting up your project",
    "Sign Out of All Sessions", "Skill labels", "Skill tags", "Slack Connection",
    "Something went wrong", "SSO Sign-in Failed", "Start from a template", "Start from scratch",
    "Statistics", "Stay up to date", "Test Integration", "Test the evaluator",
    "Test with sample observations", "The first analysis did not finish", "The snapshot did not finish", "This evaluator was updated",
    "Topics transcript", "Trace not found", "Trace readiness", "Trace transcript",
    "Trace your app", "Trace your coding agent", "Tracing - Events Table (New)", "Transfer Project",
    "Trend Over Time", "Try Langfuse Demo", "Turn off Topics?", "Turn on Topics?",
    "Turn traces into quality signals", "Unified Trace and Session View", "Unknown preset", "Update dataset",
    "Update default model?", "Update LLM Connection", "Upgrade Evaluator", "Usage breakdown",
    "Usage instructions", "Use existing", "Use your Enterprise SSO", "User assignment",
    "Version History", "via User Interface", "via Webhook", "View mode",
    "Webhook not found", "Webhook secret", "Webhook Secret Created", "Webhook Secret Regenerated",
    "Welcome to a faster Langfuse", "What do you want to know?", "What will you use Langfuse for?", "Why update",
    "Widget authoring unavailable", "Widget unavailable", "You selected a legacy evaluator",
  ]);
  // ---- v4.98.0 static route whitelist -------------------------------------
  // Only fixed app pages may be reached through a translated link; a link to
  // an entity detail (e.g. /project/x/skills/name or /settings/models/123)
  // carries user data and is never translated. Sources (langfuse-web @ 9daae4bb):
  // components/layouts/routes.tsx, features/projects/ProjectSettingsPage.tsx,
  // features/organizations/OrganizationSettingsPage.tsx,
  // features/ai-gateway/constants/gatewayPageSlugs.ts and the pages/ tree.
  const projectSettingsSlugs = "api-keys|developer-tools|llm-connections|models|protected-prompt-labels|scores|members|groups|integrations|exports|batch-actions|audit-logs|halo-automations|notifications|billing|organization|v4-migration";
  const organizationSettingsSlugs = "feature-previews|api-keys|llm-connections|models|members|groups|audit-logs|usage|billing|sso|projects|v4-migration";
  const projectPages = [
    "dashboards(?:/new)?",
    "traces",
    "observations(?:/new)?",
    "sessions",
    "users",
    "topics",
    "alerts(?:/new)?",
    "skills(?:/new)?",
    "prompts(?:/new)?",
    "playground",
    "scores(?:/analytics)?",
    "evals(?:/(?:new|legacy(?:/new)?|configs(?:/new)?|templates(?:/new)?|v2(?:/new|/rules)?|rules|default-model|remap))?",
    "annotation-queues",
    "datasets",
    "experiments(?:/results)?",
    "automations",
    "widgets(?:/new)?",
    "setup",
    "settings(?:/(?:" + projectSettingsSlugs + "|integrations/(?:blobstorage|external-media-storage|mixpanel|posthog|slack|web-callouts)))?",
  ].join("|");
  const routes = new RegExp(
    "^(?:/|/(?:setup|v4-migration|background-migrations)|/auth/[^/]+|/account/settings|/organization/[^/]+(?:/setup|/settings(?:/(?:" +
      organizationSettingsSlugs +
      "))?|/ai-gateway(?:/(?:models|budgets|guardrails|api-keys))?)?|/project/[^/]+(?:/(?:" +
      projectPages +
      "))?)/?$",
  );
  // v4.98.0 entity detail routes whose h1-h3 (and title attributes) may be
  // user-created names: skills/:name, evals/:id, annotation-queues/:queueId,
  // dashboards/:id, alerts/:id, users/:id, widgets/:id, settings/models/:id
  // (project + organization) plus the pre-existing entity pages. Fixed
  // sub-pages (/new, /evals/legacy, /evals/rules, /experiments/results) are
  // not entity details and stay eligible for heading translation.
  const detailRoute = new RegExp(
    [
      "/(?:datasets|traces|sessions|annotation-queues|users|settings/models)/[^/]+",
      "/(?:prompts|observations|experiments|skills|dashboards|alerts|widgets)/(?!new(?:/|$)|results(?:/|$))[^/]+",
      "/evals/(?!(?:legacy|configs|templates|v2|new|rules|default-model|remap)(?:/|$))[^/]+",
      "/evals/(?:legacy|configs|templates|v2)/(?!new(?:/|$)|rules(?:/|$))[^/]+",
    ].join("|"),
  );

  function recognized() {
    // v4.98.0 also serves the app at /v4-migration, /account/settings
    // (account menu + merged settings nav) and /background-migrations.
    const appRoute = /^(?:\/$|\/(?:auth|project|organization|setup|account|v4-migration|background-migrations)(?:\/|$))/.test(location.pathname);
    const productTitle = /(?:^|\|\s*)Langfuse\s*$/i.test(document.title.trim());
    return appRoute && (productTitle || Boolean(document.querySelector('a[href="https://langfuse.com"]')));
  }

  function translate(text, context) {
    const key = text.trim().replace(/\s+/g, " ");
    let value = Object.hasOwn(dictionary, key) ? dictionary[key] : null;
    if (value === null && context && isFilterNoMatch(context)) {
      const match = /^No filters match "([\s\S]*)"$/.exec(key);
      if (match) value = "没有匹配“" + match[1] + "”的筛选条件";
    }
    // features/search-bar/components/presentation.ts:10 builds the composer
    // hint from each registry's searchExamples. Keep domain tokens/examples
    // verbatim and localize only the fixed prefix in the recognized overlay or
    // a placeholder attribute.
    if (value === null && context && key.startsWith("Search — e.g. ") &&
        (isSearchPlaceholder(context) || (context.matches && context.matches("input[placeholder],textarea[placeholder]")))) {
      value = "搜索 — 例如：" + key.slice("Search — e.g. ".length);
    }
    if (value === null) {
      const windows = /^(\d+) windows?$/.exec(key);
      if (windows) value = windows[1] + " 个窗口";
    }
    if (value === null && context && isPaginationElement(context)) value = translatePaginationText(key);
    // React renders <span>of {pageCount}</span> as two adjacent text nodes.
    // After "of " becomes "共 ", append the Chinese counter to its number.
    if (value === null && context && isPaginationElement(context) && /^\d+$/.test(key) &&
        /^共\s+\d+$/.test(context.textContent.trim())) value = key + " 页";
    if (value === null || value === key) return null;
    return text.slice(0, text.length - text.trimStart().length) + value + text.slice(text.trimEnd().length);
  }

  // Pagination bars mix static labels with numeric inputs and computed counts.
  // Only inside [class*="@container/pagination"] do these exact templates apply.
  function translatePaginationText(key) {
    if (key === "Page") return "第";
    if (key === "of") return "共";
    let match = /^Page (\d+)$/.exec(key);
    if (match) return "第 " + match[1] + " 页";
    match = /^of (\d+)$/.exec(key);
    if (match) return "页 / 共 " + match[1] + " 页";
    match = /^Total\s+(.+)$/.exec(key);
    if (match) return "总计 " + match[1];
    return null;
  }

  // v4.98.0 sidebar group caption (features/app-shell/components/SidebarNavigation.tsx,
  // NavigationGroup): <div role="group" aria-labelledby={id}><div id={id}><span>{title}</span></div>...
  // Only that caption span counts. React useId() ids may contain selector-hostile
  // characters, so compare the id values and DOM parentage directly instead of
  // building a selector from the id.
  function isGroupHeading(element) {
    const caption = element.closest("span");
    if (!caption) return false;
    const heading = caption.parentElement;
    if (!heading || !heading.id) return false;
    const group = heading.parentElement;
    return Boolean(group) && group.getAttribute("role") === "group" &&
      group.getAttribute("aria-labelledby") === heading.id;
  }

  // Table cells stay protected user data, except for icon-only row action
  // buttons rendered inside a plain <td>: design-system/table/Table.tsx:134,147
  // renders the "Open actions menu" IconButton inside the actions column, and
  // createTextTableColumn renders the "Edit name" IconButton inside the name
  // cell. Only the button's own aria-label/title translate; visible cell text
  // and buttons with text (e.g. user role names) remain untouched. The closest
  // protected ancestor must be the <td> itself, so nested protected content
  // (font-mono, markdown, code, editors, role=cell/gridcell) never qualifies.
  function isCellActionButton(element) {
    return element.tagName === "BUTTON" &&
      element.closest(protectedContent)?.matches("td") === true &&
      element.textContent.trim() === "";
  }

  // v4.98.0 Langfuse-managed Home/curated dashboards render static template
  // copy (markdown section notes + chart titles/descriptions) inside grid
  // tiles whose placement id is generated by @langfuse/shared
  // curatedDashboards.publishSections ("langfuse-chart-..."). Those are product
  // copy, unlike project-created widgets. Admit only p/h1-h3 text inside such
  // a curated tile; project widget titles/descriptions, copies and user
  // markdown in project placements have other/dynamic placement ids and stay
  // untouched. Markdown paragraphs carry .whitespace-pre-wrap on the p itself,
  // so an excluded ancestor is allowed only when it is this element.
  function isCuratedCopyElement(element) {
    if (!element || !element.matches("p,h1,h2,h3")) return false;
    if (!element.closest('[data-placement-id^="langfuse-chart-"]')) return false;
    const excludedAncestor = element.closest(excluded);
    return !excludedAncestor || excludedAncestor === element;
  }

  // design-system/fields/internal/InputControl/InputControl.pure.tsx:150 renders
  // a segmented field's prefix in span.font-mono (the "Env" caption of the
  // environment combobox). Only that prefix span, directly inside the wrapper
  // that also holds an input/textarea/combobox/button, is admitted.
  function isFieldPrefixLabel(element) {
    if (!element || !element.matches("span.font-mono")) return false;
    const parent = element.parentElement;
    return Boolean(parent) && parent.querySelector(':scope > input, :scope > textarea, :scope > [role="combobox"], :scope > button, :scope > * [role="combobox"]') !== null;
  }

  // Inputs/textarea themselves may carry .font-mono (e.g. SearchInput). Only
  // their placeholder label is readable; values stay untouched. An input nested
  // inside user markdown, code or another protected ancestor is never reached.
  function isPlaceholderControl(element) {
    if (!element || !element.matches("input,textarea") || !element.hasAttribute("placeholder")) return false;
    const guard = element.closest(protectedContent);
    return !guard || guard === element;
  }

  // components/design-system/fields/QueryInput/QueryInput.tsx:1667 renders the
  // empty search composer placeholder as div.font-mono.truncate inside
  // [data-testid="search-bar"], mirrored in its title attribute. The editable
  // query itself is [contenteditable] and stays protected.
  function isSearchPlaceholder(element) {
    return Boolean(element) && element.matches("div.font-mono.truncate") &&
      element.closest('[data-testid="search-bar"]') !== null;
  }

  // components/table/data-table-controls.tsx:988: the filter panel heading is
  // a static span.text-sm.font-bold (not a control element). Table cells and
  // other protected content are rejected by excluded() before this applies.
  function isStaticLabelSpan(element) {
    return Boolean(element) && element.tagName === "SPAN" &&
      element.classList.contains("text-sm") && element.classList.contains("font-bold");
  }

  // components/table/DataTablePagination.tsx:122 and
  // components/design-system/PaginationBar/PaginationBar.tsx:98 both root their
  // footer in @container/pagination; only text there gets the count templates.
  function isPaginationElement(element) {
    return Boolean(element) && element.closest('[class*="@container/pagination"]') !== null;
  }

  // components/ui/SplashScreen.tsx:116 renders the first-run onboarding board
  // (Sessions, Users, Alerts, Skills, Prompts, Scores, Annotation queues,
  // Datasets) inside div.flex.w-full.justify-center > div.flex.w-full.max-w-4xl.
  // Everything there is static product onboarding copy; dictionary lookups keep
  // unknown/dynamic values unchanged.
  function isOnboardingElement(element) {
    return Boolean(element) && element.closest('div.flex.w-full.justify-center > div.flex.w-full.max-w-4xl.flex-col.items-center.p-8') !== null;
  }

  // features/evals/v2/components/EvaluatorsEmptyState/components/EvaluatorsEmptyStateView/EvaluatorsEmptyStateView.tsx:22
  function isEvaluatorsEmptyState(element) {
    return Boolean(element) && element.closest('div.mx-auto.flex.w-full.max-w-5xl.flex-col.items-center.px-8.pt-24.pb-8') !== null;
  }

  // features/onboarding/featureState/components/FeatureEmptyState/FeatureEmptyState.tsx:175
  function isFeatureErrorState(element) {
    return Boolean(element) && element.closest('section[aria-labelledby="feature-empty-state-title"]') !== null;
  }

  // components/design-system/Banner/Banner.pure.tsx:146: static product banners
  // (e.g. No LLM connection configured, paused Topics). Dictionary-exact copy
  // only, so runtime error strings/user values stay untouched.
  function isProductBanner(element) {
    return Boolean(element) && element.closest('div[role="alert"][data-variant], div[role="status"][data-variant]') !== null;
  }

  // Radix dialogs/popovers carry static labels and helper copy (Playground
  // configuration, credentials, etc.). Dictionary-exact only; inputs, code,
  // markdown, editor and user-content guards remain in force above this.
  function isDialogCopy(element) {
    if (!element || !element.closest('[role="dialog"], [role="alertdialog"]')) return false;
    // Titles and helper/description paragraphs only. Inputs, editors, user
    // previews and plain div/span user labels are not admitted here.
    if (element.matches("h2,h3,h4,h5")) return true;
    return element.matches("p") && (element.classList.contains("text-muted-foreground") ||
      element.classList.contains("text-sm") || element.classList.contains("text-xs") ||
      element.classList.contains("text-foreground-secondary") || element.classList.contains("text-dark-yellow"));
  }

  function isPopoverCopy(element) {
    if (!element || !element.closest('[data-radix-popper-content-wrapper]')) return false;
    // Product-owned headings/help paragraphs only. Do NOT admit generic
    // div/span: tool names and descriptions (PlaygroundTools) are user data.
    return element.matches("h4,h5,p");
  }

  // components/date-picker.tsx:395-447: plain span preset labels in PopoverContent.
  function isDatePickerPresetLabel(element) {
    return Boolean(element) && element.matches("span") &&
      element.closest('[data-radix-popper-content-wrapper] [class*="p-1"] > div[aria-disabled] > span') !== null;
  }

  // Only the Langfuse-maintained Home dashboard picker may translate option
  // labels, default badges, group headings and its empty message. Other
  // selects can contain user-created environments/models/dataset names.
  function isDashboardSelectOption(element) {
    if (!element) return false;
    const item = element.closest('[cmdk-item],[cmdk-group-heading],[cmdk-empty],[role="option"]');
    const list = item?.closest('[cmdk-list],[role="listbox"]');
    if (!list?.id) return false;
    const trigger = document.querySelector('[role="combobox"][aria-controls="' + CSS.escape(list.id) + '"]');
    return Boolean(trigger) && ["Home dashboard", "首页仪表盘"].includes(trigger.getAttribute("aria-label"));
  }

  function isTooltipCopy(element) {
    return Boolean(element) && element.closest('[role="tooltip"]') !== null;
  }

  // Empty messages inside dropdown menus/lists only (not toasts or other status).
  function isDropdownStatus(element) {
    return Boolean(element) && element.closest('[role="menu"] [role="status"], [role="listbox"] [role="status"]') !== null;
  }

  // Playground static labels: ModelParameters p.font-bold (route-scoped), Output
  // p.flex-1.text-xs.font-bold, buttons whose label is a child <p>, and the
  // PlaygroundPage window counter span. Ordinary content paragraphs stay blocked.
  function isPlaygroundStaticLabel(element) {
    if (!element) return false;
    if (element.matches("p.flex-1.text-xs.font-bold")) return true;
    if (/\/playground(?:\/|$)/.test(location.pathname) && element.matches("p.font-bold")) return true;
    const span = element.closest("span.whitespace-nowrap");
    return Boolean(span) && /^\d+ windows?$/.test(span.textContent.trim()) &&
      Boolean(span.parentElement?.matches("div.text-muted-foreground.items-center.gap-2.text-sm"));
  }

  // CodeMirror 6 placeholder for Playground chat messages (ChatMessageComponent.tsx:403).
  // Only the placeholder span is exempted from .cm-editor protection; editor text
  // and user-authored prompt content remain untouched.
  function isEditorPlaceholder(element) {
    return Boolean(element) && element.closest(".cm-placeholder") !== null;
  }

  // features/experiments/components/ExperimentMetricStrip.tsx:159 MetricStripMessage.
  function isMetricStripMessage(element) {
    return Boolean(element) && element.matches("div.text-muted-foreground.flex.h-full.items-center.justify-center.text-sm");
  }

  // Table-sidebar CategoricalFilterSelect empty facet (not the popover cmdk empty).
  function isFilterFacetEmpty(element) {
    return Boolean(element) && element.matches("div.text-muted-foreground.px-2.py-1.text-xs");
  }

  // Command empty text inside a Radix popper (Playground tools, selectors).
  function isCommandEmpty(element) {
    return Boolean(element) && element.matches("[cmdk-empty]") &&
      element.closest('[data-radix-popper-content-wrapper]') !== null;
  }

  // PagedSettingsContainer.tsx:137 and SettingsPage.tsx:72 static section captions.
  function isSettingsSectionLabel(element) {
    return Boolean(element) && element.matches("span.text-foreground.flex.h-8.items-center.px-2.text-xs.font-bold");
  }

  // SettingsDangerZone.tsx:29-30 / AIFeatureSettingRow.tsx:25-27 static settings rows.
  function isSettingsInfoRowCopy(element) {
    if (!element || !element.matches("h4.font-bold, p.text-sm")) return false;
    const parent = element.parentElement;
    const row = parent?.parentElement;
    if (!parent || !row) return false;
    if (parent.matches("div.flex.flex-col.gap-1") &&
        row.matches("div.flex.flex-row.items-center.justify-between.gap-4")) return true;
    return parent.matches("div") && row.matches("div.flex.items-center.justify-between.gap-4.p-3") &&
      row.classList.contains("border-b");
  }

  // components/design-system/SwitchInput (public sharing etc.) description line.
  function isSwitchDescription(element) {
    return Boolean(element) && element.matches("span.text-muted-foreground.min-w-0.text-sm.leading-5");
  }

  // GatewayPlaceholder Frame description (GatewayNotDeployedNotice.tsx:11).
  function isGatewayNoticeCopy(element) {
    return Boolean(element) && element.matches("p.text-foreground-secondary.max-w-lg.text-base") &&
      Boolean(element.parentElement?.matches("div.flex.flex-col.items-center.gap-3.text-center"));
  }

  // components/table/data-table.tsx:1702: empty-table message is inside a td;
  // admit only this one absolute message box, never ordinary table cells.
  function isTableEmptyMessage(element) {
    const td = element?.closest("td");
    if (!td) return false;
    const box = td.firstElementChild;
    return Boolean(box) && box.classList.contains("text-muted-foreground") &&
      box.classList.contains("pointer-events-none") && box.classList.contains("absolute") &&
      (box === element || box.contains(element));
  }

  // components/table/data-table-controls.tsx:765 and :819. Dynamic suffix is
  // the user's typed filter query and is preserved verbatim.
  function isFilterNoMatch(element) {
    return Boolean(element) && element.matches("p.text-muted-foreground.text-xs") &&
      /^No filters match "[\s\S]*"$/.test(element.textContent.trim());
  }

  // components/nav VersionAttentionDot status dots: aria-label/title only.
  function isStatusIndicator(element) {
    return Boolean(element) && element.matches('span[role="img"][aria-label]');
  }

  // features/topics/TopicSetupNotice.tsx:56: centered explanation above the
  // Set up topics / Learn more buttons.
  function isTopicsEmptyCopy(element) {
    return Boolean(element) && element.matches("p.text-pretty.text-muted-foreground") &&
      element.classList.contains("max-w-100");
  }

  function allowed(element, text) {
    if (!element) return false;
    if (element.closest(excluded) && !isCellActionButton(element) && !isCuratedCopyElement(element) &&
        !isFieldPrefixLabel(element) && !isSearchPlaceholder(element) && !isTableEmptyMessage(element) &&
        !isEditorPlaceholder(element)) return false;
    if (isOnboardingElement(element) || isTopicsEmptyCopy(element) ||
        isEvaluatorsEmptyState(element) || isFeatureErrorState(element) || isProductBanner(element) ||
        isDialogCopy(element) || isPopoverCopy(element) || isDatePickerPresetLabel(element) ||
        isDashboardSelectOption(element) ||
        isPlaygroundStaticLabel(element) || isEditorPlaceholder(element) || isMetricStripMessage(element) ||
        isFilterFacetEmpty(element) || isCommandEmpty(element) || isSettingsSectionLabel(element) ||
        isSettingsInfoRowCopy(element) || isSwitchDescription(element) || isGatewayNoticeCopy(element) ||
        isTooltipCopy(element) || isDropdownStatus(element) || isTableEmptyMessage(element) ||
        isFilterNoMatch(element) || isStatusIndicator(element)) return true;
    const anchor = element.closest("a[href]");
    if (anchor) {
      const url = new URL(anchor.href, location.href);
      // Match known navigation/action labels on known routes. Entity links are data.
      return (url.origin === location.origin && (url.pathname === "/" || routes.test(url.pathname))) ||
        ["Learn more", "Documentation", "Book a call", "Edit this dashboard in Dashboards", "Edit dashboard",
         "Releases", "Changelog", "Roadmap", "Compare versions", "Update", "Use Demo App", "See docs", "Read docs",
         "Self-hosting guide"].includes(text.trim());
    }
    if (isPaginationElement(element) || isStaticLabelSpan(element) ||
        isFieldPrefixLabel(element) || isSearchPlaceholder(element)) return true;
    const control = element.closest(controls);
    if (!control) return false;
    // Only a role="group" caption that is a direct child of the heading div whose
    // id equals this group's aria-labelledby may translate (text and attributes).
    // Spans in user content, plain role="group" widgets and groups with a
    // missing/mismatched aria-labelledby are rejected here.
    if (control.matches('[role="group"] > div > span')) return isGroupHeading(control);
    if (control.matches("p")) return isCuratedCopyElement(control) || Boolean(control.closest("button"));
    if (/^H[123]$/.test(control.tagName)) {
      // Curated dashboard tiles hold reviewed template titles (also on the
      // /dashboards/:id detail route); everything else needs the whitelist.
      if (isCuratedCopyElement(control)) return true;
      // Detail-page headings are often user-created names.
      return headings.has(text.trim()) && !detailRoute.test(location.pathname);
    }
    // The org/project/account switchers display user-created names.
    if (control.matches('[data-sidebar="menu-button"][aria-haspopup]')) return false;
    return true;
  }

  function remember(target, key, source, translated) {
    let fields = originals.get(target);
    if (!fields) originals.set(target, fields = new Map());
    fields.set(key, { source, translated });
  }

  function visit(root) {
    if (!root.isConnected) return;
    const elements = [];
    if (root.nodeType === Node.ELEMENT_NODE) elements.push(root);
    if (root.querySelectorAll) elements.push(...root.querySelectorAll(controls + ',a[href],input[placeholder],[role="tooltip"],[role="status"],[role="img"][aria-label],a[href] span[title],[cmdk-item] span[title],[data-radix-popper-content-wrapper] [title]'));
    for (const element of elements) {
      const placeholderControl = isPlaceholderControl(element);
      if (element.closest(protectedContent) && !isCellActionButton(element) &&
          !isSearchPlaceholder(element) && !placeholderControl) continue;
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        const source = element.getAttribute(attribute);
        if (!source) continue;
        // Read only placeholder labels, never input values (including passwords).
        const canTranslate = attribute === "placeholder" && element.matches('input,textarea')
          ? true
          : allowed(element, source);
        const translated = canTranslate && translate(source, element);
        if (translated) {
          remember(element, attribute, source, translated);
          element.setAttribute(attribute, translated);
        }
      }
    }
    const nodes = [];
    if (root.nodeType === Node.TEXT_NODE) nodes.push(root);
    else {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: node => {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          return !parent.closest(excluded) || isCuratedCopyElement(parent) ||
            isFieldPrefixLabel(parent) || isSearchPlaceholder(parent) || isTableEmptyMessage(parent) || isEditorPlaceholder(parent)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_REJECT;
        },
      });
      while (walker.nextNode()) nodes.push(walker.currentNode);
    }
    for (const node of nodes) {
      const parent = node.parentElement;
      if (parent?.closest(excluded) && !isCuratedCopyElement(parent) &&
          !isFieldPrefixLabel(parent) && !isSearchPlaceholder(parent) && !isTableEmptyMessage(parent) &&
          !isEditorPlaceholder(parent)) continue;
      const source = node.nodeValue;
      if (!allowed(parent, source)) continue;
      const translated = translate(source, parent);
      if (translated) {
        remember(node, "text", source, translated);
        node.nodeValue = translated;
      }
    }
  }

  function flush() {
    scheduled = false;
    if (!enabled) { pending.clear(); return; }
    for (const root of pending) visit(root);
    pending.clear();
    // Detached React nodes must not accumulate across route changes.
    for (const node of originals.keys()) if (!node.isConnected) originals.delete(node);
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "childList") for (const node of record.addedNodes) pending.add(node);
      else pending.add(record.target);
    }
    if (pending.size && !scheduled) {
      scheduled = true;
      queueMicrotask(flush);
    }
  });

  globalThis.langfuseZhUI = Object.freeze({
    setEnabled(value) {
      if (value && !recognized()) return false;
      observer.disconnect();
      pending.clear();
      enabled = Boolean(value);
      if (enabled) {
        visit(document.body);
        observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label"] });
      } else {
        for (const [node, fields] of originals) {
          if (!node.isConnected) continue;
          for (const [key, { source, translated }] of fields) {
            if (key === "text") {
              if (node.nodeValue === translated) node.nodeValue = source;
            } else if (node.getAttribute(key) === translated) node.setAttribute(key, source);
          }
        }
        originals.clear();
      }
      return true;
    },
  });
})();
