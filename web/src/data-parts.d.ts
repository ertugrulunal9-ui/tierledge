/** One part of data/bundle.json each. astro.config.mjs builds them. */
declare module 'virtual:data/copilot' {
  const part: import('./lib/types').Dataset['copilot'];
  export default part;
}
declare module 'virtual:data/credits' {
  const part: import('./lib/types').Dataset['credits'];
  export default part;
}
declare module 'virtual:data/embeddings' {
  const part: import('./lib/types').Dataset['embeddings'];
  export default part;
}
declare module 'virtual:data/github_actions' {
  const part: import('./lib/types').Dataset['github_actions'];
  export default part;
}
declare module 'virtual:data/image_generation' {
  const part: import('./lib/types').Dataset['image_generation'];
  export default part;
}
declare module 'virtual:data/log_costs' {
  const part: import('./lib/types').Dataset['log_costs'];
  export default part;
}
declare module 'virtual:data/models' {
  const part: import('./lib/types').Dataset['models'];
  export default part;
}
declare module 'virtual:data/older_models' {
  const part: import('./lib/types').Dataset['older_models'];
  export default part;
}
declare module 'virtual:data/payments' {
  const part: import('./lib/types').Dataset['payments'];
  export default part;
}
declare module 'virtual:data/presets' {
  const part: import('./lib/types').Dataset['presets'];
  export default part;
}
declare module 'virtual:data/project_rules' {
  const part: import('./lib/types').Dataset['project_rules'];
  export default part;
}
declare module 'virtual:data/server_lists' {
  const part: import('./lib/types').Dataset['server_lists'];
  export default part;
}
/** Only the services with a price for single sign-on, complete. */
declare module 'virtual:data/sso_services' {
  const part: import('./lib/types').Dataset['services'];
  export default part;
}
/** All services, with `sso`, `free_trial` and `rss_url` set to null to send less to the browser. */
declare module 'virtual:data/services' {
  const part: import('./lib/types').Dataset['services'];
  export default part;
}
declare module 'virtual:data/storage' {
  const part: import('./lib/types').Dataset['storage'];
  export default part;
}
declare module 'virtual:data/text_to_speech' {
  const part: import('./lib/types').Dataset['text_to_speech'];
  export default part;
}
declare module 'virtual:data/transcription' {
  const part: import('./lib/types').Dataset['transcription'];
  export default part;
}
declare module 'virtual:data/open_models' {
  const part: import('./lib/types').Dataset['open_models'];
  export default part;
}
declare module 'virtual:data/model_hosts' {
  const part: import('./lib/types').Dataset['model_hosts'];
  export default part;
}
declare module 'virtual:data/job_services' {
  const part: import('./lib/types').Dataset['job_services'];
  export default part;
}
declare module 'virtual:data/support_plans' {
  const part: import('./lib/types').Dataset['support_plans'];
  export default part;
}
declare module 'virtual:data/old_versions' {
  const part: import('./lib/types').Dataset['old_versions'];
  export default part;
}
declare module 'virtual:data/kubernetes_hosts' {
  const part: import('./lib/types').Dataset['kubernetes_hosts'];
  export default part;
}
declare module 'virtual:data/redis_hosts' {
  const part: import('./lib/types').Dataset['redis_hosts'];
  export default part;
}
declare module 'virtual:data/coding_plans' {
  const part: import('./lib/types').Dataset['coding_plans'];
  export default part;
}
declare module 'virtual:data/search_apis' {
  const part: import('./lib/types').Dataset['search_apis'];
  export default part;
}
declare module 'virtual:data/sandboxes' {
  const part: import('./lib/types').Dataset['sandboxes'];
  export default part;
}
declare module 'virtual:data/vector_stores' {
  const part: import('./lib/types').Dataset['vector_stores'];
  export default part;
}
declare module 'virtual:data/app_hosts' {
  const part: import('./lib/types').Dataset['app_hosts'];
  export default part;
}
