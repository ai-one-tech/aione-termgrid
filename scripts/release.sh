#!/bin/bash

# TermGrid Local Release Script
# This script replicates the GitHub Actions release process locally.
# Targets: VS Code (.vsix) / Open VSX (.vsix) / JetBrains (.zip) / OpenIDEA (.oiplugin)

set -e

cd "$(dirname "$0")/.."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check for required tools
if ! command -v jq &> /dev/null; then
    echo -e "${RED}Error: jq is not installed. Please install it first.${NC}"
    exit 1
fi

VERSION=$(jq -r .version package.json)
ORIGINAL_PUBLISHER=$(jq -r .publisher package.json)

OPENIDEA_DIR="openidea/termgrid"
OPENIDEA_PUBLISHER="aione"
OPENIDEA_KEY_FILE="${OPENIDEA_KEY_FILE:-acme.key}"

usage() {
    echo "Usage: $0 [options]"
    echo "Options:"
    echo "  --package-only      Only create artifacts, no publishing (default)"
    echo "  --publish-vscode    Package and publish to VS Code Marketplace"
    echo "  --publish-ovsx      Package and publish to Open VSX"
    echo "  --publish-jetbrains Package and publish to JetBrains Marketplace"
    echo "  --publish-all       Package and publish to all markets"
    echo "  --only-openidea     Only build, sign and verify the OpenIDEA .oiplugin"
    echo "  --skip-openidea     Skip the OpenIDEA package"
    echo "  --help              Show this help message"
    echo ""
    echo "OpenIDEA has no upload API: the .oiplugin is attached to a GitHub Release"
    echo "and registered by pull request. See openidea/termgrid/PUBLISHING.md."
    echo "Environment: OPENIDEA_KEY_FILE (default: acme.key)"
}

PACKAGE_ONLY=true
PUBLISH_VSCODE=false
PUBLISH_OVSX=false
PUBLISH_JETBRAINS=false
RUN_EDITORS=true
RUN_OPENIDEA=true

while [[ "$#" -gt 0 ]]; do
    case $1 in
        --package-only) PACKAGE_ONLY=true ;;
        --publish-vscode) PUBLISH_VSCODE=true; PACKAGE_ONLY=false ;;
        --publish-ovsx) PUBLISH_OVSX=true; PACKAGE_ONLY=false ;;
        --publish-jetbrains) PUBLISH_JETBRAINS=true; PACKAGE_ONLY=false ;;
        --publish-all) PUBLISH_VSCODE=true; PUBLISH_OVSX=true; PUBLISH_JETBRAINS=true; PACKAGE_ONLY=false ;;
        --only-openidea) RUN_EDITORS=false; RUN_OPENIDEA=true ;;
        --skip-openidea) RUN_OPENIDEA=false ;;
        --help) usage; exit 0 ;;
        *) echo "Unknown parameter: $1"; usage; exit 1 ;;
    esac
    shift
done

if [ "$RUN_EDITORS" = false ] && [ "$RUN_OPENIDEA" = false ]; then
    echo -e "${RED}Error: nothing to do (--only-openidea conflicts with --skip-openidea).${NC}"
    exit 1
fi

echo -e "${GREEN}Starting release process for version: $VERSION${NC}"

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}Installing dependencies...${NC}"
    npm install
fi

