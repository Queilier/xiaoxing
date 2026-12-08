// Additive export metadata; original histories remain available unchanged.
globalThis.XiaoxingPhaseMessages = {
  topic: value => ({ '戳不破的泡泡':'bubble', '烟雾瀑布':'smoke', bubble:'bubble', smoke:'smoke' })[value] || null,
  merge(existing = [], history = [], meta = {}) {
    const result = [...existing];
    const key = m => JSON.stringify([m.phase,m.timestamp,m.role,m.content]);
    const keys = new Set(result.map(key));
    for (const item of history) {
      if (!['user','assistant'].includes(item.role)) continue;
      const message = {
        family_id: meta.family_id, condition: meta.condition, phase: meta.phase,
        topic: meta.phase === 'warmup' ? null : this.topic(item.topic || meta.topic),
        timestamp: item.timestamp || item.t || item.at || meta.timestamp,
        role: item.role, content: item.content ?? item.text ?? ''
      };
      if (!keys.has(key(message))) { result.push(message); keys.add(key(message)); }
    }
    return result;
  }
};
