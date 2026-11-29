import { apiClient } from './apiClient';

const wishlistKey = (sessionId) => `smartrent_wishlist_${sessionId}`;
const accountWishlistKey = (userId) => `smartrent_wishlist_user_${userId}`;
const historyKey = (sessionId) => `smartrent_search_history_${sessionId}`;
const deletedHistoryKey = (sessionId) => `smartrent_deleted_search_history_${sessionId}`;

function readLocal(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}

function writeLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be unavailable in private browsing. */ }
}

function getWishlistState(sessionId) {
  const key = String(sessionId).startsWith('smartrent_wishlist_') ? sessionId : wishlistKey(sessionId);
  const stored = readLocal(key);
  return Array.isArray(stored) ? { items: stored, removed: [] } : { items: stored.items || [], removed: stored.removed || [] };
}

function saveWishlistState(sessionId, state) {
  const key = String(sessionId).startsWith('smartrent_wishlist_') ? sessionId : wishlistKey(sessionId);
  writeLocal(key, state);
}

export async function trackInteraction({ sessionId, userId, factId, actionType, metadata = {}, listing }) {
  const localKey = userId ? accountWishlistKey(userId) : wishlistKey(sessionId);
  if (['wishlist', 'unwishlist'].includes(actionType) && !userId) {
    const state = getWishlistState(sessionId);
    state.items = state.items.filter((item) => item.fact_id !== factId);
    state.removed = state.removed.filter((id) => id !== factId);
    if (actionType === 'wishlist' && listing) state.items.unshift(listing);
    if (actionType === 'unwishlist') state.removed.push(factId);
    saveWishlistState(localKey, state);
    return { status: 'local', fact_id: factId, action_type: actionType };
  }
  try {
    const { data } = await apiClient.post('/api/interactions', {
      session_id: sessionId,
      fact_id: factId,
      action_type: actionType,
      metadata: listing ? { ...metadata, listing_snapshot: listing } : metadata,
    });
    if (['wishlist', 'unwishlist'].includes(actionType)) {
      const state = getWishlistState(userId ? accountWishlistKey(userId) : sessionId);
      state.items = state.items.filter((item) => item.fact_id !== factId);
      state.removed = state.removed.filter((id) => id !== factId);
      saveWishlistState(userId ? accountWishlistKey(userId) : sessionId, state);
    }
    return data;
  } catch (error) {
    if (!['wishlist', 'unwishlist'].includes(actionType) || !userId) throw error;
    const state = getWishlistState(localKey);
    state.items = state.items.filter((item) => item.fact_id !== factId);
    state.removed = state.removed.filter((id) => id !== factId);
    if (actionType === 'wishlist') {
      if (listing) state.items.unshift(listing);
    } else {
      state.removed.push(factId);
    }
    saveWishlistState(localKey, state);
    return { status: 'local', fact_id: factId, action_type: actionType };
  }
}

export async function fetchWishlist(sessionId, userId) {
  if (!userId) return getWishlistState(sessionId).items;
  await syncGuestWishlist(sessionId, userId);
  try {
    const { data } = await apiClient.get('/api/wishlist', { params: { session_id: sessionId } });
    const local = getWishlistState(accountWishlistKey(userId));
    const remoteIds = new Set(data.map((item) => item.fact_id));
    const pending = [];
    const syncedNow = [];
    for (const item of local.items) {
      if (!remoteIds.has(item.fact_id)) {
        try {
          await apiClient.post('/api/interactions', { session_id: sessionId, fact_id: item.fact_id, action_type: 'wishlist', metadata: { listing_snapshot: item } });
          syncedNow.push(item);
        } catch (error) {
          if (error?.response?.status === 404) {
            item.is_active = false;
            item.title = 'Tin đăng không còn tồn tại';
          }
          pending.push(item);
        }
      }
    }
    local.items = pending;
    for (const factId of local.removed) {
      try { await apiClient.post('/api/interactions', { session_id: sessionId, fact_id: factId, action_type: 'unwishlist', metadata: {} }); } catch { /* Keep the local removal override. */ }
    }
    const visible = data.filter((item) => !local.removed.includes(item.fact_id));
    const ids = new Set(visible.map((item) => item.fact_id));
    const guest = getWishlistState(sessionId).items;
    return [...syncedNow, ...local.items.filter((item) => !ids.has(item.fact_id)), ...guest, ...visible].filter((item, index, items) => items.findIndex((candidate) => candidate.fact_id === item.fact_id) === index);
  } catch {
    return [...getWishlistState(accountWishlistKey(userId)).items, ...getWishlistState(sessionId).items]
      .filter((item, index, items) => items.findIndex((candidate) => candidate.fact_id === item.fact_id) === index);
  }
}