package_editors() {
    # Cleanup
    echo -e "${YELLOW}Cleaning up old build artifacts...${NC}"
    rm -rf out dist *.vsix

    # 1. Package for VS Code (AiOne)
    echo -e "${YELLOW}Packaging for VS Code (Publisher: $ORIGINAL_PUBLISHER)...${NC}"
    npx vsce package --out termgrid-vsce-$VERSION.vsix

    if [ "$PUBLISH_VSCODE" = true ]; then
        if [ -z "$VSCE_PAT" ]; then
            echo -e "${RED}Error: VSCE_PAT environment variable is not set.${NC}"
            exit 1
        fi
        echo -e "${YELLOW}Publishing to VS Code Marketplace...${NC}"
        npx vsce publish --packagePath termgrid-vsce-$VERSION.vsix -p "$VSCE_PAT"
    fi

    # 2. Package for Open VSX (AiOneTech)
    echo -e "${YELLOW}Packaging for Open VSX (Publisher: AiOneTech)...${NC}"

    # Backup package.json
    cp package.json package.json.bak

    # Change publisher
    jq '.publisher = "AiOneTech"' package.json > package.json.tmp && mv package.json.tmp package.json

    # Cleanup and package again for OVSX
    rm -rf out dist
    npx vsce package --out termgrid-ovsx-$VERSION.vsix

    if [ "$PUBLISH_OVSX" = true ]; then
        if [ -z "$OVSX_PAT" ]; then
            echo -e "${RED}Error: OVSX_PAT environment variable is not set.${NC}"
            # Restore package.json before exiting
            mv package.json.bak package.json
            exit 1
        fi
        echo -e "${YELLOW}Publishing to Open VSX...${NC}"
        npx ovsx publish termgrid-ovsx-$VERSION.vsix -p "$OVSX_PAT"
    fi

    # Restore package.json
    mv package.json.bak package.json

    # 3. Package and Publish for JetBrains
    if [ "$PUBLISH_JETBRAINS" = true ]; then
        if [ -z "$JETBRAINS_TOKEN" ]; then
            echo -e "${RED}Error: JETBRAINS_TOKEN environment variable is not set.${NC}"
            exit 1
        fi
        echo -e "${YELLOW}Packaging and publishing to JetBrains Marketplace...${NC}"
        npm run build:webview
        cd jetbrains-plugin
        ./gradlew buildPlugin publishPlugin
        cd ..
    else
        echo -e "${YELLOW}Packaging for JetBrains (no publish)...${NC}"
        npm run build:webview
        cd jetbrains-plugin
        ./gradlew buildPlugin
        cd ..
    fi
}

# 4. Package for OpenIDEA (pure web plugin: no Rust/WASM, so no `openidea-plugin build`)
package_openidea() {
    echo -e "${YELLOW}Packaging for OpenIDEA (Publisher: $OPENIDEA_PUBLISHER)...${NC}"

    if ! command -v openidea-plugin &> /dev/null; then
        echo -e "${RED}Error: openidea-plugin is not installed.${NC}"
        echo "Install: cargo install --locked --git https://github.com/l0ng-ai/openidea ide-host --bin openidea-plugin"
        exit 1
    fi
    if [ ! -f "$OPENIDEA_KEY_FILE" ]; then
        echo -e "${RED}Error: publisher key '$OPENIDEA_KEY_FILE' not found.${NC}"
        echo "Ask the maintainer for it, or create one: openidea-plugin keygen $OPENIDEA_KEY_FILE"
        exit 1
    fi

    local root key plugin_id plugin_version package
    root=$(pwd)
    key="$(cd "$(dirname "$OPENIDEA_KEY_FILE")" && pwd)/$(basename "$OPENIDEA_KEY_FILE")"
    plugin_id=$(sed -n 's/^id = "\(.*\)"/\1/p' "$OPENIDEA_DIR/plugin.toml" | head -n 1)
    plugin_version=$(sed -n 's/^version = "\(.*\)"/\1/p' "$OPENIDEA_DIR/plugin.toml" | head -n 1)
    package="$plugin_id-$plugin_version.oiplugin"

    # pack only collects files already on disk, so build + self-check come first
    npm run build:openidea
    npm run build:openidea-wasm
    npm run typecheck:openidea
    npm test

    (cd "$OPENIDEA_DIR" && openidea-plugin check)

    rm -f "$root"/*.oiplugin
    (cd "$OPENIDEA_DIR" && openidea-plugin pack . --key "$key" --publisher "$OPENIDEA_PUBLISHER" --out "$root/$package")

    openidea-plugin check "$package"
    echo -e "${GREEN}SHA-256 (for the market registry):${NC}"
    shasum -a 256 "$package"

    echo -e "${YELLOW}Next: attach $package to the GitHub Release, then open a PR to l0ng-ai/openidea-plugins.${NC}"
}

if [ "$RUN_EDITORS" = true ]; then
    package_editors
fi

if [ "$RUN_OPENIDEA" = true ]; then
    package_openidea
fi

echo -e "${GREEN}Release process completed!${NC}"
echo -e "Artifacts created:"
ls -lh *.vsix 2>/dev/null || true
ls -lh jetbrains-plugin/build/distributions/*.zip 2>/dev/null || true
ls -lh *.oiplugin 2>/dev/null || true
