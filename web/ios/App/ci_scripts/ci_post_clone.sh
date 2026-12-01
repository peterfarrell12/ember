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

# Xcode Cloud will not work out package versions by itself: it wants the list (Package.resolved) to be
# there already. If it was not committed, write it now.
cd ios/App
if [ ! -f App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved ]; then
  xcodebuild -resolvePackageDependencies -project App.xcodeproj
fi
