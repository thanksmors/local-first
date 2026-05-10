---
title: "Notes Plugin Add Button Not Working"
date: "2026-05-10"
category: "docs/solutions/integration-issues/"
module: "notes-plugin"
problem_type: "integration_issue"
component: "frontend_stimulus"
symptoms:
  - "Clicking the Add button had no effect"
  - "Notes were not displayed in the list after adding"
  - 'Browser console showed: "notesView is not defined"'
root_cause: "incomplete_setup"
resolution_type: "code_fix"
severity: "high"
tags:
  - "alpine.js"
  - "plugin-registration"
  - "yjs"
  - "dynamic-components"
---

# Notes Plugin Add Button Not Working

## Problem
The Add button for the notes plugin did nothing when clicked. Notes were not appearing in the list. The browser console showed `ReferenceError: notesView is not defined` when the notes view was rendered.

## Symptoms
- Clicking the Add button had no effect
- Notes were not displayed in the list after adding
- Browser console showed: `"notesView is not defined"` error
- The notes view appeared completely non-functional

## What Didn't Work

1. **Deferred Alpine registration** - The `notesView` component was registered inside an async `init()` function that ran AFTER `Alpine.start()` was called. When `Alpine.initTree()` processed the dynamically injected HTML, the component wasn't in Alpine's registry yet.

2. **Missing initial render call** - The `renderView()` function was only called on navigation clicks (sidebar item selection), not on initial page load. This meant the first view was never rendered even after plugins loaded successfully.

## Solution

**File 1: `boilerplate/src/plugins/notes/index.js`**

Refactored to pre-register the Alpine component BEFORE Alpine starts, using a factory pattern:

```javascript
import * as Y from 'yjs'
import { getDoc } from '../../core/yjs-bridge.js'

let notesMap = null

// Pre-register the notesView Alpine component before Alpine starts
import Alpine from 'alpinejs'
Alpine.data('notesView', notesViewFactory)

function notesViewFactory() {
  return {
    newNote: '',
    _notes: [],

    get notes() {
      return this._notes
    },

    init() {
      // Initial load
      this._syncNotes()
      // Subscribe to Yjs changes for reactivity
      if (notesMap) {
        notesMap.observe(() => {
          this._syncNotes()
        })
      }
    },

    _syncNotes() {
      if (!notesMap) return
      const arr = []
      notesMap.forEach((value, key) => {
        if (value && value.text) {
          arr.push({ id: key, ...value })
        }
      })
      this._notes = arr.sort((a, b) => b.createdAt - a.createdAt)
    },

    addNote() {
      if (!this.newNote.trim()) return
      const id = crypto.randomUUID()
      const note = {
        text: this.newNote.trim(),
        createdAt: Date.now()
      }
      if (notesMap) {
        notesMap.set(id, note)
      }
      this.newNote = ''
    },

    formatTime(timestamp) {
      if (!timestamp) return ''
      return new Date(timestamp).toLocaleString()
    }
  }
}

export function init(api) {
  // Register Yjs data space for notes
  const doc = getDoc('notes')
  notesMap = doc.getMap('notes')

  // Register the notes view
  api.registerView('notes', getNotesView())
}
```

**File 2: `boilerplate/src/main.js`**

Added `this.renderView()` after `loadPlugins()` to ensure initial view renders:

```javascript
async init() {
  // Check auth state
  this.isLoggedIn = isLoggedIn()
  if (this.isLoggedIn) {
    const token = getAuthToken()
    setAuthToken(token)
    this.afterLogin()
  }

  // Load plugins
  await this.loadPlugins()

  // Render sidebar
  this.renderSidebar()

  // Render initial view  // <-- ADDED
  this.renderView()       // <-- ADDED

  // Listen for nav clicks
  onNavClick((navId) => {
    setActive(navId)
    this.currentView = navId
    this.renderView()
  })
},
```

## Why This Works

1. **Pre-registration** - By calling `Alpine.data('notesView', notesViewFactory)` at module load time (before Alpine starts), the component is available in Alpine's registry when `initTree()` scans the DOM.

2. **Observer pattern** - The `notesMap.observe()` subscription triggers `_syncNotes()` whenever Yjs data changes, keeping the Alpine component's `_notes` array in sync with the Yjs map.

3. **Initial render** - Calling `renderView()` after plugin loading ensures the first view (typically notes) displays on page load, not just on navigation clicks.

## Prevention

1. **Always register Alpine components before calling `Alpine.start()`** - Do not defer `Alpine.data()` calls to async plugin init functions.

2. **Ensure initial view renders after async plugin loading** - Add a `renderView()` call after your plugin loading sequence completes in the init function.

3. **Consider a startup sequence verification** - Log or assert that critical Alpine components are registered before the UI becomes interactive.

## Related Issues

- Related plan: `docs/plans/2026-05-10-001-feat-local-first-platform-plan.md` (contains the client startup sequence that should have prevented this)