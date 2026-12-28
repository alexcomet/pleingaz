#!/bin/sh
# Chrome for tests/touch.mjs, without windows: otherwise its search engine choice window can hide the test pages, which pauses their audio and freezes the suite
exec "${CHROME_APP:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" --headless=new --no-first-run --disable-search-engine-choice-screen "$@"
