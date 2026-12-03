# Project architecture

Bear-Friend uses a small, feature-oriented structure. Keep modules close to the responsibility they own, and keep the game composition root explicit.

## Top-level layout

```text
.
├── .github/workflows/       # CI verification and GitHub Pages deployment
├── assets/                  # Static assets and asset-authoring contracts
├── docs/                    # Architecture and contributor documentation
├── src/
│   ├── camera/               # Camera control
│   ├── characters/           # Bear, bunny, character rigs and animation
│   ├── core/                 # Game composition, loop, lifecycle and utilities
│   ├── features/
│   │   └── chat/             # Friend chat UI behaviour, transport client and bubbles
│   ├── interactions/         # Player-triggered interaction behaviours and emotes
│   ├── player/               # Input, movement and player state
│   ├── services/             # External integrations (Supabase, online presence)
│   ├── systems/              # Reusable game systems (audio, saves, quests, particles)
│   ├── ui/                   # HUD, menus and settings
│   └── world/                # Terrain, environment, rooms, weather and world details
├── supabase/
│   ├── functions/            # Server-side Edge Functions
│   └── migrations/           # Ordered database and RLS changes
├── tests/
│   ├── systems/              # Focused system/feature tests
│   └── verification/         # Test harness, lifecycle and startup checks
└── index.html                # Browser entry document
```

## Runtime ownership

- `src/main.js` owns browser startup, authentication gate and game launch.
- `src/core/Game.js` is the composition root. It creates collaborators, wires them together and owns their lifecycle. Avoid putting feature-specific implementation here.
- `src/core/GameLoop.js` owns the fixed-step update/render loop.
- `src/core/Disposer.js` owns cleanup for registered listeners and resources.
- `src/features/<feature>/` owns cohesive player-facing capabilities that span UI, game state and external services. Keep feature-specific code together rather than adding every new feature to the generic systems folder.
- `src/services/` owns integrations with external platforms. Keep secrets on the server; browser code may contain only public client configuration.
- `src/world/`, `src/characters/` and `src/player/` own game simulation and presentation domains.
- `supabase/migrations/` is the source of truth for schema changes. Add a new timestamped migration for future changes; do not silently rewrite an already-applied migration.

## Dependency guidelines

1. Keep imports relative and explicit; do not introduce path aliases unless there is a clear benefit.
2. Keep `Game.js` as wiring, not a home for large feature implementations.
3. A feature may depend on core contracts and services, but core should not import feature internals except at the composition boundary.
4. Keep DOM rendering in `src/ui/` or the relevant feature UI; keep world-space behaviour in the feature/system module.
5. Avoid circular imports. Shared constants should live in the smallest domain that owns them.
6. Every event listener, timer, channel and render overlay must have an explicit cleanup path.
7. Add focused tests beside the existing test groups and expose focused npm scripts for them.
8. Keep build output (`dist/`), dependencies (`node_modules/`) and local secrets out of version control.

## Commands

- `npm run dev` — local development server
- `npm test` — complete regression suite
- `npm run test:chat` — focused friend-chat tests
- `npm run build` — production build for GitHub Pages
- `npm run preview` — preview the production build locally
