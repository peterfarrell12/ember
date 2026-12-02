// The iPhone project's package list (Package.resolved) is kept by hand, because Xcode Cloud will not make it.
// It has one entry, and that entry must name the version the project asks for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const at = p => new URL('../ios/App/' + p, import.meta.url);

test('the iPhone package list names the Capacitor version the project asks for', () => {
  const want = /capacitor-swift-pm\.git", exact: "([^"]+)"/.exec(readFileSync(at('CapApp-SPM/Package.swift'), 'utf8'));
  assert.ok(want, 'CapApp-SPM/Package.swift names an exact version');
  const list = JSON.parse(
    readFileSync(at('App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved'), 'utf8'),
  );
  assert.equal(list.pins.length, 1, 'one package comes from the internet; the plugins come from node_modules');
  const pin = list.pins[0];
  assert.equal(pin.identity, 'capacitor-swift-pm');
  assert.equal(pin.state.version, want[1]);
  assert.match(pin.state.revision, /^[0-9a-f]{40}$/);
});
