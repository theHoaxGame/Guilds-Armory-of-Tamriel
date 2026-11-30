export default {
  async scheduled(controller, env) {
    const cutoff = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
    for (let i = 0; i < 10; i++) {
      const result = await env.DB.prepare(`DELETE FROM groups WHERE id IN
        (SELECT id FROM groups WHERE starts_at <= ? ORDER BY starts_at LIMIT 100)`).bind(cutoff).run();
      if (result.meta.changes < 100) break;
    }
  }
};
