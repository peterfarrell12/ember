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
# the repository, written by Xcode on a Mac. It cannot be made here; trying to fails the build.
cd ios/App
if [ ! -f App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved ]; then
  echo "Package.resolved is not in the repository. On a Mac, open the project in Xcode once, then commit"
  echo "web/ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved (git add -f)."
fi
