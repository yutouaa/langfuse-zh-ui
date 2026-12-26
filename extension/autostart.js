"use strict";

// Loaded only by the dynamic content script registered for an origin the user
// chose as default Chinese. Sites without that registration never load this.
if (globalThis.langfuseZhUI) globalThis.langfuseZhUI.setEnabled(true);
