const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const extensionRoot = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(extensionRoot, "manifest.json"), "utf8"));

test("declares the required Manifest V3 side-panel and context-menu APIs", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, "js/background.js");
  assert.ok(fs.existsSync(path.join(extensionRoot, manifest.background.service_worker)));
  assert.equal(manifest.side_panel.default_path, "sidepanel.html");
  const sidePanelHtml = fs.readFileSync(path.join(extensionRoot, manifest.side_panel.default_path), "utf8");
  assert.match(sidePanelHtml, /href="css\/sidepanel\.css"/);
  assert.match(sidePanelHtml, /src="js\/sidepanel\.js"/);
  assert.ok(fs.existsSync(path.join(extensionRoot, "css", "sidepanel.css")));
  assert.ok(fs.existsSync(path.join(extensionRoot, "js", "sidepanel.js")));
  assert.ok(manifest.permissions.includes("contextMenus"));
  assert.ok(manifest.permissions.includes("sidePanel"));
  assert.ok(manifest.permissions.includes("storage"));
  assert.deepEqual(manifest.optional_host_permissions, ["http://*/*", "https://*/*"]);
});