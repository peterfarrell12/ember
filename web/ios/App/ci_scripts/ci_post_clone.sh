#!/bin/sh
# Xcode Cloud runs this straight after it clones the repository, before it resolves packages or builds.
#
# The iPhone app is the web build inside a native shell. The web build and node_modules are not kept in
# git, and the iPhone project reads its plugins from node_modules, so both are made here. Without this
# step a cloud build has no app inside it.
set -e

# Node is not on Xcode Cloud's machines; Homebrew is.
export HOMEBREW_NO_AUTO_UPDATE=1
export HOMEBREW_NO_INSTALL_CLEANUP=1
brew install node

cd "$CI_PRIMARY_REPOSITORY_PATH/web"
npm ci
npx vite build
npx cap sync ios

# Xcode Cloud will not work out package versions by itself: it needs the list (Package.resolved) to be in
# the repository. The project has one package fetched from the internet, capacitor-swift-pm, at the exact
# version CapApp-SPM/Package.swift names; every plugin is read from node_modules. So the list is one entry:
# that version and the commit its tag points at. When Capacitor is upgraded both change together
# (web/test/ios-packages.test.mjs fails until they match; `git ls-remote --tags` on the package gives the commit).
cd ios/App
WANT=$(sed -n 's/.*capacitor-swift-pm.git", exact: "\([^"]*\)".*/\1/p' CapApp-SPM/Package.swift)
if ! grep -q "\"version\" : \"$WANT\"" App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved 2>/dev/null; then
  echo "Package.resolved does not name capacitor-swift-pm $WANT. Update its version and revision and commit it:"
  echo "web/ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved"
fi
