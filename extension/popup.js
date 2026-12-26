"use strict";

const AUTO_FILES = ["dictionary.js", "translate.js", "autostart.js"];

function originPattern(url) {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.origin + "/*" : null;
  } catch {
    return null;
  }
}

function scriptId(pattern) {
  let hash = 2166136261;
  for (let index = 0; index < pattern.length; index++) {
    hash = Math.imul(hash ^ pattern.charCodeAt(index), 16777619);
  }
  return "langfuse-zh-" + (hash >>> 0).toString(36) + "-" + pattern.length;
}

// Ask only for the site the user is on. Once granted, a persistent dynamic
// content script starts on later visits and reloads of this origin.
async function rememberOrigin(pattern) {
  let hadPermission = false;
  try {
    hadPermission = await chrome.permissions.contains({ origins: [pattern] });
    if (!hadPermission && !(await chrome.permissions.request({ origins: [pattern] }))) return false;
  } catch {
    return false;
  }
  try {
    const id = scriptId(pattern);
    const scripts = await chrome.scripting.getRegisteredContentScripts();
    const existing = scripts.find((script) => script.id === id);
    if (existing) {
      const sameFiles = JSON.stringify(existing.js) === JSON.stringify(AUTO_FILES);
      if (existing.matches?.includes(pattern) && sameFiles) return true;
      await chrome.scripting.unregisterContentScripts({ ids: [id] });
    }
    await chrome.scripting.registerContentScripts([{
      id,
      matches: [pattern],
      js: AUTO_FILES,
      runAt: "document_idle",
      persistAcrossSessions: true,
    }]);
    return true;
  } catch {
    if (!hadPermission) {
      try { await chrome.permissions.remove({ origins: [pattern] }); } catch {}
    }
    return false;
  }
}

// Restore means forget this site's default too: remove only the script and
// permission this extension registered for this exact origin.
async function forgetOrigin(pattern) {
  try {
    const id = scriptId(pattern);
    const scripts = await chrome.scripting.getRegisteredContentScripts();
    const ids = scripts
      .filter((script) => script.id === id || script.matches?.includes(pattern))
      .map((script) => script.id);
    if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
  } catch {}
  try {
    if (await chrome.permissions.contains({ origins: [pattern] })) {
      await chrome.permissions.remove({ origins: [pattern] });
    }
  } catch {}
}

async function apply(enabled) {
  const status = document.getElementById("status");
  let pattern = null;
  let remembered = false;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:\/\//.test(tab.url || "")) {
      status.textContent = "请先打开 Langfuse 网页。";
      return;
    }
    pattern = originPattern(tab.url);
    if (enabled && pattern) remembered = await rememberOrigin(pattern);
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["dictionary.js", "translate.js"],
    });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (value) => globalThis.langfuseZhUI.setEnabled(value),
      args: [enabled],
    });
    if (!result) {
      if (enabled && remembered && pattern) await forgetOrigin(pattern);
      status.textContent = "当前页面未识别为 Langfuse。";
      return;
    }
    if (enabled) {
      status.textContent = remembered
        ? "中文已启用，并已记住此站点默认中文。"
        : "中文已启用（仅本次）。请允许当前站点的访问权限以记住默认。";
    } else {
      if (pattern) await forgetOrigin(pattern);
      status.textContent = "已恢复英文，并已取消此站点默认中文。";
    }
  } catch {
    if (enabled && remembered && pattern) await forgetOrigin(pattern);
    status.textContent = "未能翻译。请刷新 Langfuse 页面后重试。";
  }
}

document.getElementById("translate").addEventListener("click", () => apply(true));
document.getElementById("restore").addEventListener("click", () => apply(false));
