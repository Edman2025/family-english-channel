#!/bin/bash
# Cross-platform Python resolver for Family English Studio
# macOS always has python3 at /usr/bin/python3
PYTHON="/usr/bin/python3"
if [ -x "$PYTHON" ]; then
  echo "$PYTHON"
else
  # Fallback: search PATH
  for p in python3 python; do
    FOUND=$(command -v "$p" 2>/dev/null)
    if [ -n "$FOUND" ]; then
      echo "$FOUND"
      exit 0
    fi
  done
  echo "python3"  # last resort
fi
