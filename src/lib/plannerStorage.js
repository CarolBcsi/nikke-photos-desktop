export const STORAGE_KEY = 'nikke-tools:synchro-planner:v1'
export const plannerInventoryKey = id => STORAGE_KEY + ':profile:' + id

export function savePlannerDraft(id, independent, form) {
  if (independent) localStorage.setItem(plannerInventoryKey(id), JSON.stringify({ independent, form }))
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(form))
}