export async function syncGuestWishlist(sessionId, userId) {
  const guest = getWishlistState(sessionId);
  if (!guest.items.length) return;
  const accountKey = accountWishlistKey(userId);
  const account = getWishlistState(accountKey);
  const savedIds = new Set(account.items.map((item) => item.fact_id));
  for (const item of guest.items) {
    if (!savedIds.has(item.fact_id)) {
      try {
        await apiClient.post('/api/interactions', { session_id: sessionId, fact_id: item.fact_id, action_type: 'wishlist', metadata: { listing_snapshot: item } });
        savedIds.add(item.fact_id);
      } catch {
        continue;
      }
    }
  }
  saveWishlistState(accountKey, account);
  if (guest.items.every((item) => savedIds.has(item.fact_id))) {
    saveWishlistState(sessionId, { items: [], removed: [] });
  }
}

export async function saveSearchHistory({ sessionId, rawQuery, parsedFilters = {}, resultsCount = 0 }) {
  try {
    const { data } = await apiClient.post('/api/search-history', {
      session_id: sessionId,
      raw_query: rawQuery,
      parsed_filters: parsedFilters,
      results_count: resultsCount,
    });
    return data;
  } catch {
    const key = historyKey(sessionId);
    const saved = readLocal(key);
    const entry = {
      search_id: `local_${Date.now()}`,
      session_id: sessionId,
      raw_query: rawQuery,
      parsed_filters: parsedFilters,
      results_count: resultsCount,
      created_at: new Date().toISOString(),
    };
    writeLocal(key, [entry, ...saved].slice(0, 30));
    return entry;
  }
}

export async function fetchSearchHistory(sessionId) {
  const deleted = new Set(readLocal(deletedHistoryKey(sessionId)).map(String));
  try {
    const { data } = await apiClient.get('/api/search-history', { params: { session_id: sessionId } });
    const local = readLocal(historyKey(sessionId));
    const remoteSignatures = new Set(data.map((entry) => JSON.stringify([entry.raw_query, entry.parsed_filters, entry.results_count])));
    const unsynced = local.filter((entry) => !remoteSignatures.has(JSON.stringify([entry.raw_query, entry.parsed_filters, entry.results_count])));
    return [...data, ...unsynced].filter((entry) => !deleted.has(String(entry.search_id))).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)).slice(0, 15);
  } catch {
    return readLocal(historyKey(sessionId)).filter((entry) => !deleted.has(String(entry.search_id)));
  }
}

export async function deleteSearchHistory({ sessionId, searchId }) {
  const id = String(searchId);
  writeLocal(historyKey(sessionId), readLocal(historyKey(sessionId)).filter((entry) => String(entry.search_id) !== id));
  if (!id.startsWith('local_')) {
    try {
      await apiClient.delete(`/api/search-history/${encodeURIComponent(id)}`, { params: { session_id: sessionId } });
      writeLocal(deletedHistoryKey(sessionId), readLocal(deletedHistoryKey(sessionId)).filter((item) => String(item) !== id));
    } catch {
      const deleted = readLocal(deletedHistoryKey(sessionId));
      if (!deleted.map(String).includes(id)) writeLocal(deletedHistoryKey(sessionId), [...deleted, id]);
    }
  }
  return { status: 'ok', search_id: searchId };
}
