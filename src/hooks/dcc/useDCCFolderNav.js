import { useState, useEffect } from 'react'

const RECENTLY_VIEWED_PREFIX = 'dcc_recently_viewed_'
const RECENTLY_VIEWED_LIMIT = 10

function getStorageKey(authUserId) {
  return authUserId ? `${RECENTLY_VIEWED_PREFIX}${authUserId}` : null
}

function loadPersistedRecentlyViewed(authUserId) {
  const key = getStorageKey(authUserId)
  if (!key) return []
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function persistRecentlyViewed(authUserId, list) {
  const key = getStorageKey(authUserId)
  if (!key) return
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    // silent fail
  }
}

export function useDCCFolderNav(authUserId = null) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedFolder, setSelectedFolder] = useState(null)
  const [recentlyViewed, setRecentlyViewed] = useState(() => loadPersistedRecentlyViewed(authUserId))
  const [selectedTaskFolder, setSelectedTaskFolder] = useState(null)

  useEffect(() => {
    setRecentlyViewed(loadPersistedRecentlyViewed(authUserId))
  }, [authUserId])

  function addRecentlyViewed(item) {
    const entry = {
      id: item.id,
      label: item.label,
      path: item.path ?? null,
      when: new Date().toISOString(),
    }
    setRecentlyViewed((prev) => {
      const next = [entry, ...prev.filter((p) => p.id !== entry.id)].slice(
        0,
        RECENTLY_VIEWED_LIMIT,
      )
      persistRecentlyViewed(authUserId, next)
      return next
    })
  }

  function openFolder(item, clearStatesCallback) {
    setSelectedFolder(item)
    setSelectedTaskFolder(null)
    setSearchQuery('')
    if (clearStatesCallback) clearStatesCallback()
    addRecentlyViewed(item)
  }

  function closeFolder(clearStatesCallback) {
    setSelectedFolder(null)
    setSelectedTaskFolder(null)
    setSearchQuery('')
    if (clearStatesCallback) clearStatesCallback()
  }

  function openTaskFolder(item, loadReportsCallback) {
    setSelectedTaskFolder(item)
    setSearchQuery('')
    if (loadReportsCallback) loadReportsCallback(item)
  }

  function closeTaskFolder(clearReportsCallback) {
    setSelectedTaskFolder(null)
    setSearchQuery('')
    if (clearReportsCallback) clearReportsCallback()
  }

  return {
    searchQuery,
    setSearchQuery,
    selectedFolder,
    setSelectedFolder,
    recentlyViewed,
    selectedTaskFolder,
    setSelectedTaskFolder,
    openFolder,
    closeFolder,
    openTaskFolder,
    closeTaskFolder
  }
}
