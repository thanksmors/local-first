/**
 * Main entry point for Local First app
 * Initializes Yjs, Alpine, Plugin Manager, and Auth
 */

import Alpine from 'alpinejs'
import { initYjsBridge, setAuthToken, clearAuthToken, connectSync, getSyncStatus } from './core/yjs-bridge.js'
import { isLoggedIn, getUser, getAuthToken, login, logout, register } from './core/auth.js'
import { renderSidebar, onNavClick, setActive } from './core/sidebar.js'
import { registerPluginManagerStore } from './plugins/plugin-manager/store.js'

// Plugin registry
const registeredPlugins = new Map() // name -> { manifest, view }

// Core icons for sidebar
const CORE_NAV = [
  { id: 'notes', icon: '📝', label: 'Notes' }
]

/**
 * Register a plugin with the system
 * Called by each plugin's init()
 */
function registerPlugin(manifest, view) {
  registeredPlugins.set(manifest.name, { manifest, view })
}

/**
 * Get all registered plugins
 */
function getRegisteredPlugins() {
  return Array.from(registeredPlugins.values()).map(p => ({
    id: p.manifest.name,
    icon: p.manifest.icon,
    label: p.manifest.name,
    builtIn: p.manifest.builtIn || false
  }))
}

/**
 * Initialize the app
 */
async function init() {
  // Initialize Yjs bridge with relay server URL
  const WS_URL = 'ws://localhost:1234'
  initYjsBridge(WS_URL)

  // Register Alpine stores
  registerPluginManagerStore()

  // Create Alpine app data
  Alpine.data('app', () => ({
    isLoggedIn: false,
    currentView: 'notes',
    email: '',
    password: '',
    mode: 'login',
    loading: false,
    error: '',
    syncStatus: 'disconnected',
    plugins: [],

    get currentViewLabel() {
      const labels = {
        'notes': 'Notes',
        'plugin-manager': 'Plugin Manager'
      }
      return labels[this.currentView] || this.currentView
    },

    get syncLabel() {
      const labels = {
        'connected': 'Synced',
        'connecting': 'Connecting...',
        'disconnected': 'Offline'
      }
      return labels[this.syncStatus] || 'Offline'
    },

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

      // Render initial view
      this.renderView()

      // Listen for nav clicks
      onNavClick((navId) => {
        setActive(navId)
        this.currentView = navId
        this.renderView()
      })
    },

    async loadPlugins() {
      // Register built-in plugins
      await import('./plugins/plugin-manager/index.js').then(m => {
        const api = this.createPluginApi('plugin-manager')
        m.init(api)
      })

      // Load user plugins from plugins.json
      try {
        const response = await fetch('plugins.json')
        if (response.ok) {
          const registry = await response.json()
          for (const plugin of registry) {
            if (plugin.enabled) {
              try {
                const m = await import(`./plugins/${plugin.name}/index.js`)
                const api = this.createPluginApi(plugin.name)
                m.init(api)
              } catch (err) {
                console.error(`[plugin-manager] Failed to load plugin ${plugin.name}:`, err)
              }
            }
          }
        }
      } catch (err) {
        console.log('[plugin-manager] No plugins.json found, starting with empty registry')
      }

      this.plugins = getRegisteredPlugins()
      this.renderSidebar()
    },

    createPluginApi(pluginName) {
      return {
        registerData: (name, data) => {
          // For now, just return the data. In full impl, this goes to Yjs bridge
          return data
        },
        registerView: (name, view) => {
          registerPlugin({ name, icon: '📦' }, view)
        },
        getUser: () => getUser()
      }
    },

    renderSidebar() {
      const sidebar = document.getElementById('sidebar')
      const pluginIcons = this.plugins.filter(p => !p.builtIn).map(p => ({
        id: p.id,
        icon: p.icon,
        label: p.label,
        active: p.id === this.currentView
      }))

      renderSidebar(sidebar, {
        coreIcons: CORE_NAV.map(c => ({
          ...c,
          active: c.id === this.currentView
        })),
        pluginIcons
      })
    },

    renderView() {
      const container = document.getElementById('view-container')
      const plugin = registeredPlugins.get(this.currentView)
      if (plugin) {
        container.innerHTML = plugin.view
        // Re-initialize Alpine on the new content
        Alpine.initTree(container)
      }
    },

    afterLogin() {
      const token = getAuthToken()
      setAuthToken(token)

      // Connect Yjs sync for all plugins
      registeredPlugins.forEach((_, name) => {
        connectSync(name)
      })
    },

    async handleAuth() {
      this.loading = true
      this.error = ''

      try {
        if (this.mode === 'login') {
          await login(this.email, this.password)
        } else {
          await register(this.email, this.password)
        }
        this.isLoggedIn = true
        this.afterLogin()
        this.renderView()
      } catch (err) {
        this.error = err.message
      } finally {
        this.loading = false
      }
    },

    handleLogout() {
      clearAuthToken()
      this.isLoggedIn = false
      registeredPlugins.clear()
    }
  }))

  // Start Alpine
  Alpine.start()
}

// Boot
init().catch(console.error)
