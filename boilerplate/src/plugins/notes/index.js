/**
 * Notes Plugin - Simple note-taking with Yjs sync
 */

import * as Y from 'yjs'
import { getDoc } from '../../core/yjs-bridge.js'

let notesMap = null

// Pre-register the notesView Alpine component before Alpine starts
import Alpine from 'alpinejs'
Alpine.data('notesView', notesViewFactory)

/**
 * Notes Alpine component factory
 */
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
      // Subscribe to Yjs changes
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

/**
 * Initialize the notes plugin
 * @param {object} api - Plugin API
 */
export function init(api) {
  // Register Yjs data space for notes
  const doc = getDoc('notes')
  notesMap = doc.getMap('notes')

  // Register the notes view
  api.registerView('notes', getNotesView())
}

/**
 * Get notes view HTML
 */
function getNotesView() {
  return `
    <div class="notes" x-data="notesView">
      <div class="notes-input-row">
        <input
          type="text"
          class="notes-input"
          placeholder="Type a note..."
          x-model="newNote"
          @keydown.enter="addNote"
        >
        <button class="notes-add-btn" @click="addNote">Add</button>
      </div>

      <div class="notes-list">
        <template x-for="note in notes" :key="note.id">
          <div class="note-item">
            <span class="note-text" x-text="note.text"></span>
            <span class="note-time" x-text="formatTime(note.createdAt)"></span>
          </div>
        </template>
      </div>
    </div>
  `
}

/**
 * Get the plugin manifest
 */
export const manifest = {
  name: 'notes',
  icon: '📝'
}
