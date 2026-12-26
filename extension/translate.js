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
  const controls = 'button,label,th,[role="columnheader"],[role="tab"],[role="menuitem"],[data-sidebar="group-label"],[role="group"] > div > span,h1,h2,h3';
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
    "API Keys", "LLM Connections", "Models", "Integrations", "Profile", "Danger Zone", "Home", "Langfuse Home", "Tracing",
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

  function translate(text) {
    const key = text.trim().replace(/\s+/g, " ");
    if (!Object.hasOwn(dictionary, key) || dictionary[key] === key) return null;
    return text.slice(0, text.length - text.trimStart().length) + dictionary[key] + text.slice(text.trimEnd().length);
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

  function allowed(element, text) {
    if (!element || (element.closest(excluded) && !isCellActionButton(element))) return false;
    const anchor = element.closest("a[href]");
    if (anchor) {
      const url = new URL(anchor.href, location.href);
      // Match known navigation/action labels on known routes. Entity links are data.
      return (url.origin === location.origin && (url.pathname === "/" || routes.test(url.pathname))) ||
        ["Learn more", "Documentation", "Book a call"].includes(text.trim());
    }
    const control = element.closest(controls);
    if (!control) return false;
    // Only a role="group" caption that is a direct child of the heading div whose
    // id equals this group's aria-labelledby may translate (text and attributes).
    // Spans in user content, plain role="group" widgets and groups with a
    // missing/mismatched aria-labelledby are rejected here.
    if (control.matches('[role="group"] > div > span')) return isGroupHeading(control);
    if (/^H[123]$/.test(control.tagName)) {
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
    if (root.querySelectorAll) elements.push(...root.querySelectorAll(controls + ',a[href],input[placeholder]'));
    for (const element of elements) {
      if (element.closest(protectedContent) && !isCellActionButton(element)) continue;
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        const source = element.getAttribute(attribute);
        if (!source) continue;
        // Read only placeholder labels, never input values (including passwords).
        const canTranslate = attribute === "placeholder" && element.matches('input,textarea')
          ? true
          : allowed(element, source);
        const translated = canTranslate && translate(source);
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
        acceptNode: node => node.parentElement?.closest(excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      while (walker.nextNode()) nodes.push(walker.currentNode);
    }
    for (const node of nodes) {
      if (node.parentElement?.closest(excluded)) continue;
      const source = node.nodeValue;
      if (!allowed(node.parentElement, source)) continue;
      const translated = translate(source);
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
