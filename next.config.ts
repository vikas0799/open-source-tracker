import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Both stop `next dev` from writing AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Used only in development. Its WebAssembly files must be loaded from node_modules.
  serverExternalPackages: ['@electric-sql/pglite'],
};

export default config;
